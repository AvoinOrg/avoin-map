// Read-only LOCAL acceptance. Credentials and private responses stay in memory.
// This is deliberately not a replacement auth client: login uses the real UI.
import { readFile, mkdir, writeFile, stat } from 'node:fs/promises'
import { execFileSync } from 'node:child_process'
import { once } from 'node:events'
import { createHash } from 'node:crypto'
import { parseArgs } from 'node:util'
import { parse as parseEnv } from 'dotenv'
import { chromium, expect, request as playwrightRequest } from '@playwright/test'
import { connectDevChrome } from '/workspace/codex-orch/browser/client.mjs'
import {
  readServingTree,
  servingTreePath,
} from '../config/startServingTree.mjs'
import { startCandidateApp } from './energy-utilities/candidate-app.mjs'
import {
  installBasemapFixture,
  startChromeRequestGate,
} from './energy-utilities/chrome-requests.mjs'

const { values } = parseArgs({
  options: {
    'users-file': { type: 'string' },
    'records-file': { type: 'string' },
    'output-dir': { type: 'string' },
    viewport: { type: 'string', default: 'desktop' },
    owner: { type: 'string', default: 'populated' },
    extended: { type: 'boolean', default: false },
    phase: { type: 'string', default: 'all' },
    'same-window': { type: 'boolean', default: false },
    'case-filter': { type: 'string' },
    'journey-case': { type: 'string', default: 'dismiss-card' },
    'candidate-commit': { type: 'string' },
    'candidate-tree': { type: 'string' },
    'app-origin': { type: 'string', default: 'http://localhost:6900' },
  },
})
if (!values['users-file'] || !values['records-file'] || !values['output-dir'])
  throw new Error(
    'Required: --users-file, --records-file, --output-dir (private paths only)'
  )
if (
  !['desktop', 'mobile'].includes(values.viewport) ||
  !['empty', 'populated'].includes(values.owner)
)
  throw new Error('Unsupported acceptance variant')
if (
  ![
    'all',
    'errors',
    'races',
    'refresh',
    'first-errors',
    'auth-state',
    'journeys',
    'signout-failure',
    'design',
    'return-intent',
    'terminal-detail',
    'fi-tip',
  ].includes(values.phase)
)
  throw new Error('Unsupported phase')
if (values.phase !== 'all') values.extended = true
if (values['case-filter'] && values.phase === 'all')
  throw new Error('Case filters require a focused phase')
if (
  ![
    'dismiss-card',
    'dismiss-account',
    'interrupt-route',
    'interrupt-reload',
    'target-loss',
    'resize',
    'collapse',
    'storage-unavailable',
  ].includes(values['journey-case'])
)
  throw new Error('Unsupported journey case')
if (
  [
    'design',
    'return-intent',
    'signout-failure',
    'terminal-detail',
    'refresh',
    'errors',
    'races',
  ].includes(values.phase) &&
  values.owner !== 'populated'
)
  throw new Error('This phase requires the populated owner')
const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim()
const branch = git('branch', '--show-current')
const frontendCommit = git('rev-parse', 'HEAD')
const frontendTree = git('rev-parse', 'HEAD^{tree}')
const candidateCommit = values['candidate-commit']
const candidateTree = values['candidate-tree']
const exactCandidate =
  candidateCommit !== undefined || candidateTree !== undefined
if (exactCandidate) {
  if (
    !/^[0-9a-f]{40}$/.test(candidateCommit ?? '') ||
    !/^[0-9a-f]{40}$/.test(candidateTree ?? '')
  )
    throw new Error('Both candidate commit and tree are required')
  if (
    branch ||
    frontendCommit !== candidateCommit ||
    frontendTree !== candidateTree
  )
    throw new Error('Candidate checkout mismatch')
  if (git('status', '--porcelain', '--untracked-files=all'))
    throw new Error('Candidate checkout is dirty')
} else if (branch !== 'energiakartta') throw new Error('Branch mismatch')
const featureBase =
  values.phase === 'fi-tip'
    ? 'bb269a3af2b1aae74ed75702a50950e782fbbeef'
    : '95e24d757fef470103b2037576641e79f294e497'
const branchRecord = await readFile(
  values.phase === 'fi-tip'
    ? '.codex-orch/features/F117.1-shared-onboarding-journey-controls/branch-selection.md'
    : '.codex-orch/features/F107.3.2-live-auth-and-owner-collection-acceptance/branch-selection.md',
  'utf8'
)
if (!branchRecord.includes(featureBase)) throw new Error('Missing recorded base')
const appUrl = new URL(values['app-origin'])
if (
  appUrl.protocol !== 'http:' ||
  appUrl.origin !== 'http://localhost:6900' ||
  appUrl.username ||
  appUrl.password ||
  appUrl.pathname !== '/' ||
  appUrl.search ||
  appUrl.hash
)
  throw new Error('App origin must match the registered OAuth callback origin')
const app = appUrl.origin
const expectedServingTree =
  exactCandidate || values.phase === 'fi-tip'
    ? await readServingTree(process.cwd())
    : null
for (const path of [values['users-file'], values['records-file']])
  if ((await stat(path)).mode & 0o077)
    throw new Error('Private input mode must be 0600')
