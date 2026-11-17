import assert from 'node:assert/strict'
import { readFile, stat } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { expect } from '@playwright/test'

export const privateJson = async (path) => {
  assert.equal(
    (await stat(path)).mode & 0o077,
    0,
    'Private handoff permissions'
  )
  return JSON.parse(await readFile(path, 'utf8'))
}
export const fingerprint = (document) =>
  createHash('sha256')
    .update(
      JSON.stringify({
        saved_id: document.saved_id,
        created_at: document.created_at,
        display_name: document.display_name,
        overrides: document.overrides,
        scenario_inputs: document.scenario_inputs,
        share_enabled: document.share_enabled,
      })
    )
    .digest('hex')
export const siblings = (document) =>
  fingerprint({
    ...document,
    scenario_inputs: Object.fromEntries(
      Object.entries(document.scenario_inputs).filter(
        ([key]) => key !== 'utilities'
      )
    ),
  })

// Borrow services, own only fresh contexts and a conditionally created incarnation.
// No broad collection cleanup; unexpected or uncertain effects remain unresolved.
export class UtilitiesResources {
  contexts = new Set()
  token = null
  created = null
  latest = null
  absent = false
  uncertain = false
  cleanupPromise = null
  constructor({ browser, app, api, key, users }) {
    Object.assign(this, { browser, app, api, key, users })
    this.path =
      '/energy-data/user/buildings/' +
      encodeURIComponent(key) +
      '?personal_schema_version=5'
  }
  request = async ({
    method = 'GET',
    body,
    headers = {},
    token = this.token,
    path = this.path,
  } = {}) => {
    assert(token, 'No provider token')
    const response = await fetch(this.api + path, {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
        ...headers,
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      credentials: 'omit',
      cache: 'no-store',
      redirect: 'error',
      signal: AbortSignal.timeout(15000),
    })
    return {
      status: response.status,
      tag: response.headers.get('etag'),
      noStore: response.headers.get('cache-control')?.includes('no-store'),
      document: response.status === 204 ? null : await response.json(),
    }
  }
  context = async (viewport) => {
    const context = await this.browser.newContext({ viewport })
    this.contexts.add(context) // Register cleanup immediately, before any page/login.
    context.setDefaultTimeout(30000)
    context.setDefaultNavigationTimeout(45000)
    return context
  }
  closeContext = async (context) => {
    await context.close()
    this.contexts.delete(context)
  }
  login = async (page, owner = 'empty') => {
    await page.goto(this.app + '/en/energy', { waitUntil: 'domcontentloaded' })
    const popupReady = page
      .waitForEvent('popup', { timeout: 45000 })
      .catch(() => null)
    await page
      .getByRole('button', {
        name: /^(Sign in to view saved buildings|Sign in)$/,
      })
      .last()
      .click()
    const popup = await popupReady
    assert(popup, 'Ordinary login popup unavailable')
    try {
      const profile = page
        .getByRole('button', { name: 'My profile', exact: true })
        .filter({ visible: true })
        .last()
      const loginName = popup.locator('#loginName')
      const password = popup.locator('input[type=password]')
      const account = popup
        .getByText(this.users[owner].login, { exact: true })
        .first()
      const handled = new Set()
      const deadline = Date.now() + 60000
      // Reauthentication can return directly from the existing provider session,
      // optionally via its account chooser. Never require a fresh password prompt.
      for (;;) {
        let stage
        await expect
          .poll(
            async () => {
              stage = null
              if (await profile.isVisible()) stage = 'authenticated'
              else if (!popup.isClosed()) {
                try {
                  if (!handled.has('login') && (await loginName.isVisible()))
                    stage = 'login'
                  else if (
                    !handled.has('password') &&
                    (await password.isVisible())
                  )
                    stage = 'password'
                  else if (handled.size === 0 && (await account.isVisible()))
                    stage = 'account'
                } catch (error) {
                  if (!popup.isClosed()) throw error
                }
              }
              return stage
            },
            { timeout: Math.max(1, deadline - Date.now()) }
          )
          .toBeTruthy()
        if (stage === 'authenticated') break
        handled.add(stage)
        if (stage === 'login') {
          await loginName.fill(this.users[owner].login)
          await popup.getByRole('button', { name: 'Next', exact: true }).click()
        } else if (stage === 'password') {
          await password.fill(this.users[owner].password)
          await popup.locator('button[type=submit]').click()
        } else await account.click()
      }
    } finally {
      if (!popup.isClosed()) await popup.close()
    }
    const identity = await page.evaluate(async () =>
      (await fetch('/api/userinfo')).json()
    )
    assert.equal(
      identity.sub,
      this.users[owner].id,
      'Designated ordinary owner'
    )
    const dismiss = page.getByRole('button', {
      name: 'Close onboarding',
      exact: true,
    })
    if (await dismiss.isVisible()) await dismiss.click()
    const token = await page.evaluate(async () => {
      const result = await fetch('/api/auth/get-access-token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ providerId: 'zitadel' }),
      })
      return (await result.json()).accessToken
    })
    assert.equal(typeof token, 'string')
    assert(token.length > 0, 'No provider access token')
    return token
  }
  checkAbsent = async () => {
    assert.equal(
      (await this.request()).status,
      404,
      'Occupied key: refuse without mutation'
    )
    this.absent = true
  }
  accept = (result) => {
    assert([200, 201].includes(result.status))
    const document = result.document
    assert.equal(document.schema_version, 5)
    assert.equal(document.building_key, this.key)
    assert.equal(result.tag, `"ub1:${document.saved_id}:${document.revision}"`)
    assert(result.noStore, 'Private response must be no-store')
    if (!this.created) {
      assert(
        this.absent && result.status === 201 && document.revision === 1,
        'No conditional create receipt'
      )
      this.created = { id: document.saved_id, createdAt: document.created_at }
    } else {
      assert.equal(document.saved_id, this.created.id)
      assert.equal(document.created_at, this.created.createdAt)
      assert.equal(document.revision, this.latest.document.revision + 1)
    }
    this.latest = result
  }
  capture = async (response) => {
    const result = {
      status: response.status(),
      tag: response.headers().etag,
      noStore: response.headers()['cache-control']?.includes('no-store'),
      document: await response.json(),
    }
    this.accept(result)
    return result
  }
  cleanup = () => {
    if (!this.cleanupPromise) this.cleanupPromise = this.cleanupOnce()
    return this.cleanupPromise
  }
  cleanupOnce = async () => {
    const errors = []
    try {
      for (const context of this.contexts) {
        try {
          await context.close()
        } catch {
          errors.push('Owned context closure failed')
        }
      }
      this.contexts.clear()
      if (this.created) {
        const current = await this.request()
        assert.equal(current.status, 200, 'Uncertain owned record read')
        assert.equal(
          current.document.saved_id,
          this.created.id,
          'Different incarnation; preserve'
        )
        assert.equal(
          current.tag,
          this.latest.tag,
          'Unexpected revision; preserve'
        )
        assert.equal(
          fingerprint(current.document),
          fingerprint(this.latest.document),
          'Unexpected state; preserve'
        )
        const removed = await this.request({
          method: 'DELETE',
          headers: { 'If-Match': current.tag },
        })
        assert.equal(removed.status, 204, 'Conditional cleanup unresolved')
        assert.equal(
          (await this.request()).status,
          404,
          'Cleanup absence unresolved'
        )
      }
      assert(!this.uncertain, 'Unknown create outcome requires reconciliation')
    } catch {
      errors.push('Owned-record cleanup unresolved; no force delete attempted')
    } finally {
      try {
        await this.browser.close()
      } catch {
        errors.push('CDP disconnect failed')
      }
    }
    return errors
  }
}
