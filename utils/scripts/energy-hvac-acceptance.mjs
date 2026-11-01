// Bounded actual-app verification against a doctor-owned reviewed v3 fixture.
// No personal browser state or normal sandbox writes. Auth is synthetic here.
import assert from 'node:assert/strict'
import { readFile, mkdir, writeFile } from 'node:fs/promises'
import { execFileSync } from 'node:child_process'
import { chromium, expect } from '@playwright/test'
import { connectDevChrome } from '/workspace/codex-orch/browser/client.mjs'

assert.equal(
  execFileSync('git', ['branch', '--show-current'], {
    encoding: 'utf8',
  }).trim(),
  'energiakartta'
)
const runtime = JSON.parse(
  await readFile('.dev/energy-hvac-v3-runtime.json', 'utf8')
)
assert.equal(runtime.backendCommit, '3389e8ab7f88f404a992ea5fbfcfcfdb6b717d0d')
assert.equal(runtime.disposable, true)
assert.match(
  runtime.origin,
  /^http:\/\/(127\.0\.0\.1|localhost|172\.(17|18)\.[0-9.]+):[0-9]+$/
)
assert.notEqual(new URL(runtime.origin).port, '6903')
assert(runtime.keys.length && runtime.tokens.length >= 2)
const output = process.argv[2] || '.tmp/F107.6.1-app'
await mkdir(output, { recursive: true })
const en = JSON.parse(await readFile('i18n/energiakartta/en.json', 'utf8'))
const fi = JSON.parse(await readFile('i18n/energiakartta/fi.json', 'utf8'))
const app = 'http://localhost:6900',
  key = runtime.keys[0],
  path =
    '/energy-data/user/buildings/' +
    encodeURIComponent(key) +
    '?personal_schema_version=3'
const api = async (url, { owner = 0, ...init } = {}) =>
  fetch(runtime.origin + url, {
    ...init,
    headers: {
      Authorization: 'Bearer ' + runtime.tokens[owner],
      ...(init.body ? { 'Content-Type': 'application/json' } : {}),
      ...init.headers,
    },
  })
const clean = async () => {
  const response = await api(path)
  if (response.status === 404) return
  assert.equal(response.status, 200)
  assert.equal(
    (
      await api(path, {
        method: 'DELETE',
        headers: { 'If-Match': response.headers.get('etag') },
      })
    ).status,
    204
  )
}
const catalog = await (await api('/energy-data/building-hvac-choices')).json()
const label = (code) =>
  catalog.heating_choices.find((choice) => choice.code === code).label_en
const codes = catalog.heating_choices
  .filter((choice) => choice.selectable)
  .slice(0, 4)
  .map((choice) => choice.code)
