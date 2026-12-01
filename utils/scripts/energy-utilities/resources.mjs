import assert from 'node:assert/strict'
import { readFile, stat } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { expect } from '@playwright/test'
import { startCandidateApp } from './candidate-app.mjs'
import {
  installBasemapFixture,
  startChromeRequestGate,
} from './chrome-requests.mjs'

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

export const acquireUtilitiesResources = async ({
  connectDevChrome,
  chromium,
  onUnexpectedDisconnect,
  signal,
  detachedCandidate = false,
  startApp = startCandidateApp,
  ...options
}) => {
  signal?.throwIfAborted()
  const browser = await connectDevChrome(chromium)
  let candidateApp
  let disconnecting = false
  const disconnectBrowser = () => {
    disconnecting = true
    return browser.close()
  }
  try {
    signal?.throwIfAborted()
    if (onUnexpectedDisconnect)
      browser.on('disconnected', () => {
        if (!disconnecting) onUnexpectedDisconnect()
      })
    if (detachedCandidate) {
      candidateApp = await startApp({ signal })
      signal?.throwIfAborted()
    }
    return new UtilitiesResources({
      ...options,
      browser,
      disconnectBrowser,
      detachedCandidate,
      appUpstream: candidateApp?.origin ?? 'http://172.17.0.1:6900',
      closeApp: candidateApp?.close,
    })
  } catch (error) {
    try {
      await candidateApp?.close()
    } finally {
      await disconnectBrowser()
    }
    throw error
  }
}

export const withDeadline = async (operation, milliseconds) => {
  let timer
  try {
    return await Promise.race([
      operation,
      new Promise((_, reject) => {
        timer = setTimeout(
          () => reject(new Error('Owned resource deadline')),
          milliseconds
        )
      }),
    ])
  } finally {
    clearTimeout(timer)
  }
}

export class OwnedBrowserContexts {
  contexts = new Set()
  acquisitions = new Set()
  closures = new WeakMap()
  finalizing = false
  acquisitionFailed = false
  constructor(browser, teardownTimeout = 15_000) {
    this.browser = browser
    this.teardownTimeout = teardownTimeout
  }
  context(options) {
    assert(!this.finalizing, 'Runner is finalizing')
    const acquisition = Promise.resolve().then(async () => {
      if (this.finalizing) return null
      const context = await this.createContext({
        ...options,
        serviceWorkers: 'block',
      })
      if (!context) return null
      this.contexts.add(context)
      if (this.finalizing) await this.closeContext(context)
      return context
    })
    this.acquisitions.add(acquisition)
    return acquisition.then(
      (context) => {
        this.acquisitions.delete(acquisition)
        assert(context && !this.finalizing, 'Runner is finalizing')
        return context
      },
      (error) => {
        this.acquisitions.delete(acquisition)
        this.acquisitionFailed = true
        throw error
      }
    )
  }
  createContext = (options) => this.browser.newContext(options)
  closeContext = (context) => {
    let closure = this.closures.get(context)
    if (!closure) {
      closure = Promise.resolve().then(async () => {
        await context.close()
        this.contexts.delete(context)
      })
      this.closures.set(context, closure)
    }
    return closure
  }
  closeContexts = async () => {
    this.finalizing = true
    const results = await Promise.allSettled([
      ...[...this.acquisitions].map((pending) =>
        withDeadline(pending, this.teardownTimeout)
      ),
      ...[...this.contexts].map((context) =>
        withDeadline(this.closeContext(context), this.teardownTimeout)
      ),
    ])
    assert(
      !this.acquisitionFailed &&
        this.contexts.size === 0 &&
        results.every((result) => result.status === 'fulfilled'),
      'Owned context closure failed'
    )
  }
}

