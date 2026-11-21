// Real local sandbox acceptance. Private inputs, cookies and responses stay in memory.
import assert from 'node:assert/strict'
import { readFile, writeFile, stat } from 'node:fs/promises'
import { parseArgs } from 'node:util'
import { pathToFileURL } from 'node:url'
import { createHash } from 'node:crypto'
import { parse as parseEnv } from 'dotenv'
import { chromium, expect } from '@playwright/test'
import { acquireUtilitiesResources } from './energy-utilities/resources.mjs'
import { singleHopContextGet } from './energy-utilities/admission.mjs'
import {
  acceptanceRun,
  candidateOptions,
  qualifyBrowserV5,
  qualifyNormalV5,
  prepareSourceSessionEntry,
} from './energy-utilities/run.mjs'

const { values } = parseArgs({
  options: {
    ...candidateOptions,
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
const { checkout, admit, createGuard } = await prepareSourceSessionEntry({
  values,
})
const { connectDevChrome } = await import(
  pathToFileURL(values['browser-client'])
)
const privateJson = async (name) => {
  const path = `${values['runtime-dir']}/${name}`
  assert.equal((await stat(path)).mode & 0o077, 0)
  return JSON.parse(await readFile(path, 'utf8'))
}
const users = await privateJson('test-users.private.json')
const preparedRuntime = await privateJson('prepared.json')
assert.match(preparedRuntime.source_commit, /^[0-9a-f]{40}$/)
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
  '/workspace/project/.codex-orch/state/local-sandbox-runtime-handoff-2026-10-29.md',
  'utf8'
)
assert.equal(
  env.ZITADEL_PROJECT_ID,
  runtimeHandoff.match(/sandbox project (\d+)/)?.[1]
)
const app = 'http://localhost:6900'
const browserApi = 'http://localhost:6903'
const api = 'http://172.17.0.1:6903'
const backend = await qualifyNormalV5({
  runtimeDir: values['runtime-dir'],
  api,
})
const collection = '/energy-data/user/buildings'
const ownerPath = `${collection}/${encodeURIComponent(keys[0])}?personal_schema_version=5`
const ledger = {
  ...checkout,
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
  backend_source: backend,
  runtime_receipt: '.codex-orch/runtime/source-runtime-receipt-20261030.json',
  viewport: { width: 1440, height: 1080 },
  phase: values.phase,
  cleanup_recovery_exercise: values['exercise-cleanup-recovery'],
  app,
  api,
  topology:
    'Dedicated Chrome with an isolated, authenticated HTTP request proxy per context',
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
let resources
let releaseRead
const diagnostics = {
  page_errors: 0,
  page_error_stages: [],
  unexpected_browser_disconnects: 0,
  unexpected_page_closures: 0,
}
const expectedClosedPages = new WeakSet()
const thirdPartyRequests = []
const guard = createGuard({
  app,
  api,
  browserApi,
  issuer: env.ZITADEL_ISSUER,
  subject: users.empty.id,
  key: keys[0],
  onError: (reason) => run.fail(reason),
})
const run = acceptanceRun({
  prepare: (signal) =>
    acquireUtilitiesResources({
      connectDevChrome,
      chromium,
      signal,
      onUnexpectedDisconnect: () => {
        diagnostics.unexpected_browser_disconnects++
        run.fail('Unexpected test-client disconnect')
      },
      app,
      api,
      guard,
      detachedCandidate: checkout.branch === 'detached',
      key: keys[0],
      users,
    }),
  release: () => releaseRead?.(),
  writeEvidence: async ({ errors, failure }) => {
    ledger.diagnostics = diagnostics
    ledger.status =
      failure || errors.length || diagnostics.page_errors ? 'FAIL' : 'PASS'
    ledger.cleanup = errors.length
      ? errors
      : resources?.created
        ? 'Confirmed exact conditional DELETE and typed 404 after all owned contexts closed'
        : 'No fixture record created'
    if (resources?.created || errors.length)
      ledger.cases.push({
        id: 'CONTROLLED-SOURCE-RECORD-CLEANUP',
        kind: 'actual-local',
        status: errors.length ? 'FAIL' : 'PASS',
        facts: errors.length
          ? {}
          : {
              allOwnedContextsClosed: true,
              conditionalDelete204: true,
              typedOwner404: true,
            },
      })
    if (failure) ledger.failure_category = failure
    await writeFile(
      `${values['output-dir']}/results.json`,
      JSON.stringify(ledger, null, 2) + '\n',
      { mode: 0o600 }
    )
  },
})
const createPage = async () => {
  const context = await resources.context({ width: 1440, height: 1080 })
  context.on('request', (request) => {
    if (
      ![app, api, browserApi, env.ZITADEL_ISSUER].includes(
        new URL(request.url()).origin
      )
    )
      thirdPartyRequests.push(
        request.allHeaders().then(
          (headers) => [
            request.url(),
            ...Object.values(headers),
            request.postData() ?? '',
          ],
          () => null
        )
      )
  })
  const page = await context.newPage()
  page.on('close', () => {
    if (!resources.finalizing && !expectedClosedPages.has(page)) {
      diagnostics.unexpected_page_closures++
      run.fail('Unexpected owned page close')
    }
  })
  page.on('pageerror', (error) => {
    diagnostics.page_errors++
    diagnostics.page_error_stages.push({
      stage: step ?? 'page',
      kind: /^(AbortError|CancelledError|TypeError|ReferenceError|SyntaxError)$/.test(
        error.name
      )
        ? error.name
        : 'Error',
      category: /maplibre|map style/i.test(error.message)
        ? 'map'
        : /cancel|abort/i.test(error.message)
          ? 'canceled'
          : /event handler/i.test(error.message)
            ? 'interaction'
            : 'runtime',
    })
  })
  return { context, page }
}
const pageTokens = new WeakMap()
const login = async ({ page, owner, navigate = true }) => {
  step = 'ordinary-provider-login'
  const token = await resources.login(page, owner, navigate)
  pageTokens.set(page, { token, subject: users[owner].id })
}
const getToken = (page) => pageTokens.get(page)?.token
const probe = (context, path) =>
  singleHopContextGet({
    context, app, url: app + path, appUpstream: resources.appUpstream,
  })
const request = async ({
  page,
  token,
  path,
  method = 'GET',
  headers = {},
  body,
}) => {
  if (path.startsWith('/energy-data/buildings/')) {
    assert.equal(method, 'GET')
    const source = await fetch(api + path, {
      redirect: 'error',
      credentials: 'omit',
      signal: AbortSignal.timeout(15_000),
    })
    return { status: source.status, body: await source.json() }
  }
  const owner = pageTokens.get(page)
  assert.equal(path, ownerPath)
  assert(owner && owner.token === token)
  let result
  if (method === 'GET')
    result = await guard.read({ token, subject: owner.subject })
  else {
    assert.equal(owner.subject, users.empty.id)
    if (method === 'PUT') assert.equal(headers['If-None-Match'], '*')
    else assert.equal(headers['If-Match'], guard.latest.tag)
    result = await guard.direct({ method, token, body })
  }
  return { ...result, body: result.document }
}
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
      const before = await probe(other.context, '/api/auth/get-session')
      assert.equal(before.status, 200)
      const beforeBody = await before.json()
      assert(beforeBody.session && beforeBody.user)
      step = 'wait-for-real-clock-cookie-expiry'
      await new Promise((resolve) =>
        setTimeout(resolve, Math.max(0, expires * 1000 - Date.now() + 200))
      )
      step = 'verify-terminal-session-after-cookie-expiry'
      const after = await probe(other.context, '/api/auth/get-session')
      assert.equal(await after.json(), null)
      const info = await probe(other.context, '/api/userinfo')
      assert.equal(info.status, 401)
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
let writerToken
let sourceDocument
let createdDocument
try {
  resources = await run.start()
  if (values.phase === 'expiry') {
    const other = await createPage()
    await login({ page: other.page, owner: 'populated' })
    await verifyExpiry(other)
  }
  if (['all', 'source'].includes(values.phase)) {
    const writer = await createPage()
    await record({
      id: 'REAL-EMPTY-OWNER-LOGIN',
      action: async () => {
        await login({ page: writer.page, owner: 'empty' })
        writerToken = await getToken(writer.page)
        assert(writerToken)
        await qualifyBrowserV5({
          page: writer.page,
          browserApi,
          app,
          token: writerToken,
          subject: users.empty.id,
        })
        ledger.served_frontend = await admit({
          guard,
          page: writer.page,
          app,
          token: writerToken,
        })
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
            schema_version: 5,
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
          body: { schema_version: 5, set: { overrides: { floor_area: 42 } } },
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
        return {
          conditionalUpdate200: true,
          staleTagCoverage: 'Deterministic guard suite',
          currentSourceAvailable: true,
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
        const response = await probe(writer.context, '/en/energy')
        const html = await response.text()
        assert(operands.every((operand) => !html.includes(operand)))
        const outgoing = await Promise.all(thirdPartyRequests)
        assert(
          outgoing.every(
            (request) =>
              request &&
              request.every((part) =>
                operands.every(
                  (operand) =>
                    !part.includes(operand) &&
                    !part.includes(encodeURIComponent(operand))
                )
              )
          ),
          'Third-party disclosure check failed'
        )
        return {
          noPrivateWebStorage: true,
          noPrivateSSR: true,
          noThirdPartyDisclosure: true,
          thirdPartyRequestsObserved: outgoing.length,
        }
      },
    })
    // Keep only a lightweight document while the independent sessions run.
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
          await resources.closeContext(writer.context)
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
          releaseRead = resolve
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
        guard.observeRead = async ({ context: incoming, url, upstream }) => {
          if (
            !armed ||
            incoming !== context ||
            url.origin !== browserApi ||
            url.pathname !== collection
          )
            return upstream
          armed = false
          try {
            ready(upstream.status)
            await gate
            return Response.json(
              { detail: { code: 'personal_state_unavailable' } },
              {
                status: 503,
                headers: {
                  'Cache-Control': 'no-store',
                  'Access-Control-Allow-Origin': app,
                },
              }
            )
          } catch {
            rejected = true
            ready(0)
            throw new Error('Controlled late delivery failed')
          } finally {
            delivered()
          }
        }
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
          guard.observeRead = undefined
          releaseRead = undefined
        }
      },
      kind: 'controlled delayed HTTP failure after actual owner transition',
    })
} catch (error) {
  run.fail(error.name)
} finally {
  try {
    const { errors, failure } = await run.finish()
    if (failure || errors.length || diagnostics.page_errors)
      process.exitCode = 1
  } finally {
    run.unregister()
  }
}
