// Doctor-owned disposable v3 only. Synthetic browser authentication; actual API durability.
import assert from 'node:assert/strict'
import { readFile, mkdir, writeFile } from 'node:fs/promises'
import { execFileSync } from 'node:child_process'
import { chromium, expect } from '@playwright/test'
import dotenv from 'dotenv'
import { connectDevChrome } from '/workspace/codex-orch/browser/client.mjs'
assert.equal(
  execFileSync('git', ['branch', '--show-current'], {
    encoding: 'utf8',
  }).trim(),
  'energiakartta'
)
const runtime = JSON.parse(
  await readFile('.dev/energy-copy-v3-runtime.json', 'utf8')
)
assert.equal(runtime.feature, 'F107.6.2-copy-saved-building-inputs')
assert.equal(runtime.backendCommit, '3389e8ab7f88f404a992ea5fbfcfcfdb6b717d0d')
assert.equal(runtime.disposable, true)
assert.match(
  runtime.origin,
  /^http:\/\/(127\.0\.0\.1|localhost|172\.(17|18)\.[0-9.]+):[0-9]+$/
)
assert.notEqual(new URL(runtime.origin).port, '6903')
assert(runtime.keys.length >= 3 && runtime.tokens.length >= 2)
const [sourceKey, destinationKey, absentKey] = runtime.keys
const devPort = dotenv.parse(await readFile('.env')).DEV_PORT
assert.equal(devPort, '6900', 'Use the verified stable app')
const app = 'http://localhost:' + devPort
const output = process.argv[2] || '.tmp/F107.6.2-app'
await mkdir(output, { recursive: true })
const en = JSON.parse(await readFile('i18n/energiakartta/en.json', 'utf8'))
const fi = JSON.parse(await readFile('i18n/energiakartta/fi.json', 'utf8'))
const results = {
  branch: 'energiakartta',
  recordedBase: 'b629690a67c7b3098be8f94f2609d2a677cb2bf2',
  backendCommit: runtime.backendCommit,
  auth: 'Synthetic browser session/token responses; actual disposable reviewed private-state API',
  expectedCases: 26,
  cases: [],
  pageErrors: [],
  consoleErrors: [],
}
const api = (path, { owner = 0, ...init } = {}) =>
  fetch(runtime.origin + path, {
    ...init,
    headers: {
      Authorization: 'Bearer ' + runtime.tokens[owner],
      ...(init.body ? { 'Content-Type': 'application/json' } : {}),
      ...init.headers,
    },
  })
const pathFor = (key) =>
  '/energy-data/user/buildings/' +
  encodeURIComponent(key) +
  '?personal_schema_version=3'
