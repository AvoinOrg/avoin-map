// Actual normal local v5 + sandbox-provider acceptance. No auth/success mocks.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFile, writeFile } from 'node:fs/promises'
import { parseArgs } from 'node:util'
import { pathToFileURL } from 'node:url'
import { parse as parseEnv } from 'dotenv'
import { chromium, expect } from '@playwright/test'
import {
  acquireUtilitiesResources,
  fingerprint,
  privateJson,
} from './energy-utilities/resources.mjs'
import { singleHopContextGet } from './energy-utilities/admission.mjs'
import {
  acceptanceRun,
  candidateOptions,
  prepareAcceptanceEntry,
  qualifyBrowserV5,
  qualifyNormalV5,
} from './energy-utilities/run.mjs'

const { values } = parseArgs({
  options: {
    ...candidateOptions,
    'runtime-dir': { type: 'string' },
    'output-dir': { type: 'string' },
    'browser-client': { type: 'string' },
    'control-dir': { type: 'string' },
  },
})
assert(
  values['runtime-dir'] && values['output-dir'] && values['browser-client']
)
const branchRecordBase = '328cbf18fecc6c4f5336d9114e00dc04606bb488'
const implementationBase = 'd0a2511109524c98684c7e6e14375a7bc5cd34b8'
const control =
  values['control-dir'] ??
  (process.cwd() === '/app'
    ? '/app/.codex-orch'
    : '/workspace/project/.codex-orch')
const {
  checkout: checkoutRecord,
  admit,
  createGuard,
} = await prepareAcceptanceEntry({
  values,
  feature: 'F107.8-completed-renovations-form',
  base: branchRecordBase,
  control,
})
execFileSync('git', ['merge-base', '--is-ancestor', implementationBase, 'HEAD'])
assert(
  (
    await readFile(
      control +
        '/features/F107.8-completed-renovations-form/branch-selection.md',
      'utf8'
    )
  ).includes(implementationBase),
  'Recorded implementation base mismatch'
)
const checkout = {
  ...checkoutRecord,
  branch_record_initial_base: branchRecordBase,
  recorded_base: implementationBase,
}
const users = await privateJson(
  values['runtime-dir'] + '/test-users.private.json'
)
const { keys } = await privateJson(
  values['runtime-dir'] + '/source-acceptance-input.private.json'
)
const env = parseEnv(await readFile('.env', 'utf8'))
assert.equal(env.PUBLIC_MOCK_AUTH_ENABLED, '0')
assert.equal(env.DEV_PORT, '6900')
const app = 'http://localhost:' + env.DEV_PORT
const api = 'http://172.17.0.1:6903'
const browserApi = 'http://localhost:6903'
assert.equal(env.PUBLIC_ENERGY_BUILDING_API_ORIGIN, browserApi)
assert.equal(env.ENERGY_BUILDING_API_ORIGIN, api)
const en = JSON.parse(await readFile('i18n/energiakartta/en.json', 'utf8'))
const fi = JSON.parse(await readFile('i18n/energiakartta/fi.json', 'utf8'))
const backend = await qualifyNormalV5({
  runtimeDir: values['runtime-dir'],
  api,
})
const { connectDevChrome } = await import(
  pathToFileURL(values['browser-client'])
)
const ledger = {
  ...checkout,
  frontend_head: checkout.frontend_commit,
  backend,
  app,
  browser_api: browserApi,
  container_api: api,
  schema: 5,
  evidence:
    'Actual normal local v5 state, real ordinary sandbox provider authentication, dedicated development Chrome, a test-owned raster tile behind the guarded proxy, and explicitly identified injected response faults.',
  cases: [],
  owner_reads: [],
  writes: [],
  cleanup: null,
}
let resources
let step = 'start'
const acceptanceContext = (viewport, options) =>
  resources.context(viewport, options)
const observePageErrors = (page) =>
  page.on('pageerror', (error) => {
    console.error(
      `PAGEERROR ${step}: ${(error.stack || `${error.name}: ${error.message}`).split('\n').slice(0, 5).join('\n')}`
    )
    run.fail('page-error')
  })
const record = async (id, run, kind = 'actual-local') => {
  step = id
  await run()
  ledger.cases.push({ id, kind, status: 'PASS' })
  console.log('PASS ' + id)
}
const form = (page) => page.getByTestId('energy-renovations-form')
const field = (page, name) => page.locator('#energy-renovations-' + name)
const renovationSwitch = (page, copy, category) =>
  form(page).getByRole('switch', {
    name: copy.renovations.category[category],
    exact: true,
  })
