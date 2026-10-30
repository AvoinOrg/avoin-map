// Real local sandbox acceptance. Private inputs, cookies and responses stay in memory.
import assert from 'node:assert/strict'
import { readFile, mkdir, writeFile, stat } from 'node:fs/promises'
import { parseArgs } from 'node:util'
import { pathToFileURL } from 'node:url'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { parse as parseEnv } from 'dotenv'
import { chromium, expect } from '@playwright/test'

const { values } = parseArgs({
  options: {
    'runtime-dir': { type: 'string' },
    'output-dir': { type: 'string' },
    'browser-client': { type: 'string' },
    phase: { type: 'string', default: 'all' },
    'exercise-cleanup-recovery': { type: 'boolean', default: false },
  },
})
assert(
  values['runtime-dir'] && values['output-dir'] && values['browser-client']
)
assert(['all', 'source', 'late-errors', 'expiry'].includes(values.phase))
assert(!values['exercise-cleanup-recovery'] || values.phase === 'source')
const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim()
assert.equal(
  git('branch', '--show-current'),
  'energiakartta',
  'Branch mismatch'
)
const branchRecord = await readFile(
  '.codex-orch/features/F107.3.2-live-auth-and-owner-collection-acceptance/branch-selection.md',
  'utf8'
)
const recordedBase = '95e24d757fef470103b2037576641e79f294e497'
assert(branchRecord.includes(recordedBase))
// Refuse even an empty existing directory: every invocation has its own evidence.
await mkdir(values['output-dir'], { recursive: false, mode: 0o700 })
const { connectDevChrome } = await import(
  pathToFileURL(values['browser-client'])
)
const privateJson = async (name) => {
  const path = `${values['runtime-dir']}/${name}`
  assert.equal((await stat(path)).mode & 0o077, 0)
  return JSON.parse(await readFile(path, 'utf8'))
}
const users = await privateJson('test-users.private.json')
const { keys } = await privateJson('source-acceptance-input.private.json')
const seeded = await privateJson('seeded-records.private.json')
const env = parseEnv(
  (await readFile('.env', 'utf8'))
    .split('\n')
    .filter((line) =>
      /^(ZITADEL_ISSUER|ZITADEL_PROJECT_ID|PUBLIC_MOCK_AUTH_ENABLED)=/.test(
        line
      )
    )
    .join('\n')
)
assert.equal(env.PUBLIC_MOCK_AUTH_ENABLED, '0')
const runtimeHandoff = await readFile(
  '.codex-orch/state/local-sandbox-runtime-handoff-2026-10-29.md',
  'utf8'
)
assert.equal(
  env.ZITADEL_PROJECT_ID,
  runtimeHandoff.match(/sandbox project (\d+)/)?.[1]
)
const app = 'http://localhost:6900'
const api = 'http://localhost:6903'
const collection = '/energy-data/user/buildings'
const ownerPath = `${collection}/${encodeURIComponent(keys[0])}`
const ledger = {
  branch: git('branch', '--show-current'),
  frontend_commit: git('rev-parse', 'HEAD'),
  recorded_base: recordedBase,
  runner_sha256: createHash('sha256')
    .update(await readFile(new URL(import.meta.url)))
    .digest('hex'),
  product_sha256: Object.fromEntries(
    await Promise.all(
      [
        'src/applets/energy/pages/EnergyHomePage.tsx',
        'src/applets/energy/components/SavedBuildingDetailView.tsx',
        'src/applets/energy/common/savedBuildings/SavedBuildingsProvider.tsx',
        'src/common/auth/client.tsx',
      ].map(async (path) => [
        path,
        createHash('sha256')
          .update(await readFile(path))
          .digest('hex'),
      ])
    )
  ),
  backend_source: 'a089e350f174b96e0c18daafaafad91b76dbfbe7',
  runtime_receipt: '.codex-orch/runtime/source-runtime-receipt-20261030.json',
  viewport: { width: 1440, height: 1080 },
  phase: values.phase,
  cleanup_recovery_exercise: values['exercise-cleanup-recovery'],
  app,
  api,
  topology: 'browser-direct; existing same-origin bridge for dot keys',
  observed_at: new Date().toISOString(),
  target: 'local frontend and API, real sandbox provider and source',
  cases: [],
}
let step
const record = async ({ id, action, kind = 'actual-local' }) => {
  const owner = id.includes('LATE-OWNER')
    ? 'populated-to-empty-owner'
    : id.includes('CROSS-OWNER') || id.includes('EXPIRY')
      ? 'populated-owner'
      : 'empty-owner'
  const row = { id, kind, owner, observed_at: new Date().toISOString() }
  try {
    step = undefined
    row.facts = await action()
    row.status = 'PASS'
  } catch (error) {
    // Assertion/Playwright errors can contain private URLs, DOM or operands.
    row.status = 'FAIL'
    row.error =
      'Assertion or bounded interaction failed; no private capture retained'
    row.failure_category =
      error.name === 'TimeoutError'
        ? 'timeout'
        : /closed|disconnect/i.test(error.message)
          ? 'owned-browser-or-page-closed'
          : 'assertion-or-transport'
    if (step) row.step = step
  }
  ledger.cases.push(row)
  row.completed_at = new Date().toISOString()
  await writeFile(
    `${values['output-dir']}/results.json`,
    JSON.stringify(ledger, null, 2) + '\n',
    { mode: 0o600 }
  )
  console.log(`${id}: ${row.status}`)
  assert.equal(row.status, 'PASS', `${id} failed`)
}
let browser = await connectDevChrome(chromium)
const contexts = []
const expectedClosedPages = new WeakSet()
const diagnostics = {
  page_errors: 0,
  unexpected_browser_disconnects: 0,
  unexpected_page_closures: 0,
}
let closingOwned = false
const observeBrowser = () =>
  browser.on('disconnected', () => {
    if (!closingOwned) diagnostics.unexpected_browser_disconnects++
  })