// Borrow services, own only fresh contexts and a conditionally created incarnation.
// No broad collection cleanup; unexpected or uncertain effects remain unresolved.
export class UtilitiesResources extends OwnedBrowserContexts {
  token = null
  cleanupPromise = null
  gates = new Set()
  probes = new WeakMap()
  get created() {
    return this.guard.created
  }
  get latest() {
    return this.guard.latest
  }
  constructor({
    browser,
    disconnectBrowser = () => browser.close(),
    app,
    api,
    key,
    users,
    teardownTimeout,
    guard,
    appUpstream,
    closeApp,
    detachedCandidate = false,
  }) {
    super(browser, teardownTimeout)
    assert(
      browser && app && api && key && users && guard,
      'Incomplete utilities resources'
    )
    Object.assign(this, {
      disconnectBrowser,
      app,
      api,
      key,
      users,
      guard,
      appUpstream,
      closeApp,
      detachedCandidate,
    })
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
    if (method === 'GET')
      return this.guard.read({
        token,
        path,
        subject: [...this.ownerTokens.entries()].find(
          ([, value]) => value === token
        )?.[0],
      })
    assert.equal(path, this.path)
    assert.equal(
      headers['If-Match'],
      this.guard.latest?.tag,
      'Exact direct precondition'
    )
    return this.guard.direct({ method, body, token })
  }
  context = async (viewport, options = {}) => {
    const context = await super.context({ viewport, ...options })
    context.setDefaultTimeout(30000)
    context.setDefaultNavigationTimeout(45000)
    const probe = this.probes.get(context)
    if (probe) {
      const page = await context.newPage()
      try {
        assert.equal(
          (await page.goto(probe, { timeout: 10_000 })).status(),
          200
        )
      } finally {
        await page.close()
      }
    }
    assert(!this.finalizing, 'Runner is finalizing')
    return context
  }
  createContext = async (options) => {
    const urls = [
      new URL(this.guard.issuer),
      new URL('https://geosearch.avoin.org'),
    ]
    const gate = await startChromeRequestGate({
      app: this.app,
      appUpstream: this.appUpstream,
      tunnels: new Map(
        urls.map(({ hostname }) => [hostname + ':443', hostname])
      ),
      handle: this.guard.browser,
      onError: this.guard.onError,
    })
    this.gates.add(gate)
    let context
    try {
      if (this.finalizing) {
        await gate.close()
        return null
      }
      context = await this.browser.newContext({ ...options, proxy: gate.proxy })
      gate.bind(context)
      if (this.detachedCandidate) await installBasemapFixture(context)
      this.probes.set(context, gate.probe)
      return context
    } catch (error) {
      try {
        await context?.close()
      } finally {
        await gate.close()
      }
      throw error
    }
  }
  ownerTokens = new Map()
  login = async (page, owner = 'empty', navigate = true) => {
    this.guard.setOwner(page.context(), this.users[owner].id)
    if (navigate)
      await page.goto(this.app + '/en/energy', {
        waitUntil: 'domcontentloaded',
      })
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
    await this.guard.verify(token, this.users[owner].id)
    this.ownerTokens.set(this.users[owner].id, token)
    return token
  }
  cleanup = () => {
    this.finalizing = true
    this.guard.stop()
    for (const gate of this.gates) gate.stop()
    if (!this.cleanupPromise) this.cleanupPromise = this.cleanupOnce()
    return this.cleanupPromise
  }
  cleanupOnce = async () => {
    const errors = []
    try {
      await this.closeContexts()
      await withDeadline(
        Promise.all([...this.gates].map((gate) => gate.drain())),
        this.teardownTimeout
      )
      await withDeadline(this.guard.drain(), this.teardownTimeout)
      await this.guard.cleanup()
    } catch {
      errors.push('Owned-record cleanup unresolved; no force delete attempted')
    } finally {
      const gateClosures = await Promise.allSettled(
        [...this.gates].map((gate) =>
          withDeadline(gate.close(), this.teardownTimeout)
        )
      )
      if (gateClosures.some((result) => result.status === 'rejected'))
        errors.push('Owned proxy closure failed')
      try {
        await withDeadline(this.disconnectBrowser(), this.teardownTimeout)
      } catch {
        errors.push('CDP disconnect failed')
      }
      try {
        await this.closeApp?.()
      } catch {
        errors.push('Candidate Vite closure failed')
      }
    }
    return errors
  }
}
