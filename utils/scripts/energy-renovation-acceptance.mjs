// Normal-app, read-only public selection plus explicitly marked owned-context
// sparse fixtures. Requires the running dev app; never starts/stops a service.
import { chromium, expect } from '@playwright/test'
import { connectDevChrome } from '/workspace/codex-orch/browser/client.mjs'
import fs from 'node:fs/promises'
import path from 'node:path'
import { parseArgs } from 'node:util'
import { parse as parseEnv } from 'dotenv'

const { values } = parseArgs({
  options: {
    locale: { type: 'string', default: 'en' },
    'output-dir': {
      type: 'string',
      default: '.tmp/energy-renovation-acceptance',
    },
  },
})
if (!['en', 'fi'].includes(values.locale))
  throw new Error('Use a shipped Energy locale: en or fi')
const env = parseEnv(await fs.readFile('.env'))
const baseUrl = `http://localhost:${process.env.DEV_PORT || env.DEV_PORT}`
const output = values['output-dir']
await fs.mkdir(output, { recursive: true })
const translations = JSON.parse(
  await fs.readFile(`i18n/energiakartta/${values.locale}.json`, 'utf8')
)
const lookup = (value, parts) =>
  !value
    ? undefined
    : Object.hasOwn(value, parts.join('.'))
      ? value[parts.join('.')]
      : lookup(value[parts[0]], parts.slice(1))