const action = (page, copy, category, name) =>
  form(page).getByRole('button', {
    name: `${copy.renovations.category[category]}: ${copy.renovations.action[name]}`,
    exact: true,
  })
const categories = [
  'facade',
  'windows',
  'plumbing',
  'roof',
  'top_floor_insulation',
  'drainage',
  'energy_smart_solutions',
  'energy_storage',
]
const touchPages = new WeakSet()
const activate = (page, locator) =>
  touchPages.has(page) ? locator.tap() : locator.click()
const canonicalFacts = ({ resolved_at: _resolvedAt, ...facts }) => facts
const matchesWrite = (response) => {
  const request = response.request()
  const url = new URL(response.url())
  return (
    ['PUT', 'PATCH'].includes(request.method()) &&
    url.pathname === resources.path.split('?')[0] &&
    url.searchParams.get('personal_schema_version') === '5'
  )
}
const renovationPatch = (renovations) => ({
  schema_version: 5,
  ...(renovations === undefined
    ? { unset: ['scenario_inputs.renovations'] }
    : { set: { scenario_inputs: { renovations } }, unset: [] }),
})
const siblings = (document) =>
  fingerprint({
    ...document,
    scenario_inputs: Object.fromEntries(
      Object.entries(document.scenario_inputs).filter(
        ([key]) => key !== 'renovations'
      )
    ),
  })
const progress = (page) => page.getByTestId('energy-creation-progress')
const formStatus = (page) => form(page).locator('[role="status"]').first()
const completionMarker = (page, copy) =>
  page
    .getByRole('button', { name: copy.creation.consumption, exact: true })
    .locator('svg circle')