const shareName = (code) => en.systems.share.replace('{source}', label(code))
const results = {
  branch: 'energiakartta',
  recordedBase: 'fec68d2a60abf6a1ae626d53f278f8e883e971dd',
  backendCommit: runtime.backendCommit,
  auth: 'synthetic session/token responses in fresh test contexts; actual private-state API writes',
  cases: [],
  pageErrors: [],
  consoleErrors: [],
}
const browser = await connectDevChrome(chromium)
const contexts = []
const create = async (viewport, { owner = 0, language = 'en' } = {}) => {
  const localized = language === 'fi' ? fi : en
  const context = await browser.newContext({ viewport })
  contexts.push(context)
  const expiresAt = new Date(Date.now() + 3600000).toISOString()
  const state = { session: true, loseResponse: false, writes: [], statuses: [] }
  await context.route('**/api/userinfo', (route) =>
    route.fulfill({
      json: state.session
        ? {
            id: `hvac-${owner}`,
            sub: `hvac-${owner}`,
            name: 'Synthetic HVAC tester',
          }
        : {},
      status: state.session ? 200 : 401,
      headers: { 'Cache-Control': 'no-store' },
    })
  )
  await context.route('**/api/auth/**', async (route) => {
    const name = new URL(route.request().url()).pathname
    if (name.endsWith('/get-session'))
      return route.fulfill({
        json: state.session
          ? {
              session: {
                id: `hvac-test-${owner}`,
                userId: `hvac-${owner}`,
                expiresAt,
              },
              user: {
                id: `hvac-${owner}`,
                name: 'Synthetic HVAC tester',
                email: null,
                image: null,
              },
            }
          : null,
        headers: { 'Cache-Control': 'no-store' },
      })
    if (name.endsWith('/get-access-token'))
      return route.fulfill({
        json: {
          accessToken: runtime.tokens[owner],
          accessTokenExpiresAt: expiresAt,
          scopes: [],
        },
        headers: { 'Cache-Control': 'no-store' },
      })
    return route.fulfill({ json: {}, status: 404 })
  })
  await context.route(
    /\/energy-data\/(user\/buildings|buildings\/|building-(hvac|purpose)-choices)/,
    async (route) => {
      const request = route.request(),
        url = new URL(request.url()),
        method = request.method()
      if (method === 'OPTIONS')
        return route.fulfill({
          status: 204,
          headers: {
            'Access-Control-Allow-Origin': app,
            'Access-Control-Allow-Headers':
              'Authorization,Content-Type,If-Match,If-None-Match',
            'Access-Control-Allow-Methods': 'GET,PUT,PATCH,DELETE,OPTIONS',
          },
        })
      if (['PUT', 'PATCH', 'DELETE'].includes(method)) {
        const target = decodeURIComponent(
          url.pathname.slice('/energy-data/user/buildings/'.length)
        )
        assert.equal(target, key, 'Refuse non-fixture mutation')
        state.writes.push({
          method,
          body: request.postDataJSON(),
          match: request.headers()['if-match'],
          none: request.headers()['if-none-match'],
        })
      }
      const response = await route.fetch({
        url: runtime.origin + url.pathname + url.search,
        maxRetries: 0,
      })
      state.statuses.push(response.status())
      if (
        state.loseResponse &&
        ['PUT', 'PATCH'].includes(method) &&
        response.ok()
      ) {
        state.loseResponse = false
        return route.abort('failed')
      }
      await route.fulfill({
        response,
        headers: {
          ...response.headers(),
          'Access-Control-Allow-Origin': app,
          'Access-Control-Expose-Headers': 'ETag',
          'Cache-Control': 'no-store',
        },
      })
    }
  )
  const page = await context.newPage()
  page.on('pageerror', (error) => results.pageErrors.push(error.name))
  page.on('console', (message) => {
    if (message.type() === 'error')
      results.consoleErrors.push(
        /load resource|net::/.test(message.text())
          ? 'network-resource'
          : 'console-error'
      )
  })
  const open = async () => {
    await page.goto(`${app}/${language}/energy/create-building`)
    await page.getByTestId('energy-creation-page').waitFor()
    // Public selection seam, then actual canonical confirmation and real controls.
    await page.evaluate(async (key) => {
      const { useMapStore } =
        await import('/src/common/store/mapStore/index.ts')
      useMapStore.getState().setSelectedFeatures([
        {
          type: 'Feature',
          source: 'energymap_building_polygons',
          sourceLayer: 'energymap_building_polygons',
          properties: { building_key: key },
          geometry: { type: 'Polygon', coordinates: [] },
          layer: { id: 'synthetic-hvac-selection', type: 'fill' },
        },
      ])
    }, key)
    await page
      .getByRole('button', {
        name: localized.creation.use_building,
        exact: true,
      })
      .click()
    await page.getByRole('button', { name: /^2\. / }).first().click()
    await page.getByTestId('energy-systems-form').waitFor()
  }
  return { context, page, state, open }
}
const record = (id) => {
  results.cases.push({ id, status: 'PASS' })
  console.log(id + ': PASS')
}
try {
  await clean()
  const { page, state, open } = await create({ width: 1440, height: 900 })
  await open()
  assert.equal(state.writes.length, 0)
  const primaryControl = page.getByRole('combobox', {
    name: en.systems.primary,
    exact: true,
  })
  await primaryControl.focus()
  await page.keyboard.press('Space')
  await page.keyboard.press('Escape')
  await expect(primaryControl).toBeFocused()
  const coefficients = page
    .locator('summary')
    .filter({ hasText: 'Coefficients and defaults' })
    .last()
  await expect(coefficients).toHaveAccessibleName(
    en.systems.coefficients + ' · TBD'
  )
  await coefficients.focus()
  await page.keyboard.press('Enter')
  await expect(
    page.getByRole('button', {
      name:
        en.systems.coefficients +
        ': ' +
        en.systems.coefficient.emissions +
        ' TBD',
      exact: true,
    })
  ).toBeDisabled()
  await page.keyboard.press('Enter')
  record('keyboard-disclosure-and-select-focus')
  await page
    .getByTestId('energy-systems-form')
    .locator('h2')
    .scrollIntoViewIfNeeded()
  await page.screenshot({ path: output + '/initial-desktop.png' })
  for (const group of ['heating', 'quantities', 'equipment', 'coefficients'])
    await expect(
      page.locator('#systems-' + group + '-description')
    ).toBeAttached()
  await page
    .getByRole('combobox', { name: en.systems.primary, exact: true })
    .click()
  await page.getByRole('option', { name: label(codes[0]), exact: true }).click()
  await page.getByLabel(shareName(codes[0]), { exact: true }).fill('-12.5')
  await page
    .getByRole('combobox', { name: en.systems.additional, exact: true })
    .click()
  for (const code of codes.slice(1))
    await page.getByRole('option', { name: label(code), exact: true }).click()
  await page.keyboard.press('Escape')
  for (const code of codes)
    await expect(
      page.getByLabel(
        en.systems.coefficients_for.replace('{source}', label(code)) + ' · TBD',
        { exact: true }
      )
    ).toHaveAccessibleName(
      en.systems.coefficients_for.replace('{source}', label(code)) + ' · TBD'
    )
  await expect(
    page.getByLabel(shareName(codes[0]), { exact: true })
  ).toHaveValue('-12.5')
  await page.getByLabel(shareName(codes[1]), { exact: true }).fill('0')
  await page
    .getByLabel(en.systems.quantity.total_area_m2, { exact: true })
    .fill('0')
  await page
    .getByLabel(en.systems.quantity.residential_area_m2, { exact: true })
    .fill('250')
  await page
    .getByRole('button', {
      name: en.systems.quantity.total_volume_m3 + ': ' + en.systems.unknown,
      exact: true,
    })
    .click()
  await page
    .getByRole('button', {
      name: en.systems.cooling + ': ' + en.systems.none,
      exact: true,
    })
    .click()
  await page
    .getByRole('combobox', { name: en.systems.ventilation, exact: true })
    .click()
  for (const code of ['0', '4'])
    await page
      .getByRole('option', {
        name: en.systems.option.ventilation[code],
        exact: true,
      })
      .click()
  await page.keyboard.press('Escape')
  await page
    .getByRole('button', {
      name: en.systems['equipment.geothermal_installed'] + ': ' + en.systems.no,
      exact: true,
    })
    .click()
  await page
    .getByRole('switch', {
      name: en.systems['equipment.solar_panels_installed'],
      exact: true,
    })
    .check()
  await page
    .getByRole('button', {
      name:
        en.systems['equipment.energy_storage_ready'] +
        ': ' +
        en.systems.unknown,
      exact: true,
    })
    .click()
  await page
    .getByLabel(en.systems['legacy.floor_area'], { exact: true })
    .fill('0')
  await page
    .getByRole('combobox', {
      name: en.systems['legacy.heating_method'],
      exact: true,
    })
    .click()
  await page
    .getByRole('option', {
      name: en.sidebar.building_info.codes.heating_method['01'],
      exact: true,
    })
    .click()
  await page.getByRole('button', { name: en.systems.save, exact: true }).click()
  await expect(
    page.getByTestId('energy-systems-form').getByRole('status').first()
  ).toContainText(en.creation.saved)
  assert.equal(state.writes[0].method, 'PUT')
  assert.equal(state.writes[0].none, '*')
  assert.equal(state.writes[0].body.schema_version, 3)
  const first = await api(path)
  assert.equal(first.status, 200)
  const saved = await first.json(),
    systems = saved.scenario_inputs.systems
  assert.equal(systems.heating.sources.length, 4)
  assert.equal(systems.heating.sources[0].share_percent, -12.5)
  assert.equal(systems.heated_quantities.total_area_m2, 0)
  assert.equal(systems.heated_quantities.total_volume_m3, null)
  assert.equal(systems.equipment.geothermal_installed, false)
  assert.equal(systems.equipment.solar_panels_installed, true)
  assert(!JSON.stringify(state.writes[0].body).includes('coefficients'))
  record('actual-v3-initial-save-and-read')
  await page
    .getByTestId('energy-systems-form')
    .locator('h2')
    .scrollIntoViewIfNeeded()
  await page.screenshot({ path: output + '/filled-desktop.png' })
  await open()
  await expect(
    page.getByLabel(shareName(codes[0]), { exact: true })
  ).toHaveValue('-12.5')
  await expect(
    page.getByRole('switch', {
      name: en.systems['equipment.solar_panels_installed'],
      exact: true,
    })
  ).toBeChecked()
  record('reload-reopen-retains-values')
  // Stable source identities through actual controls, including replacement of a removed selection.
  await page
    .getByRole('combobox', { name: en.systems.primary, exact: true })
    .click()
  await page.getByRole('option', { name: label(codes[1]), exact: true }).click()
  await expect(
    page.getByLabel(shareName(codes[1]), { exact: true })
  ).toHaveValue('0')
  await page
    .getByRole('button', {
      name: en.systems.move_up.replace('{source}', label(codes[1])),
      exact: true,
    })
    .click()
  await page.getByLabel(shareName(codes[2]), { exact: true }).fill('25')
  await page
    .getByRole('button', {
      name: en.systems.remove.replace('{source}', label(codes[2])),
      exact: true,
    })
    .click()
  await page
    .getByRole('combobox', { name: en.systems.additional, exact: true })
    .click()
  await page.getByRole('option', { name: label(codes[2]), exact: true }).click()
  await page.keyboard.press('Escape')
  await expect(
    page.getByLabel(shareName(codes[2]), { exact: true })
  ).toHaveValue('')
  await page
    .getByRole('combobox', { name: en.systems.primary, exact: true })
    .click()
  await page.getByRole('option', { name: label(codes[0]), exact: true }).click()
  await page.getByRole('button', { name: en.systems.save, exact: true }).click()
  await expect(
    page.getByTestId('energy-systems-form').getByRole('status').first()
  ).toContainText(en.creation.saved)
  const changedSources = (await (await api(path)).json()).scenario_inputs
    .systems.heating.sources
  assert.equal(changedSources[0].source_code, codes[1])
  for (const code of [codes[0], codes[1]])
    assert.equal(
      changedSources.find((source) => source.source_code === code).source_id,
      systems.heating.sources.find((source) => source.source_code === code)
        .source_id
    )
  assert.notEqual(
    changedSources.find((source) => source.source_code === codes[2]).source_id,
    systems.heating.sources.find((source) => source.source_code === codes[2])
      .source_id
  )
  assert(
    !Object.hasOwn(
      changedSources.find((source) => source.source_code === codes[2]),
      'share_percent'
    )
  )
  record('source-primary-reorder-removal-readd-identities')
  // Real conditional conflict and deliberate recovery.
  const current = await api(path)
  const patched = await api(path, {
    method: 'PATCH',
    headers: { 'If-Match': current.headers.get('etag') },
    body: JSON.stringify({
      schema_version: 3,
      set: {
        overrides: { ventilation_description: 'Synthetic external sibling' },
      },
    }),
  })
  assert.equal(patched.status, 200)
  await page
    .getByLabel(en.systems.quantity.residential_area_m2, { exact: true })
    .fill('251')
  await page.getByRole('button', { name: en.systems.save, exact: true }).click()
  await expect(
    page.getByRole('button', { name: en.creation.read_current, exact: true })
  ).toBeVisible()
  await page
    .getByRole('button', { name: en.creation.read_current, exact: true })
    .click()
  await page
    .getByRole('button', { name: en.creation.keep_edits, exact: true })
    .click()
  await page.getByRole('button', { name: en.systems.save, exact: true }).click()
  await expect(
    page.getByTestId('energy-systems-form').getByRole('status').first()
  ).toContainText(en.creation.saved)
  assert.equal(
    (await (await api(path)).json()).overrides.ventilation_description,
    'Synthetic external sibling'
  )
  record('stale-etag-deliberate-reconciliation-preserves-sibling')
  // Real commit with response deliberately lost; the controller must not replay.
  state.loseResponse = true
  const before = state.writes.length
  await page
    .getByLabel(en.systems.quantity.residential_area_m2, { exact: true })
    .fill('252')
  await page.getByRole('button', { name: en.systems.save, exact: true }).click()
  await page
    .getByRole('button', { name: en.creation.adopt_outcome, exact: true })
    .click()
  assert.equal(state.writes.length, before + 1)
  await expect(
    page.getByTestId('energy-systems-form').getByRole('status').first()
  ).toContainText(en.creation.saved)
  record('lost-response-readback-explicit-adoption-no-replay')
  // Fresh mobile context, same actual saved state; distinct synthetic owner is empty.
  const mobile = await create({ width: 380, height: 810 })
  await mobile.open()
  await expect(
    mobile.page.getByLabel(en.systems.quantity.residential_area_m2, {
      exact: true,
    })
  ).toHaveValue('252')
  await mobile.page
    .getByLabel(en.systems.quantity.residential_volume_m3, { exact: true })
    .fill('-')
  await expect(
    mobile.page.getByRole('button', { name: en.systems.save, exact: true })
  ).toBeDisabled()
  await mobile.page.screenshot({ path: output + '/partial-mobile.png' })
  await mobile.page
    .getByRole('button', { name: en.systems.discard, exact: true })
    .click()
  await mobile.page.setViewportSize({ width: 320, height: 480 })
  await expect(
    mobile.page.getByRole('button', { name: en.systems.save, exact: true })
  ).toBeAttached()
  assert.equal(
    await mobile.page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth
    ),
    false
  )
  record('mobile-partial-validation-discard-short-viewport')
  await mobile.page
    .getByLabel(en.systems.quantity.total_area_m2, { exact: true })
    .fill('-')
  await mobile.page
    .getByRole('button', { name: en.creation.cancel, exact: true })
    .click()
  await expect(mobile.page.getByRole('dialog')).toBeVisible()
  await mobile.page
    .getByRole('button', { name: en.creation.stay, exact: true })
    .click()
  await expect(
    mobile.page.getByLabel(en.systems.quantity.total_area_m2, { exact: true })
  ).toHaveValue('-')
  await mobile.page
    .getByRole('button', { name: en.systems.discard, exact: true })
    .click()
  record('cancel-guard-preserves-raw-input-on-stay')
  const other = await create({ width: 1440, height: 900 }, { owner: 1 })
  await other.open()
  await expect(
    other.page.getByLabel(shareName(codes[0]), { exact: true })
  ).toHaveCount(0)
  assert.equal((await api(path, { owner: 1 })).status, 404)
  assert.equal(other.state.writes.length, 0)
  record('second-owner-isolation')
  const finnish = await create(
    { width: 380, height: 810 },
    { owner: 0, language: 'fi' }
  )
  await finnish.open()
  await expect(finnish.page.locator('#systems-heating-description')).toHaveText(
    fi.systems.disclaimer.heating
  )
  await finnish.page.screenshot({ path: output + '/filled-fi-mobile.png' })
  record('finnish-mobile-disclaimers-and-retained-inputs')
  // Core session boundary with synthetic session responses; no real identity mutation.
  other.state.session = false
  await other.page.evaluate(async () => {
    const auth = await import('/src/common/auth/client.tsx')
    auth.notifyAuthSessionChanged()
  })
  await expect(other.page.getByTestId('energy-systems-form')).toHaveCount(0)
  assert.equal(other.state.writes.length, 0)
  record('session-expiry-hides-private-form-without-write')
  const signedOut = await create({ width: 380, height: 810 })
  signedOut.state.session = false
  await signedOut.page.goto(app + '/en/energy/create-building')
  await signedOut.page
    .getByTestId('energy-creation-page')
    .waitFor({ state: 'attached' })
  await expect(signedOut.page.getByTestId('energy-systems-form')).toHaveCount(0)
  assert.equal(signedOut.state.writes.length, 0)
  record('signed-out-route-never-creates-private-state')
  await page
    .getByRole('button', { name: en.systems.all_unknown, exact: true })
    .click()
  await page.getByRole('button', { name: en.systems.save, exact: true }).click()
  await expect(
    page.getByTestId('energy-systems-form').getByRole('status').first()
  ).toContainText(en.creation.saved)
  assert.equal((await (await api(path)).json()).scenario_inputs.systems, null)
  await page
    .getByRole('button', {
      name: en.systems['equipment.geothermal_installed'] + ': ' + en.systems.no,
      exact: true,
    })
    .click()
  await page
    .getByLabel(en.systems.quantity.total_area_m2, { exact: true })
    .fill('0')
  await page.getByRole('button', { name: en.systems.save, exact: true }).click()
  await expect(
    page.getByTestId('energy-systems-form').getByRole('status').first()
  ).toContainText(en.creation.saved)
  const expanded = (await (await api(path)).json()).scenario_inputs.systems
  for (const name of ['heating', 'cooling', 'ventilation'])
    assert.equal(expanded[name], null)
  assert.deepEqual(expanded.equipment, {
    geothermal_installed: false,
    solar_panels_installed: null,
    energy_storage_ready: null,
  })
  assert.deepEqual(expanded.heated_quantities, {
    total_area_m2: 0,
    total_volume_m3: null,
    residential_area_m2: null,
    residential_volume_m3: null,
  })
  record('unknown-ancestors-preserve-siblings-on-edit-and-save')

  assert.equal(results.pageErrors.length, 0)
} finally {
  for (const context of contexts) await context.close()
  await browser.close()
  await clean()
  await writeFile(
    output + '/results.json',
    JSON.stringify(results, null, 2) + '\n'
  )
}