const users = JSON.parse(await readFile(values['users-file'], 'utf8'))
const records = JSON.parse(await readFile(values['records-file'], 'utf8'))
const fiFooterLogin = JSON.parse(
  await readFile('i18n/energiakartta/fi.json', 'utf8')
).saved_buildings.footer.edit
const loginNamePattern = new RegExp(
  '^(' +
    [
      'Edit building details.',
      'Sign in',
      'Kirjaudu sisään',
      fiFooterLogin,
    ]
      .map((label) => label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
      .join('|') +
    ')$'
)
const env = parseEnv(
  (await readFile('.env', 'utf8'))
    .split('\n')
    .filter((line) =>
      /^(ZITADEL_ISSUER|ZITADEL_CLIENT_ID|ZITADEL_PROJECT_ID|PUBLIC_MOCK_AUTH_ENABLED)=/.test(
        line
      )
    )
    .join('\n')
) // Inspect only allowlisted mode/client facts; never serialize their values.
const handoff = await readFile(
  '.codex-orch/state/local-sandbox-runtime-handoff-2026-10-29.md',
  'utf8'
)
const sandboxProject = handoff.match(/sandbox project (\d+)/)?.[1]
const viewport =
  values.viewport === 'mobile'
    ? { width: 380, height: 844 }
    : { width: 1440, height: 1080 }
const api = 'http://localhost:6903'
const apiUpstream = 'http://172.17.0.1:6903'
const fetchCandidateOwnerRead = ({ url, method, headers }) => {
  const target = new URL(url)
  const upstream = new URL(apiUpstream)
  upstream.pathname = target.pathname
  upstream.search = target.search
  const forwarded = new Headers(headers)
  forwarded.delete('host')
  forwarded.delete('proxy-authorization')
  forwarded.delete('proxy-connection')
  return fetch(upstream, {
    method,
    headers: forwarded,
    redirect: 'manual',
    signal: AbortSignal.timeout(45000),
  })
}
const prefix = '/energy-data/user/buildings'
const output = values['output-dir']
await mkdir(output, { recursive: false, mode: 0o700 })
const ledger = {
  branch: branch || 'detached',
  ...(expectedServingTree
    ? {
        destination_branch: 'energiakartta',
        frontend_tree: frontendTree,
        frontend_worktree_sha256: expectedServingTree?.worktreeSha256,
      }
    : {}),
  frontend_commit: frontendCommit,
  recorded_base: featureBase,
  backend_source: 'a089e350f174b96e0c18daafaafad91b76dbfbe7',
  backend_source_basis:
    '.codex-orch/runtime/source-runtime-receipt-20261030.json; completed doctor 20261030-144214-472126',
  runner_sha256: createHash('sha256')
    .update(await readFile(new URL(import.meta.url)))
    .digest('hex'),
  product_sha256: Object.fromEntries(
    await Promise.all(
      [
        'src/applets/energy/pages/EnergyHomePage.tsx',
        'src/applets/energy/common/savedBuildings/SavedBuildingsProvider.tsx',
        'src/applets/energy/common/savedBuildings/lifecycle.ts',
        'src/common/auth/client.tsx',
      ].map(async (path) => [
        path,
        createHash('sha256')
          .update(await readFile(path))
          .digest('hex'),
      ])
    )
  ),
  app,
  api,
  topology: 'browser-direct; literal dot keys use same-origin bridge',
  owner: `${values.owner}-owner`,
  viewport,
  cases: [],
  phase: values.phase,
  extended: values.extended,
  auth_entry: values['same-window']
    ? 'controlled popup-blocked same-window fallback'
    : 'popup',
}
let step
let selectedCases = 0
const save = () =>
  writeFile(`${output}/results.json`, JSON.stringify(ledger, null, 2) + '\n', {
    mode: 0o600,
  })
const check = async ({ id, expected, action, kind = 'actual-local' }) => {
  if (
    values['case-filter'] &&
    !['AUTH-LOGIN', 'STORAGE'].includes(id) &&
    !id.includes(values['case-filter'])
  )
    return
  if (!['AUTH-LOGIN', 'STORAGE'].includes(id)) selectedCases++
  step = undefined
  const row = { id, observed_at: new Date().toISOString(), kind, expected }
  try {
    const facts = await action()
    row.facts = facts
    row.status = Object.values(facts).every((v) => v !== false)
      ? 'PASS'
      : 'FAIL'
  } catch (error) {
    row.status = 'FAIL'
    // Playwright messages include private URLs and DOM. Never serialize them.
    row.error =
      error.name === 'TimeoutError'
        ? 'bounded interaction timeout'
        : 'assertion or interaction failed'
    if (step) row.step = step
    const alerts = await page
      .getByRole('alert')
      .allTextContents()
      .catch(() => [])
    row.feedback = [
      'temporarily unavailable',
      'required permission',
      'could not be verified',
      'Could not reach',
      'does not exist',
      'rejected this building',
    ].filter((text) => alerts.some((alert) => alert.includes(text)))
  }
  ledger.cases.push(row)
  row.completed_at = new Date().toISOString()
  await save()
  console.log(`${id}: ${row.status}`)
  if (row.status === 'FAIL')
    throw new Error(`${id} failed; see sanitized ledger`)
}
const shutdown = new AbortController()
let browser
let candidateApp
let candidateGate
let context
let contextClosePromise
let page
let cdp
const preflights = []
const diagnostics = {
  page_errors: 0,
  console_errors: 0,
  private_failed_requests: 0,
  private_mutations: 0,
  console_categories: {},
  network_categories: {},
}
const closeOwnedContext = () => {
  if (!context) return undefined
  contextClosePromise ??= context.close()
  return contextClosePromise
}
const interrupt = () => {
  shutdown.abort()
  void closeOwnedContext()?.catch(() => undefined)
}
process.on('SIGINT', interrupt)
process.on('SIGTERM', interrupt)
try {
  browser = await connectDevChrome(chromium)
  shutdown.signal.throwIfAborted()
  candidateApp = exactCandidate
    ? await startCandidateApp({ signal: shutdown.signal })
    : null
  candidateGate = candidateApp
    ? await startChromeRequestGate({
        app,
        appUpstream: candidateApp.origin,
        tunnels: new Map(
          [
            new URL(env.ZITADEL_ISSUER),
            new URL('https://geosearch.avoin.org'),
          ].map(({ hostname }) => [hostname + ':443', hostname])
        ),
        handle: async (_context, request) => {
          const target = new URL(request.url)
          if (target.origin === app) return
          if (
            target.origin !== api ||
            !['GET', 'OPTIONS'].includes(request.method)
          )
            return 'block'
          return fetchCandidateOwnerRead(request)
        },
        onError: () => {
          const category = 'candidate-gate/error'
          diagnostics.network_categories[category] =
            (diagnostics.network_categories[category] ?? 0) + 1
        },
      })
    : null
  shutdown.signal.throwIfAborted()
  context = await browser.newContext({
    viewport,
    ...(candidateGate ? { proxy: candidateGate.proxy } : {}),
  })
  shutdown.signal.throwIfAborted()
  if (candidateGate) {
    candidateGate.bind(context)
    await installBasemapFixture(context)
  }
  page = await context.newPage()
  cdp = await context.newCDPSession(page)
await cdp.send('Network.enable')
const preflightIds = new Set()
cdp.on('Network.requestWillBeSent', ({ requestId, request }) => {
  if (request.method === 'OPTIONS' && request.url.startsWith(api + prefix))
    preflightIds.add(requestId)
})
cdp.on('Network.responseReceived', ({ requestId, response }) => {
  if (!preflightIds.has(requestId)) return
  const headers = Object.fromEntries(
    Object.entries(response.headers).map(([k, v]) => [
      k.toLowerCase(),
      String(v),
    ])
  )
  preflights.push({
    status: response.status,
    allowedOrigin: headers['access-control-allow-origin'] === app,
    noStore: /no-store/i.test(headers['cache-control'] ?? ''),
    allowsAuthorization: /authorization/i.test(
      headers['access-control-allow-headers'] ?? ''
    ),
    allowsGET: /get/i.test(headers['access-control-allow-methods'] ?? ''),
  })
})
page.setDefaultTimeout(25000)
page.setDefaultNavigationTimeout(30000)
const reads = [] // Private comparison operands, never serialized.
const privateRequests = [] // Dispatch order, distinct from response arrival order.
const thirdPartyRequests = [] // In-memory privacy comparison only.
let bearer
let authFacts
page.on('pageerror', () => diagnostics.page_errors++)
page.on('console', (msg) => {
  if (msg.type() !== 'error') return
  diagnostics.console_errors++
  const message = msg.text()
  const category = /Failed to load resource.*(401|403|404|422|503)/i.test(
    message
  )
    ? 'http-status-error'
    : /net::ERR_FAILED|Failed to fetch/i.test(message)
      ? 'network-failure'
      : /maplibre|tile|sprite|glyph/i.test(message)
        ? 'map-resource'
        : 'unclassified'
  diagnostics.console_categories[category] =
    (diagnostics.console_categories[category] ?? 0) + 1
})
page.on('requestfailed', (req) => {
  if (req.url().startsWith(api + prefix)) diagnostics.private_failed_requests++
  const surface = req.url().startsWith(api + prefix)
    ? 'private-read'
    : req.url().startsWith(app + '/api/auth/')
      ? 'core-auth'
      : req.url().startsWith(app)
        ? 'same-origin'
        : 'external-public-resource'
  const reason = /ABORTED|CANCELLED|CANCELED/i.test(
    req.failure()?.errorText ?? ''
  )
    ? 'cancelled'
    : 'failed'
  const category = `${surface}/${req.resourceType()}/${reason}`
  diagnostics.network_categories[category] =
    (diagnostics.network_categories[category] ?? 0) + 1
})
page.on('request', (req) => {
  const origin = new URL(req.url()).origin
  if (![app, api, new URL(env.ZITADEL_ISSUER).origin].includes(origin))
    thirdPartyRequests.push({
      url: req.url(),
      headers: req.headers(),
      body: req.postData(),
    })
  if (!req.url().startsWith(api + prefix)) return
  if (req.method() === 'GET') privateRequests.push(req.headers().authorization)
  if (!['GET', 'OPTIONS'].includes(req.method()))
    diagnostics.private_mutations++
  if (req.headers().authorization) bearer = req.headers().authorization
})
const observeAuthorization = (value) => {
  try {
    const url = new URL(value)
    authFacts = {
      configuredIssuer: url.origin === new URL(env.ZITADEL_ISSUER).origin,
      configuredClient:
        url.searchParams.get('client_id') === env.ZITADEL_CLIENT_ID,
      sandboxAudience:
        !!sandboxProject &&
        env.ZITADEL_PROJECT_ID === sandboxProject &&
        (url.searchParams.get('scope') ?? '')
          .split(' ')
          .includes(`urn:zitadel:iam:org:project:id:${sandboxProject}:aud`),
      pkceS256: url.searchParams.get('code_challenge_method') === 'S256',
      exactCallback:
        url.searchParams.get('redirect_uri') ===
        app + '/api/auth/callback/zitadel',
      mockAuthOff: env.PUBLIC_MOCK_AUTH_ENABLED === '0',
    }
  } catch {
    /* Never log authorization URLs. */
  }
}
await context.exposeBinding('__energyObserveAuthorization', (_source, value) =>
  observeAuthorization(value)
)
page.on('response', async (response) => {
  const request = response.request()
  if (
    response.url() === app + '/api/auth/sign-in/oauth2' &&
    response.status() === 200
  ) {
    try {
      const data = await response.json()
      observeAuthorization(data.url ?? data.data?.url)
    } catch {
      /* Missing proof is a failed assertion, not a secret-bearing log. */
    }
    return
  }
  if (!response.url().startsWith(api + prefix) || request.method() !== 'GET')
    return
  try {
    reads.push({
      url: response.url(),
      status: response.status(),
      headers: await response.allHeaders(),
      requestHeaders: await request.allHeaders(),
      body: await response.json(),
    })
  } catch {
    /* An aborted outgoing response is expected in race checks. */
  }
})
// Observe fetch options without copying tokens, URLs, cursors or payloads.
await context.addInitScript(() => {
  const original = window.fetch
  window.__energyProbeFetch = original.bind(window)
  window.__energyReadOptions = []
  window.__energyPendingAuthReads = 0
  window.fetch = function (input, options) {
    const requestUrl =
      typeof input === 'string'
        ? input
        : input instanceof URL
          ? input.href
          : input.url
    const tracked =
      requestUrl.startsWith(
        'http://localhost:6903/energy-data/user/buildings'
      ) ||
      /^\/api\/auth\/(get-session|get-access-token|refresh-token)$/.test(
        new URL(requestUrl, location.origin).pathname
      )
    if (tracked) window.__energyPendingAuthReads++
    if (
      requestUrl.startsWith('http://localhost:6903/energy-data/user/buildings')
    )
      window.__energyReadOptions.push({
        cache: options?.cache,
        credentials: options?.credentials,
        redirect: options?.redirect,
        referrerPolicy: options?.referrerPolicy,
      })
    return original
      .call(this, input, options)
      .then(async (response) => {
        if (
          new URL(requestUrl, location.origin).pathname ===
            '/api/auth/sign-in/oauth2' &&
          response.ok
        ) {
          try {
            const data = await response.clone().json()
            await window.__energyObserveAuthorization(
              data.url ?? data.data?.url
            )
          } catch {
            /* Missing proof remains a failing assertion. */
          }
        }
        return response
      })
      .finally(() => {
        if (tracked) window.__energyPendingAuthReads--
      })
  }
})
if (values['same-window'])
  await context.addInitScript(() => {
    window.open = () => null
  })
if (values['journey-case'] === 'storage-unavailable')
  await context.addInitScript(() => {
    for (const name of ['getItem', 'setItem']) {
      const original = Storage.prototype[name]
      Storage.prototype[name] = function (key, ...args) {
        if (key.startsWith('energy-saved-buildings-v1:'))
          throw new Error('Controlled UI-marker storage denial')
        return original.call(this, key, ...args)
      }
    }
  })
const go = (path) => page.goto(app + path, { waitUntil: 'domcontentloaded' })
const login = async (owner) => {
  step = 'open-login'
  const popupEvent = values['same-window']
    ? null
    : context.waitForEvent('page', { timeout: 30000 }).catch(() => null)
  const loginButton = page
    .getByRole('button', {
      name: loginNamePattern,
    })
    .last()
  await loginButton.focus()
  await loginButton.press('Enter')
  const popup = popupEvent ? await popupEvent : page
  if (!popup) throw new Error('Login popup did not open')
  if (popup !== page) popup.on('pageerror', () => diagnostics.page_errors++)
  popup.setDefaultTimeout(25000)
  // After core sign-out, the provider may still offer its own account chooser.
  await popup.waitForLoadState('domcontentloaded')
  const name = popup.locator('#loginName')
  const another = popup.getByText(
    /Use another account|Other account|Add another account|Other user|Use another user/i
  )
  step = 'provider-login-or-chooser'
  await Promise.race([
    name.waitFor(),
    another.first().waitFor(),
    popup.waitForEvent('close'),
  ])
  if (!popup.isClosed()) {
    if (!(await name.isVisible())) await another.first().click()
    await name.fill(users[owner].login)
    await popup.getByRole('button', { name: 'Next', exact: true }).click()
    await popup.locator('input[type=password]').fill(users[owner].password)
    await popup.locator('button[type=submit]').click()
  }
  step = 'authenticated-account-control'
  await expect(
    page
      .getByRole('button', { name: /^(My profile|Profiili)$/ })
      .filter({ visible: true })
      .last()
  ).toBeVisible({ timeout: 45000 })
  step = undefined
}
const dismissTip = async () => {
  const close = page.getByRole('button', {
    name: 'Close onboarding',
    exact: true,
  })
  if (await close.isVisible()) await close.click()
}
const list = () =>
  page.getByRole('list', { name: 'Saved buildings', exact: true })
const count = (n) =>
  expect(list().locator(':scope > li')).toHaveCount(n, { timeout: 45000 })
const probe = (path, extraHeaders = {}) =>
  page.evaluate(
    async ({ url, authorization, extraHeaders }) => {
      const r = await window.__energyProbeFetch(url, {
        headers: {
          ...extraHeaders,
          ...(authorization ? { Authorization: authorization } : {}),
        },
        credentials: 'omit',
        cache: 'no-store',
        redirect: 'error',
      })
      let body
      try {
        body = await r.json()
      } catch {
        /* bodyless error */
      }
      return {
        status: r.status,
        noStore: r.headers.get('cache-control')?.includes('no-store') === true,
        tag: r.headers.get('etag'),
        body,
      }
    },
    {
      url: path.startsWith('/api/') ? app + path : api + path,
      authorization: bearer,
      extraHeaders,
    }
  )
const capture = async (name) => {
  await dismissTip()
  await page.screenshot({
    path: `${output}/${name}.png`,
    mask: [page.getByRole('button', { name: /^(My profile|Profiili)$/ })],
  })
}
const signOut = async (menuItemName = 'Sign out') => {
  await dismissTip()
  await page
    .getByRole('button', { name: /^(My profile|Profiili)$/ })
    .filter({ visible: true })
    .last()
    .click()
  const response = page.waitForResponse((r) =>
    r.url().endsWith('/api/auth/sign-out')
  )
  await page
    .getByRole('menuitem', { name: menuItemName, exact: true })
    .click()
  const r = await response
  await expect(page.getByTestId('saved-building-detail')).toHaveCount(0)
  return r.status()
}

  await go(values.phase === 'fi-tip' ? '/fi/energy' : '/en/energy')
  if (expectedServingTree) {
    const servedFrontend = await page.evaluate(async (path) => {
      const response = await fetch(path, {
        cache: 'no-store',
        credentials: 'omit',
      })
      if (!response.ok) throw new Error('Serving checkout identity unavailable')
      return response.json()
    }, servingTreePath)
    expect(servedFrontend).toEqual(expectedServingTree)
    ledger.served_frontend = servedFrontend
  }
  if (values.phase === 'all' && !values['same-window'])
    await check({
      id: 'AUTH-CANCEL',
      expected:
        'Keyboard opens real provider; duplicate activation disabled; close permits retry',
      action: async () => {
        const popupEvent = context.waitForEvent('page')
        const button = page.getByRole('button', {
          name: 'Edit building details.',
          exact: true,
        })
        await button.focus()
        await button.press('Enter')
        const popup = await popupEvent
        await popup.locator('#loginName').waitFor()
        const disabled = await button.isDisabled()
        await expect(button).toBeDisabled()
        const realProvider =
          new URL(popup.url()).origin === 'https://auth.avoin.org'
        await popup.close()
        await expect(button).toBeEnabled()
        await expect(
          page.getByText('The sign-in window closed. You can try again.', {
            exact: true,
          })
        ).toHaveCount(0)
        return {
          realProvider,
          disabled,
          retryEnabled: true,
          privateContentAbsent:
            (await page.getByTestId('energy-saved-buildings-card').count()) ===
            0,
        }
      },
    })
  if (values.phase === 'auth-state') {
    for (const status of [503, 0])
      await check({
        id: `CORE-SIGNIN-FAILURE-${status}`,
        kind: 'controlled-fault',
        expected: 'Core sign-in failure leaves no private UI and permits retry',
        action: async () => {
          const match = (url) =>
            url.origin === app && url.pathname === '/api/auth/sign-in/oauth2'
          let faultApplied = false
          const handler = async (route) => {
            if (route.request().method() !== 'POST') return route.continue()
            if (status === 0) await route.abort('failed')
            else
              await route.fulfill({
                status,
                contentType: 'application/json',
                body: '{}',
              })
            faultApplied = true
          }
          await context.route(match, handler)
          try {
            const button = page.getByRole('button', {
              name: 'Edit building details.',
              exact: true,
            })
            await button.click()
            await expect.poll(() => faultApplied).toBe(true)
            await expect(button).toBeEnabled()
            await expect(
              page.getByText('Sign-in failed. Try again.', { exact: true })
            ).toHaveCount(0)
            await expect(
              page.getByTestId('energy-saved-buildings-card')
            ).toHaveCount(0)
            return {
              faultApplied,
              noFooterFailureMessage: true,
              retryEnabled: true,
              noPrivateContent: true,
            }
          } finally {
            await context.unroute(match, handler)
          }
        },
      })
    await check({
      id: 'CALLBACK-SAFE-ERROR-RETURN',
      kind: 'controlled-fault',
      expected:
        'Controlled callback failure preserves internal key/locale and rejects unsafe intents',
      action: async () => {
        const owned = await context.newPage()
        // Observe the callback's actual close branch without losing this owned
        // page. This is a controlled window-close observation, not provider QA.
        await owned.addInitScript(() => {
          window.__callbackCloseAttempts = 0
          window.close = () => {
            window.__callbackCloseAttempts++
          }
        })
        let externalRequests = 0
        const observer = (request) => {
          if (request.url().startsWith('https://example.invalid'))
            externalRequests++
        }
        owned.on('request', observer)
        try {
          const intent =
            '/fi/energy/saved-building?' +
            new URLSearchParams({ building_key: 'safe-return-test' })
          step = 'internal-error-callback-return'
          await owned.goto(
            app +
              '/fi/adds/login/callback?' +
              new URLSearchParams({ return_to: intent, login_error: '1' })
          )
          await expect
            .poll(() => new URL(owned.url()).searchParams.get('auth_error'))
            .toBe('1')
          expect(new URL(owned.url()).pathname).toBe(
            '/fi/energy/saved-building'
          )
          expect(new URL(owned.url()).searchParams.get('building_key')).toBe(
            'safe-return-test'
          )
          for (const intent of [
            'https://example.invalid/out',
            '//example.invalid/out',
            '/\\example.invalid/out',
            '/en/energy\nunsafe',
          ]) {
            step = 'unsafe-return-close-branch'
            await owned.goto(
              app +
                '/en/adds/login/callback?' +
                new URLSearchParams({ return_to: intent, login_error: '1' })
            )
            await expect
              .poll(() => owned.evaluate(() => window.__callbackCloseAttempts))
              .toBeGreaterThan(0)
            expect(new URL(owned.url()).origin).toBe(app)
          }
          expect(externalRequests).toBe(0)
          return {
            safeLocaleKeyPreserved: true,
            authErrorFeedbackIntent: true,
            unsafeIntentsRejected: true,
            noExternalRequests: true,
          }
        } finally {
          owned.off('request', observer)
          await owned.close()
        }
      },
    })
  }
  await check({
    id: 'AUTH-LOGIN',
    expected:
      'Real ordinary-owner login returns to Energy home and exact provider subject',
    action: async () => {
      let loadingFacts = {}
      if (
        values.phase === 'auth-state' &&
        !values['case-filter']?.startsWith('CORE-SIGNIN-FAILURE')
      ) {
        // Hold the browser's real response after the candidate has authenticated it.
        await cdp.send('Fetch.enable', {
          patterns: [{
            urlPattern: app + '/api/auth/get-access-token',
            requestStage: 'Response',
          }],
        })
        let signingIn
        try {
          const paused = once(cdp, 'Fetch.requestPaused', {
            signal: AbortSignal.any([shutdown.signal, AbortSignal.timeout(60000)]),
          })
          signingIn = login(values.owner).then(() => true, () => false)
          const [response] = await paused
          expect(response.responseStatusCode).toBe(200)
          await expect(
            page.getByTestId('energy-saved-buildings-card')
          ).toHaveCount(0)
          expect(reads.length).toBe(0)
          await cdp.send('Fetch.continueRequest', { requestId: response.requestId })
        } finally {
          await cdp.send('Fetch.disable')
        }
        expect(await signingIn).toBe(true)
        loadingFacts = {
          heldActualCore200: true,
          loadingNoPrivateUI: true,
          noPrivateReadsWhileUnverified: true,
        }
      } else await login(values.owner)
      const result = await page.evaluate(async () => {
        const r = await fetch('/api/userinfo')
        return { status: r.status, body: await r.json() }
      })
      return {
        authorizationObserved: !!authFacts,
        ...authFacts,
        userinfo200: result.status === 200,
        exactSubject: result.body.sub === users[values.owner].id,
        intendedHome:
          new URL(page.url()).pathname ===
          (values.phase === 'fi-tip' ? '/fi/energy' : '/en/energy'),
        ...loadingFacts,
      }
    },
  })
  const populated = values.owner === 'populated'
  if (values.phase === 'fi-tip')
    await check({
      id: 'FINNISH-ORDERED-TIPS',
      expected:
        'Real Finnish login opens the saved-card tip first, supports direct keyboard selection both ways, restores live-anchor focus and suppresses replay on the same owner\'s next sign-in',
      action: async () => {
        const copy = JSON.parse(
          await readFile('i18n/energiakartta/fi.json', 'utf8')
        ).saved_buildings.tip
        const common = JSON.parse(
          await readFile('i18n/avoin-map/fi.json', 'utf8')
        )
        await page
          .getByTestId('energy-saved-buildings-card')
          .scrollIntoViewIfNeeded()
        const first = page.getByRole('dialog', {
          name: copy['saved-buildings'].label,
          exact: true,
        })
        const cardAnchor = page
          .getByTestId('energy-saved-buildings-card')
          .getByRole('link')
        const tipPosition = (current) =>
          common.onboarding.tip_position
            .replace('{current}', String(current))
            .replace('{total}', '2')
        await expect(first).toBeVisible()
        await expect(page.getByRole('dialog')).toHaveCount(1)
        await expect
          .poll(
            () =>
              reads.filter(
                (read) =>
                  new URL(read.url).pathname === prefix &&
                  read.status === 200 &&
                  read.requestHeaders.authorization?.startsWith('Bearer ')
              ).length
          )
          .toBeGreaterThan(0)
        const mask = [
          page.getByRole('button', { name: /^(My profile|Profiili)$/ }),
        ]
        await page.screenshot({ path: `${output}/fi-card-tip.png`, mask })
        const accountMark = first.getByRole('button', {
          name: tipPosition(2),
          exact: true,
        })
        await accountMark.focus()
        await accountMark.press('Enter')
        const account = page.getByRole('dialog', {
          name: copy.account.label,
          exact: true,
        })
        await expect(account).toBeVisible()
        await expect(
          account.getByRole('button', { name: tipPosition(2), exact: true })
        ).toHaveAttribute('aria-current', 'step')
        await page.screenshot({ path: `${output}/fi-account-tip.png`, mask })
        const savedCardMark = account.getByRole('button', {
          name: tipPosition(1),
          exact: true,
        })
        await savedCardMark.focus()
        await savedCardMark.press('Space')
        await expect(first).toBeVisible()
        await expect(
          first.getByRole('button', { name: tipPosition(1), exact: true })
        ).toHaveAttribute('aria-current', 'step')
        await first
          .getByRole('button', {
            name: common.onboarding.close,
            exact: true,
          })
          .press('Enter')
        await expect(page.getByRole('dialog')).toHaveCount(0)
        await expect(cardAnchor).toBeFocused()
        const dismissedMarker = await page.evaluate(() => {
          const markers = Object.entries(localStorage).filter(([key]) =>
            key.startsWith('energy-saved-buildings-v1:')
          )
          if (markers.length !== 1) return null
          const [key, value] = markers[0]
          return { key, status: JSON.parse(value).status }
        })
        expect(dismissedMarker?.status).toBe('dismissed')
        await signOut(common.navbar.profile.sign_out)
        await context.clearCookies({ domain: /(^|\.)auth\.avoin\.org$/ })
        await login(values.owner)
        const identity = await page.evaluate(async () =>
          (await fetch('/api/userinfo')).json()
        )
        expect(identity.sub).toBe(users[values.owner].id)
        await page
          .getByTestId('energy-saved-buildings-card')
          .scrollIntoViewIfNeeded()
        const accountAnchor = page
          .getByRole('button', {
            name: common.navbar.profile.settings,
            exact: true,
          })
          .filter({ visible: true })
          .last()
        await expect(cardAnchor).toBeVisible()
        await expect(accountAnchor).toBeVisible()
        const anchorsReachable = await Promise.all(
          [cardAnchor, accountAnchor].map((anchor) =>
            anchor.evaluate((element) => {
              const rect = element.getBoundingClientRect()
              const hit = document.elementFromPoint(
                rect.left + rect.width / 2,
                rect.top + rect.height / 2
              )
              return (
                rect.width > 0 &&
                rect.height > 0 &&
                rect.top >= 0 &&
                rect.left >= 0 &&
                rect.bottom <= innerHeight &&
                rect.right <= innerWidth &&
                hit !== null &&
                element.contains(hit)
              )
            })
          )
        )
        expect(anchorsReachable).toEqual([true, true])
        const returningMarkerStatus = await page.evaluate(
          (key) => JSON.parse(localStorage.getItem(key) ?? 'null')?.status,
          dismissedMarker.key
        )
        expect(returningMarkerStatus).toBe('dismissed')
        await expect(page.getByRole('dialog')).toHaveCount(0)
        return {
          finnishSavedCardTipFirst: true,
          authenticatedSavedBuildingsRead: true,
          oneTipAtATime: true,
          keyboardDirectSelectionBothWays: true,
          liveCardFocusRestored: true,
          dismissedMarkerRecorded: true,
          returningOwnerAndAnchorsReady: true,
          sameOwnerNextLoginSuppressesReplay: true,
        }
      },
    })
  if (values.phase === 'terminal-detail')
    await check({
      id: 'TERMINAL401-AFTER-DISPLAYED-DETAIL',
      kind: 'controlled-fault',
      expected:
        'Repeated401 after a successful displayed read clears private detail/pages and requires login with one refresh only',
      action: async () => {
        await dismissTip()
        await page
          .getByRole('link', { name: 'View saved buildings', exact: true })
          .last()
          .click()
        await count(20)
        await list().locator('a').first().click()
        await expect(page.getByTestId('saved-building-detail')).toBeVisible({
          timeout: 45000,
        })
        const key = new URL(page.url()).searchParams.get('building_key')
        const documentMarker = await page.evaluate(() => {
          window.__terminalDocument = crypto.randomUUID()
          return window.__terminalDocument
        })
        let attempts = 0,
          refreshes = 0
        const match = (url) =>
          url.origin === api &&
          url.pathname === prefix + '/' + encodeURIComponent(key)
        const handler = (route) => {
          if (route.request().method() !== 'GET') return route.continue()
          attempts++
          return route.fulfill({
            status: 401,
            headers: {
              'content-type': 'application/json',
              'cache-control': 'no-store',
              'access-control-allow-origin': app,
            },
            body: '{}',
          })
        }
        const observer = (response) => {
          if (new URL(response.url()).pathname === '/api/auth/refresh-token')
            refreshes++
        }
        page.on('response', observer)
        await context.route(match, handler)
        try {
          await page
            .getByRole('button', { name: 'Refresh detail', exact: true })
            .click()
          await expect(
            page.getByText('Your session is no longer valid. Sign in again.', {
              exact: true,
            })
          ).toBeVisible()
          await expect(page.getByTestId('saved-building-detail')).toHaveCount(0)
          expect(attempts).toBe(2)
          expect(refreshes).toBe(1)
          await page.goBack()
          await expect(
            page.getByTestId('energy-saved-buildings-page')
          ).toBeVisible()
          await expect(list()).toHaveCount(0)
          await expect(
            page.getByRole('button', {
              name: 'Load more buildings',
              exact: true,
            })
          ).toHaveCount(0)
          expect(await page.evaluate(() => window.__terminalDocument)).toBe(
            documentMarker
          )
          return {
            removedPriorPrivateDetail: true,
            oldPagesAndCursorUnavailable: true,
            sameDocument: true,
            exactlyTwoGetsOneRefresh: true,
            loginRequired: true,
          }
        } finally {
          await context.unroute(match, handler)
          page.off('response', observer)
        }
      },
    })
  if (values.phase === 'return-intent')
    await check({
      id: 'REAL-SAVED-KEY-LOCALE-RETURN',
      kind: values['same-window']
        ? 'actual-local; controlled popup block'
        : 'actual-local',
      expected:
        'A real new core login preserves the whole saved key, locale and hash',
      action: async () => {
        const key = records.keys[0]
        await expect.poll(() => !!bearer).toBe(true)
        const before = await probe(prefix + '/' + encodeURIComponent(key))
        expect(before.status).toBe(200)
        await signOut()
        await context.clearCookies({ domain: /(^|\.)auth\.avoin\.org$/ })
        await go(
          '/fi/energy/saved-building?' +
            new URLSearchParams({ building_key: key }) +
            '#read'
        )
        await login('populated')
        await expect(page.getByTestId('saved-building-detail')).toBeVisible({
          timeout: 45000,
        })
        const location = new URL(page.url())
        expect(location.pathname).toBe('/fi/energy/saved-building')
        expect(location.searchParams.get('building_key')).toBe(key)
        expect(location.hash).toBe('#read')
        const after = await probe(prefix + '/' + encodeURIComponent(key))
        expect(after.body.saved_id).toBe(before.body.saved_id)
        expect(after.tag).toBe(before.tag)
        return {
          realRelogin: true,
          wholeKeyPreserved: true,
          finnishLocalePreserved: true,
          hashPreserved: true,
          sameSavedIdentityAndTag: true,
        }
      },
    })
  if (values.phase === 'design')
    await check({
      id: 'FI-EN-RESPONSIVE-DESIGN',
      expected:
        'Current real-owner home, collection, detail and controlled error match scoped geometry and remain readable in both locales',
      kind: 'actual-local with controlled detail503',
      action: async () => {
        const facts = {}
        const card = page.getByTestId('energy-saved-buildings-card')
        step = 'design-initial-card'
        await card.scrollIntoViewIfNeeded()
        const tip = page.getByRole('dialog').first()
        step = 'design-tip-capture'
        if (await tip.isVisible())
          await page.screenshot({
            path: `${output}/tip.png`,
            mask: [
              page.getByRole('button', { name: /^(My profile|Profiili)$/ }),
            ],
          })
        step = 'design-dismiss-tip'
        await dismissTip()
        for (const locale of ['fi', 'en']) {
          const copy = JSON.parse(
            await readFile(`i18n/energiakartta/${locale}.json`, 'utf8')
          )
          step = `${locale}-design-home-navigation`
          const homeUrl = `${app}/${locale}/energy`
          const readinessStartedAt = Date.now()
          let navigationRequest
          const currentCollectionRequests = new Set()
          const observeHomeRequest = (request) => {
            if (request.frame() !== page.mainFrame()) return
            if (request.isNavigationRequest() && request.url() === homeUrl)
              navigationRequest = request
            if (
              navigationRequest &&
              request.frame().url() === homeUrl &&
              request.method() === 'GET' &&
              new URL(request.url()).origin === api &&
              new URL(request.url()).pathname === prefix
            )
              currentCollectionRequests.add(request)
          }
          // Match requests dispatched by this home document, never a late
          // response or successful read retained from a prior locale/document.
          page.on('request', observeHomeRequest)
          try {
            const [collectionResponse, documentResponse] = await Promise.all([
              page.waitForResponse(
                (response) =>
                  currentCollectionRequests.has(response.request()) &&
                  response.status() === 200,
                { timeout: 45000 }
              ),
              go(`/${locale}/energy`),
            ])
            expect(documentResponse.request()).toBe(navigationRequest)
            expect(collectionResponse.status()).toBe(200)
          } finally {
            page.off('request', observeHomeRequest)
          }
          facts[`${locale}CurrentDocumentCollection200`] = true
          step = `${locale}-design-home-card`
          await expect(card).toBeVisible({ timeout: 45000 })
          const countText = copy.saved_buildings.count
          step = `${locale}-design-compact-state`
          // Wait for the successful loaded-state layout; auth alone is insufficient.
          await expect
            .poll(
              () =>
                page
                  .locator('h1')
                  .first()
                  .evaluate((element) => getComputedStyle(element).position),
              { timeout: 45000 }
            )
            .toBe('absolute')
          facts[`${locale}HomeReadinessMs`] = Date.now() - readinessStartedAt
          step = `${locale}-compact-heading-layout`
          const heading = page.getByRole('heading', {
            name: copy.sidebar.front_page.heading,
            exact: true,
          })
          const headingLayout = await heading.evaluate((element) => {
            const style = getComputedStyle(element)
            const ancestors = []
            for (let parent = element.parentElement; parent; parent = parent.parentElement)
              if (['auto', 'scroll'].includes(getComputedStyle(parent).overflowY))
                ancestors.push(parent)
            const dimensions = { width: style.width, height: style.height }
            const scrolls = ancestors.map((parent) => ({
              viewport: parent.clientHeight,
              content: parent.scrollHeight,
            }))
            // Compare with this same heading removed from layout, without
            // changing content/viewport. Mobile content can legitimately scroll.
            const previousDisplay = element.style.display
            try {
              element.style.display = 'none'
              return {
                ...dimensions,
                scrolls,
                noScrollContribution: ancestors.every(
                  (parent, i) => parent.scrollHeight === scrolls[i].content
                ),
              }
            } finally {
              element.style.display = previousDisplay
            }
          })
          expect(headingLayout.width).toBe('1px')
          expect(headingLayout.height).toBe('1px')
          expect(headingLayout.scrolls.length).toBeGreaterThan(0)
          expect(headingLayout.noScrollContribution).toBe(true)
          facts[`${locale}CompactHeadingOnePixel`] = true
          facts[`${locale}HeadingAddsNoScroll`] = true
          facts[`${locale}SidebarScrollGeometry`] = headingLayout.scrolls
          expect(Math.round((await card.boundingBox()).width)).toBe(320)
          expect(
            Math.round((await card.locator('img').first().boundingBox()).height)
          ).toBe(70)
          expect(
            await page.evaluate(
              () => document.documentElement.scrollWidth <= innerWidth
            )
          ).toBe(true)
          await capture(`${locale}-home`)
          await card.getByRole('link').click()
          await expect(
            page.getByTestId('energy-saved-buildings-page')
          ).toBeVisible()
          await expect(
            page.getByRole('list').last().locator(':scope > li')
          ).toHaveCount(20, { timeout: 45000 })
          await capture(`${locale}-collection`)
          const first = page.getByRole('list').last().locator('a').first()
          await first.focus()
          await first.press('Enter')
          const assertOverview = async () => {
            const overview = page.getByTestId('saved-building-overview')
            const panels = overview.locator(':scope > div')
            await expect(panels).toHaveCount(2, { timeout: 45000 })
            await expect(panels.nth(1).locator('dl dt').first()).toBeVisible()
            const [identity, facts] = await Promise.all(
              [0, 1].map((index) => panels.nth(index).boundingBox())
            )
            if (values.viewport === 'mobile') {
              expect(facts.y).toBeGreaterThanOrEqual(identity.y + identity.height)
              expect(facts.x).toBeCloseTo(identity.x, 0)
            } else {
              expect(facts.x).toBeGreaterThanOrEqual(identity.x + identity.width)
              expect(facts.y).toBeCloseTo(identity.y, 0)
            }
            expect(
              await page.evaluate(
                () => document.documentElement.scrollWidth <= innerWidth
              )
            ).toBe(true)
          }
          step = `${locale}-detail-entry-layout`
          await assertOverview()
          await capture(`${locale}-detail`)
          const key = new URL(page.url()).searchParams.get('building_key')
          expect(key).toBeTruthy()
          step = `${locale}-detail-reload-layout`
          const detailUrl = page.url()
          await page.reload({ waitUntil: 'domcontentloaded' })
          await expect(page).toHaveURL(detailUrl)
          await assertOverview()
          facts[`${locale}FactsVisibleOnEntryAndReload`] = true
          const match = (url) =>
            url.origin === api &&
            url.pathname === prefix + '/' + encodeURIComponent(key)
          const handler = (route) =>
            route.request().method() === 'GET'
              ? route.fulfill({
                  status: 503,
                  contentType: 'application/json',
                  headers: {
                    'cache-control': 'no-store',
                    'access-control-allow-origin': app,
                  },
                  body: '{}',
                })
              : route.continue()
          await context.route(match, handler)
          try {
            await page
              .getByRole('button', {
                name: copy.saved_building.refresh,
                exact: true,
              })
              .click()
            await expect(page.getByRole('alert')).toContainText(
              copy.saved_building.error.unavailable
            )
            await capture(`${locale}-error`)
          } finally {
            await context.unroute(match, handler)
          }
          facts[`${locale}HomeCollectionDetailError`] = true
          facts[`${locale}NoUntranslatedKeys`] = !(
            await page.locator('body').innerText()
          ).includes('saved_building.')
          facts[`${locale}SupportedCountCopy`] =
            !!countText.loaded && !!countText.complete
        }
        return facts
      },
    })
  if (values.phase === 'signout-failure')
    await check({
      id: 'SIGNOUT-HTTP-FAILURE-PENDING-READ',
      kind: 'controlled-fault',
      expected:
        'Sign-out synchronously fences reads despite surviving cookies; real retry and relogin recover a new scope',
      action: async () => {
        await dismissTip()
        await go('/en/energy/saved-buildings')
        await count(20)
        step = 'prepare-failed-signout-pending-read'
        let release, ready, settled
        const gate = new Promise((resolve) => {
          release = resolve
        })
        const held = new Promise((resolve) => {
          ready = resolve
        })
        const delivery = new Promise((resolve) => {
          settled = resolve
        })
        const match = (url) =>
          url.origin === api &&
          url.pathname === prefix &&
          url.searchParams.has('cursor')
        let armed = true
        let outgoingDelivery = 'not settled'
        const handler = async (route) => {
          if (!armed || route.request().method() !== 'GET')
            return route.continue()
          armed = false
          try {
            const response = await route.fetch({ timeout: 45000 })
            ready(response.status())
            await gate
            await route.fulfill({ response })
            outgoingDelivery = 'route fulfillment settled'
          } catch {
            outgoingDelivery = 'browser cancelled outgoing request'
          } finally {
            settled()
          }
        }
        const failMatch = (url) =>
          url.origin === app && url.pathname === '/api/auth/sign-out'
        const failHandler = (route) =>
          route.fulfill({
            status: 503,
            contentType: 'application/json',
            body: '{}',
          })
        const deadline = setTimeout(() => {
          ready(0)
          release()
        }, 60000)
        await context.route(match, handler)
        await context.route(failMatch, failHandler)
        try {
          await page
            .getByRole('button', { name: 'Load more buildings', exact: true })
            .click()
          expect(await held).toBe(200)
          step = 'controlled-signout503'
          expect(await signOut()).toBe(503)
          step = 'private-list-cleared-synchronously'
          await expect(list()).toHaveCount(0)
          step = 'server-cookie-survives-failed-signout'
          const info = await page.evaluate(async () =>
            (await fetch('/api/userinfo')).json()
          )
          expect(info.sub).toBe(users.populated.id)
          release()
          await delivery
          step = 'late-read-cannot-restore-private-ui'
          await expect(list()).toHaveCount(0)
          await expect(
            page.getByText('Your session is no longer valid. Sign in again.', {
              exact: true,
            })
          ).toBeVisible()
        } finally {
          clearTimeout(deadline)
          release()
          await context.unroute(match, handler)
          await context.unroute(failMatch, failHandler)
        }
        step = 'real-signout-retry'
        const retryStatus = await page.evaluate(
          async () =>
            (
              await fetch('/api/auth/sign-out', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: '{}',
              })
            ).status
        )
        step = `real-signout-retry-http-${retryStatus}`
        expect(retryStatus).toBe(200)
        expect(
          await page.evaluate(async () => (await fetch('/api/userinfo')).status)
        ).toBe(401)
        await context.clearCookies({ domain: /(^|\.)auth\.avoin\.org$/ })
        step = 'real-relogin-after-signout-retry'
        await go('/en/energy/saved-buildings')
        await login('populated')
        await count(20)
        return {
          synchronousFenceDespiteSurvivingCookies: true,
          lateReadCannotRestore: true,
          realSignoutRetry200: true,
          userinfo401AfterRealSignout: true,
          realReloginRecovered: true,
          outgoingDelivery,
        }
      },
    })
  if (values.phase === 'journeys')
    await check({
      id: `JOURNEY-LIFETIME-${values['journey-case']}`,
      kind: ['target-loss', 'storage-unavailable'].includes(
        values['journey-case']
      )
        ? 'controlled-fault'
        : 'actual-local',
      expected:
        'One ordered journey per account/version; dismissal/interruption survives route, reload and new real login',
      action: async () => {
        const common = JSON.parse(
          await readFile('i18n/avoin-map/en.json', 'utf8')
        )
        const tipPosition = (current) =>
          common.onboarding.tip_position
            .replace('{current}', String(current))
            .replace('{total}', '2')
        const scenario = values['journey-case']
        step = 'journey-initial-targets'
        const card = page.getByTestId('energy-saved-buildings-card')
        await card.scrollIntoViewIfNeeded()
        const first = page.getByRole('dialog', {
          name: 'Tip: saved buildings',
          exact: true,
        })
        await expect(first).toBeVisible()
        await expect(page.getByRole('dialog')).toHaveCount(1)
        let terminal
        if (scenario === 'dismiss-account') {
          await first
            .getByRole('button', { name: tipPosition(2), exact: true })
            .press('Space')
          const account = page.getByRole('dialog', {
            name: 'Tip: your account',
            exact: true,
          })
          await expect(account).toBeVisible()
          await account.press('Escape')
          terminal = 'dismissed'
        } else if (scenario === 'interrupt-route') {
          await page
            .getByRole('link', { name: 'View saved buildings', exact: true })
            .last()
            .click({ force: true })
          terminal = 'cancelled'
        } else if (scenario === 'interrupt-reload') {
          await page.reload({ waitUntil: 'domcontentloaded' })
          await card.scrollIntoViewIfNeeded()
          terminal = 'cancelled'
        } else if (scenario === 'target-loss') {
          await card.evaluate((element) => {
            element.style.display = 'none'
          })
          await expect(page.getByRole('dialog')).toHaveCount(0)
          await card.evaluate((element) => {
            element.style.display = ''
          })
          terminal = 'cancelled'
        } else if (scenario === 'resize') {
          await page.setViewportSize({ width: 380, height: 844 })
          const account = page
            .getByRole('button', { name: /^(My profile|Profiili)$/ })
            .filter({ visible: true })
            .last()
          await expect(account).toBeVisible()
          expect(
            await account.evaluate((element) => {
              const rect = element.getBoundingClientRect()
              const hit = document.elementFromPoint(
                rect.left + rect.width / 2,
                rect.top + rect.height / 2
              )
              return (
                rect.left >= 0 &&
                rect.right <= innerWidth &&
                rect.top >= 0 &&
                rect.bottom <= innerHeight &&
                element.contains(hit)
              )
            })
          ).toBe(true)
          await page.setViewportSize({ width: 1440, height: 1080 })
          await card.scrollIntoViewIfNeeded()
          // A responsive target replacement can cancel the active run. It must
          // never restart it or leave an orphaned account panel.
          const close = page.getByRole('button', {
            name: 'Close onboarding',
            exact: true,
          })
          if (await close.isVisible()) await close.click()
          terminal = ['dismissed', 'cancelled']
        } else if (scenario === 'collapse') {
          const toggle = page
            .locator('.sidebar-toggle-button')
            .filter({ visible: true })
            .last()
          await toggle.click()
          await expect(page.getByRole('dialog')).toHaveCount(0)
          await toggle.click()
          await card.scrollIntoViewIfNeeded()
          terminal = 'cancelled'
        } else {
          await first.press('Escape')
          terminal = 'dismissed'
        }
        step = 'journey-terminal-marker'
        await expect(page.getByRole('dialog')).toHaveCount(0)
        if (scenario === 'storage-unavailable') {
          await page
            .getByRole('link', { name: 'View saved buildings', exact: true })
            .last()
            .click()
          await page
            .getByRole('link', { name: /Back to Energy Map/ })
            .click()
          await card.scrollIntoViewIfNeeded()
          await expect(page.getByRole('dialog')).toHaveCount(0)
          return {
            storageDeniedOnlyInOwnedContext: true,
            sameDocumentMemoryLifetimePreserved: true,
            refreshPersistenceNotClaimed: true,
          }
        }
        const markerStatus = async () =>
          page.evaluate(() =>
            Object.entries(localStorage)
              .filter(([key]) => key.startsWith('energy-saved-buildings-v1:'))
              .map(([, value]) => {
                const marker = JSON.parse(value)
                return {
                  status: marker.status,
                  validShape:
                    Object.keys(marker).sort().join(',') === 'status,version' &&
                    marker.version === 'energy-saved-buildings-v1',
                }
              })
          )
        await expect
          .poll(async () =>
            (await markerStatus()).some((marker) =>
              (Array.isArray(terminal) ? terminal : [terminal]).includes(
                marker.status
              )
            )
          )
          .toBe(true)
        expect(
          (await markerStatus()).every((marker) => marker.validShape)
        ).toBe(true)
        await go('/en/energy')
        step = 'journey-route-remount'
        await card.scrollIntoViewIfNeeded()
        await expect(page.getByRole('dialog')).toHaveCount(0)
        await page.reload({ waitUntil: 'domcontentloaded' })
        step = 'journey-reload-lifetime'
        await card.scrollIntoViewIfNeeded()
        await expect(page.getByRole('dialog')).toHaveCount(0)
        await signOut()
        await context.clearCookies({ domain: /(^|\.)auth\.avoin\.org$/ })
        await login(values.owner)
        step = 'journey-same-owner-new-login'
        await card.scrollIntoViewIfNeeded()
        await expect(page.getByRole('dialog')).toHaveCount(0)
        await signOut()
        await context.clearCookies({ domain: /(^|\.)auth\.avoin\.org$/ })
        const other = values.owner === 'populated' ? 'empty' : 'populated'
        await login(other)
        step = 'journey-incoming-account-independent'
        await card.scrollIntoViewIfNeeded()
        await expect(first).toBeVisible()
        await expect(page.getByRole('dialog')).toHaveCount(1)
        const info = await page.evaluate(async () =>
          (await fetch('/api/userinfo')).json()
        )
        expect(info.sub).toBe(users[other].id)
        await first
          .getByRole('button', { name: tipPosition(2), exact: true })
          .press('Enter')
        const account = page.getByRole('dialog', {
          name: 'Tip: your account',
          exact: true,
        })
        await expect(account).toBeVisible()
        await expect(
          account.getByRole('button', { name: tipPosition(2), exact: true })
        ).toHaveAttribute('aria-current', 'step')
        await account
          .getByRole('button', {
            name: common.onboarding.close,
            exact: true,
          })
          .press('Enter')
        await expect(page.getByRole('dialog')).toHaveCount(0)
        await expect(
          page
            .getByRole('button', { name: /^(My profile|Profiili)$/ })
            .filter({ visible: true })
            .last()
        ).toBeFocused()
        const markers = await markerStatus()
        expect(markers).toHaveLength(2)
        expect(markers.every((marker) => marker.validShape)).toBe(true)
        return {
          terminalLifetimePreserved: true,
          noReplayOnRouteReloadRelogin: true,
          incomingAccountIndependent: true,
          orderedKeyboardCompletion: true,
          accountFocusRestored: true,
          onlyUIMarkerShape: true,
          noHorizontalOverflow: await page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth
          ),
        }
      },
    })
  if (values.phase === 'first-errors') {
    const copy = JSON.parse(
      await readFile('i18n/energiakartta/en.json', 'utf8')
    ).saved_building
    for (const [status, kind] of [
      [403, 'forbidden'],
      [404, 'not-found'],
      [422, 'invalid-request'],
      [503, 'unavailable'],
      [0, 'network'],
      [200, 'contract'],
      [401, 'unauthenticated'],
      ['refresh-failure', 'unauthenticated'],
    ]) {
      await check({
        id: `FIRST-PAGE-${status}`,
        kind: 'controlled-fault',
        expected:
          'First-page failure has distinct feedback, no private rows or empty substitution; auth retry is bounded',
        action: async () => {
          let attempts = 0,
            refreshes = 0
          const match = (url) => url.origin === api && url.pathname === prefix
          const handler = (route) => {
            if (route.request().method() !== 'GET') return route.continue()
            attempts++
            return status === 0
              ? route.abort('failed')
              : route.fulfill({
                  status: status === 'refresh-failure' ? 401 : status,
                  headers: {
                    'content-type': 'application/json',
                    'cache-control': 'no-store',
                    'access-control-allow-origin': app,
                  },
                  body: '{}',
                })
          }
          const refreshMatch = (url) =>
            url.origin === app && url.pathname === '/api/auth/refresh-token'
          const refreshHandler = (route) => {
            refreshes++
            return route.fulfill({
              status: 503,
              contentType: 'application/json',
              body: '{}',
            })
          }
          const observer = (response) => {
            if (new URL(response.url()).pathname === '/api/auth/refresh-token')
              refreshes++
          }
          if (status === 'refresh-failure')
            await context.route(refreshMatch, refreshHandler)
          else page.on('response', observer)
          await context.route(match, handler)
          try {
            await go('/en/energy/saved-buildings')
            if (kind === 'unauthenticated')
              await expect(
                page
                  .getByText(copy.error[kind], { exact: true })
                  .filter({ visible: true })
                  .first()
              ).toBeVisible({ timeout: 45000 })
            else
              // The message shares its alert with Retry and optional help text.
              await expect(
                page
                  .getByRole('alert')
                  .filter({ hasText: copy.error[kind], visible: true })
                  .first()
              ).toContainText(copy.error[kind], { timeout: 45000 })
            await expect(list()).toHaveCount(0)
            await expect(
              page.getByText('No saved buildings yet. Select Add building to get started.', { exact: true })
            ).toHaveCount(0)
            expect(attempts).toBe(status === 401 ? 2 : 1)
            if (status === 401 || status === 'refresh-failure')
              expect(refreshes).toBe(1)
            return {
              distinctError: true,
              noRows: true,
              noEmptySubstitution: true,
              attempts,
              refreshes,
              bounded: true,
            }
          } finally {
            await context.unroute(match, handler)
            if (status === 'refresh-failure')
              await context.unroute(refreshMatch, refreshHandler)
            else page.off('response', observer)
          }
        },
      })
    }
  }

  if (values.phase === 'all') {
    await check({
      id: 'JOURNEY-SEQUENCE',
      expected:
        'Saved-card tip precedes reachable account tip; keyboard mark selection and top close work',
      action: async () => {
        const common = JSON.parse(
          await readFile('i18n/avoin-map/en.json', 'utf8')
        )
        const tipPosition = (current) =>
          common.onboarding.tip_position
            .replace('{current}', String(current))
            .replace('{total}', '2')
        const card = page.getByTestId('energy-saved-buildings-card')
        await card.scrollIntoViewIfNeeded()
        const first = page.getByRole('dialog', {
          name: 'Tip: saved buildings',
          exact: true,
        })
        step = 'first-tip'
        await expect(first).toBeVisible()
        await expect(
          first.getByRole('button', { name: tipPosition(1), exact: true })
        ).toBeFocused()
        await page.screenshot({
          path: `${output}/tip-saved.png`,
          mask: [page.getByRole('button', { name: /^(My profile|Profiili)$/ })],
        })
        await first
          .getByRole('button', { name: tipPosition(2), exact: true })
          .press('Enter')
        const account = page.getByRole('dialog', {
          name: 'Tip: your account',
          exact: true,
        })
        step = 'account-tip'
        await expect(account).toBeVisible()
        await expect(
          account.getByRole('button', { name: tipPosition(2), exact: true })
        ).toHaveAttribute('aria-current', 'step')
        await page.screenshot({
          path: `${output}/tip-account.png`,
          mask: [page.getByRole('button', { name: /^(My profile|Profiili)$/ })],
        })
        await account
          .getByRole('button', {
            name: common.onboarding.close,
            exact: true,
          })
          .press('Enter')
        await expect(page.getByRole('dialog')).toHaveCount(0)
        const accountFocused = await page
          .getByRole('button', { name: /^(My profile|Profiili)$/ })
          .filter({ visible: true })
          .last()
          .evaluate((e) => e === document.activeElement)
        await page.reload({ waitUntil: 'domcontentloaded' })
        await page.getByTestId('energy-saved-buildings-card').waitFor()
        await expect(page.getByRole('dialog')).toHaveCount(0)
        step = undefined
        return {
          sequential: true,
          keyboardCompletion: true,
          accountFocused,
          completedDoesNotReplayAfterReload: true,
        }
      },
    })
    await check({
      id: 'HOME',
      expected:
        'Both owner states have the compact collection entry',
      action: async () => {
        const card = page.getByTestId('energy-saved-buildings-card')
        await expect(
          card.getByRole('link', { name: /^Saved buildings/ })
        ).toBeVisible({ timeout: 45000 })
        await expect(
          card.getByText(/saved buildings loaded|No saved buildings/)
        ).toHaveCount(0)
        await capture('home')
        return {
          collectionLinkVisible: true,
          cardWidth320: Math.round((await card.boundingBox()).width) === 320,
          noHorizontalOverflow: await page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth
          ),
        }
      },
    })
    await dismissTip()
    await page
      .getByTestId('energy-saved-buildings-card')
      .getByRole('link')
      .click()
    await check({
      id: 'COLLECTION',
      expected:
        'Collection exposes the home query data and announces a successful empty result',
      action: async () => {
        if (populated) {
          await count(20)
          await expect(
            page.getByText('20 saved buildings loaded; total unknown', { exact: true })
          ).toBeVisible()
        } else {
          const message =
            'No saved buildings yet. Select Add building to get started.'
          const statuses = page
            .getByTestId('energy-saved-buildings-page')
            .getByRole('status')
          await expect(statuses.filter({ hasText: message })).toHaveText(message)
          await expect(statuses).toHaveCount(1)
        }
        await capture('collection')
        await expect
          .poll(
            () =>
              reads.filter(
                (r) => new URL(r.url).pathname === prefix && r.status === 200
              ).length
          )
          .toBeGreaterThan(0)
        const pages = reads.filter(
          (r) => new URL(r.url).pathname === prefix && r.status === 200
        )
        return {
          expectedRows: populated
            ? (await list().locator(':scope > li').count()) === 20
            : (await list().locator(':scope > li').count()) === 0,
          successfulReadObserved: pages.length > 0,
          firstPageResponsesObserved: pages.filter(
            (r) => !new URL(r.url).searchParams.has('cursor')
          ).length,
        }
      },
    })
  }
  if (
    populated &&
    ![
      'first-errors',
      'auth-state',
      'journeys',
      'signout-failure',
      'design',
      'return-intent',
      'terminal-detail',
      'fi-tip',
    ].includes(values.phase)
  ) {
    let original
    const key =
      records.keys.find(
        (k) =>
          k.includes('/') &&
          k.includes('%') &&
          [...k].some((c) => c.codePointAt(0) > 127)
      ) ?? records.keys[0]
    const detailPath =
      '/en/energy/saved-building?' + new URLSearchParams({ building_key: key })
    if (values.phase === 'all') {
      await check({
        id: 'PAGINATION',
        expected:
          'Next page uses exact cursor; 20+3 unique ordered rows; exhausted action disappears',
        action: async () => {
          const button = page.getByRole('button', {
            name: 'Load more buildings',
            exact: true,
          })
          const start = reads.length
          let release, ready, delivered
          const gate = new Promise((resolve) => {
            release = resolve
          })
          const held = new Promise((resolve) => {
            ready = resolve
          })
          const delivery = new Promise((resolve) => { delivered = resolve })
          let gateTimedOut = false, requests = 0
          const deadline = setTimeout(() => { gateTimedOut = true; ready(0); release() }, 60000)
          const match = (url) =>
            url.origin === api &&
            url.pathname === prefix &&
            url.searchParams.has('cursor')
          const handler = async (route) => {
            if (route.request().method() !== 'GET') return route.continue()
            requests++
            try {
              const response = await route.fetch({ timeout: 45000 })
              ready(response.status())
              await gate
              await route.fulfill({ response })
            } catch {
              ready(0)
              await route.abort().catch(() => {})
            } finally { delivered() }
          }
          await context.route(match, handler)
          try {
            await button.click()
            step = 'pagination-wait-upstream'
            const upstreamStatus = await held
            // Export only a nonsecret status/substep if the gated fetch fails.
            step = `pagination-upstream-${upstreamStatus || 'fetch-failed'}`
            expect(upstreamStatus).toBe(200)
            step = 'pagination-pending-disabled'
            await expect(button).toBeDisabled()
            await button.press('Enter')
            release()
            step = 'pagination-delivery'
            await delivery
            step = 'pagination-final-row-count'
            await count(records.keys.length)
            step = 'pagination-cursor-chain'
            await expect
              .poll(
                () =>
                  reads
                    .slice(start)
                    .filter((r) => new URL(r.url).searchParams.has('cursor'))
                    .length
              )
              .toBeGreaterThan(0)
            const pages = reads.filter(
              (r) => new URL(r.url).pathname === prefix && r.status === 200
            )
            const next = pages
              .filter((r) => new URL(r.url).searchParams.has('cursor'))
              .at(-1)
            const first = pages
              .filter(
                (r) =>
                  !new URL(r.url).searchParams.has('cursor') &&
                  r.body.next_cursor ===
                    new URL(next.url).searchParams.get('cursor')
              )
              .at(-1)
            // A stale observer can refresh page one on route entry. Compare one
            // actual cursor chain, not the concatenation of all network observations.
            const items = [...first.body.items, ...next.body.items]
            step = 'pagination-order-and-exhaustion'
            // ISO fractional seconds can have different lengths. Normalize without
            // dropping PostgreSQL microseconds before comparing the server's order.
            const time = (value) =>
              value.replace(
                /(?:\.(\d+))?(?:Z|\+00:00)$/,
                (_match, fraction) =>
                  '.' + (fraction ?? '').padEnd(6, '0') + 'Z'
              )
            const sorted = items.every(
              (item, i) =>
                i === 0 ||
                time(items[i - 1].updated_at) > time(item.updated_at) ||
                (time(items[i - 1].updated_at) === time(item.updated_at) &&
                  items[i - 1].saved_id > item.saved_id)
            )
            return {
              disabledDuringRead: true,
              captureDeadlinePreserved: !gateTimedOut,
              delayedActual200: upstreamStatus === 200,
              upstreamStatus,
              exactlyOneNextRead:
                reads
                  .slice(start)
                  .filter((r) => new URL(r.url).searchParams.has('cursor'))
                  .length === 1,
              cursorUnchanged:
                new URL(next.url).searchParams.get('cursor') ===
                first.body.next_cursor,
              unique:
                new Set(items.map((i) => i.saved_id)).size ===
                records.keys.length,
              sorted,
              uiOrderMatches:
                JSON.stringify(
                  await list()
                    .locator('a')
                    .evaluateAll((es) =>
                      es.map((e) =>
                        new URL(e.href).searchParams.get('building_key')
                      )
                    )
                ) === JSON.stringify(items.map((i) => i.building_key)),
              exhausted: next.body.next_cursor === null,
              actionAbsent: (await button.count()) === 0,
            }
          } finally {
            clearTimeout(deadline)
            release()
            if (requests) await delivery
            await context.unroute(match, handler)
          }
        },
      })
      await check({
        id: 'PAGES-RESTART',
        expected: 'Refresh drops old cursor chain and starts at page one',
        action: async () => {
          const start = reads.length
          await page
            .getByRole('button', {
              name: 'Reload list from the beginning',
              exact: true,
            })
            .click()
          await count(20)
          await expect(
            page.getByRole('button', {
              name: 'Load more buildings',
              exact: true,
            })
          ).toBeEnabled()
          return {
            oneFirstPage:
              reads
                .slice(start)
                .filter(
                  (r) =>
                    new URL(r.url).pathname === prefix &&
                    !new URL(r.url).searchParams.has('cursor')
                ).length === 1,
          }
        },
      })
      await check({
        id: 'DETAIL-ROW',
        expected:
          'Real row opens exact canonical key; personal and historical provenance remain distinct',
        action: async () => {
          step = 'find-encoded-row'
          const row = list().locator('a')
          // Find by raw search intent in memory; do not log or serialize the key.
          const links = await row.evaluateAll((es) =>
            es.map((e) => e.getAttribute('href'))
          )
          const index = links.findIndex(
            (href) =>
              new URL(href, app).searchParams.get('building_key') === key
          )
          expect(index).toBeGreaterThanOrEqual(0)
          step = 'open-encoded-row'
          await row.nth(index).click()
          await expect(page.getByTestId('saved-building-detail')).toBeVisible({
            timeout: 45000,
          })
          original = await probe(prefix + '/' + encodeURIComponent(key))
          await capture('detail')
          const d = original.body
          step = undefined
          return {
            status200: original.status === 200,
            exactKey: d.building_key === key,
            historicalOnly:
              d.base === null &&
              d.base_status === 'unavailable' &&
              !!d.last_known_summary,
            explicitNull: Object.values(d.overrides).includes(null),
            personal42: Object.values(d.overrides).includes(42),
            strongTag: /^"ub1:[^"\s]+:[1-9]\d*"$/.test(original.tag),
            noStore: original.noStore,
            historyLabel: await page
              .getByText('Last known historical identity', { exact: true })
              .isVisible(),
          }
        },
      })
      await check({
        id: 'DETAIL-RELOAD',
        expected:
          'Reload and back/forward preserve same saved identity, personal values and tag',
        action: async () => {
          step = 'detail-reload-document'
          await page.reload({ waitUntil: 'domcontentloaded' })
          step = 'detail-reload-visible'
          await expect(page.getByTestId('saved-building-detail')).toBeVisible({
            timeout: 45000,
          })
          step = 'detail-reload-owner-read'
          const fresh = await probe(prefix + '/' + encodeURIComponent(key))
          step = `detail-reload-upstream-${fresh.status}`
          expect(fresh.status).toBe(200)
          step = 'detail-history-back'
          await page.goBack({ waitUntil: 'domcontentloaded' })
          step = 'detail-history-forward'
          await page.goForward({ waitUntil: 'domcontentloaded' })
          step = 'detail-history-visible'
          await expect(page.getByTestId('saved-building-detail')).toBeVisible({
            timeout: 45000,
          })
          return {
            upstreamStatus: fresh.status,
            sameIdentity: fresh.body.saved_id === original.body.saved_id,
            sameRevision: fresh.body.revision === original.body.revision,
            samePersonal:
              JSON.stringify(fresh.body.overrides) ===
              JSON.stringify(original.body.overrides),
            sameTag: fresh.tag === original.tag,
          }
        },
      })
      await check({
        id: 'TRANSPORT',
        expected:
          'Actual browser-direct reads use Bearer, no cookies, whole encoding and private no-store/visible ETag',
        action: async () => {
          const detail = reads.find(
            (r) =>
              new URL(r.url).pathname ===
                prefix + '/' + encodeURIComponent(key) && r.status === 200
          )
          const opts = await page.evaluate(() => window.__energyReadOptions)
          return {
            bearer:
              detail?.requestHeaders.authorization?.startsWith('Bearer ') ===
              true,
            noCookie: !detail?.requestHeaders.cookie,
            exactEncoding: !!detail,
            noStore:
              detail?.headers['cache-control']?.includes('no-store') === true,
            tagExposed: detail?.headers.etag === original.tag,
            allowedActualOrigin:
              detail?.headers['access-control-allow-origin'] === app,
            exposesTag: /etag/i.test(
              detail?.headers['access-control-expose-headers'] ?? ''
            ),
            browserPreflightObserved: preflights.some(
              (p) =>
                p.status === 200 &&
                p.allowedOrigin &&
                p.allowsAuthorization &&
                p.allowsGET &&
                p.noStore
            ),
            browserFetchOptions:
              opts.length > 0 &&
              opts.every(
                (o) =>
                  o.cache === 'no-store' &&
                  o.credentials === 'omit' &&
                  o.redirect === 'error' &&
                  o.referrerPolicy === 'no-referrer'
              ),
            noAge: !detail?.headers.age,
          }
        },
      })
      await check({
        id: 'REAL-READ-ERRORS',
        expected:
          'Safe malformed cursor is422 and absent owner key404; both no-store',
        action: async () => {
          const invalid = await probe(prefix + '?limit=20&cursor=invalid')
          const missing = await probe(prefix + '/f107-read-only-absent')
          return {
            invalid422: invalid.status === 422,
            invalidNoStore: invalid.noStore,
            missing404: missing.status === 404,
            missingNoStore: missing.noStore,
          }
        },
      })
    } else {
      await go(detailPath)
      await expect(page.getByTestId('saved-building-detail')).toBeVisible({
        timeout: 45000,
      })
      original = await probe(prefix + '/' + encodeURIComponent(key))
    }
    await check({
      id: 'DETAIL-PROJECTION-LOCALE',
      expected:
        'Effective personal42/null have user provenance in the UI; FI/EN resolve labels and preserve exact saved identity',
      action: async () => {
        const copy = JSON.parse(
          await readFile('i18n/energiakartta/en.json', 'utf8')
        ).saved_building
        const document = original.body
        const valueField = Object.entries(document.overrides).find(
          ([, value]) => value === 42
        )?.[0]
        const nullField = Object.entries(document.overrides).find(
          ([, value]) => value === null
        )?.[0]
        expect(valueField).toBeTruthy()
        expect(nullField).toBeTruthy()
        const section = page
          .getByTestId('saved-building-detail')
          .locator('section')
          .filter({
            has: page.getByRole('heading', { name: copy.details, exact: true }),
          })
        const value = await section
          .locator('dt')
          .getByText(copy.field[valueField], { exact: true })
          .locator('..')
          .locator('dd')
          .innerText()
        const unknown = await section
          .locator('dt')
          .getByText(copy.field[nullField], { exact: true })
          .locator('..')
          .locator('dd')
          .innerText()
        const englishResolved = !(
          await page.getByTestId('saved-building-detail').innerText()
        ).includes('saved_building.')
        await go(
          '/fi/energy/saved-building?' +
            new URLSearchParams({ building_key: key })
        )
        await expect(page.getByTestId('saved-building-detail')).toBeVisible({
          timeout: 45000,
        })
        const finnishResolved = !(
          await page.getByTestId('saved-building-detail').innerText()
        ).includes('saved_building.')
        const localized = await probe(prefix + '/' + encodeURIComponent(key))
        await go(detailPath)
        await expect(page.getByTestId('saved-building-detail')).toBeVisible({
          timeout: 45000,
        })
        return {
          effective42: document.effective.details[valueField] === 42,
          explicitUnknown: document.effective.details[nullField] === null,
          userOrigin:
            document.field_provenance['details.' + valueField]?.origin ===
            'user',
          UI42: /^42(?:\s|$)/.test(value) && value.includes(copy.origin.user),
          UIUnknown:
            unknown.startsWith(copy.availability.user_unknown) &&
            unknown.includes(copy.origin.user),
          englishResolved,
          finnishResolved,
          exactKey: localized.body.building_key === key,
          sameIdentity: localized.body.saved_id === document.saved_id,
          sameTag: localized.tag === original.tag,
        }
      },
    })
    await check({
      id: 'VALIDATORS-DOT-NEGATIVE',
      expected:
        'Conditional private GET returns200, never304; absent literal dot bridge reads return404/no-store',
      action: async () => {
        const fresh = await probe(prefix + '/' + encodeURIComponent(key), {
          'If-None-Match': original.tag,
        })
        const dotPath = (buildingKey) =>
          '/api/energy/saved-building?' +
          new URLSearchParams({
            building_key: buildingKey,
            personal_schema_version: '5',
            expected_origin: api,
          })
        const dot = await probe(dotPath('.'))
        const parent = await probe(dotPath('..'))
        return {
          conditional200: fresh.status === 200,
          sameTag: fresh.tag === original.tag,
          noStore: fresh.noStore,
          dot404: dot.status === 404,
          parent404: parent.status === 404,
          privateBridgeNoStore: dot.noStore && parent.noStore,
        }
      },
    })
    if (values.extended && values.phase !== 'races') {
      const detailMatch = (url) =>
        url.origin === api &&
        url.pathname === prefix + '/' + encodeURIComponent(key)
      const failure = (status) => (route) =>
        route.request().method() !== 'GET'
          ? route.continue()
          : route.fulfill({
              status,
              contentType: 'application/json',
              headers: {
                'cache-control': 'no-store',
                'access-control-allow-origin': app,
              },
              body: '{}',
            })
      if (values.phase !== 'refresh')
        for (const [status, message, retained] of [
          [503, 'The saved-building service is temporarily unavailable.', true],
          [403, 'You do not have the required permission.', false],
          [
            404,
            'This saved building is unavailable to this account or does not exist.',
            false,
          ],
          [
            422,
            'The service rejected this building request. Check the link.',
            false,
          ],
          [
            200,
            'The service response could not be verified. Try again.',
            false,
          ],
          [0, 'Could not reach the service. Try again.', true],
          [
            'missing-tag',
            'The service response could not be verified. Try again.',
            false,
          ],
        ]) {
          await check({
            id: `FAULT-DETAIL-${status}`,
            expected:
              'Distinct error feedback; only recoverable failure retains explicitly stale detail; successful restoration settles before the next case',
            action: async () => {
              const handler =
                status === 0
                  ? (route) => route.abort('failed')
                  : status === 'missing-tag'
                    ? async (route) => {
                        if (route.request().method() !== 'GET')
                          return route.continue()
                        const response = await route.fetch({ timeout: 45000 })
                        const headers = response.headers()
                        delete headers.etag
                        await route.fulfill({ response, headers })
                      }
                    : failure(status)
              await context.route(detailMatch, handler)
              try {
                await page
                  .getByRole('button', { name: 'Refresh detail', exact: true })
                  .click()
                await expect(page.getByRole('alert')).toContainText(message)
                const visible = await page
                  .getByTestId('saved-building-detail')
                  .isVisible()
                const stale = await page
                  .getByText(
                    'Showing the last successful read. Current source facts could not be verified.',
                    { exact: true }
                  )
                  .isVisible()
                return {
                  correctFeedback: true,
                  correctRetention: visible === retained,
                  explicitStale: stale === retained,
                  noEmpty:
                    (await page
                      .getByText('No saved buildings yet. Select Add building to get started.', { exact: true })
                      .count()) === 0,
                }
              } finally {
                await context.unroute(detailMatch, handler)
                const refresh = page.getByRole('button', {
                  name: 'Refresh detail',
                  exact: true,
                })
                // Retained stale detail can already be visible. Wait for this
                // restoration's response and settled query before arming another fault.
                const [restored] = await Promise.all([
                  page.waitForResponse(
                    (response) =>
                      response.request().method() === 'GET' &&
                      detailMatch(new URL(response.url())) &&
                      response.status() === 200,
                    { timeout: 45000 }
                  ),
                  refresh.click(),
                ])
                expect(await restored.finished()).toBeNull()
                const document = await restored.json()
                expect(document.building_key).toBe(key)
                expect(document.saved_id).toBe(original.body.saved_id)
                await expect(
                  page.getByTestId('saved-building-detail')
                ).toBeVisible({ timeout: 45000 })
                await expect(page.getByRole('alert')).toHaveCount(0, {
                  timeout: 45000,
                })
                await expect(refresh).toBeEnabled({ timeout: 45000 })
              }
            },
            kind: 'controlled-fault',
          })
        }
      await check({
        id: 'GUARDED-REAL-401-REFRESH',
        expected:
          'One controlled missing-Bearer request yields real401; real core refresh and a single successful GET retry',
        action: async () => {
          const tokenBefore = bearer
          const start = reads.length
          let requests = 0,
            rejectedStatus
          const refreshes = []
          const observer = (response) => {
            if (response.url().endsWith('/api/auth/refresh-token'))
              refreshes.push(response.status())
          }
          const handler = async (route) => {
            if (route.request().method() !== 'GET') return route.continue()
            requests++
            if (requests > 1) return route.continue()
            const headers = route.request().headers()
            delete headers.authorization
            const response = await route.fetch({ headers, timeout: 45000 })
            rejectedStatus = response.status()
            await route.fulfill({ response })
          }
          page.on('response', observer)
          await context.route(detailMatch, handler)
          try {
            await page
              .getByRole('button', { name: 'Refresh detail', exact: true })
              .click()
            await expect.poll(() => requests, { timeout: 45000 }).toBe(2)
            await expect(
              page.getByRole('button', { name: 'Refresh detail', exact: true })
            ).toBeEnabled({ timeout: 45000 })
            await expect(
              page.getByTestId('saved-building-detail')
            ).toBeVisible()
            return {
              actual401: rejectedStatus === 401,
              exactlyTwoGets: requests === 2,
              requestCount: requests,
              parsedResponsesCompletingDuringCase: reads
                .slice(start)
                .filter(
                  (r) =>
                    new URL(r.url).pathname ===
                    prefix + '/' + encodeURIComponent(key)
                )
                .map((r) => r.status),
              actualRefresh200: refreshes.length === 1 && refreshes[0] === 200,
              tokenRotated: tokenBefore !== bearer,
              recoveredDetail: (await page.getByRole('alert').count()) === 0,
            }
          } finally {
            page.off('response', observer)
            await context.unroute(detailMatch, handler)
          }
        },
        kind: 'controlled-fault',
      })
      if (values.phase !== 'refresh')
        await check({
          id: 'FAULT-PAGE-FAILURE',
          expected:
            'Later page503 retains current-owner20; invalid cursor422 restarts at page one',
          action: async () => {
            await go('/en/energy/saved-buildings')
            await count(20)
            const match = (url) =>
              url.origin === api &&
              url.pathname === prefix &&
              url.searchParams.has('cursor')
            let status = 503
            const handler = (route) => failure(status)(route)
            await context.route(match, handler)
            try {
              await page
                .getByRole('button', {
                  name: 'Load more buildings',
                  exact: true,
                })
                .click()
              await expect(page.getByRole('alert')).toContainText(
                'The saved-building service is temporarily unavailable.'
              )
              await count(20)
              status = 422
              await page
                .getByRole('button', { name: 'Retry', exact: true })
                .click()
              await expect(
                page.getByText(
                  'Pagination could not continue. Reload the list from the beginning.',
                  { exact: true }
                )
              ).toBeVisible()
              await expect(
                page.getByRole('button', {
                  name: 'Load more buildings',
                  exact: true,
                })
              ).toHaveCount(0)
              await page
                .getByRole('button', { name: 'Retry', exact: true })
                .click()
              await expect(page.getByRole('alert')).toHaveCount(0, {
                timeout: 45000,
              })
              await count(20)
              return {
                retained20: true,
                invalidCursorFeedback: true,
                restartPageOne: true,
              }
            } finally {
              await context.unroute(match, handler)
            }
          },
          kind: 'controlled-fault',
        })
      await go(detailPath)
      await expect(page.getByTestId('saved-building-detail')).toBeVisible({
        timeout: 45000,
      })
    }
    if (values.phase === 'all')
      await check({
        id: 'NEW-SESSION',
        expected:
          'Sign-out invalidates core; genuinely new real session rereads unchanged approved state',
        action: async () => {
          const before = await page.evaluate(
            async () =>
              (await (await fetch('/api/auth/get-session')).json())?.session?.id
          )
          const signout = await signOut()
          const noSession = await page.evaluate(
            async () => (await fetch('/api/userinfo')).status
          )
          await go(detailPath)
          await login('populated')
          await expect(page.getByTestId('saved-building-detail')).toBeVisible({
            timeout: 45000,
          })
          const after = await page.evaluate(
            async () =>
              (await (await fetch('/api/auth/get-session')).json())?.session?.id
          )
          const fresh = await probe(prefix + '/' + encodeURIComponent(key))
          return {
            signout200: signout === 200,
            userinfo401: noSession === 401,
            newSession: !!after && before !== after,
            sameIdentity: fresh.body.saved_id === original.body.saved_id,
            sameRevision: fresh.body.revision === original.body.revision,
            sameTag: fresh.tag === original.tag,
            samePersonal:
              JSON.stringify(fresh.body.overrides) ===
              JSON.stringify(original.body.overrides),
          }
        },
      })
    if (values.extended && !['errors', 'refresh'].includes(values.phase)) {
      const variants = [
        ['FIRST-PAGE', 200],
        ['NEXT-PAGE', 200],
        ['DETAIL', 200],
        ['TOKEN', 200],
        ['FIRST-PAGE', 401],
        ['DETAIL', 403],
        ['DETAIL', 503],
        ['FIRST-PAGE', 0],
        ['TOKEN', 503],
        ['REFRESH', 200],
        ['REFRESH', 503],
      ]
      for (const [index, [kind, outgoingStatus]] of variants.entries())
        await check({
          id: `SAME-DOCUMENT-${kind}-${outgoingStatus}-A-B`,
          expected:
            'Outgoing completion cannot publish A or invalidate B in the original document',
          kind:
            outgoingStatus === 200
              ? 'held-actual-response'
              : 'controlled-fault',
          action: async () => {
            if (index > 0) {
              await signOut()
              await context.clearCookies({ domain: /(^|\.)auth\.avoin\.org$/ })
              await go('/en/energy')
              await login('populated')
            }
            await dismissTip()
            await go(
              kind === 'DETAIL' ? detailPath : '/en/energy/saved-buildings'
            )
            if (kind === 'DETAIL')
              await expect(
                page.getByTestId('saved-building-detail')
              ).toBeVisible({ timeout: 45000 })
            else await count(20)
            const marker = await page.evaluate(() => {
              window.__energyDocument = crypto.randomUUID()
              return window.__energyDocument
            })
            let release, ready, delivered
            const held = new Promise((resolve) => {
              ready = resolve
            })
            const gate = new Promise((resolve) => {
              release = resolve
            })
            const delivery = new Promise((resolve) => {
              delivered = resolve
            })
            let gateTimedOut = false
            const timeout = setTimeout(() => {
              gateTimedOut = true
              ready(0)
              release()
            }, 90000)
            let deliveryRejected = false,
              armed = true,
              heldCookieHeader = false
            const outgoingAuthorizations = new Set([bearer])
            const match = (url) =>
              kind === 'TOKEN'
                ? url.pathname === '/api/auth/get-access-token' &&
                  url.origin === app
                : kind === 'REFRESH'
                  ? url.pathname === '/api/auth/refresh-token' &&
                    url.origin === app
                  : url.origin === api &&
                    url.pathname ===
                      (kind === 'DETAIL'
                        ? prefix + '/' + encodeURIComponent(key)
                        : prefix) &&
                    (kind !== 'NEXT-PAGE' || url.searchParams.has('cursor'))
            let transport
            const fetchHeld = async (route, stripAuth = false) => {
              const request = route.request()
              const headers = await request.allHeaders()
              if (stripAuth) delete headers.authorization
              if (!transport) return route.fetch({ headers, timeout: 45000 })
              const url = new URL(request.url())
              const isRead = url.origin === api && request.method() === 'GET'
              if (!isRead && url.origin !== app) throw new Error('Unexpected race request')
              const upstream = isRead ? apiUpstream : candidateApp.origin
              delete headers['proxy-authorization']
              delete headers['proxy-connection']
              return transport.fetch(upstream + url.pathname + url.search, {
                method: request.method(),
                headers,
                data: request.postDataBuffer() ?? undefined,
                maxRedirects: 0,
              })
            }
            const handler = async (route) => {
              if (!armed || route.request().method() === 'OPTIONS')
                return route.continue()
              armed = false
              try {
                const response = await fetchHeld(route)
                const status = response.status()
                const headers = response.headers()
                heldCookieHeader = !!headers['set-cookie']
                if (kind === 'TOKEN' || kind === 'REFRESH') {
                  const body = await response.json()
                  for (const token of [body.accessToken, body.access_token])
                    if (typeof token === 'string')
                      outgoingAuthorizations.add('Bearer ' + token)
                }
                ready(status)
                await gate
                if (outgoingStatus === 200) {
                  await route.fulfill({ response })
                } else if (outgoingStatus === 0) await route.abort('failed')
                else
                  await route.fulfill({
                    status: outgoingStatus,
                    headers: {
                      'content-type': 'application/json',
                      'cache-control': 'no-store',
                      'access-control-allow-origin': app,
                    },
                    body: '{}',
                  })
              } catch {
                deliveryRejected = true
                ready(0)
              } finally {
                delivered()
              }
            }
            // Force exactly this A read through the actual core refresh path.
            let stripped = false
            const triggerRefresh = async (route) => {
              if (stripped || route.request().method() !== 'GET')
                return route.continue()
              stripped = true
              const response = await fetchHeld(route, true)
              expect(response.status()).toBe(401)
              await route.fulfill({ response })
            }
            const listMatch = (url) =>
              url.origin === api && url.pathname === prefix
            try {
              // Playwright's route.fetch runs in the worker. Chrome's localhost
              // aliases only resolve inside its proxy, so use the same upstreams.
              if (exactCandidate)
                transport = await playwrightRequest.newContext({
                  timeout: 45000,
                })
              if (kind === 'REFRESH')
                await context.route(listMatch, triggerRefresh)
              await context.route(match, handler)
              step = `hold-${kind}`
              await page
                .getByRole('button', {
                  name:
                    kind === 'NEXT-PAGE'
                      ? 'Load more buildings'
                      : kind === 'DETAIL'
                        ? 'Refresh detail'
                        : 'Reload list from the beginning',
                  exact: true,
                })
                .click()
              const status = await held
              expect(status).toBe(200)
              step = 'signout-while-document-alive'
              await signOut()
              await context.clearCookies({ domain: /(^|\.)auth\.avoin\.org$/ })
              // No goto/reload: B logs into the original document through core.
              await login('empty')
              const before = await page.evaluate(async () =>
                (await fetch('/api/userinfo')).json()
              )
              expect(before.sub).toBe(users.empty.id)
              const incomingDispatchStart = privateRequests.length
              release()
              await delivery
              expect(gateTimedOut).toBe(false)
              step = 'verify-incoming-owner-after-settlement'
              if (kind === 'DETAIL') {
                await page.getByRole('link', { name: /Back to Energy Map/ }).click()
                await page
                  .getByTestId('energy-saved-buildings-card')
                  .getByRole('link')
                  .click()
              }
              const empty = page.getByText(
                'No saved buildings yet. Select Add building to get started.',
                { exact: true }
              )
              await expect(empty).toBeVisible({ timeout: 45000 })
              await expect
                .poll(
                  () => page.evaluate(() => window.__energyPendingAuthReads),
                  { timeout: 45000 }
                )
                .toBe(0)
              await page.evaluate(async () => {
                await new Promise(requestAnimationFrame)
                await new Promise(requestAnimationFrame)
              })
              const after = await page.evaluate(async () =>
                (await fetch('/api/userinfo')).json()
              )
              expect(after.sub).toBe(users.empty.id)
              expect(
                privateRequests
                  .slice(incomingDispatchStart)
                  .some((authorization) =>
                    outgoingAuthorizations.has(authorization)
                  )
              ).toBe(false)
              expect(await page.evaluate(() => window.__energyDocument)).toBe(
                marker
              )
              const text = await page.locator('body').innerText()
              expect(records.keys.every((k) => !text.includes(k))).toBe(true)
              expect(text.includes(original.body.display_name)).toBe(false)
              const denied = await probe(prefix + '/' + encodeURIComponent(key))
              expect(denied.status).toBe(404)
              expect(denied.noStore).toBe(true)
              return {
                actualHeld200: true,
                sameDocument: true,
                finalRealBIdentity: true,
                noOutgoingAuthorizationAfterB: true,
                BCollectionPreserved: true,
                noAPayload: true,
                otherOwner404NoStore: true,
                heldCookieHeader: heldCookieHeader
                  ? 'present; preserved without filtering'
                  : 'absent',
                outgoingDelivery: deliveryRejected
                  ? 'browser rejected cancelled request'
                  : outgoingStatus === 0
                    ? 'controlled network rejection settled'
                    : 'route fulfillment settled',
                callbackEvidence:
                  'browser settlement; uncancellable application callbacks separately covered by query/lifecycle integration tests',
              }
            } finally {
              clearTimeout(timeout)
              release()
              if (!armed) await delivery
              try {
                await context.unroute(match, handler)
                if (kind === 'REFRESH')
                  await context.unroute(listMatch, triggerRefresh)
              } finally {
                await transport?.dispose()
              }
            }
          },
        })
    }
  }
  if (values['case-filter'] && selectedCases === 0)
    throw new Error('Case filter selected no required subcase')
  await check({
    id: 'STORAGE',
    expected:
      'Only UI journey metadata persists; no private response operands in web storage',
    action: async () => {
      const storage = await page.evaluate(() =>
        [...Object.values(localStorage), ...Object.values(sessionStorage)].join(
          '\n'
        )
      )
      const privateOperands = [
        ...records.keys,
        ...reads.flatMap((r) => [
          r.body?.saved_id,
          r.body?.next_cursor,
          r.headers.etag,
          r.requestHeaders.authorization?.slice(7),
          ...(r.body?.items ?? []).map((item) => item.saved_id),
        ]),
      ].filter(Boolean)
      const publicSSR = await context.request.get(app + '/en/energy')
      const html = await publicSSR.text()
      const caches = await page.evaluate(async () => {
        const names = await window.caches.keys()
        return (
          await Promise.all(
            names.map(async (name) => {
              const cache = await window.caches.open(name)
              return (await cache.keys()).map((request) => request.url)
            })
          )
        ).flat()
      })
      return {
        noPrivateSSR: privateOperands.every(
          (operand) => !html.includes(operand)
        ),
        noPrivatePublicCache: caches.every(
          (url) => !url.includes('/energy-data/user/buildings')
        ),
        noThirdPartyLeak: privateOperands.every(
          (operand) => !JSON.stringify(thirdPartyRequests).includes(operand)
        ),
        noPrivateMutations: diagnostics.private_mutations === 0,
        noPageErrors: diagnostics.page_errors === 0,
        noKeys: records.keys.every((k) => !storage.includes(k)),
        noBearer:
          (!bearer || !storage.includes(bearer.slice(7))) &&
          reads.every(
            (r) =>
              !r.requestHeaders.authorization ||
              !storage.includes(r.requestHeaders.authorization.slice(7))
          ),
        noRowsOrTags: reads.every(
          (r) =>
            (!r.body?.saved_id || !storage.includes(r.body.saved_id)) &&
            (!r.headers.etag || !storage.includes(r.headers.etag)) &&
            (r.body?.items ?? []).every((i) => !storage.includes(i.saved_id))
        ),
        noCursors: reads.every(
          (r) => !r.body?.next_cursor || !storage.includes(r.body.next_cursor)
        ),
      }
    },
  })
  ledger.diagnostics = diagnostics
  ledger.preflights = preflights
} catch {
  ledger.interrupted = true
  ledger.failure_step = step ?? 'outside-recorded-case'
  process.exitCode = 1
} finally {
  ledger.selected_cases = selectedCases
  ledger.diagnostics = diagnostics
  ledger.preflights = preflights
  try {
    await save()
  } finally {
    try {
      if (page && !page.isClosed()) {
        await cdp?.detach()
        await page.close()
      }
    } finally {
      candidateGate?.stop()
      try {
        await closeOwnedContext()
      } finally {
        try {
          await candidateGate?.drain()
        } finally {
          try {
            await candidateGate?.close()
          } finally {
            try {
              await candidateApp?.close()
            } finally {
              try {
                await browser?.close() // Disconnect only; preserve the service.
              } finally {
                process.off('SIGINT', interrupt)
                process.off('SIGTERM', interrupt)
              }
            }
          }
        }
      }
    }
  }
}
if (ledger.cases.some((row) => row.status === 'FAIL')) process.exitCode = 1