const observeWrites = (page) => {
  const requests = []
  page.on('request', (request) => {
    const url = new URL(request.url())
    if (
      ['PUT', 'PATCH'].includes(request.method()) &&
      url.pathname === resources.path.split('?')[0]
    )
      requests.push(request.method())
  })
  return requests
}
const assertOwnerDocument = (document, expected) => {
  assert.equal(document.schema_version, 5)
  assert.equal(document.document_schema_version, 5)
  assert.equal(document.revision, resources.latest.document.revision)
  if (!expected) return document
  if (expected.renovations === undefined)
    assert(
      !Object.hasOwn(document.scenario_inputs, 'renovations'),
      'Authenticated readback retained reset renovations'
    )
  else
    assert.deepEqual(document.scenario_inputs.renovations, expected.renovations)
  if (expected.siblingFingerprint !== undefined)
    assert.equal(siblings(document), expected.siblingFingerprint)
  for (const [path, fields] of Object.entries(expected.provenance ?? {}))
    for (const [field, value] of Object.entries(fields))
      assert.deepEqual(document.field_provenance[path]?.[field], value)
  return document
}
const qualifyOwnerRead = async (response, expected) => {
  const status = response.status()
  ledger.owner_reads.push(status)
  assert.equal(status, 200)
  return assertOwnerDocument(await response.json(), expected)
}
const ownerRead = async (expected) => {
  const readback = await resources.request()
  ledger.owner_reads.push(readback.status)
  assert.equal(readback.status, 200)
  return assertOwnerDocument(readback.document, expected)
}
const save = async (page, body, copy, mode) => {
  const button = form(page).getByRole('button', {
    name: copy.property.save,
    exact: true,
  })
  await expect(button).toBeEnabled()
  guard.arm({ context: page.context(), method: 'PATCH', body, mode })
  if (mode === 'withhold') {
    await activate(page, button)
    await expect.poll(() => guard.pending).toBe(false)
    ledger.writes.push({ method: 'PATCH', status: 'response-withheld' })
    return null
  }
  const responsePromise = page.waitForResponse(matchesWrite)
  await activate(page, button)
  const response = await responsePromise
  ledger.writes.push({
    method: response.request().method(),
    status: response.status(),
  })
  if (!mode) {
    assert.equal(response.status(), 200)
    await expect(button).toBeDisabled()
  }
  return response
}
let identifier
let canonicalBefore
const open = async (
  page,
  language = 'en',
  expectedProgress,
  expectedComplete,
  ownerResponse,
  recoveryCategory = null,
  ownerReadback
) => {
  const copy = language === 'fi' ? fi : en
  step = language + '-creation-route'
  await page.goto(app + '/' + language + '/energy/create-building', {
    waitUntil: 'domcontentloaded',
  })
  await page
    .locator('#energy-identifier-mode')
    .selectOption('permanent_building_identifier')
  await page
    .locator('#energy-lookup-permanent_building_identifier')
    .fill(identifier)
  step = language + '-canonical-lookup'
  await page
    .locator('#energy-lookup-permanent_building_identifier')
    .press('Enter')
  const candidate = page
    .getByTestId('building-lookup')
    .getByRole('button')
    .filter({ hasText: resources.key })
  await expect(candidate).toHaveCount(1)
  step = language + '-canonical-select'
  await candidate.click()
  if (ownerResponse) await qualifyOwnerRead(await ownerResponse, ownerReadback)
  if (recoveryCategory) {
    step = language + '-recovery-read-current'
    const refreshed = page.waitForResponse((response) => {
      const url = new URL(response.url())
      return (
        response.request().method() === 'GET' &&
        url.pathname === resources.path.split('?')[0] &&
        url.searchParams.get('personal_schema_version') === '5'
      )
    })
    await page
      .getByRole('button', { name: copy.creation.read_current, exact: true })
      .click()
    await qualifyOwnerRead(await refreshed, ownerReadback)
    const currentSummary = page.getByText(copy.creation.current_saved, {
      exact: true,
    })
    await currentSummary.click()
    const current = currentSummary.locator('..')
    const acceptedAnswer = current
      .getByTestId('energy-saved-renovations')
      .getByText(copy.renovations.category[recoveryCategory], { exact: true })
      .locator('..')
    await expect(acceptedAnswer).toContainText(copy.renovations.state.completed)
    const useCurrent = page.getByRole('button', {
      name: copy.creation.use_current,
      exact: true,
    })
    await expect(useCurrent).toBeEnabled()
    await useCurrent.click()
  }
  step = language + '-consumption-overview'
  await page
    .getByRole('button', { name: copy.creation.consumption, exact: true })
    .click()
  if (expectedProgress)
    await expect(progress(page)).toHaveText(expectedProgress)
  if (expectedComplete !== undefined)
    await expect(completionMarker(page, copy)).toHaveCount(
      expectedComplete ? 1 : 0
    )
  step = language + '-renovations-open'
  const renovationsSection = page
    .getByRole('button', {
      name: '4. ' + copy.creation.section.renovations,
      exact: true,
    })
    .filter({ visible: true })
    .first()
  if (expectedComplete !== undefined)
    await expect(renovationsSection.locator('..')).toContainText(
      copy.creation[expectedComplete ? 'saved' : 'not_saved']
    )
  await activate(page, renovationsSection)
  await expect(form(page)).toBeVisible()
  if (recoveryCategory)
    await expect(renovationSwitch(page, copy, recoveryCategory)).toBeChecked()
  return copy
}
const back = async (page, copy, expectedProgress) => {
  await activate(
    page,
    form(page).getByRole('button', {
      name: copy.creation.back,
      exact: true,
    })
  )
  await expect(progress(page)).toHaveText(expectedProgress)
}
const reopenEditor = async (
  page,
  language,
  expectedProgress,
  expectedComplete,
  recoveryCategory = null,
  ownerReadback
) => {
  step = language + '-reopen-editor'
  const responsePromise = page.waitForResponse((candidate) => {
    const url = new URL(candidate.url())
    return (
      candidate.request().method() === 'GET' &&
      url.pathname === resources.path.split('?')[0] &&
      url.searchParams.get('personal_schema_version') === '5'
    )
  })
  const copy = await open(
    page,
    language,
    expectedProgress,
    expectedComplete,
    responsePromise,
    recoveryCategory,
    ownerReadback
  )
  step = language + '-reopen-editor-owner-read'
  return copy
}
const exerciseSwitches = async (page, copy, keyboard = false) => {
  step = 'renovations-switch-count'
  await expect(form(page).getByRole('switch')).toHaveCount(8)
  await expect(
    form(page).getByText(copy.renovations.state.unanswered, { exact: true })
  ).toHaveCount(8)
  for (const [index, category] of categories.entries()) {
    step = 'renovations-switch-' + category
    const control = renovationSwitch(page, copy, category)
    if (keyboard && index === 0) {
      await control.focus()
      await control.press('Space')
    } else await activate(page, control)
    await expect(control).toBeChecked()
    await expect(field(page, 'added_insulation_thickness_mm')).toHaveCount(
      category === 'top_floor_insulation' ? 1 : 0
    )
    await expect(field(page, 'execution_year')).toHaveCount(
      category === 'top_floor_insulation' ? 1 : 0
    )
    await activate(page, control)
    await expect(control).not.toBeChecked()
  }
}
const screenshot = async (page, name) => {
  await form(page).screenshot({
    path: values['output-dir'] + '/' + name + '.png',
  })
  const bounds = await form(page).evaluate((node) => ({
    width: node.clientWidth,
    scroll: node.scrollWidth,
  }))
  assert(bounds.scroll <= bounds.width + 1, 'Form horizontal overflow')
}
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
      app,
      api,
      guard,
      detachedCandidate: checkout.branch === 'detached',
      key: keys[0],
      users,
    }),
  writeEvidence: async ({ errors, failure }) => {
    ledger.cleanup = errors.length
      ? errors
      : resources?.created
        ? 'Conditional deletion and typed owner absence confirmed after owned contexts closed'
        : 'No owned row created; owned contexts closed'
    ledger.status = failure || errors.length ? 'FAIL' : 'PASS'
    if (failure) ledger.failure_category = failure
    await writeFile(
      values['output-dir'] + '/result.json',
      JSON.stringify(ledger, null, 2),
      { mode: 0o600 }
    )
  },
  release: () => guard.releaseResponse(),
})