observeBrowser()
const thirdPartyRequests = []
const createPage = async () => {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 1080 },
  })
  contexts.push(context)
  const page = await context.newPage()
  page.on('close', () => {
    if (!closingOwned && !expectedClosedPages.has(page))
      diagnostics.unexpected_page_closures++
  })
  page.on('pageerror', () => diagnostics.page_errors++)
  page.on('request', (request) => {
    if (
      ![app, api, new URL(env.ZITADEL_ISSUER).origin].includes(
        new URL(request.url()).origin
      )
    )
      thirdPartyRequests.push({
        url: request.url(),
        headers: request.headers(),
        body: request.postData(),
      })
  })
  page.setDefaultTimeout(30000)
  page.setDefaultNavigationTimeout(45000)
  return { context, page }
}
const login = async ({ page, owner, navigate = true }) => {
  step = 'login-owned-document'
  if (navigate)
    await page.goto(`${app}/en/energy`, { waitUntil: 'domcontentloaded' })
  const result = page.waitForEvent('popup', { timeout: 45000 }).then(
    (popup) => ({ popup }),
    () => ({ popup: null })
  )
  await page
    .getByRole('button', {
      name: /^(Sign in to view saved buildings|Sign in)$/,
    })
    .last()
    .click()
  const { popup } = await result
  assert(popup)
  popup.on('pageerror', () => diagnostics.page_errors++)
  step = 'ordinary-provider-login'
  await popup.locator('#loginName').fill(users[owner].login)
  await popup.getByRole('button', { name: 'Next', exact: true }).click()
  await popup.locator('input[type=password]').fill(users[owner].password)
  await popup.locator('button[type=submit]').click()
  step = 'authenticated-account-control'
  await expect(
    page
      .getByRole('button', { name: 'My profile', exact: true })
      .filter({ visible: true })
      .last()
  ).toBeVisible({ timeout: 60000 })
  const info = await page.evaluate(async () =>
    (await fetch('/api/userinfo')).json()
  )
  assert.equal(info.sub, users[owner].id)
  const dismiss = page.getByRole('button', {
    name: 'Close onboarding',
    exact: true,
  })
  if (await dismiss.isVisible()) await dismiss.click()
}
const getToken = (page) =>
  page.evaluate(async () => {
    const response = await fetch('/api/auth/get-access-token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ providerId: 'zitadel' }),
    })
    const data = await response.json()
    return data.accessToken
  })