const read = async (key) => {
  const r = await api(pathFor(key))
  assert.equal(r.status, 200)
  return { document: await r.json(), etag: r.headers.get('etag') }
}
const persistent = (row) => ({
  etag: row.etag,
  saved_id: row.document.saved_id,
  revision: row.document.revision,
  updated_at: row.document.updated_at,
  created_at: row.document.created_at,
  display_name: row.document.display_name,
  overrides: row.document.overrides,
  scenario_inputs: row.document.scenario_inputs,
})
const cleanup = async () => {
  for (const key of [sourceKey, destinationKey, absentKey]) {
    const r = await api(pathFor(key))
    if (r.status === 404) continue
    assert.equal(r.status, 200)
    assert.equal(
      (
        await api(pathFor(key), {
          method: 'DELETE',
          headers: { 'If-Match': r.headers.get('etag') },
        })
      ).status,
      204
    )
  }
}
const seed = async (key, body) => {
  assert(runtime.keys.includes(key))
  assert.equal(
    (
      await api(pathFor(key), {
        method: 'PUT',
        headers: { 'If-None-Match': '*' },
        body: JSON.stringify({ schema_version: 3, ...body }),
      })
    ).status,
    201
  )
}
const browser = await connectDevChrome(chromium)
const contexts = []
const create = async (
  viewport,
  { owner = 0, language = 'en', key = destinationKey } = {}
) => {
  const localized = language === 'fi' ? fi : en
  const context = await browser.newContext({ viewport })
  context.setDefaultTimeout(30_000)
  contexts.push(context)
  const expiresAt = new Date(Date.now() + 3600000).toISOString()
  const state = {
    session: true,
    loseResponse: false,
    writes: [],
    statuses: [],
    listFailure: null,
    pageMode: false,
    laterPageFailure: false,
    cursors: [],
    detailFailure: null,
    delayDetail: null,
  }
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
        assert.equal(target, key, 'Refuse mutation outside current destination')
        assert(runtime.keys.includes(target))
        state.writes.push({
          method,
          body: request.postDataJSON(),
          match: request.headers()['if-match'],
          none: request.headers()['if-none-match'],
        })
      }
      const isList = url.pathname === '/energy-data/user/buildings'
      if (isList && state.listFailure)
        return route.fulfill({
          status: state.listFailure,
          json: {},
          headers: { 'Cache-Control': 'no-store' },
        })
      if (
        method === 'GET' &&
        url.pathname.endsWith('/' + encodeURIComponent(sourceKey))
      ) {
        if (state.delayDetail) await state.delayDetail
        if (state.detailFailure)
          return route.fulfill({
            status: state.detailFailure,
            json: {},
            headers: { 'Cache-Control': 'no-store' },
          })
      }
      if (isList && state.pageMode) {
        const cursor = url.searchParams.get('cursor')
        state.cursors.push(cursor)
        if (cursor && state.laterPageFailure)
          return route.fulfill({
            status: 503,
            json: {},
            headers: { 'Cache-Control': 'no-store' },
          })
        const base = await route.fetch({
          url:
            runtime.origin +
            '/energy-data/user/buildings?personal_schema_version=3',
          maxRetries: 0,
        })
        const body = await base.json()
        body.items = cursor
          ? body.items.filter((item) =>
              [sourceKey, key].includes(item.building_key)
            )
          : body.items.filter((item) => item.building_key === key)
        body.next_cursor = cursor ? null : 'opaque:+/=%copy-next'
        return route.fulfill({
          json: body,
          headers: { 'Cache-Control': 'no-store' },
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
const copyText = en.systems.copy
const copyButton = (page) =>
  page.getByRole('combobox', { name: copyText.select, exact: true })
const choose = async (page, name = 'Synthetic copy source') => {
  await copyButton(page).click()
  await page.getByRole('option', { name: new RegExp(name) }).click()
}
const applied = (page) =>
  page.getByTestId('energy-systems-copy').getByRole('status')
const persistSave = async (page) => {
  await page.getByRole('button', { name: en.systems.save, exact: true }).click()
  await expect(
    page
      .getByTestId('energy-systems-form')
      .getByRole('status')
      .filter({ hasText: en.creation.saved })
  ).toBeVisible()
}
const pictures = async (page, name) => {
  await page.getByTestId('energy-systems-copy').scrollIntoViewIfNeeded()
  await page.screenshot({ path: output + '/' + name + '.png' })
}
try {
  await cleanup()
  await seed(sourceKey, {
    display_name: 'Synthetic copy source',
    overrides: { floor_area: 0, ventilation_type_id: '0' },
    scenario_inputs: {
      systems: {
        defaults_version: 'hvac-inputs-2026-10-31.1',
        heating: {
          sources: [
            {
              source_id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
              source_code: 'ryhti:heating_energy_source:01',
              share_percent: 0,
            },
          ],
          primary_source_id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
        },
        heated_quantities: { total_area_m2: 0, total_volume_m3: null },
        cooling: { kind: 'none' },
        ventilation: { kind: 'selected', code: '0' },
        equipment: { geothermal_installed: false },
      },
    },
  })
  await seed(destinationKey, {
    display_name: 'Destination retained',
    overrides: { construction_year: 1991, floor_area: 88 },
    scenario_inputs: { resident_count: 2 },
  })
  // Synthetic historical GETs exercise new-destination choice validation;
  // persistence stays the actual reviewed fixture, which cannot write these codes.
  for (const width of [1440, 390]) {
    const fixture = await create({ width, height: 900 })
    const { page, context, state } = fixture
    const sourceBefore = persistent(await read(sourceKey))
    const destinationBefore = persistent(await read(destinationKey))
    await fixture.open()
    const historical = 'historical:unsupported:heat'
    await context.route('**/energy-data/user/buildings/**', async (route) => {
      const request = route.request()
      const url = new URL(request.url())
      if (
        request.method() !== 'GET' ||
        !url.pathname.endsWith('/' + encodeURIComponent(sourceKey))
      )
        return route.fallback()
      const response = await route.fetch({
        url: runtime.origin + url.pathname + url.search,
        maxRetries: 0,
      })
      const body = await response.json()
      // Preserve the real response's sparse values and provenance bindings;
      // only the choice codes are synthetic, as in the review reproduction.
      const systems = body.scenario_inputs.systems
      systems.heating.sources[0].source_code = historical
      systems.cooling = {
        kind: 'selected',
        codes: ['historical:unsupported:cooling'],
      }
      systems.ventilation = {
        kind: 'selected',
        code: 'historical:unsupported:ventilation',
      }
      body.effective.scenario_inputs.systems = systems
      return route.fulfill({
        response,
        json: body,
        headers: { ...response.headers(), 'Cache-Control': 'no-store' },
      })
    })
    await page
      .getByLabel(en.systems['legacy.floor_area'], { exact: true })
      .fill('88')
    await choose(page)
    await expect(page.getByRole('alertdialog')).toBeVisible()
    await page
      .getByRole('button', { name: copyText.replace, exact: true })
      .click()
    await expect(applied(page)).toContainText('Changes have not been saved')
    for (const name of [
      en.systems.primary,
      en.systems.cooling,
      en.systems.ventilation,
    ]) {
      const select = page.getByRole('combobox', { name, exact: true })
      await select.scrollIntoViewIfNeeded()
      await expect(select).toHaveAttribute('aria-invalid', 'true')
      const description = await select.evaluate((element) =>
        (element.getAttribute('aria-describedby') || '')
          .split(' ')
          .map((id) => document.getElementById(id)?.textContent || '')
          .join(' ')
      )
      assert(description.includes(en.systems.error.input))
      const errorId = await select.evaluate((element) =>
        element
          .getAttribute('aria-describedby')
          .split(' ')
          .find((id) => id.startsWith('error-'))
      )
      await expect(page.locator('[id="' + errorId + '"]')).toBeVisible()
      await page.screenshot({
        path: `${output}/historical-${name === en.systems.primary ? 'primary' : name === en.systems.cooling ? 'cooling' : 'ventilation'}-${width}.png`,
      })
    }
    await expect(
      page.getByRole('button', {
        name: `${en.systems.primary}: ${en.property.status.invalid}`,
        exact: true,
      })
    ).toBeVisible()
    await expect(
      page.getByRole('button', { name: en.systems.save, exact: true })
    ).toBeDisabled()
    const primary = page.getByRole('combobox', {
      name: en.systems.primary,
      exact: true,
    })
    await primary.click()
    await page
      .getByRole('option', { name: 'District heating', exact: true })
      .click()
    for (const name of [en.systems.cooling, en.systems.ventilation])
      await page
        .getByRole('button', {
          name: `${name}: ${en.systems.none}`,
          exact: true,
        })
        .click()
    await expect(primary).not.toHaveAttribute('aria-invalid', 'true')
    await expect(
      page.getByRole('button', { name: en.systems.save, exact: true })
    ).toBeEnabled()
    assert.equal(state.writes.length, 0)
    assert.deepEqual(persistent(await read(sourceKey)), sourceBefore)
    assert.deepEqual(persistent(await read(destinationKey)), destinationBefore)
    record(
      `historical-copy-${width}-associated-errors-invalid-status-editable-recovery-no-writes`
    )
    await context.close()
    contexts.splice(contexts.indexOf(context), 1)
  }
  const sourceBefore = await read(sourceKey)
  const desktop = await create({ width: 1440, height: 900 })
  const { page, state } = desktop
  await desktop.open()
  await expect(copyButton(page)).toBeEnabled()
  assert.equal(state.writes.length, 0)
  await pictures(page, 'optional-desktop')
  await page.setViewportSize({ width: 1024, height: 900 })
  await expect(copyButton(page)).toBeVisible()
  await pictures(page, 'optional-narrow-desktop')
  await page.setViewportSize({ width: 1440, height: 900 })
  record('narrow-desktop-panel-1024-layout')
  await copyButton(page).focus()
  await page.keyboard.press('Space')
  await expect(
    page.getByRole('option', { name: /Synthetic copy source/ })
  ).toBeVisible()
  await expect(
    page.getByRole('option', { name: /Destination retained/ })
  ).toHaveCount(0)
  await page.screenshot({ path: output + '/selector-open-desktop.png' })
  await page.keyboard.press('Escape')
  await expect(copyButton(page)).toBeFocused()
  record('optional-skip-destination-exclusion-keyboard-escape')
  await choose(page)
  await expect(page.getByRole('alertdialog')).toBeVisible()
  await expect(
    page.getByRole('button', { name: copyText.keep, exact: true })
  ).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(
    page.getByLabel(en.systems['legacy.floor_area'], { exact: true })
  ).toHaveValue('88')
  assert.equal(state.writes.length, 0)
  record('replacement-escape-keeps-saved-destination')
  await choose(page)
  await pictures(page, 'replace-desktop')
  await page
    .getByRole('button', { name: copyText.replace, exact: true })
    .click()
  await expect(applied(page)).toContainText('Changes have not been saved')
  await expect(
    page.getByLabel(en.systems.quantity.total_area_m2, { exact: true })
  ).toHaveValue('0')
  await expect(
    page.getByLabel(en.systems['legacy.floor_area'], { exact: true })
  ).toHaveValue('0')
  assert.equal(state.writes.length, 0)
  assert.deepEqual(persistent(await read(sourceKey)), persistent(sourceBefore))
  await pictures(page, 'copied-desktop')
  record('copy-is-unsaved-zero-null-false-and-source-unchanged')
  const initialDestination = await read(destinationKey)
  await page
    .getByLabel(en.systems.quantity.residential_area_m2, { exact: true })
    .fill('123.5')
  await expect(applied(page)).not.toContainText('Changes have not been saved')
  await persistSave(page)
  assert.equal(state.writes.length, 1)
  assert.equal(state.writes[0].method, 'PATCH')
  assert.equal(state.writes[0].match, initialDestination.etag)
  assert.notEqual(state.writes[0].match, sourceBefore.etag)
  assert(!JSON.stringify(state.writes[0].body).includes('coefficients'))
  const saved = await read(destinationKey)
  assert.equal(saved.document.saved_id, initialDestination.document.saved_id)
  assert.equal(saved.document.display_name, 'Destination retained')
  assert.equal(saved.document.overrides.construction_year, 1991)
  assert.equal(saved.document.scenario_inputs.resident_count, 2)
  assert.equal(
    saved.document.scenario_inputs.systems.heated_quantities
      .residential_area_m2,
    123.5
  )
  assert.notEqual(
    saved.document.scenario_inputs.systems.heating.sources[0].source_id,
    'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
  )
  assert.equal(
    saved.document.scenario_inputs.systems.heating.primary_source_id,
    saved.document.scenario_inputs.systems.heating.sources[0].source_id
  )
  assert.equal(
    saved.document.scenario_inputs.systems.heated_quantities.total_volume_m3,
    null
  )
  assert.equal(
    saved.document.scenario_inputs.systems.equipment.geothermal_installed,
    false
  )
  await desktop.open()
  await expect(
    page.getByLabel(en.systems.quantity.residential_area_m2, { exact: true })
  ).toHaveValue('123.5')
  record(
    'explicit-destination-etag-save-reload-reopen-siblings-and-remapped-identities'
  )
  await choose(page)
  await expect(page.getByRole('alertdialog')).toBeVisible()
  await page.getByRole('button', { name: copyText.keep, exact: true }).click()
  await expect(
    page.getByLabel(en.systems.quantity.residential_area_m2, { exact: true })
  ).toHaveValue('123.5')
  record('keep-current-declines-copy')
  // Real manual buffers invalidate a delayed read; delayed bodies never open an old dialog.
  let release
  state.delayDetail = new Promise((resolve) => {
    release = resolve
  })
  await choose(page)
  await expect(applied(page)).toContainText(copyText.loading)
  await page
    .getByLabel(en.systems.quantity.residential_area_m2, { exact: true })
    .fill('321')
  release()
  state.delayDetail = null
  await expect(applied(page)).toContainText(copyText.stale)
  await expect(page.getByRole('alertdialog')).toHaveCount(0)
  await expect(
    page.getByLabel(en.systems.quantity.residential_area_m2, { exact: true })
  ).toHaveValue('321')
  await page
    .getByRole('button', { name: en.systems.discard, exact: true })
    .click()
  record('late-read-fenced-against-manual-destination-edit')
  state.detailFailure = 403
  await choose(page)
  await expect(applied(page)).toContainText(copyText.error.forbidden)
  await expect(
    page.getByLabel(en.systems.quantity.residential_area_m2, { exact: true })
  ).toHaveValue('123.5')
  state.detailFailure = null
  await page.getByRole('button', { name: copyText.retry, exact: true }).click()
  await expect(page.getByRole('alertdialog')).toBeVisible()
  await page.getByRole('button', { name: copyText.keep, exact: true }).click()
  record('fresh-detail-forbidden-retry-preserves-manual-values')
  state.listFailure = 422
  await page
    .getByRole('button', { name: copyText.refresh, exact: true })
    .click()
  await expect(applied(page)).toContainText(copyText.error['invalid-request'])
  await expect(applied(page)).not.toContainText(copyText.list_empty)
  state.listFailure = null
  await page
    .getByRole('button', { name: copyText.refresh, exact: true })
    .click()
  await expect(copyButton(page)).toBeEnabled()
  record('invalid-cursor-error-is-not-empty-explicit-refresh')
  state.pageMode = true
  await page
    .getByRole('button', { name: copyText.refresh, exact: true })
    .click()
  await expect(applied(page)).toContainText(copyText.more_candidates)
  state.laterPageFailure = true
  await page
    .getByRole('button', { name: copyText.load_more, exact: true })
    .click()
  await expect(applied(page)).toContainText(copyText.error.unavailable)
  await expect(applied(page)).not.toContainText(copyText.list_empty)
  state.laterPageFailure = false
  await page
    .getByRole('button', { name: copyText.load_more, exact: true })
    .click()
  await expect(copyButton(page)).toBeEnabled()
  assert(state.cursors.includes('opaque:+/=%copy-next'))
  await copyButton(page).click()
  await expect(
    page.getByRole('option', { name: /Synthetic copy source/ })
  ).toHaveCount(1)
  await page.keyboard.press('Escape')
  state.pageMode = false
  await page
    .getByRole('button', { name: copyText.refresh, exact: true })
    .click()
  await expect(copyButton(page)).toBeEnabled()
  record(
    'bounded-read-mocked-pagination-opaque-cursor-filtered-first-page-later-error-deduplication'
  )
  // 380 and 390 use fresh owned contexts and actual saved destination state.
  for (const width of [380, 390]) {
    const mobile = await create({ width, height: 810 })
    await mobile.open()
    await expect(copyButton(mobile.page)).toBeEnabled()
    await choose(mobile.page)
    await expect(mobile.page.getByRole('alertdialog')).toBeVisible()
    await mobile.page
      .getByRole('button', { name: copyText.replace, exact: true })
      .click()
    await expect(applied(mobile.page)).toContainText(
      'Changes have not been saved'
    )
    await pictures(mobile.page, 'copied-mobile-' + width)
    const box = await mobile.page
      .getByTestId('energy-systems-copy')
      .boundingBox()
    assert(box && box.x >= 0 && box.x + box.width <= width)
    await mobile.page
      .getByRole('button', { name: en.systems.discard, exact: true })
      .click()
    await expect(
      mobile.page.getByLabel(en.systems.quantity.residential_area_m2, {
        exact: true,
      })
    ).toHaveValue('123.5')
    await mobile.context.close()
    contexts.splice(contexts.indexOf(mobile.context), 1)
  }
  record('mobile-380-390-copy-discard-and-layout')
  const finnish = await create({ width: 390, height: 810 }, { language: 'fi' })
  await finnish.open()
  await finnish.page
    .getByRole('combobox', { name: fi.systems.copy.select, exact: true })
    .click()
  await finnish.page
    .getByRole('option', { name: /Synthetic copy source/ })
    .click()
  await finnish.page
    .getByRole('button', { name: fi.systems.copy.replace, exact: true })
    .click()
  await expect(applied(finnish.page)).toContainText(
    fi.systems.copy.applied.replace('{source}', 'Synthetic copy source')
  )
  await pictures(finnish.page, 'copied-mobile-fi')
  await finnish.context.close()
  contexts.splice(contexts.indexOf(finnish.context), 1)
  record('finnish-mobile-translations-and-import')
  const absent = await create({ width: 1440, height: 900 }, { key: absentKey })
  await absent.open()
  await expect(copyButton(absent.page)).toBeEnabled()
  await choose(absent.page)
  await expect(applied(absent.page)).toContainText(
    'Changes have not been saved'
  )
  assert.equal(absent.state.writes.length, 0)
  await persistSave(absent.page)
  assert.equal(absent.state.writes[0].method, 'PUT')
  assert.equal(absent.state.writes[0].none, '*')
  record('authenticated-absent-destination-creates-only-on-explicit-save')
  const independent = await create({ width: 390, height: 810 }, { owner: 1 })
  await independent.open()
  await expect(applied(independent.page)).toContainText(copyText.list_empty)
  await expect(copyButton(independent.page)).toBeDisabled()
  for (const key of [sourceKey, destinationKey])
    assert.equal((await api(pathFor(key), { owner: 1 })).status, 404)
  record('independent-owner-has-no-foreign-sources-or-destination')
  const expiring = await create({ width: 390, height: 810 })
  await expiring.open()
  await choose(expiring.page)
  await expect(expiring.page.getByRole('alertdialog')).toBeVisible()
  expiring.state.session = false
  await expiring.page.evaluate(async () => {
    const auth = await import('/src/common/auth/client.tsx')
    auth.notifyAuthSessionChanged()
  })
  await expect(expiring.page.getByTestId('energy-systems-copy')).toHaveCount(0)
  assert.equal(expiring.state.writes.length, 0)
  record('session-expiry-removes-private-selector-and-pending-confirmation')
  const concurrent = await read(destinationKey)
  assert.equal(
    (
      await api(pathFor(destinationKey), {
        method: 'PATCH',
        headers: { 'If-Match': concurrent.etag },
        body: JSON.stringify({
          schema_version: 3,
          set: {
            overrides: { ventilation_description: 'Concurrent personal note' },
          },
        }),
      })
    ).status,
    200
  )
  await page
    .getByLabel(en.systems.quantity.residential_area_m2, { exact: true })
    .fill('125')
  await page.getByRole('button', { name: en.systems.save, exact: true }).click()
  await page
    .getByRole('button', { name: en.creation.read_current, exact: true })
    .click()
  await page
    .getByRole('button', { name: en.creation.keep_edits, exact: true })
    .click()
  await persistSave(page)
  assert.equal(
    (await read(destinationKey)).document.overrides.ventilation_description,
    'Concurrent personal note'
  )
  record('copy-intent-uses-existing-412-deliberate-reconciliation')
  // Real API response loss: one write, readback, explicit adoption through .1.
  state.loseResponse = true
  const writeCount = state.writes.length
  await page
    .getByLabel(en.systems.quantity.residential_area_m2, { exact: true })
    .fill('126')
  await page.getByRole('button', { name: en.systems.save, exact: true }).click()
  await page
    .getByRole('button', { name: en.creation.adopt_outcome, exact: true })
    .click()
  assert.equal(state.writes.length, writeCount + 1)
  record('unknown-outcome-preserves-copied-intent-and-never-replays')
  // Local reset is not persisted until explicit Save.
  const resetBefore = await read(destinationKey)
  await page
    .getByRole('button', { name: en.systems.reset, exact: true })
    .click()
  assert.deepEqual(
    persistent(await read(destinationKey)),
    persistent(resetBefore)
  )
  await persistSave(page)
  assert(
    !Object.hasOwn(
      (await read(destinationKey)).document.scenario_inputs,
      'systems'
    )
  )
  record('copied-systems-reset-is-local-until-save')
  await absent.page
    .getByRole('button', { name: copyText.refresh, exact: true })
    .click()
  await choose(absent.page, 'Destination retained')
  await expect(applied(absent.page)).toContainText(copyText.no_answers)
  record(
    'property-only-source-does-not-clear-destination-or-show-copied-success'
  )
  assert.deepEqual(persistent(await read(sourceKey)), persistent(sourceBefore))
  assert.equal(results.pageErrors.length, 0)
  record(
    'source-identity-etag-personal-values-unchanged-through-all-operations'
  )
  // These journeys are complete. Release only their owned contexts before
  // opening the independent recovery cases, and bound every browser wait.
  for (const context of contexts.splice(0)) {
    await context.unrouteAll({ behavior: 'ignoreErrors' })
    await context.close()
  }
  // Recreate only the doctor-owned source as explicit fixture setup, after the
  // list is loaded. Import/recovery windows themselves must still issue no write.
  for (const width of [1440, 390]) {
    const recovery = await create({ width, height: 900 })
    const { page, state } = recovery
    console.log(`source-contract-recovery-${width}: opening`)
    await recovery.open()
    console.log(`source-contract-recovery-${width}: ready`)
    await expect(copyButton(page)).toBeEnabled()
    for (const failure of ['source-uuid-drift', 'detail-contract-error']) {
      const destinationBefore = persistent(await read(destinationKey))
      const floorArea = page.getByLabel(en.systems['legacy.floor_area'], {
        exact: true,
      })
      await floorArea.fill('88')
      let sourceCurrent = await read(sourceKey)
      if (failure === 'source-uuid-drift') {
        assert.equal(
          (
            await api(pathFor(sourceKey), {
              method: 'DELETE',
              headers: { 'If-Match': sourceCurrent.etag },
            })
          ).status,
          204
        )
        await seed(sourceKey, {
          display_name: sourceCurrent.document.display_name,
          overrides: sourceCurrent.document.overrides,
          scenario_inputs: sourceCurrent.document.scenario_inputs,
        })
        const recreated = await read(sourceKey)
        assert.notEqual(
          recreated.document.saved_id,
          sourceCurrent.document.saved_id
        )
        sourceCurrent = recreated
      } else {
        // A successful HTTP response with an invalid detail document must also
        // explain the failure, rather than leave the selected pill as feedback.
        state.detailFailure = 200
      }
      await choose(page)
      await expect(applied(page)).toContainText(copyText.error.contract)
      await expect(copyButton(page)).toHaveAccessibleDescription(
        new RegExp(
          copyText.error.contract.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
        )
      )
      await expect(page.getByRole('alertdialog')).toHaveCount(0)
      await expect(applied(page)).not.toContainText(
        'Changes have not been saved'
      )
      await expect(floorArea).toHaveValue('88')
      await expect(
        page.getByRole('button', { name: copyText.retry, exact: true })
      ).toHaveCount(0)
      const refresh = page.getByRole('button', {
        name: copyText.refresh,
        exact: true,
      })
      await expect(refresh).toBeEnabled()
      assert.equal(state.writes.length, 0)
      assert.deepEqual(
        persistent(await read(destinationKey)),
        destinationBefore
      )
      assert.deepEqual(
        persistent(await read(sourceKey)),
        persistent(sourceCurrent)
      )
      await pictures(page, `${failure}-${width}`)
      const box = await page.getByTestId('energy-systems-copy').boundingBox()
      assert(box && box.x >= 0 && box.x + box.width <= width)

      state.detailFailure = null
      await refresh.click()
      await expect(copyButton(page)).toBeEnabled()
      await expect(applied(page)).not.toContainText(copyText.error.contract)
      await expect(floorArea).toHaveValue('88')
      await choose(page)
      await expect(page.getByRole('alertdialog')).toBeVisible()
      await page
        .getByRole('button', { name: copyText.replace, exact: true })
        .click()
      await expect(applied(page)).toContainText('Changes have not been saved')
      await expect(floorArea).toHaveValue('0')
      assert.equal(state.writes.length, 0)
      assert.deepEqual(
        persistent(await read(destinationKey)),
        destinationBefore
      )
      assert.deepEqual(
        persistent(await read(sourceKey)),
        persistent(sourceCurrent)
      )
      await page
        .getByRole('button', { name: en.systems.discard, exact: true })
        .click()
      record(`${failure}-${width}-explained-refresh-reselect-unsaved-recovery`)
    }
    await recovery.context.close()
    contexts.splice(contexts.indexOf(recovery.context), 1)
  }
  assert.equal(results.cases.length, results.expectedCases)
  assert.equal(results.pageErrors.length, 0)
} finally {
  for (const context of contexts) {
    await context.unrouteAll({ behavior: 'ignoreErrors' })
    await context.close()
  }
  await browser.close()
  await cleanup()
  await writeFile(
    output + '/results.json',
    JSON.stringify(results, null, 2) + '\n'
  )
}
