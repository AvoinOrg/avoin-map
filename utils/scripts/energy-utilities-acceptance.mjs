// Actual normal local v5 + sandbox-provider acceptance. No auth/success mocks.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFile, writeFile } from 'node:fs/promises'
import { parseArgs } from 'node:util'
import { pathToFileURL } from 'node:url'
import { parse as parseEnv } from 'dotenv'
import { chromium, expect } from '@playwright/test'
import {
  acquireUtilitiesResources,
  fingerprint,
  privateJson,
  siblings,
} from './energy-utilities/resources.mjs'
import { singleHopContextGet } from './energy-utilities/admission.mjs'
import {
  acceptanceRun,
  candidateOptions,
  qualifyBrowserV5,
  qualifyNormalV5,
  prepareUtilitiesEntry,
} from './energy-utilities/run.mjs'

const { values } = parseArgs({
  options: {
    ...candidateOptions,
    'runtime-dir': { type: 'string' },
    'output-dir': { type: 'string' },
    'browser-client': { type: 'string' },
  },
})
assert(
  values['runtime-dir'] && values['output-dir'] && values['browser-client']
)
const { checkout, admit, createGuard } = await prepareUtilitiesEntry({ values })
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
  candidate_sha256: Object.fromEntries(
    await Promise.all(
      [
        'src/applets/energy/common/buildingCreation/controller.ts',
        'src/applets/energy/common/savedBuildings/lifecycle.ts',
        'src/runtime/auth/providerBinding.ts',
        'utils/scripts/energy-utilities/admission.mjs',
        'utils/scripts/energy-utilities/chrome-requests.mjs',
        'utils/scripts/energy-utilities-acceptance.mjs',
      ].map(async (path) => [
        path,
        createHash('sha256')
          .update(await readFile(path))
          .digest('hex'),
      ])
    )
  ),
  backend,
  topology:
    'Dedicated Chrome with an isolated, authenticated HTTP request proxy per context',
  app,
  browser_api: browserApi,
  container_api: api,
  schema: 5,
  evidence:
    'Actual local v5 state and normal frontend; real ordinary sandbox provider authentication. Fault cases explicitly simulated.',
  cases: [],
  owner_reads: [],
  cleanup: null,
}
let resources = null
let step = 'start'
const record = async (id, run, kind = 'actual-local') => {
  step = id
  await run()
  ledger.cases.push({ id, kind, status: 'PASS' })
  console.log('PASS ' + id)
}
const form = (page) => page.getByTestId('energy-utilities-form')
const formStatus = (page) => form(page).locator('[role="status"]').first()
const field = (page, name) => page.locator('#energy-utilities-' + name)
const statusButton = (page, copy, name, status) =>
  form(page).getByRole('button', {
    name: `${copy.utilities.field[name]}: ${copy.utilities.status[status]}`,
    exact: true,
  })