const request = ({ page, token, path, method = 'GET', headers = {}, body }) =>
  page.evaluate(
    async ({ url, token, method, headers, body }) => {
      const response = await fetch(url, {
        method,
        headers: { ...headers, Authorization: `Bearer ${token}` },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        cache: 'no-store',
        credentials: 'omit',
        redirect: 'error',
      })
      return {
        status: response.status,
        tag: response.headers.get('etag'),
        noStore:
          response.headers.get('cache-control')?.includes('no-store') === true,
        body: response.status === 204 ? null : await response.json(),
      }
    },
    { url: api + path, token, method, headers, body }
  )
const verifyExpiry = (other) =>
  record({
    id: 'REAL-CLOCK-OWN-SESSION-EXPIRY',
    action: async () => {
      // Shorten ONLY this context's browser credential lifetime. The server-side
      // expiry branch is covered separately by start-auth-contract-smoke.ts.
      // An inactive document prevents unrelated in-flight session renewal from
      // legitimately extending the credential while this lifetime is observed.
      await other.page.goto('about:blank')
      step = 'locate-own-session-credential'
      const cookies = await other.context.cookies(app)
      const cookie = cookies.find((c) => c.name === 'better-auth.session_token')
      assert(cookie)
      const expires = Math.floor(Date.now() / 1000) + 8
      await other.context.addCookies([{ ...cookie, expires }])
      step = 'verify-session-before-cookie-expiry'
      const before = await other.context.request.get(
        `${app}/api/auth/get-session`
      )
      assert.equal(before.status(), 200)
      const beforeBody = await before.json()
      assert(beforeBody.session && beforeBody.user)
      step = 'wait-for-real-clock-cookie-expiry'
      await new Promise((resolve) =>
        setTimeout(resolve, Math.max(0, expires * 1000 - Date.now() + 200))
      )
      step = 'verify-terminal-session-after-cookie-expiry'
      const after = await other.context.request.get(
        `${app}/api/auth/get-session`
      )
      assert.equal(await after.json(), null)
      const info = await other.context.request.get(`${app}/api/userinfo`)
      assert.equal(info.status(), 401)
      step = 'verify-private-ui-removed-after-expiry'
      await other.page.goto(`${app}/en/energy/saved-buildings`, {
        waitUntil: 'domcontentloaded',
      })
      step = 'wait-for-private-list-removal'
      await expect(
        other.page.getByTestId('energy-saved-buildings-page')
      ).toBeVisible({ timeout: 60000 })
      await expect(
        other.page.getByRole('list', { name: 'Saved buildings', exact: true })
      ).toHaveCount(0)
      step = 'wait-for-anonymous-login-control'
      await expect(
        other.page
          .getByRole('button', {
            name: /^(Sign in to view saved buildings|Sign in)$/,
          })
          .last()
      ).toBeVisible({ timeout: 60000 })
      return {
        realClock: true,
        sameRealProviderIdentityBeforeExpiry: true,
        expiredSessionNull: true,
        userinfo401: true,
        privateListRemoved: true,
        sharedPolicyUnchanged: true,
      }
    },
    kind: 'controlled-own-browser-credential-lifetime; real provider, server and clock',
  })