try {
  resources = await run.start()
  const desktopContext = await acceptanceContext({
    width: 1440,
    height: 1020,
  })
  const desktop = await desktopContext.newPage()
  observePageErrors(desktop)
  const desktopWrites = observeWrites(desktop)
  await record('actual-provider-v5-and-served-candidate', async () => {
    step = 'provider-login'
    resources.token = await resources.login(desktop)
    step = 'browser-v5-qualification'
    await qualifyBrowserV5({
      page: desktop,
      browserApi,
      app,
      token: resources.token,
      subject: users.empty.id,
    })
    step = 'served-candidate-admission'
    ledger.served_frontend = await admit({
      guard,
      page: desktop,
      app,
      token: resources.token,
    })
    step = 'canonical-source-read'
    const source = await fetch(
      api + '/energy-data/buildings/' + encodeURIComponent(resources.key),
      { signal: AbortSignal.timeout(15_000), redirect: 'error' }
    )
    assert.equal(source.status, 200)
    const canonical = await source.json()
    canonicalBefore = canonicalFacts(canonical)
    identifier = canonical.identity.permanent_building_identifier
    assert(identifier)
    step = 'canonical-required-inputs'
    const required = {
      main_purpose: canonical.details.main_purpose ?? '01',
      construction_year: canonical.details.construction_year ?? 2000,
      floor_area: canonical.details.floor_area ?? 100,
      heating_method: canonical.details.heating_method ?? '01',
    }
    step = 'three-section-seed'
    await resources.request({
      method: 'PUT',
      body: {
        schema_version: 5,
        overrides: required,
        scenario_inputs: {
          utilities: {
            electricity: {
              grid_import_kwh: 0,
              calendar_year: new Date().getUTCFullYear() - 1,
            },
          },
          systems: {
            defaults_version: 'hvac-inputs-2026-10-31.1',
            equipment: { solar_panels_installed: false },
          },
        },
      },
    })
    step = 'three-section-seed-readback'
    assert.equal(
      resources.latest.document.input_status.property.completeness,
      'complete'
    )
    assert.equal(
      resources.latest.document.input_status.systems.completeness,
      'complete'
    )
    assert(
      !Object.hasOwn(resources.latest.document.scenario_inputs, 'renovations')
    )
  })

  let expectedDesktop
  let expectedDesktopReadback
  await record(
    'desktop-eight-switches-details-validation-and-save',
    async () => {
      step = 'desktop-open-unanswered'
      const copy = await open(desktop, 'en', '3/4 sections complete', false)
      const before = resources.latest.tag
      step = 'desktop-exercise-switches'
      await exerciseSwitches(desktop, copy, true)
      assert.equal(
        resources.latest.tag,
        before,
        'Switches must not save implicitly'
      )
      step = 'desktop-explicit-states'
      await action(desktop, copy, 'windows', 'unknown').click()
      await action(desktop, copy, 'plumbing', 'clear').click()
      await action(desktop, copy, 'plumbing', 'no_work').click()
      await action(desktop, copy, 'energy_storage', 'clear').click()
      await renovationSwitch(desktop, copy, 'facade').click()
      await renovationSwitch(desktop, copy, 'roof').click()
      await renovationSwitch(desktop, copy, 'top_floor_insulation').click()
      await renovationSwitch(desktop, copy, 'energy_smart_solutions').click()
      await field(desktop, 'added_insulation_thickness_mm').fill('230.5')
      await field(desktop, 'execution_year').fill(
        String(new Date().getUTCFullYear())
      )
      step = 'desktop-hidden-detail-clear'
      await renovationSwitch(desktop, copy, 'top_floor_insulation').click()
      await renovationSwitch(desktop, copy, 'top_floor_insulation').click()
      await expect(field(desktop, 'added_insulation_thickness_mm')).toHaveValue(
        ''
      )
      await expect(field(desktop, 'execution_year')).toHaveValue('')
      step = 'desktop-invalid-details'
      const writesBeforeInvalid = desktopWrites.length
      await field(desktop, 'added_insulation_thickness_mm').fill('-')
      await field(desktop, 'execution_year').fill(
        String(new Date().getUTCFullYear() + 1)
      )
      await renovationSwitch(desktop, copy, 'roof').click()
      await expect(field(desktop, 'added_insulation_thickness_mm')).toHaveValue(
        '-'
      )
      await expect(
        field(desktop, 'added_insulation_thickness_mm')
      ).toHaveAttribute('aria-invalid', 'true')
      await expect(field(desktop, 'execution_year')).toHaveAttribute(
        'aria-invalid',
        'true'
      )
      await expect(
        form(desktop).getByRole('button', {
          name: copy.property.save,
          exact: true,
        })
      ).toBeDisabled()
      assert.equal(
        desktopWrites.length,
        writesBeforeInvalid,
        'Invalid desktop details must issue zero writes'
      )
      assert.equal(
        resources.latest.tag,
        before,
        'Invalid details must not write'
      )
      assert.equal(guard.pending, false)
      step = 'desktop-correct-details'
      await renovationSwitch(desktop, copy, 'roof').click()
      await field(desktop, 'added_insulation_thickness_mm').fill('230.5')
      await field(desktop, 'execution_year').fill(
        String(new Date().getUTCFullYear())
      )
      expectedDesktop = {
        facade: { completed: true },
        windows: null,
        plumbing: { completed: false },
        roof: { completed: true },
        top_floor_insulation: {
          completed: true,
          added_insulation_thickness_mm: 230.5,
          execution_year: new Date().getUTCFullYear(),
        },
        drainage: { completed: false },
        energy_smart_solutions: { completed: true },
      }
      expectedDesktopReadback = {
        renovations: expectedDesktop,
        provenance: {
          'scenario_inputs.renovations.windows.completed': {
            origin: 'user',
            status: 'user_unknown',
            source: 'scenario_inputs.renovations.windows',
            is_override: true,
          },
          'scenario_inputs.renovations.plumbing.completed': {
            origin: 'user',
            status: 'available',
            source: 'scenario_inputs.renovations.plumbing.completed',
            is_override: true,
          },
          'scenario_inputs.renovations.energy_storage.completed': {
            origin: 'unavailable',
            status: 'missing',
            reason: 'no_personal_default',
            source: null,
            is_override: false,
          },
        },
      }
      await screenshot(desktop, 'desktop-renovations')
      step = 'desktop-save'
      await save(desktop, renovationPatch(expectedDesktop), copy)
      step = 'desktop-owner-readback'
      await ownerRead(expectedDesktopReadback)
      step = 'desktop-progress-four'
      await back(desktop, copy, '4/4 sections complete')
      await expect(completionMarker(desktop, copy)).toHaveCount(1)
    }
  )

  const siblingFingerprint = siblings(resources.latest.document)
  await record(
    'desktop-reload-conflict-and-lost-response',
    async () => {
      step = 'desktop-saved-reopen'
      const copy = await reopenEditor(
        desktop,
        'en',
        '4/4 sections complete',
        true,
        null,
        { ...expectedDesktopReadback, siblingFingerprint }
      )
      step = 'desktop-saved-editor-values'
      await expect(field(desktop, 'added_insulation_thickness_mm')).toHaveValue(
        '230.5'
      )
      await expect(formStatus(desktop)).toContainText(copy.creation.saved)
      step = 'desktop-local-conflict-edit'
      await renovationSwitch(desktop, copy, 'facade').click()
      const competing = {
        ...expectedDesktop,
        energy_storage: { completed: true },
      }
      step = 'desktop-competing-revision'
      await resources.request({
        method: 'PATCH',
        headers: { 'If-Match': resources.latest.tag },
        body: renovationPatch(competing),
      })
      step = 'desktop-conflict-refresh'
      await form(desktop)
        .getByRole('button', { name: copy.creation.back, exact: true })
        .click()
      await desktop
        .getByRole('button', {
          name: '4. ' + copy.creation.section.renovations,
          exact: true,
        })
        .filter({ visible: true })
        .first()
        .click()
      step = 'desktop-conflict-read-current'
      await desktop
        .getByRole('button', { name: copy.creation.read_current, exact: true })
        .click()
      step = 'desktop-conflict-notice'
      await expect(
        desktop
          .locator('p')
          .filter({ hasText: copy.renovations.reconcile_notice })
      ).toBeVisible()
      step = 'desktop-current-saved-expand'
      const currentSummary = desktop.getByText(copy.creation.current_saved, {
        exact: true,
      })
      await currentSummary.click()
      step = 'desktop-competing-values-visible'
      const current = currentSummary.locator('..')
      const energyStorage = current
        .getByTestId('energy-saved-renovations')
        .getByText(copy.renovations.category.energy_storage, { exact: true })
        .locator('..')
      await expect(energyStorage).toContainText(
        copy.renovations.state.completed
      )
      step = 'desktop-use-current'
      await desktop
        .getByRole('button', { name: copy.creation.use_current, exact: true })
        .click()
      await expect(
        renovationSwitch(desktop, copy, 'energy_storage')
      ).toBeChecked()
      await expect(field(desktop, 'execution_year')).toHaveValue(
        String(new Date().getUTCFullYear())
      )
      step = 'desktop-reconciled-edit'
      await renovationSwitch(desktop, copy, 'energy_smart_solutions').click()
      await expect(
        form(desktop).getByRole('button', {
          name: copy.property.save,
          exact: true,
        })
      ).toBeEnabled()
      const reconciled = {
        ...competing,
        energy_smart_solutions: { completed: false },
      }
      step = 'desktop-lost-response-save'
      await save(desktop, renovationPatch(reconciled), copy, 'withhold')
      step = 'desktop-lost-response-adopt'
      const adopt = desktop.getByRole('button', {
        name: copy.creation.use_current,
        exact: true,
      })
      await expect(adopt).toBeEnabled()
      await adopt.click()
      assert.deepEqual(
        resources.latest.document.scenario_inputs.renovations,
        reconciled
      )
      assert.equal(siblings(resources.latest.document), siblingFingerprint)
    },
    'Actual local PATCH with its accepted response intentionally withheld'
  )

  await record('desktop-reset-removes-only-renovations', async () => {
    const copy = en
    await form(desktop)
      .getByRole('button', { name: copy.renovations.reset, exact: true })
      .click()
    await save(desktop, renovationPatch(undefined), copy)
    const resetReadback = { renovations: undefined, siblingFingerprint }
    await ownerRead(resetReadback)
    await back(desktop, copy, '3/4 sections complete')
    await expect(completionMarker(desktop, copy)).toHaveCount(0)
    await reopenEditor(
      desktop,
      'en',
      '3/4 sections complete',
      false,
      null,
      resetReadback
    )
    await expect(formStatus(desktop)).toContainText(copy.creation.not_saved)
  })

  await record(
    'mobile-fi-switches-validation-save-reopen-reset-and-cancel',
    async () => {
      const mobileContext = await acceptanceContext(
        {
          width: 380,
          height: 900,
        },
        {
          hasTouch: true,
          isMobile: true,
        }
      )
      try {
        const mobile = await mobileContext.newPage()
        touchPages.add(mobile)
        observePageErrors(mobile)
        const mobileWrites = observeWrites(mobile)
        await resources.login(mobile)
        const copy = await open(mobile, 'fi', '3/4 osiota valmiina', false)
        await exerciseSwitches(mobile, copy)
        await renovationSwitch(mobile, copy, 'roof').tap()
        await form(mobile)
          .getByRole('button', { name: copy.creation.cancel, exact: true })
          .tap()
        await expect(
          mobile.getByText(copy.creation.leave_title, { exact: true })
        ).toBeVisible()
        await mobile
          .getByRole('button', { name: copy.creation.stay, exact: true })
          .tap()
        await expect(form(mobile)).toBeVisible()
        await renovationSwitch(mobile, copy, 'top_floor_insulation').tap()
        await field(mobile, 'added_insulation_thickness_mm').fill('150')
        await field(mobile, 'execution_year').fill(
          String(new Date().getUTCFullYear())
        )
        await renovationSwitch(mobile, copy, 'top_floor_insulation').tap()
        await renovationSwitch(mobile, copy, 'top_floor_insulation').tap()
        await expect(
          field(mobile, 'added_insulation_thickness_mm')
        ).toHaveValue('')
        await expect(field(mobile, 'execution_year')).toHaveValue('')
        const writesBeforeInvalid = mobileWrites.length
        await field(mobile, 'added_insulation_thickness_mm').fill('-1')
        await field(mobile, 'execution_year').fill(
          String(new Date().getUTCFullYear() + 1)
        )
        await expect(
          field(mobile, 'added_insulation_thickness_mm')
        ).toHaveAttribute('aria-invalid', 'true')
        await expect(field(mobile, 'execution_year')).toHaveAttribute(
          'aria-invalid',
          'true'
        )
        await expect(
          form(mobile).getByRole('button', {
            name: copy.property.save,
            exact: true,
          })
        ).toBeDisabled()
        assert.equal(
          mobileWrites.length,
          writesBeforeInvalid,
          'Invalid mobile details must issue zero writes'
        )
        await field(mobile, 'added_insulation_thickness_mm').fill('0')
        await field(mobile, 'execution_year').fill(
          String(new Date().getUTCFullYear())
        )
        const mobileAnswers = {
          facade: { completed: false },
          windows: { completed: false },
          plumbing: { completed: false },
          roof: { completed: true },
          top_floor_insulation: {
            completed: true,
            added_insulation_thickness_mm: 0,
            execution_year: new Date().getUTCFullYear(),
          },
          drainage: { completed: false },
          energy_smart_solutions: { completed: false },
          energy_storage: { completed: false },
        }
        const mobileReadback = {
          renovations: mobileAnswers,
          siblingFingerprint,
          provenance: {
            'scenario_inputs.renovations.top_floor_insulation.added_insulation_thickness_mm':
              {
                origin: 'user',
                status: 'available',
                source:
                  'scenario_inputs.renovations.top_floor_insulation.added_insulation_thickness_mm',
                is_override: true,
              },
          },
        }
        await screenshot(mobile, 'mobile-renovations-fi')
        await save(mobile, renovationPatch(mobileAnswers), copy)
        await ownerRead(mobileReadback)
        await back(mobile, copy, '4/4 osiota valmiina')
        await expect(completionMarker(mobile, copy)).toHaveCount(1)
        await reopenEditor(
          mobile,
          'fi',
          '4/4 osiota valmiina',
          true,
          null,
          mobileReadback
        )
        await expect(
          field(mobile, 'added_insulation_thickness_mm')
        ).toHaveValue('0')
        await expect(formStatus(mobile)).toContainText(copy.creation.saved)
        await form(mobile)
          .getByRole('button', { name: copy.renovations.reset, exact: true })
          .tap()
        await save(mobile, renovationPatch(undefined), copy)
        const resetReadback = { renovations: undefined, siblingFingerprint }
        await ownerRead(resetReadback)
        await back(mobile, copy, '3/4 osiota valmiina')
        await expect(completionMarker(mobile, copy)).toHaveCount(0)
        await reopenEditor(
          mobile,
          'fi',
          '3/4 osiota valmiina',
          false,
          null,
          resetReadback
        )
        await expect(formStatus(mobile)).toContainText(copy.creation.not_saved)
        assert.equal(siblings(resources.latest.document), siblingFingerprint)
      } finally {
        await resources.closeContext(mobileContext)
      }
    }
  )

  await record('actual-inflight-session-expiry-and-no-replay', async () => {
    const expiryContext = await acceptanceContext({
      width: 1440,
      height: 1020,
    })
    try {
      const expiry = await expiryContext.newPage()
      observePageErrors(expiry)
      const privateWrites = observeWrites(expiry)
      await resources.login(expiry)
      const copy = await open(expiry, 'en', '3/4 sections complete', false)
      await renovationSwitch(expiry, copy, 'roof').click()
      const body = renovationPatch({ roof: { completed: true } })
      guard.arm({ context: expiryContext, method: 'PATCH', body, mode: 'hold' })
      await form(expiry)
        .getByRole('button', { name: copy.property.save, exact: true })
        .click()
      await expect.poll(() => guard.responseHeld).toBe(true)
      assert.deepEqual(privateWrites, ['PATCH'])
      const cookie = (await expiryContext.cookies(app)).find(
        (candidate) => candidate.name === 'better-auth.session_token'
      )
      assert(cookie)
      await expiryContext.addCookies([
        { ...cookie, expires: Math.floor(Date.now() / 1000) + 1 },
      ])
      await expect
        .poll(async () => {
          const response = await singleHopContextGet({
            context: expiryContext,
            app,
            appUpstream: resources.appUpstream,
            url: app + '/api/auth/get-session',
          })
          return (await response.json()) === null
        })
        .toBe(true)
      await expiry.evaluate(async () => {
        const { notifyAuthSessionChanged } =
          await import('/src/common/auth/client.tsx')
        notifyAuthSessionChanged()
      })
      await expect(form(expiry)).toHaveCount(0)
      await expect(
        expiry
          .getByRole('button', {
            name: /^(Sign in to view saved buildings|Sign in)$/,
          })
          .last()
      ).toBeVisible()
      guard.releaseResponse()
      await expect.poll(() => guard.pending).toBe(false)
      await expect(form(expiry)).toHaveCount(0)
      const acceptedRevision = resources.latest.document.revision
      const reauthenticated = await resources.login(expiry)
      const readback = await resources.request({ token: reauthenticated })
      assert.equal(readback.document.revision, acceptedRevision)
      assert.deepEqual(readback.document.scenario_inputs.renovations, {
        roof: { completed: true },
      })
      await reopenEditor(expiry, 'en', '4/4 sections complete', true, 'roof', {
        renovations: { roof: { completed: true } },
        siblingFingerprint,
      })
      await expect(formStatus(expiry)).toContainText(copy.creation.saved)
      assert.deepEqual(
        privateWrites,
        ['PATCH'],
        'Expired save was replayed after reauthentication or reopen'
      )
    } finally {
      guard.releaseResponse()
      await resources.closeContext(expiryContext)
    }
  })

  await record('same-context-account-switch-isolation', async () => {
    const otherContext = await acceptanceContext({
      width: 1440,
      height: 1020,
    })
    try {
      const other = await otherContext.newPage()
      observePageErrors(other)
      await resources.login(other)
      const copy = await open(other, 'en', '4/4 sections complete', true)
      await renovationSwitch(other, copy, 'facade').click()
      await expect(formStatus(other)).toContainText(copy.creation.unsaved)
      await other
        .getByRole('button', { name: 'My profile', exact: true })
        .filter({ visible: true })
        .last()
        .click()
      await other
        .getByRole('menuitem', { name: 'Sign out', exact: true })
        .click()
      await expect(form(other)).toHaveCount(0)
      await otherContext.clearCookies({ domain: /(^|\.)auth\.avoin\.org$/ })
      const token = await resources.login(other, 'populated', false)
      assert.equal((await resources.request({ token })).status, 404)
      await open(other)
      await expect(form(other).getByRole('switch')).toHaveCount(8)
      await expect(
        form(other).getByText(copy.renovations.state.unanswered, {
          exact: true,
        })
      ).toHaveCount(8)
      await expect(renovationSwitch(other, copy, 'facade')).not.toBeChecked()
    } finally {
      await resources.closeContext(otherContext)
    }
  })

  await record('public-canonical-facts-unchanged', async () => {
    const source = await fetch(
      api + '/energy-data/buildings/' + encodeURIComponent(resources.key),
      { signal: AbortSignal.timeout(15_000), redirect: 'error' }
    )
    assert.equal(source.status, 200)
    assert.deepEqual(canonicalFacts(await source.json()), canonicalBefore)
  })
} catch (error) {
  console.error(
    `ERROR ${step}: ${(error.stack || `${error.name}: ${error.message}`).split('\n').slice(0, 6).join('\n')}`
  )
  ledger.cases.push({
    id: step,
    status: 'FAIL',
    error: 'Bounded assertion or interaction failed; private operands withheld',
  })
  console.error('FAIL ' + step)
  run.fail(error.name)
} finally {
  try {
    const { errors, failure } = await run.finish()
    if (failure || errors.length) process.exitCode = 1
  } finally {
    run.unregister()
  }
}