const writes = []
const matches = (response) => {
  assert(resources)
  const request = response.request(),
    url = new URL(response.url())
  return (
    ['PUT', 'PATCH'].includes(request.method()) &&
    url.pathname === resources.path.split('?')[0] &&
    url.searchParams.get('personal_schema_version') === '5'
  )
}
const utilityPatch = (utilities) => ({
  schema_version: 5,
  ...(utilities === undefined
    ? { unset: ['scenario_inputs.utilities'] }
    : { set: { scenario_inputs: { utilities } }, unset: [] }),
})
const present = () => resources.latest.document.scenario_inputs.utilities
const withElectricity = (amount) => ({
  ...present(),
  electricity: { ...present()?.electricity, grid_import_kwh: amount },
})
const save = async (page, body, copy = en) => {
  const method = resources.latest ? 'PATCH' : 'PUT'
  const button = form(page).getByRole('button', {
    name: copy.property.save,
    exact: true,
  })
  await expect(button).toBeEnabled()
  guard.arm({ context: page.context(), method, body })
  const [response] = await Promise.all([
    page.waitForResponse(matches),
    button.click(),
  ])
  writes.push({
    method: response.request().method(),
    status: response.status(),
  })
  assert.equal(response.status(), method === 'PUT' ? 201 : 200)
  await expect(
    form(page).getByRole('button', { name: copy.property.save, exact: true })
  ).toBeDisabled()
  if ([200, 201].includes(response.status()))
    await expect(formStatus(page)).toContainText(copy.creation.saved)
  return response
}
let identifier
const open = async (page, language = 'en', overviewStatus) => {
  const copy = language === 'fi' ? fi : en
  step = 'open-route'
  await page.goto(app + '/' + language + '/energy/create-building', {
    waitUntil: 'domcontentloaded',
  })
  await page
    .locator('#energy-identifier-mode')
    .selectOption('permanent_building_identifier')
  step = 'fill-canonical-identifier'
  await page
    .locator('#energy-lookup-permanent_building_identifier')
    .fill(identifier)
  await page
    .locator('#energy-lookup-permanent_building_identifier')
    .press('Enter')
  const candidate = page
    .getByTestId('building-lookup')
    .getByRole('button')
    .filter({ hasText: resources.key })
  step = 'canonical-lookup-candidate'
  await expect(candidate).toHaveCount(1)
  step = 'canonical-lookup-selection'
  await candidate.click()
  step = 'open-consumption-overview'
  await page
    .getByRole('button', { name: copy.creation.consumption, exact: true })
    .click()
  const sectionsIntro = page
    .locator('p')
    .filter({ hasText: copy.creation.sections_intro })
  await expect(sectionsIntro).toHaveCount(1)
  await expect(sectionsIntro).toBeVisible()
  const utilitiesSection = page
    .getByRole('button', {
      name: '3. ' + copy.creation.section.utilities,
      exact: true,
    })
    .filter({ visible: true })
    .first()
  if (overviewStatus)
    await expect(utilitiesSection.locator('..')).toContainText(
      copy.creation[overviewStatus]
    )
  step = 'select-utilities'
  await utilitiesSection.click()
  step = 'utilities-form-visible'
  await expect(form(page)).toBeVisible()
  step = 'utilities-personal-provenance-visible'
  await expect(formStatus(page)).toContainText(copy.utilities.personal_notice)
  return copy
}
const reopen = async (page, language = 'en') => {
  assert(resources)
  step = 'saved-detail-navigation'
  const [response] = await Promise.all([
    page.waitForResponse(
      (candidate) =>
        candidate.request().method() === 'GET' &&
        new URL(candidate.url()).pathname === resources.path.split('?')[0] &&
        new URL(candidate.url()).searchParams.get('personal_schema_version') ===
          '5',
      { timeout: 15_000 }
    ),
    page.goto(
      app +
        '/' +
        language +
        '/energy/saved-building?' +
        new URLSearchParams({ building_key: resources.key }),
      { waitUntil: 'domcontentloaded' }
    ),
  ])
  step = 'saved-detail-owner-read'
  ledger.owner_reads.push(response.status())
  assert.equal(response.status(), 200)
  step = 'saved-detail-utilities-visible'
  await expect(page.getByTestId('energy-saved-utilities')).toBeVisible()
}
const snapshot = async (page, name) => {
  // Only the scoped synthetic form; avoid canonical/private identifiers and login.
  await form(page).screenshot({
    path: values['output-dir'] + '/' + name + '.png',
  })
  const bounds = await form(page).evaluate((node) => ({
    width: node.clientWidth,
    scroll: node.scrollWidth,
  }))
  assert(bounds.scroll <= bounds.width + 1, 'Form horizontal overflow')
}
const snapshotActions = async (page, name, copy) => {
  const reset = form(page).getByRole('button', {
    name: copy.utilities.reset,
    exact: true,
  })
  const saveButton = form(page).getByRole('button', {
    name: copy.property.save,
    exact: true,
  })
  await reset.scrollIntoViewIfNeeded()
  await expect(reset).toBeVisible()
  await expect(saveButton).toBeVisible()
  await snapshot(page, name)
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
        ? 'Conditional deletion and typed owner absence confirmed after closing owned contexts'
        : 'No owned row created, owned contexts closed'
    ledger.writes = writes
    ledger.status = failure || errors.length ? 'FAIL' : 'PASS'
    if (failure) ledger.failure_category = failure
    await writeFile(
      values['output-dir'] + '/result.json',
      JSON.stringify(ledger, null, 2),
      { mode: 0o600 }
    )
  },
})
try {
  resources = await run.start()
  const context = await resources.context({ width: 1440, height: 1020 })
  const page = await context.newPage()
  page.on('dialog', (dialog) => dialog.accept())
  await record('signed-out-gating', async () => {
    step = 'signed-out-navigation'
    const response = await page.goto(app + '/en/energy/create-building', {
      waitUntil: 'domcontentloaded',
    })
    assert.equal(response?.status(), 200)
    step = 'signed-out-form-absence'
    await expect(form(page)).toHaveCount(0)
    step = 'signed-out-sign-in-visible'
    await expect(
      page
        .getByRole('button', {
          name: /^(Sign in to view saved buildings|Sign in)$/,
        })
        .last()
    ).toBeVisible({ timeout: 15_000 })
  })
  await record('real-provider-and-v5-browser-route', async () => {
    resources.token = await resources.login(page)
    await qualifyBrowserV5({
      page,
      browserApi,
      app,
      token: resources.token,
      subject: users.empty.id,
    })
    ledger.served_frontend = await admit({
      guard,
      page,
      app,
      token: resources.token,
    })
    const source = await fetch(
      api + '/energy-data/buildings/' + encodeURIComponent(resources.key),
      {
        redirect: 'error',
        credentials: 'omit',
        signal: AbortSignal.timeout(15000),
      }
    )
    assert.equal(source.status, 200)
    const canonical = await source.json()
    identifier = canonical.identity.permanent_building_identifier
    assert(
      identifier,
      'Canonical handoff has no identifier for actual selection'
    )
  })
  await record('desktop-optional-inputs-and-no-implicit-write', async () => {
    await open(page, 'en', 'not_saved')
    assert.equal((await resources.request()).status, 404)
    for (const name of [
      'electricity_amount',
      'electricity_year',
      'water_amount',
      'water_year',
    ])
      await expect(field(page, name)).toHaveValue('')
    await expect(field(page, 'electricity_amount')).toHaveAttribute(
      'inputmode',
      'decimal'
    )
    await expect(field(page, 'electricity_year')).toHaveAttribute(
      'inputmode',
      'numeric'
    )
    await expect(formStatus(page)).toContainText(en.creation.not_saved)
    const hint = statusButton(page, en, 'electricity_amount', 'missing')
    await hint.focus()
    await hint.press('Enter')
    await expect(page.getByTestId('onboarding-panel-ready')).toContainText(
      en.utilities.status.missing
    )
    await page.keyboard.press('Escape')
    await expect(hint).toBeFocused()
    await snapshot(page, 'desktop-empty')
    await field(page, 'electricity_amount').fill('0')
    await field(page, 'electricity_year').fill('2025')
    await field(page, 'water_amount').fill('456.25')
    await field(page, 'water_year').fill('2024')
    await expect(formStatus(page)).toContainText(en.creation.unsaved)
    await expect(
      statusButton(page, en, 'electricity_amount', 'personal')
    ).toBeVisible()
    await snapshot(page, 'desktop-edited')
    await snapshotActions(page, 'desktop-actions', en)
    await form(page)
      .getByRole('button', { name: en.creation.back, exact: true })
      .click()
    const utilitiesSection = page
      .getByRole('button', {
        name: '3. ' + en.creation.section.utilities,
        exact: true,
      })
      .filter({ visible: true })
      .first()
    await expect(utilitiesSection.locator('..')).toContainText(
      en.creation.unsaved
    )
    await utilitiesSection.click()
    await expect(form(page)).toBeVisible()
  })
  await record('conditional-ui-create-and-sibling-seed', async () => {
    const response = await save(page, {
      schema_version: 5,
      scenario_inputs: {
        utilities: {
          electricity: { grid_import_kwh: 0, calendar_year: 2025 },
          water: { supplied_volume_m3: 456.25, calendar_year: 2024 },
        },
      },
    })
    assert.equal(response.status(), 201)
    assert.equal(response.request().headers()['if-none-match'], '*')
    assert.deepEqual(resources.latest.document.scenario_inputs.utilities, {
      electricity: { grid_import_kwh: 0, calendar_year: 2025 },
      water: { supplied_volume_m3: 456.25, calendar_year: 2024 },
    })
    await resources.request({
      method: 'PATCH',
      headers: { 'If-Match': resources.latest.tag },
      body: {
        schema_version: 5,
        display_name: 'Utilities acceptance (temporary)',
        set: {
          overrides: { floor_area: 0 },
          scenario_inputs: {
            resident_count: null,
            systems: {
              defaults_version: 'hvac-inputs-2026-10-31.1',
              equipment: { solar_panels_installed: false },
            },
            renovations: { facade: { completed: false } },
          },
        },
      },
    })
    await open(page, 'en', 'saved')
    await expect(field(page, 'electricity_amount')).toHaveValue('0')
    await snapshot(page, 'desktop-saved')
  })
  const siblingFingerprint = siblings(resources.latest.document)
  await record('invalid-buffers-and-independent-zero-fraction', async () => {
    const previous = resources.latest.tag
    for (const raw of ['-1', '1e309', '9007199254740993']) {
      await field(page, 'electricity_amount').fill(raw)
      await expect(field(page, 'electricity_amount')).toHaveAttribute(
        'aria-invalid',
        'true'
      )
      await expect(
        statusButton(page, en, 'electricity_amount', 'invalid')
      ).toBeVisible()
      await expect(
        form(page).getByRole('button', { name: en.property.save, exact: true })
      ).toBeDisabled()
    }
    await field(page, 'electricity_amount').fill('12.5')
    for (const raw of [
      '0',
      '2025.0',
      '2e3',
      String(new Date().getUTCFullYear()),
      String(new Date().getUTCFullYear() + 1),
    ]) {
      await field(page, 'electricity_year').fill(raw)
      await expect(field(page, 'electricity_year')).toHaveAttribute(
        'aria-invalid',
        'true'
      )
    }
    await snapshot(page, 'desktop-invalid')
    assert.equal((await resources.request()).tag, previous)
    await field(page, 'electricity_year').fill('')
    await save(
      page,
      utilityPatch({
        ...withElectricity(12.5),
        electricity: { grid_import_kwh: 12.5, calendar_year: null },
      })
    )
    assert.deepEqual(
      resources.latest.document.scenario_inputs.utilities.electricity,
      { grid_import_kwh: 12.5, calendar_year: null }
    )
    assert.equal(siblings(resources.latest.document), siblingFingerprint)
    await reopen(page)
    await expect(page.getByTestId('energy-saved-utilities')).toContainText(
      en.utilities.status.unknown
    )
    await open(page)
  })
  await record(
    'desktop-reset-and-independent-year-only-amount-only',
    async () => {
      await form(page)
        .getByRole('button', { name: en.utilities.reset, exact: true })
        .click()
      await save(page, utilityPatch(undefined))
      assert(
        !Object.hasOwn(resources.latest.document.scenario_inputs, 'utilities')
      )
      assert.equal(siblings(resources.latest.document), siblingFingerprint)
      await reopen(page)
      await expect(page.getByTestId('energy-saved-utilities')).toContainText(
        en.utilities.status.missing
      )
      await open(page)
      await field(page, 'electricity_amount').fill('0')
      await field(page, 'water_year').fill('2024')
      await save(
        page,
        utilityPatch({
          electricity: { grid_import_kwh: 0 },
          water: { calendar_year: 2024 },
        })
      )
      assert.deepEqual(resources.latest.document.scenario_inputs.utilities, {
        electricity: { grid_import_kwh: 0 },
        water: { calendar_year: 2024 },
      })
      await reopen(page)
      await open(page)
    }
  )
  await record('actual-overlapping-owner-read-before-save', async () => {
    await field(page, 'electricity_amount').fill('23.5')
    const concurrentContext = await resources.context({
      width: 1440,
      height: 1020,
    })
    try {
      const concurrent = await concurrentContext.newPage()
      const token = await resources.login(concurrent)
      const next = globalThis.structuredClone(
        resources.latest.document.scenario_inputs.utilities
      )
      next.water.supplied_volume_m3 = 999
      await resources.request({
        token,
        method: 'PATCH',
        headers: { 'If-Match': resources.latest.tag },
        body: {
          schema_version: 5,
          set: { scenario_inputs: { utilities: next } },
        },
      })
      // Reopening the retained section performs an ordinary current-owner GET.
      const read = page.waitForResponse(
        (response) =>
          response.request().method() === 'GET' &&
          new URL(response.url()).pathname === resources.path.split('?')[0]
      )
      void read.catch(() => {})
      await form(page)
        .getByRole('button', { name: en.creation.back, exact: true })
        .click()
      await page
        .getByRole('button', {
          name: '3. ' + en.creation.section.utilities,
          exact: true,
        })
        .filter({ visible: true })
        .first()
        .click()
      assert.equal((await read).status(), 200)
      await page
        .getByRole('button', { name: en.creation.read_current, exact: true })
        .click()
      const reconciliationNotice = page
        .locator('p')
        .filter({ hasText: en.utilities.reconcile_notice })
      await expect(reconciliationNotice).toHaveCount(1)
      await expect(reconciliationNotice).toBeVisible()
      await expect(reconciliationNotice).toContainText(
        en.creation.reconcile_notice
      )
      await expect(reconciliationNotice).toContainText(
        en.utilities.reconcile_notice
      )
      await page.getByText(en.creation.current_saved, { exact: true }).click()
      await expect(page.getByTestId('energy-saved-utilities')).toContainText(
        '999 m³'
      )
      await page
        .getByRole('button', { name: en.creation.use_current, exact: true })
        .click()
      await expect(field(page, 'water_amount')).toHaveValue('999')
    } finally {
      await resources.closeContext(concurrentContext)
    }
  })
  await record(
    'pre-write-validation-and-accepted-response-loss',
    async () => {
      await field(page, 'electricity_amount').fill('44.5')
      guard.arm({
        context,
        method: 'PATCH',
        body: utilityPatch(withElectricity(44.5)),
        mode: 'validation',
      })
      await form(page)
        .getByRole('button', { name: en.property.save, exact: true })
        .click()
      await expect(field(page, 'electricity_amount')).toHaveAttribute(
        'aria-invalid',
        'true'
      )
      await expect(field(page, 'electricity_amount')).toHaveValue('44.5')
      await field(page, 'electricity_amount').fill('45.5')
      const revision = resources.latest.document.revision
      guard.arm({
        context,
        method: 'PATCH',
        body: utilityPatch(withElectricity(45.5)),
        mode: 'withhold',
      })
      await form(page)
        .getByRole('button', { name: en.property.save, exact: true })
        .click()
      const adopt = page.getByRole('button', {
        name: en.creation.use_current,
        exact: true,
      })
      await expect(adopt).toBeEnabled()
      assert.equal(resources.latest.document.revision, revision + 1)
      await adopt.click()
      await expect(
        form(page).getByRole('button', { name: en.property.save, exact: true })
      ).toBeDisabled()
      assert.equal((await resources.request()).tag, resources.latest.tag)
      assert.equal(siblings(resources.latest.document), siblingFingerprint)
      await snapshot(page, 'desktop-reconciled-response-loss')
    },
    'Simulated pre-write 422, followed by one real local PATCH with its response withheld'
  )
  await record(
    'simulated-503-fences-without-forwarding',
    async () => {
      const isolated = await resources.context({ width: 1440, height: 1020 })
      try {
        const unavailable = await isolated.newPage()
        await resources.login(unavailable)
        await open(unavailable)
        await field(unavailable, 'electricity_amount').fill('46.5')
        const before = resources.latest.tag
        guard.arm({
          context: isolated,
          method: 'PATCH',
          body: utilityPatch(withElectricity(46.5)),
          mode: 'unavailable',
        })
        await form(unavailable)
          .getByRole('button', { name: en.property.save, exact: true })
          .click()
        await expect(
          unavailable.getByText(en.creation.unknown_remains, { exact: true })
        ).toBeVisible()
        assert.equal((await resources.request()).tag, before)
      } finally {
        await resources.closeContext(isolated)
      }
    },
    'Simulated service failure denied before forwarding by the fixture guard'
  )
  await record('mobile-fi-reopen-edit-reset', async () => {
    const mobileContext = await resources.context({ width: 380, height: 900 })
    try {
      const mobile = await mobileContext.newPage()
      await resources.login(mobile)
      await open(mobile, 'fi', 'saved')
      await expect(field(mobile, 'water_amount')).toHaveValue('999')
      await expect(field(mobile, 'water_amount')).toHaveAttribute(
        'inputmode',
        'decimal'
      )
      await expect(
        statusButton(mobile, fi, 'water_amount', 'personal')
      ).toBeVisible()
      const hint = statusButton(mobile, fi, 'water_amount', 'personal')
      await hint.focus()
      await hint.press('Enter')
      await expect(mobile.getByTestId('onboarding-panel-ready')).toContainText(
        fi.utilities.status.personal
      )
      await mobile.keyboard.press('Escape')
      await expect(hint).toBeFocused()
      await snapshot(mobile, 'mobile-saved')
      await snapshotActions(mobile, 'mobile-actions', fi)
      await field(mobile, 'water_amount').fill('-1')
      await expect(field(mobile, 'water_amount')).toHaveAttribute(
        'aria-invalid',
        'true'
      )
      await expect(
        statusButton(mobile, fi, 'water_amount', 'invalid')
      ).toBeVisible()
      await expect(
        form(mobile).getByRole('button', {
          name: fi.property.save,
          exact: true,
        })
      ).toBeDisabled()
      await snapshot(mobile, 'mobile-invalid')
      await field(mobile, 'water_amount').fill('0')
      await expect(field(mobile, 'water_amount')).not.toHaveAttribute(
        'aria-invalid'
      )
      await field(mobile, 'water_year').fill('')
      await expect(formStatus(mobile)).toContainText(fi.creation.unsaved)
      await save(
        mobile,
        utilityPatch({
          ...present(),
          water: { supplied_volume_m3: 0, calendar_year: null },
        }),
        fi
      )
      assert.equal(
        resources.latest.document.scenario_inputs.utilities.water
          .supplied_volume_m3,
        0
      )
      assert.equal(siblings(resources.latest.document), siblingFingerprint)
      await mobile.reload({ waitUntil: 'domcontentloaded' })
      await open(mobile, 'fi')
      await expect(field(mobile, 'water_amount')).toHaveValue('0')
      await form(mobile)
        .getByRole('button', { name: fi.utilities.reset, exact: true })
        .click()
      await save(mobile, utilityPatch(undefined), fi)
      assert(
        !Object.hasOwn(resources.latest.document.scenario_inputs, 'utilities')
      )
      assert.equal(siblings(resources.latest.document), siblingFingerprint)
      await reopen(mobile, 'fi')
      await expect(mobile.getByTestId('energy-saved-utilities')).toContainText(
        fi.utilities.status.missing
      )
    } finally {
      await resources.closeContext(mobileContext)
    }
  })
  await record(
    'second-owner-denied-and-active-utilities-session-loss',
    async () => {
      const otherContext = await resources.context({
        width: 1440,
        height: 1020,
      })
      try {
        const other = await otherContext.newPage()
        const token = await resources.login(other, 'populated')
        assert.equal((await resources.request({ token })).status, 404)
        await open(other)
        const distinctive = '87654.25'
        await field(other, 'electricity_amount').fill(distinctive)
        await expect(field(other, 'electricity_amount')).toHaveValue(
          distinctive
        )
        await expect(formStatus(other)).toContainText(en.creation.unsaved)
        const before = await resources.request()
        assert.equal(before.status, 200)
        const privateWrites = []
        other.on('request', (request) => {
          const url = new URL(request.url())
          if (
            ['PUT', 'PATCH'].includes(request.method()) &&
            url.pathname === resources.path.split('?')[0]
          )
            privateWrites.push(request.method())
        })
        // Shorten only this fresh context's cookie lifetime while the dirty form
        // stays mounted; do not alter shared auth/provider policy.
        const cookies = await otherContext.cookies(app)
        const cookie = cookies.find(
          (cookie) => cookie.name === 'better-auth.session_token'
        )
        assert(cookie)
        await otherContext.addCookies([
          { ...cookie, expires: Math.floor(Date.now() / 1000) + 2 },
        ])
        await expect
          .poll(
            async () => {
              const response = await singleHopContextGet({
                context: otherContext,
                app,
                appUpstream: resources.appUpstream,
                url: app + '/api/auth/get-session',
              })
              return (await response.json()) === null
            },
            { timeout: 10000 }
          )
          .toBe(true)
        // Explicit Save invokes the normal core-session identity fence. It must
        // gate before dispatch, clear the outgoing draft and never replay later.
        await form(other)
          .getByRole('button', { name: en.property.save, exact: true })
          .click()
        await expect(form(other)).toHaveCount(0)
        await expect(
          other
            .getByRole('button', {
              name: /^(Sign in to view saved buildings|Sign in)$/,
            })
            .last()
        ).toBeVisible()
        assert.deepEqual(privateWrites, [], 'No expired-session write dispatch')
        assert.equal(
          guard.pending,
          false,
          'No expired-session pending admission'
        )
        const after = await resources.request()
        assert.equal(after.tag, before.tag)
        assert.equal(fingerprint(after.document), fingerprint(before.document))
        await resources.login(other, 'populated')
        await open(other)
        await expect(field(other, 'electricity_amount')).toHaveValue('')
        await expect(field(other, 'electricity_amount')).not.toHaveValue(
          distinctive
        )
        assert.deepEqual(
          privateWrites,
          [],
          'No write replay after reauthentication'
        )
      } finally {
        await resources.closeContext(otherContext)
      }
    }
  )
} catch (error) {
  ledger.cases.push({
    id: step,
    status: 'FAIL',
    error: 'Bounded assertion or interaction failed, private operands withheld',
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