let created = false
let tag
let writerPage
let writerToken
let sourceDocument
let createdDocument
try {
  if (values.phase === 'expiry') {
    const other = await createPage()
    await login({ page: other.page, owner: 'populated' })
    await verifyExpiry(other)
  }
  if (['all', 'source'].includes(values.phase)) {
    const writer = await createPage()
    writerPage = writer.page
    await record({
      id: 'REAL-EMPTY-OWNER-LOGIN',
      action: async () => {
        await login({ page: writer.page, owner: 'empty' })
        writerToken = await getToken(writer.page)
        assert(writerToken)
        return { ordinarySandboxSubjectVerified: true }
      },
    })
    await record({
      id: 'SOURCE-POSITIVE-CONDITIONAL-CREATE',
      action: async () => {
        const source = await request({
          page: writer.page,
          token: writerToken,
          path: `/energy-data/buildings/${encodeURIComponent(keys[0])}`,
        })
        assert.equal(source.status, 200)
        assert.equal(source.body.building_key, keys[0])
        sourceDocument = source.body
        const before = await request({
          page: writer.page,
          token: writerToken,
          path: ownerPath,
        })
        assert.equal(before.status, 404) // Never overwrite an existing owner record.
        const saved = await request({
          page: writer.page,
          token: writerToken,
          path: ownerPath,
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            'If-None-Match': '*',
          },
          body: {
            schema_version: 1,
            display_name: 'Sandbox source acceptance (temporary)',
            overrides: { floor_area: 0, total_area: null },
            scenario_inputs: {},
          },
        })
        if (saved.status === 201) {
          created = true
          tag = saved.tag
          createdDocument = saved.body
        }
        assert.equal(saved.status, 201)
        assert.equal(saved.body.base_status, 'available')
        assert.equal(saved.body.overrides.floor_area, 0)
        assert.equal(saved.body.overrides.total_area, null)
        assert.equal(typeof saved.body.saved_id, 'string')
        assert.match(tag, /^"[^"\r\n]+"$/)
        assert(saved.noStore)
        return {
          source200: true,
          created201: true,
          currentSourceAvailable: true,
          strongTag: true,
          noStore: true,
        }
      },
    })
    await record({
      id: 'SOURCE-ZERO-NULL-PROVENANCE-UI',
      action: async () => {
        const document = createdDocument
        step = 'zero-null-api'
        assert.equal(document.effective.details.floor_area, 0)
        assert.equal(document.effective.details.total_area, null)
        for (const field of ['floor_area', 'total_area']) {
          step = `base-and-provenance-${field}`
          assert.equal(
            document.field_provenance[`details.${field}`].origin,
            'user'
          )
          assert.equal(
            document.field_provenance[`details.${field}`].is_override,
            true
          )
          assert.equal(
            document.base.details[field],
            sourceDocument.details[field]
          )
        }
        for (const field of ['certificate', 'published_certificate', 'model'])
          assert.deepEqual(document.effective[field], sourceDocument[field])
        step = 'zero-null-ui-navigation'
        await writer.page.goto(
          `${app}/en/energy/saved-building?${new URLSearchParams({ building_key: keys[0] })}`,
          { waitUntil: 'domcontentloaded' }
        )
        const detail = writer.page.getByTestId('saved-building-detail')
        await expect(detail).toBeVisible({ timeout: 60000 })
        const field = (name) =>
          detail
            .locator('dl > div')
            .filter({
              has: writer.page
                .locator('dt')
                .filter({ hasText: new RegExp(`^${name}$`) }),
            })
            .first()
        const floor = field('Floor area')
        step = 'zero-ui'
        await expect(floor.locator('dd')).toContainText('0 m²')
        await expect(floor.locator('dd')).toContainText('Personal input')
        const total = field('Total area')
        step = 'null-ui'
        await expect(total.locator('dd')).toContainText('Personal unknown')
        await expect(total.locator('dd')).toContainText('Personal input')
        await floor.locator('summary').click()
        step = 'original-ui'
        // Compare the actual original value; never publish that source operand.
        if (document.base.details.floor_area != null)
          await expect(floor.locator('details')).toContainText(
            String(document.base.details.floor_area)
          )
        return {
          effectiveZeroRendered: true,
          explicitNullRendered: true,
          personalProvenance: true,
          baseValuesRetained: true,
          officialAndModelEqualCanonical: true,
          certificateAvailable: document.effective.certificate !== null,
          publishedCertificateAvailable:
            document.effective.published_certificate !== null,
          modelAvailable: document.effective.model !== null,
        }
      },
    })
    let savedIdentity
    let savedRevision
    await record({
      id: 'SOURCE-SAVE-UPDATE-STALE-TAG',
      action: async () => {
        const original = tag
        const updated = await request({
          page: writer.page,
          token: writerToken,
          path: ownerPath,
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            'If-Match': tag,
          },
          body: { schema_version: 1, set: { overrides: { floor_area: 42 } } },
        })
        if (updated.status === 200) tag = updated.tag
        assert.equal(updated.status, 200)
        assert.equal(updated.body.base_status, 'available')
        assert.equal(updated.body.saved_id, createdDocument.saved_id)
        assert.equal(updated.body.revision, createdDocument.revision + 1)
        assert.notEqual(tag, original)
        assert.equal(updated.body.effective.details.floor_area, 42)
        savedIdentity = updated.body.saved_id
        savedRevision = updated.body.revision
        const stale = await request({
          page: writer.page,
          token: writerToken,
          path: ownerPath,
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            'If-Match': original,
          },
          body: { schema_version: 1, set: { overrides: { floor_area: 99 } } },
        })
        assert.equal(stale.status, 412)
        assert(stale.noStore)
        return {
          conditionalUpdate200: true,
          currentSourceAvailable: true,
          staleUpdate412: true,
          noStore: true,
        }
      },
    })
    await record({
      id: 'SOURCE-BACKED-DETAIL-UI',
      action: async () => {
        step = 'navigate-to-source-backed-detail'
        await writer.page.goto(
          `${app}/en/energy/saved-building?${new URLSearchParams({ building_key: keys[0] })}`,
          { waitUntil: 'domcontentloaded' }
        )
        step = 'wait-for-source-backed-detail'
        await expect(
          writer.page.getByTestId('saved-building-detail')
        ).toBeVisible({ timeout: 60000 })
        step = 'wait-for-saved-heading'
        await expect(
          writer.page.getByRole('heading', {
            name: 'Sandbox source acceptance (temporary)',
            exact: true,
          })
        ).toBeVisible()
        step = 'verify-source-availability-message'
        await expect(
          writer.page.getByText('Current source temporarily unavailable.', {
            exact: false,
          })
        ).toHaveCount(0)
        return {
          actualSavedDetailVisible: true,
          sourceUnavailableMessageAbsent: true,
        }
      },
    })
    await record({
      id: 'SOURCE-PRIVATE-STORAGE-SSR',
      action: async () => {
        const operands = [keys[0], createdDocument.saved_id, tag, writerToken]
        const storage = await writer.page.evaluate(() =>
          [
            ...Object.values(localStorage),
            ...Object.values(sessionStorage),
          ].join('\n')
        )
        assert(operands.every((operand) => !storage.includes(operand)))
        const response = await writer.context.request.get(app + '/en/energy')
        const html = await response.text()
        assert(operands.every((operand) => !html.includes(operand)))
        assert(
          operands.every(
            (operand) => !JSON.stringify(thirdPartyRequests).includes(operand)
          )
        )
        return {
          noPrivateWebStorage: true,
          noPrivateSSR: true,
          noThirdPartyDisclosure: true,
        }
      },
    })
    // Retain this owned origin/cookies for conditional cleanup without keeping
    // several full MapLibre documents alive during serial owner logins.
    await writer.page.goto(app + '/api/auth/get-session')
    const reader = await createPage()
    await record({
      id: 'FRESH-SESSION-SOURCE-READBACK',
      action: async () => {
        await login({ page: reader.page, owner: 'empty' })
        const token = await getToken(reader.page)
        const reopened = await request({
          page: reader.page,
          token: token,
          path: ownerPath,
        })
        assert.equal(reopened.status, 200)
        assert.equal(reopened.body.saved_id, savedIdentity)
        assert.equal(reopened.body.revision, savedRevision)
        assert.equal(reopened.tag, tag)
        assert.equal(reopened.body.base_status, 'available')
        assert.equal(reopened.body.overrides.floor_area, 42)
        assert.equal(reopened.body.overrides.total_area, null)
        return {
          sameIdentityRevisionTag: true,
          currentSourceAvailable: true,
          personal42AndExplicitNull: true,
        }
      },
    })
    await reader.page.goto(app + '/api/auth/get-session')
    const other = await createPage()
    await record({
      id: 'SOURCE-RECORD-CROSS-OWNER-PRIVACY',
      action: async () => {
        step = 'cross-owner-login'
        await login({ page: other.page, owner: 'populated' })
        step = 'cross-owner-token-and-read'
        const denied = await request({
          page: other.page,
          token: await getToken(other.page),
          path: ownerPath,
        })
        step = `cross-owner-read-http-${denied.status}`
        assert.equal(denied.status, 404)
        assert(denied.noStore)
        return { otherOwner404: true, noStore: true }
      },
    })
    if (values['exercise-cleanup-recovery']) {
      await other.page.goto(app + '/api/auth/get-session')
      await record({
        id: 'CONTROLLED-OWN-WRITER-PAGE-CLOSE',
        kind: 'controlled-fault; close only this invocation’s writer page',
        action: async () => {
          expectedClosedPages.add(writer.page)
          await writer.page.close()
          assert(writer.page.isClosed())
          assert(createdDocument.saved_id && tag)
          return {
            ownedWriterClosed: true,
            acceptedCleanupReceiptRetainedInMemory: true,
          }
        },
      })
    }
    if (values.phase === 'all') await verifyExpiry(other)
  }
  if (['all', 'late-errors'].includes(values.phase))
    await record({
      id: 'LATE-OWNER-A-ERROR-AFTER-OWNER-B-LOGIN',
      action: async () => {
        const { context, page } = await createPage()
        step = 'login-outgoing-owner'
        await login({ page, owner: 'populated' })
        step = 'navigate-outgoing-owner-collection'
        await page.goto(`${app}/en/energy/saved-buildings`, {
          waitUntil: 'domcontentloaded',
        })
        const list = page
          .getByRole('list', {
            name: 'Saved buildings',
            exact: true,
          })
          .last()
        step = 'wait-for-outgoing-owner-collection'
        await expect(list.locator(':scope > li').first()).toBeVisible({
          timeout: 45000,
        })
        let release
        let ready
        let delivered
        const gate = new Promise((resolve) => {
          release = resolve
        })
        const held = new Promise((resolve) => {
          ready = resolve
        })
        const delivery = new Promise((resolve) => {
          delivered = resolve
        })
        let armed = true
        let rejected = false
        const documentMarker = await page.evaluate(() => {
          window.__sourceAcceptanceDocument = crypto.randomUUID()
          return window.__sourceAcceptanceDocument
        })
        let timedOut = false
        const deadline = setTimeout(() => {
          timedOut = true
          ready(0)
          release()
        }, 90000)
        const match = (url) => url.origin === api && url.pathname === collection
        const handler = async (route) => {
          if (!armed || route.request().method() === 'OPTIONS')
            return route.continue()
          armed = false
          try {
            const upstream = await route.fetch({ timeout: 45000 })
            ready(upstream.status())
            await gate
            await route.fulfill({
              status: 503,
              headers: {
                'content-type': 'application/json',
                'cache-control': 'no-store',
                'access-control-allow-origin': app,
              },
              body: JSON.stringify({
                detail: {
                  code: 'personal_state_unavailable',
                  message: 'Controlled test-owned delayed failure',
                },
              }),
            })
          } catch {
            rejected = true
            ready(0)
          } finally {
            delivered()
          }
        }
        await context.route(match, handler)
        try {
          step = 'hold-outgoing-owner-collection'
          await page
            .getByRole('button', {
              name: 'Reload list from the beginning',
              exact: true,
            })
            .click()
          assert.equal(await held, 200)
          step = 'sign-out-outgoing-owner'
          await page
            .getByRole('button', { name: 'My profile', exact: true })
            .filter({ visible: true })
            .last()
            .click()
          await page
            .getByRole('menuitem', { name: 'Sign out', exact: true })
            .click()
          // Only this fresh test context's provider cookies are cleared.
          await context.clearCookies({ domain: /(^|\.)auth\.avoin\.org$/ })
          step = 'sign-in-next-owner-without-document-navigation'
          await login({ page, owner: 'empty', navigate: false })
          release()
          await delivery
          assert.equal(timedOut, false)
          step = 'verify-new-owner-after-late-error'
          const info = await page.evaluate(async () =>
            (await fetch('/api/userinfo')).json()
          )
          assert.equal(info.sub, users.empty.id)
          assert.equal(
            await page.evaluate(() => window.__sourceAcceptanceDocument),
            documentMarker
          )
          if (created) await expect(list.locator(':scope > li')).toHaveCount(1)
          else
            await expect(
              page.getByText('No saved buildings', { exact: true }).first()
            ).toBeVisible()
          const text = await page.locator('body').innerText()
          assert(seeded.keys.every((key) => !text.includes(key)))
          return {
            heldActualOutgoing200: true,
            newOwnerPreserved: true,
            noOutgoingPrivateRows: true,
            newOwnerCollectionPreserved: true,
            sameDocument: true,
            delivery: rejected
              ? 'browser rejected cancelled outgoing request'
              : 'controlled late 503 delivered',
          }
        } finally {
          clearTimeout(deadline)
          release()
          if (!armed) await delivery
          await context.unroute(match, handler)
        }
      },
      kind: 'controlled delayed HTTP failure after actual owner transition',
    })
} finally {
  if (created) {
    await record({
      id: 'CONTROLLED-SOURCE-RECORD-CLEANUP',
      action: async () => {
        // Keep the accepted identity/tag in this process even if Chrome loses
        // the writer page. A fresh owned real session can clean up that SAME
        // receipt; no label-based or unconditional deletion is allowed.
        const needsRecovery = !browser.isConnected() || writerPage.isClosed()
        if (!browser.isConnected()) {
          step = 'cleanup-reconnect-development-browser'
          browser = await connectDevChrome(chromium)
          observeBrowser()
        }
        if (needsRecovery) {
          const recovery = await createPage()
          await login({ page: recovery.page, owner: 'empty' })
          writerPage = recovery.page
          writerToken = await getToken(recovery.page)
        }
        step = 'cleanup-read-exact-owned-receipt'
        const latest = await request({
          page: writerPage,
          token: writerToken,
          path: ownerPath,
        })
        step = `cleanup-read-http-${latest.status}`
        assert.equal(latest.status, 200)
        assert.equal(typeof createdDocument.saved_id, 'string')
        assert.equal(latest.body.saved_id, createdDocument.saved_id)
        assert.equal(latest.tag, tag)
        step = 'cleanup-conditional-delete'
        const response = await request({
          page: writerPage,
          token: writerToken,
          path: ownerPath,
          method: 'DELETE',
          headers: { 'If-Match': tag },
        })
        step = `cleanup-delete-http-${response.status}`
        assert.equal(response.status, 204)
        const absent = await request({
          page: writerPage,
          token: writerToken,
          path: ownerPath,
        })
        assert.equal(absent.status, 404)
        created = false
        return {
          deleted204: true,
          subsequent404: true,
          freshSessionRecoveryNeeded: needsRecovery ? 'yes' : 'no',
        }
      },
      kind: 'actual-local; conditional cleanup of this invocation’s test-owned row',
    }).catch(() => {
      process.exitCode = 1
    })
  }
  closingOwned = true
  await Promise.allSettled(contexts.map((context) => context.close()))
  await browser.close() // Disconnect this client; preserve the dedicated service.
  ledger.diagnostics = diagnostics
  await writeFile(
    `${values['output-dir']}/results.json`,
    JSON.stringify(ledger, null, 2) + '\n',
    { mode: 0o600 }
  )
  if (diagnostics.page_errors > 0) process.exitCode = 1
}