const t = (key) => {
  const text = lookup(translations, key.split('.'))
  if (typeof text !== 'string')
    throw new Error(`Missing acceptance translation: ${key}`)
  return text
}
const copy = (key) => t(`sidebar.building_info.renovation_model.${key}`)
const browser = await connectDevChrome(chromium)
const context = await browser.newContext({
  viewport: { width: 1920, height: 1080 },
})
const errors = []
const evidence = { locale: values.locale, checks: [], errors }
const record = (name) => {
  evidence.checks.push(name)
  console.log(`PASS ${name}`)
}
try {
  const page = await context.newPage()
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text())
  })
  await page.goto(`${baseUrl}/${values.locale}/energy`, {
    waitUntil: 'domcontentloaded',
    timeout: 60000,
  })
  await page.waitForSelector('.maplibregl-canvas')
  await page.evaluate(async () => {
    const { useMapInstanceStore } =
      await import('/src/common/store/mapStore/mapInstanceStore.ts')
    useMapInstanceStore
      .getState()
      ._map.jumpTo({ center: [24.943, 60.183], zoom: 16 })
  })
  await expect
    .poll(() =>
      page.evaluate(async () => {
        const { useMapInstanceStore } =
          await import('/src/common/store/mapStore/mapInstanceStore.ts')
        return useMapInstanceStore
          .getState()
          ._map.queryRenderedFeatures()
          .some((feature) => feature.properties?.main_purpose === '06')
      })
    )
    .toBe(true)
  const point = await page.evaluate(async () => {
    const { useMapInstanceStore } =
      await import('/src/common/store/mapStore/mapInstanceStore.ts')
    const map = useMapInstanceStore.getState()._map
    const features = map
      .queryRenderedFeatures()
      .filter(
        (feature) =>
          feature.properties?.main_purpose === '06' &&
          feature.layer.id === 'energymap_building_polygons-fill'
      )
    for (const feature of features) {
      const ring =
        feature.geometry.type === 'Polygon'
          ? feature.geometry.coordinates[0]
          : []
      if (!ring.length) continue
      const center = ring
        .slice(0, -1)
        .reduce(
          (sum, p) => [
            sum[0] + p[0] / (ring.length - 1),
            sum[1] + p[1] / (ring.length - 1),
          ],
          [0, 0]
        )
      const p = map.project(center)
      if (p.x > 500 && p.x < 1850 && p.y > 80 && p.y < 950)
        return { x: p.x, y: p.y, properties: feature.properties }
    }
    return null
  })
  if (!point)
    throw new Error(
      'No real rendered residential polygon available; acceptance remains qualified'
    )
  evidence.realSelection = point
  const bounds = await page.locator('.maplibregl-canvas').boundingBox()
  await page.mouse.click(bounds.x + point.x, bounds.y + point.y)
  const renovationTab = () =>
    page.getByRole('tab', {
      name: t('sidebar.building_info.aria.open_renovation'),
      exact: true,
    })
  await renovationTab().click()
  await expect(page.getByTestId('renovation-tab')).toBeVisible()
  await expect(page.getByTestId('renovation-recommendation')).toContainText(
    copy('saving')
  )
  record('real polygon selection and modeled recommendation')
  const screenshot = async (name, locator) => {
    if (locator) await locator.scrollIntoViewIfNeeded()
    await page.screenshot({ path: path.join(output, `${name}.png`) })
  }
  await screenshot('desktop-recommendation')
  evidence.desktopLayout = await page
    .getByTestId('renovation-tab')
    .evaluate((element) =>
      [...element.children].map((section) => {
        const rect = section.getBoundingClientRect()
        return { width: rect.width, x: rect.x, y: rect.y, height: rect.height }
      })
    )
  expect(
    evidence.desktopLayout.slice(0, 3).map((section) => section.width)
  ).toEqual([440, 560, 440])
  expect(evidence.desktopLayout[4].x).toBe(evidence.desktopLayout[1].x)

  const select = async (side, measures) => {
    await page
      .getByRole('combobox', {
        name: copy(`scenario.${side}.select`),
        exact: true,
      })
      .click()
    for (const measure of measures)
      await page
        .getByRole('option', { name: copy(`measure.${measure}`), exact: true })
        .click()
    await page.keyboard.press('Escape')
  }
  const metric = (group, value) =>
    page.getByTestId(`renovation-${group}-controls`).getByRole('button', {
      name: `${copy(`controls.${group}`)}: ${copy(`metric.${value}`)}`,
      exact: true,
    })
  await metric('bottom', 'co2').click()
  await select('b', ['awhp', 'windows'])
  await expect(page.getByTestId('renovation-scenario-b')).toContainText(
    copy('unit.co2_annual')
  )
  const prior = await page.getByTestId('renovation-scenario-b').innerText()
  await metric('top', 'water').click()
  expect(await page.getByTestId('renovation-scenario-b').innerText()).toBe(
    prior
  )
  await expect(page.getByTestId('renovation-recommendation')).toContainText(
    copy('reason.unsupported-water')
  )
  record(
    'independent controls, supported AWHP + windows/doors, Water retention'
  )
  await screenshot(
    'desktop-comparison',
    page.getByTestId('renovation-comparison')
  )
  await select('a', ['roof-insulation', 'windows'])
  const scenarioA = page.getByTestId('renovation-scenario-a')
  await expect(scenarioA.locator('[data-part="roof"]')).toHaveAttribute(
    'data-highlighted',
    'true'
  )
  await expect(scenarioA.locator('[data-part="windows"]')).toHaveAttribute(
    'data-highlighted',
    'true'
  )
  await expect(scenarioA).toContainText(
    copy('reason.unsupported-roof-insulation')
  )
  record('unsupported whole selection and simultaneous roof/window highlights')
  await screenshot('desktop-unsupported', scenarioA)
  await page.setViewportSize({ width: 1200, height: 900 })
  await expect(page.getByTestId('renovation-scenario-b')).toContainText(
    copy('measure.awhp')
  )
  expect(
    (await page.getByTestId('renovation-tab').boundingBox()).width
  ).toBeLessThanOrEqual(1200)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    1200
  )
  await screenshot(
    'narrow-desktop',
    page.getByTestId('renovation-recommendation').locator('h2')
  )
  record(
    '1200px desktop fullscreen retains controls and scenarios without overflow'
  )
  // Use responsive state, then wait for the existing forced-mobile remount.
  await page.setViewportSize({ width: 380, height: 900 })
  await expect(
    page.getByTestId('building-info-tab-page-renovation')
  ).toBeVisible()
  await expect
    .poll(() =>
      page
        .getByTestId('renovation-tab')
        .evaluate(
          (element) =>
            getComputedStyle(element).gridTemplateColumns.split(' ').length
        )
    )
    .toBe(1)
  await screenshot(
    'mobile-recommendation',
    page.getByTestId('renovation-recommendation').locator('h2')
  )
  await screenshot(
    'mobile-comparison',
    page.getByTestId('renovation-scenario-b')
  )
  await screenshot(
    'mobile-static-information',
    page.getByTestId('renovation-static-information')
  )
  await page.setViewportSize({ width: 320, height: 780 })
  const trigger = page.getByRole('combobox', {
    name: copy('scenario.b.select'),
    exact: true,
  })
  await trigger.focus()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('listbox')).toBeVisible()
  await page.keyboard.press('Home')
  await page.keyboard.press('Space')
  await expect(
    page.getByRole('option', { name: copy('measure.aahp'), exact: true })
  ).toHaveAttribute('aria-selected', 'true')
  await page.keyboard.press('Space')
  await expect(
    page.getByRole('option', { name: copy('measure.aahp'), exact: true })
  ).toHaveAttribute('aria-selected', 'false')
  await page.keyboard.press('Escape')
  await page
    .getByRole('button', {
      name: t('sidebar.building_info.aria.collapse'),
      exact: true,
    })
    .click()
  await page
    .getByRole('button', {
      name: t('sidebar.building_info.aria.open_renovation'),
      exact: true,
    })
    .click()
  await expect(page.getByTestId('renovation-scenario-b')).toContainText(
    copy('measure.awhp')
  )
  await page
    .getByRole('tab', {
      name: t('sidebar.building_info.aria.open_overview'),
      exact: true,
    })
    .click()
  await expect(page.getByTestId('building-info-tab-page-basic')).toBeVisible()
  await renovationTab().click()
  await expect(
    page.getByTestId('renovation-scenario-a').locator('[data-part="roof"]')
  ).toHaveAttribute('data-highlighted', 'true')
  record(
    '380/320px layout, keyboard open/Escape, tab and collapse/reopen state'
  )
  await page
    .getByRole('button', {
      name: t('sidebar.building_info.provenance.view.open'),
      exact: true,
    })
    .click()
  await expect(
    page.getByTestId('building-info-provenance-heading')
  ).toBeVisible()
  await page
    .getByRole('button', {
      name: t('sidebar.building_info.provenance.view.close'),
      exact: true,
    })
    .click()
  await expect(page.getByTestId('renovation-scenario-b')).toContainText(
    copy('measure.awhp')
  )
  record('provenance disclosure and return retain renovation state')
  await page.setViewportSize({ width: 1920, height: 1080 })
  await page
    .getByRole('button', {
      name: t('sidebar.building_info.aria.close'),
      exact: true,
    })
    .click()
  await expect(page.getByTestId('renovation-tab')).toHaveCount(0)
  const mapBounds = await page.locator('.maplibregl-canvas').boundingBox()
  await page.mouse.click(mapBounds.x + point.x, mapBounds.y + point.y)
  await renovationTab().click()
  await expect(page.getByTestId('renovation-scenario-b')).toContainText(
    copy('baseline')
  )
  record('close and real building reselection reset selections')
  await page.setViewportSize({ width: 320, height: 780 })
  await expect
    .poll(() =>
      page
        .getByTestId('renovation-tab')
        .evaluate(
          (element) =>
            getComputedStyle(element).gridTemplateColumns.split(' ').length
        )
    )
    .toBe(1)
  // Explicit test-owned fixture. The real source selection above is unchanged
  // on the server; no fixture is written to a user account or source service.
  await page.evaluate(async () => {
    const { useMapStore } =
      await import('/src/common/store/mapStore/mapStore.ts')
    const feature = useMapStore.getState().selectedFeatures[0]
    useMapStore.getState().setSelectedFeatures([
      {
        ...feature,
        properties: {
          building_key: 'F109.2-sparse-fixture',
          main_purpose: '99',
        },
      },
    ])
  })
  await renovationTab().click()
  await expect(page.getByTestId('renovation-top-controls')).toBeVisible()
  await metric('top', 'water').click()
  await expect(page.getByTestId('renovation-recommendation')).toContainText(
    copy('reason.unsupported-water')
  )
  await screenshot(
    'mobile-sparse-water',
    page.getByTestId('renovation-recommendation').locator('h2')
  )
  const overflow = await page.evaluate(() => ({
    viewport: innerWidth,
    document: document.documentElement.scrollWidth,
  }))
  expect(overflow.document).toBe(overflow.viewport)
  evidence.overflow = overflow
  record(
    'guarded sparse fixture retains controls and Water, no horizontal overflow'
  )
  expect(errors).toEqual([])
  record('no page or console errors')
} finally {
  await fs.writeFile(
    path.join(output, 'acceptance.json'),
    JSON.stringify(evidence, null, 2)
  )
  await context.close()
  await browser.close() // Disconnect only this CDP client; leave the service up.
}
