// Read-only public selection and explicitly marked in-memory cases on the running app.
import { chromium, expect } from '@playwright/test'
import fs from 'node:fs/promises'
import path from 'node:path'
import { inspect, parseArgs } from 'node:util'
import { parse as parseEnv } from 'dotenv'
import { acquireAdmission } from './energy-renovation-admission.mjs'
import {
  bounded,
  chromeProjects,
  reconcileChrome,
} from './energy-renovation-chrome.mjs'

const { values } = parseArgs({
  options: {
    locale: { type: 'string', default: 'en' },
    project: { type: 'string' },
    'output-dir': { type: 'string' },
    'admission-check': { type: 'boolean' },
    'reconcile-cleanup': { type: 'boolean' },
    'isolation-check': { type: 'boolean' },
  },
})
if (!['en', 'fi'].includes(values.locale))
  throw new Error('Use a shipped Energy locale: en or fi')
let output
let translations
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
const aria = (key) => t(`sidebar.building_info.aria.${key}`)
const buildingCopy = (key) => t(`sidebar.building_info.${key}`)
const evidence = {
  locale: values.locale,
  checks: [],
  errors: [],
  failures: [],
  chromeTrace: [],
}
const record = (name) => {
  evidence.checks.push(name)
  console.log(`PASS ${name}`)
}
const current = (page) => page.getByTestId('renovation-top-controls')
const recommended = (page) => page.getByTestId('renovation-recommendation')
const scenario = (page, side) => page.getByTestId(`renovation-scenario-${side}`)
const table = (panel) => panel.getByTestId('renovation-consumption-values')
const row = (panel, basis) =>
  table(panel).locator(`[data-metric-value-id="${basis}"]`)
const metric = (page, group, value) =>
  page.getByTestId(`renovation-${group}-controls`).getByRole('button', {
    name: `${copy(`controls.${group}`)}: ${copy(`metric.${value}`)}`,
    exact: true,
  })
const openRenovation = async (page) => {
  await page
    .getByRole('tab', { name: aria('open_renovation'), exact: true })
    .press('Enter', { timeout: 30_000 })
  await expect(page.getByTestId('renovation-tab')).toBeVisible()
}
const screenshot = async (page, name, anchor) => {
  if (anchor) await anchor.scrollIntoViewIfNeeded()
  await page.screenshot({
    path: path.join(output, `${name}.png`),
    animations: 'disabled',
  })
}
const select = async (page, side, measures) => {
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
const formattedPercent = (amount) =>
  new Intl.NumberFormat(values.locale, {
    style: 'percent',
    maximumFractionDigits: 2,
    signDisplay: amount === 0 ? 'auto' : 'always',
  }).format(amount / 100)

// This seam only changes in-memory selection inside the owned test context.
const selectFixture = async (page, properties = {}) => {
  await expect
    .poll(
      () =>
        page.evaluate(async () => {
          const { useMapInstanceStore } =
            await import('/src/common/store/mapStore/mapInstanceStore.ts')
          const { useAppletStore } =
            await import('/src/applets/energy/state/appletStore.ts')
          const map = useMapInstanceStore.getState()._map
          if (!map?.isStyleLoaded()) return false
          if (map.getZoom() < 16) map.jumpTo({ zoom: 16 })
          return (
            useAppletStore.getState().effectiveGeography === 'buildings' &&
            Boolean(map.getLayer('energymap_building_polygons-fill'))
          )
        }),
      { timeout: 30_000 }
    )
    .toBe(true)
  await page.evaluate(async (overrides) => {
    // Vite may serve the active store with an HMR query. Import that instance
    // so a fresh URL cannot create a disconnected Zustand store.
    const storeUrl = performance
      .getEntriesByType('resource')
      .find(
        ({ name }) => new URL(name).pathname === '/src/common/store/index.ts'
      )?.name
    if (!storeUrl) throw new Error('The app map store has not loaded')
    const { useMapStore } = await import(storeUrl)
    const {
      ENERGYMAP_BUILDING_POLYGONS_SOURCE_ID: source,
      ENERGYMAP_BUILDING_POLYGONS_SOURCE_LAYER: sourceLayer,
    } = await import('/src/applets/energy/layers/buildingSource.ts')
    useMapStore.getState().setSelectedFeatures([
      {
        id: 114010,
        type: 'Feature',
        source,
        sourceLayer,
        layer: { id: 'energymap_building_polygons-fill' },
        properties: {
          building_key: 'F114.1-in-memory-wood-fixture',
          main_purpose: '05',
          construction_year: 1970,
          heating_energy_source: '07',
          heating_method: '01',
          floor_area: 100,
          ...overrides,
        },
      },
    ])
  }, properties)
  await openRenovation(page)
}
const checkQuantity = async (target, basis, { amount, unit }) => {
  const annual = basis === 'annualTotal'
  const displayAmount = new Intl.NumberFormat(values.locale, {
    maximumFractionDigits: annual ? 0 : 1,
  }).format(amount)
  const quantity = target.locator(':scope > :nth-child(2)')
  const basisCell = target.locator(':scope > :nth-child(3)')
  await expect(quantity.getByText(displayAmount, { exact: true })).toBeVisible()
  await expect(quantity.getByText(unit, { exact: true })).toBeVisible()
  await expect(basisCell).toHaveText(
    copy(annual ? 'table.whole_building' : 'table.per_square_meter').replace(
      '{unit}',
      unit
    )
  )
}
const checkAmount = (panel, basis, quantity) =>
  checkQuantity(row(panel, basis), basis, quantity)

const checkWaterAmount = async (panel, amount) => {
  const target = row(panel, 'annualTotal')
  const displayAmount = new Intl.NumberFormat(
    values.locale === 'en' ? 'en-FI' : values.locale,
    {
      maximumFractionDigits: 1,
    }
  ).format(amount)
  await expect(target.getByText(displayAmount, { exact: true })).toBeVisible()
  await expect(
    target.getByText(buildingCopy('units.cubic_meters_per_year'), {
      exact: true,
    })
  ).toBeVisible()
  await expect(
    target.getByText(buildingCopy('panels.energy.metric.annual_total'), {
      exact: true,
    })
  ).toBeVisible()
  await expect(row(panel, 'perSquareMeter')).toHaveCount(0)
}
const checkUpper = async (page, { unit, baseline, projected }) => {
  await checkAmount(current(page), 'annualTotal', { amount: baseline, unit })
  await checkAmount(recommended(page), 'annualTotal', {
    amount: projected,
    unit,
  })
  await checkAmount(current(page), 'perSquareMeter', {
    amount: baseline / 100,
    unit,
  })
  await checkAmount(recommended(page), 'perSquareMeter', {
    amount: projected / 100,
    unit,
  })
  await expect(
    recommended(page).getByText(copy('measure.solar'), { exact: true })
  ).toBeVisible()
}
const checkAlignment = async (page) => {
  const offsets = []
  for (const basis of ['annualTotal', 'perSquareMeter']) {
    const blue = await row(current(page), basis).boundingBox()
    const purple = await row(recommended(page), basis).boundingBox()
    const offset = Math.abs(blue.y - purple.y)
    expect(offset).toBeLessThanOrEqual(1)
    offsets.push(offset)
  }
  return offsets
}
const checkWaterAlignment = async (page) => {
  const blue = await row(current(page), 'annualTotal').boundingBox()
  const purple = await row(recommended(page), 'annualTotal').boundingBox()
  const offset = Math.abs(blue.y - purple.y)
  expect(offset).toBeLessThanOrEqual(1)
  return offset
}
const checkIcons = async (page, category) => {
  for (const [panel, color, energyAsset] of [
    [current(page), 'rgb(7, 92, 255)', 'consumption-table-energy.svg'],
    [
      recommended(page),
      'rgb(163, 71, 255)',
      'consumption-table-recommendation.svg',
    ],
  ]) {
    for (const basis of ['annualTotal', 'perSquareMeter']) {
      const icon = row(panel, basis).locator(
        ':scope > [aria-hidden="true"] > *'
      )
      await expect(icon).toBeVisible()
      if (category === 'energy') {
        await expect(icon).toHaveAttribute(
          'src',
          new RegExp(`/${energyAsset}$`)
        )
        await expect
          .poll(() => icon.evaluate((image) => image.naturalWidth))
          .toBeGreaterThan(0)
      } else {
        await expect(icon).toHaveCSS('background-color', color)
        await expect(icon).toHaveCSS(
          'mask-image',
          new RegExp(`renovation-control-${category}\\.svg`)
        )
      }
      const offset = await icon.evaluate((element) => {
        const center = (node) => {
          const { y, height } = node.getBoundingClientRect()
          return y + height / 2
        }
        return Math.abs(
          center(element) - center(element.parentElement.nextElementSibling)
        )
      })
      expect(offset).toBeLessThanOrEqual(1)
    }
  }
}
const checkNoOverflow = async (page) => {
  const sizes = await page
    .getByTestId('renovation-tab')
    .evaluate((element) => ({
      app: [document.documentElement.scrollWidth, innerWidth],
      tab: [element.scrollWidth, element.clientWidth],
      upperPanels: Array.from(element.children)
        .slice(0, 2)
        .map((panel) => [panel.scrollWidth, panel.clientWidth]),
    }))
  expect(sizes.app[0]).toBeLessThanOrEqual(sizes.app[1])
  expect(sizes.tab[0]).toBeLessThanOrEqual(sizes.tab[1])
  for (const [contentWidth, panelWidth] of sizes.upperPanels)
    expect(contentWidth).toBeLessThanOrEqual(panelWidth)
}

const checkScenarioAlignment = async (page, side) => {
  const panel = scenario(page, side)
  const geometry = await panel.evaluate((element) => {
    const box = (node) => {
      const { left, right } = node.getBoundingClientRect()
      return { left, right }
    }
    const label = element.querySelector(
      '[data-slot="multi-select-header"] > span:first-child'
    )
    const trigger = element.querySelector('[data-slot="trigger"]')
    const row = element.querySelector('[data-metric-value-id="annualTotal"]')
    const icon = row?.children[0]
    const value = row?.children[1]
    return {
      content: box(element),
      label: box(label),
      trigger: box(trigger),
      icon: box(icon),
      value: box(value),
      document: [document.documentElement.scrollWidth, innerWidth],
    }
  })
  expect(
    Math.abs(geometry.label.left - geometry.content.left)
  ).toBeLessThanOrEqual(1)
  expect(
    Math.abs(geometry.value.left - geometry.content.left)
  ).toBeLessThanOrEqual(1)
  expect(geometry.trigger.left).toBeLessThan(geometry.content.left)
  expect(geometry.icon.left).toBeLessThan(geometry.content.left)
  expect(geometry.document[0]).toBeLessThanOrEqual(geometry.document[1])
  return geometry
}

const checkScenarioHelpOrder = async (page) => {
  const trigger = page.getByRole('combobox', {
    name: copy('scenario.a.select'),
    exact: true,
  })
  const clear = scenario(page, 'a').getByRole('button', {
    name: copy('scenario.a.clear'),
    exact: true,
  })
  const help = row(scenario(page, 'a'), 'annualTotal').getByRole('button', {
    name: copy('table.area_help').replace('{section}', copy('scenario.a')),
    exact: true,
  })
  await trigger.focus()
  await page.keyboard.press('Tab')
  await expect(clear).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(help).toBeFocused()
}

const realBuilding = async (page) => {
  await expect
    .poll(
      async () => {
        return page.evaluate(async () => {
          const { useMapInstanceStore } =
            await import('/src/common/store/mapStore/mapInstanceStore.ts')
          const map = useMapInstanceStore.getState()._map
          if (!map) return false
          if (map.getZoom() < 16)
            map.jumpTo({ center: [24.943, 60.183], zoom: 16 })
          return map
            .queryRenderedFeatures()
            .some(
              (feature) =>
                feature.properties?.main_purpose === '06' &&
                feature.layer.id === 'energymap_building_polygons-fill'
            )
        })
      },
      { timeout: 30_000 }
    )
    .toBe(true)
  const point = await page.evaluate(async () => {
    const { useMapInstanceStore } =
      await import('/src/common/store/mapStore/mapInstanceStore.ts')
    const map = useMapInstanceStore.getState()._map
    for (const feature of map.queryRenderedFeatures({
      layers: ['energymap_building_polygons-fill'],
    })) {
      if (
        feature.properties?.main_purpose !== '06' ||
        feature.geometry.type !== 'Polygon'
      )
        continue
      const ring = feature.geometry.coordinates[0].slice(0, -1)
      if (ring.length === 0) continue
      const center = ring.reduce(
        ([x, y], p) => [x + p[0] / ring.length, y + p[1] / ring.length],
        [0, 0]
      )
      const { x, y } = map.project(center)
      if (x > 500 && x < 1850 && y > 80 && y < 950)
        return { x, y, buildingKey: feature.properties.building_key }
    }
    return null
  })
  if (!point) throw new Error('No real rendered residential polygon available')
  evidence.realSelection = point
  const bounds = await page.locator('.maplibregl-canvas').boundingBox()
  await page.mouse.click(bounds.x + point.x, bounds.y + point.y)
  await openRenovation(page)
  await expect(
    current(page).getByTestId('renovation-read-state')
  ).toContainText(copy('read.public'))
  await expect(
    recommended(page).getByRole('heading', {
      name: copy('measures.energy'),
      exact: true,
    })
  ).toBeVisible()
  record('real rendered building and public inputs')
}

const checkHelpOrder = async (page) => {
  const blue = row(current(page), 'annualTotal').getByRole('button', {
    name: copy('table.annual_calculation_details'),
    exact: true,
  })
  const purple = row(recommended(page), 'annualTotal').getByRole('button', {
    name: copy('table.area_help').replace(
      '{section}',
      copy('recommendation.title')
    ),
    exact: true,
  })
  await current(page)
    .getByRole('button', { name: copy('component.waterHeating'), exact: true })
    .focus()
  await page.keyboard.press('Tab')
  await expect(blue).toBeFocused()
  await expect(page.getByRole('tooltip')).toContainText(
    copy('basis.annual').replace('{area}', '100')
  )
  await page.keyboard.press('Escape')
  await expect(page.getByRole('tooltip')).toBeHidden()
  await expect(blue).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(purple).toBeFocused()
  await expect(page.getByRole('tooltip')).toContainText(
    copy('basis.annual').replace('{area}', '100')
  )
  await page.keyboard.press('Escape')
}

const checkOverviewAlignment = async (page, project) => {
  // Building Info reads published tile intensities. Renovation reads its model.
  await selectFixture(page, {
    wood_default_total: 123.4,
    wood_default_heat: 100,
    wood_default_elec: 23.4,
  })
  const [title, label, helpLabel] =
    values.locale === 'en'
      ? ['Energy consumption', 'Energy use', 'Annual calculation details']
      : ['Energiankulutus', 'Energiankäyttö', 'Vuosilaskennan tiedot']
  await expect(
    current(page).getByRole('heading', { name: title, exact: true })
  ).toBeVisible()
  await page
    .getByRole('tab', { name: aria('open_overview'), exact: true })
    .press('Enter')
  const overview = page.getByTestId('building-info-panel-energyConsumption')
  await expect(overview.getByText(title, { exact: true })).toBeVisible()
  await expect(
    overview.getByText(
      buildingCopy('panels.energy.sections.estimated_consumption'),
      { exact: true }
    )
  ).toHaveCount(0)
  const energy = overview.getByRole('button', { name: label, exact: true })
  await expect(energy).toHaveText(label)
  await overview
    .getByRole('button', {
      name: buildingCopy('panels.energy.primary.water'),
      exact: true,
    })
    .click()
  await expect(energy).toHaveAttribute('aria-pressed', 'false')
  await energy.hover()
  await expect(page.getByRole('tooltip')).toHaveText(label)
  await page.mouse.move(0, 0)
  await energy.press('Enter')
  await expect(energy).toHaveAttribute('aria-pressed', 'true')
  const overviewTable = overview.getByTestId(
    'building-info-energy-consumption-values'
  )
  const rows = overviewTable.locator('[data-metric-value-id]')
  await expect(rows).toHaveCount(2)
  for (const [index, basis, amount] of [
    [0, 'annualTotal', 12340],
    [1, 'perSquareMeter', 123.4],
  ]) {
    const target = rows.nth(index)
    await expect(target).toHaveAttribute('data-metric-value-id', basis)
    await checkQuantity(target, basis, { amount, unit: 'kWh' })
    const icon = target.locator(':scope > [aria-hidden="true"] > img')
    await expect(icon).toHaveAttribute(
      'src',
      /\/consumption-table-energy\.svg$/
    )
    const layout = await target.evaluate((element) => {
      const [icon, value, basis] = element.children
      const row = element.getBoundingClientRect()
      const middle = (node) => {
        const { top, bottom } = node.getBoundingClientRect()
        return (top + bottom) / 2
      }
      return {
        iconOffset: Math.abs(middle(icon) - middle(value)),
        basisOffset: Math.abs(middle(basis) - middle(value)),
        fits:
          element.scrollWidth <= element.clientWidth &&
          row.left >= 0 &&
          row.right <= innerWidth,
      }
    })
    expect(layout.iconOffset).toBeLessThanOrEqual(1)
    expect(layout.basisOffset).toBeLessThanOrEqual(1)
    expect(layout.fits).toBe(true)
  }
  const help = rows
    .first()
    .getByRole('button', { name: helpLabel, exact: true })
  await overview
    .getByTestId('building-info-energy-submetric-row')
    .getByRole('button')
    .last()
    .focus()
  await page.keyboard.press('Tab')
  await expect(help).toBeFocused()
  await expect(page.getByRole('tooltip')).toHaveText(
    buildingCopy('provenance.calculations.intensity_times_area')
  )
  await page.keyboard.press('Escape')
  await expect(page.getByRole('tooltip')).toBeHidden()
  await expect(help).toBeFocused()
  await screenshot(page, `${project}-overview`, overviewTable)
  await openRenovation(page)
  for (const group of ['top', 'bottom']) {
    const button = metric(page, group, 'energy')
    await expect(button).toHaveAccessibleName(
      `${copy(`controls.${group}`)}: ${label}`
    )
    await expect(button).toHaveText(label)
    await metric(page, group, 'water').click()
    await button.hover()
    await expect(page.getByRole('tooltip')).toHaveText(label)
    await page.mouse.move(0, 0)
    await button.press('Enter')
    await expect(button).toHaveAttribute('aria-pressed', 'true')
  }
  record(
    `${project} Overview and Renovation titles, buttons, source values, row layout and keyboard help`
  )
}

const desktop = async (page) => {
  await checkOverviewAlignment(page, 'desktop')
  await checkUpper(page, {
    unit: 'kWh',
    baseline: 45500,
    projected: 41401.92308,
  })
  evidence.rowOffsets = { energy: await checkAlignment(page) }
  await checkIcons(page, 'energy')
  await expect(recommended(page)).not.toContainText(copy('baseline_x0'))
  await expect(recommended(page)).not.toContainText(copy('candidate_xs'))
  await expect(recommended(page)).not.toContainText(copy('authored_advice'))
  await current(page).evaluate((panel) => panel.scrollIntoView({ block: 'start' }))
  await screenshot(page, 'desktop-upper-pair')

  await checkHelpOrder(page)

  await selectFixture(page, {
    building_key: 'F114.2-in-memory-direct-electric',
    construction_year: 1990,
    heating_energy_source: '04',
    heating_method: '03',
  })

  await select(page, 'a', ['gshp', 'solar'])
  const scenarioA = scenario(page, 'a')
  const scenarioB = scenario(page, 'b')
  await expect(scenarioA).toHaveAttribute('data-calculation', 'exact')
  const stableA = await scenarioA.innerText()
  await select(page, 'b', ['gshp', 'solar'])
  await expect(scenarioB).toHaveAttribute('data-calculation', 'exact')
  await select(page, 'b', ['aahp'])
  await expect(scenarioB).toHaveAttribute('data-calculation', 'estimate')
  await expect(scenarioB).toContainText(copy('comparison.estimate'))
  await checkAmount(scenarioB, 'annualTotal', {
    amount: 9780.76923,
    unit: 'kWh',
  })
  await checkAmount(scenarioB, 'perSquareMeter', {
    amount: 97.8076923,
    unit: 'kWh',
  })
  await expect(scenarioB).toContainText(
    copy('comparison.change.decrease').replace(
      '{percent}',
      formattedPercent(-60.262520515)
    )
  )
  await expect(
    row(scenarioB, 'annualTotal').locator(':scope > [aria-hidden="true"] img')
  ).toHaveAttribute('src', /consumption-table-recommendation\.svg$/)
  evidence.scenarioAlignment = {
    a: await checkScenarioAlignment(page, 'a'),
    b: await checkScenarioAlignment(page, 'b'),
  }
  await checkScenarioHelpOrder(page)
  await expect(page.getByTestId('renovation-difference')).toHaveCount(0)
  await screenshot(page, 'desktop-scenario-comparison', scenarioA)

  await scenarioB
    .getByRole('button', { name: copy('scenario.b.clear'), exact: true })
    .click()
  await expect(scenarioB).toHaveAttribute('data-calculation', 'exact')
  expect(await scenarioA.innerText()).toBe(stableA)
  await select(page, 'b', ['gshp', 'awhp', 'solar', 'windows'])
  await expect(scenarioB).toHaveAttribute('data-calculation', 'unavailable')
  for (const measure of ['gshp', 'awhp', 'solar', 'windows'])
    await expect(scenarioB).toContainText(copy(`measure.${measure}`))
  await expect(scenarioB).toContainText(copy('reason.conflicting-replacements'))
  await expect(scenarioB).not.toContainText(
    copy('reason.unsupported-combination')
  )
  await expect(table(scenarioB)).toHaveCount(0)
  await select(page, 'b', ['awhp'])
  await expect(scenarioB).toHaveAttribute('data-calculation', 'estimate')
  await expect(scenarioB).toContainText(copy('comparison.estimate'))
  await expect(scenarioB).not.toContainText(
    copy('reason.conflicting-replacements')
  )
  await expect(table(scenarioB)).toBeVisible()
  await scenarioB
    .getByRole('button', { name: copy('scenario.b.clear'), exact: true })
    .click()
  expect(await scenarioA.innerText()).toBe(stableA)
  record(
    'exact-to-estimated baseline comparison, aligned overflow, keyboard help and conflicting replacements'
  )

  await selectFixture(page)
  const electricity = current(page).getByRole('button', {
    name: copy('component.electricity'),
    exact: true,
  })
  const before = await table(current(page)).innerText()
  const projectedBefore = await table(recommended(page)).innerText()
  await electricity.click()
  await expect(table(current(page))).not.toHaveText(before)
  await expect(table(recommended(page))).not.toHaveText(projectedBefore)
  await expect(recommended(page)).toContainText(copy('measure.solar'))
  await electricity.click()
  await checkUpper(page, {
    unit: 'kWh',
    baseline: 45500,
    projected: 41401.92308,
  })

  await metric(page, 'bottom', 'co2').click()
  await select(page, 'b', ['awhp', 'windows'])
  await expect(row(scenarioB, 'annualTotal')).toContainText('kg CO₂')
  const prior = await scenarioB.innerText()
  await metric(page, 'top', 'cost').click()
  await checkUpper(page, {
    unit: '€',
    baseline: 4249.1243,
    projected: 3853.7771,
  })
  evidence.rowOffsets.cost = await checkAlignment(page)
  await checkIcons(page, 'cost')
  await metric(page, 'top', 'co2').click()
  await checkUpper(page, {
    unit: 'kg CO₂',
    baseline: 109.3413,
    projected: 91.5577,
  })
  evidence.rowOffsets.co2 = await checkAlignment(page)
  await checkIcons(page, 'co2')
  await metric(page, 'top', 'water').focus()
  await page.keyboard.press('Enter')
  await checkWaterAmount(current(page), 87.6)
  await checkWaterAmount(recommended(page), 87.6)
  await expect(
    page.getByTestId('renovation-water-resident-control')
  ).toHaveCount(1)
  await expect(current(page)).toContainText(
    buildingCopy('provenance.sources.current_reference_occupancy')
  )
  await expect(current(page)).toContainText(
    buildingCopy('provenance.calculations.annual_water')
  )
  await expect(current(page)).not.toContainText(
    buildingCopy('panels.energy.water.description')
  )
  const residentSwitch = page.getByRole('switch', {
    name: buildingCopy('panels.energy.water.change_resident_count'),
    exact: true,
  })
  await residentSwitch.focus()
  await page.keyboard.press('Space')
  const residentInput = page.getByRole('textbox', {
    name: buildingCopy('panels.energy.water.resident_count'),
    exact: true,
  })
  await residentInput.press('ArrowUp')
  await checkWaterAmount(current(page), 131.4)
  await checkWaterAmount(recommended(page), 131.4)
  await expect(current(page)).toContainText(
    buildingCopy('provenance.sources.user_resident_count')
  )
  await expect(current(page)).toContainText(
    buildingCopy('provenance.calculations.annual_water')
  )
  await expect(current(page)).toContainText(copy('reason.unsupported-water'))
  await expect(recommended(page)).toContainText(copy('limitations.model'))
  await expect(recommended(page)).toContainText(
    copy('limitations.cost').split('. ').at(-1)
  )

  expect(await scenarioB.innerText()).toBe(prior)

  await metric(page, 'bottom', 'water').focus()
  await page.keyboard.press('Enter')
  await expect(page.getByTestId('renovation-bottom-controls')).toContainText(
    copy('reason.unsupported-water')
  )
  await expect(page.getByTestId('renovation-bottom-controls')).toContainText(
    buildingCopy('provenance.sources.user_resident_count')
  )
  await expect(page.getByTestId('renovation-bottom-controls')).toContainText(
    buildingCopy('provenance.calculations.annual_water')
  )
  await expect(
    page.getByTestId('renovation-bottom-controls')
  ).not.toContainText(buildingCopy('panels.energy.water.description'))
  for (const side of ['a', 'b']) {
    await checkWaterAmount(scenario(page, side), 131.4)
    await expect(scenario(page, side)).not.toHaveAttribute('data-calculation')
    await expect(scenario(page, side)).not.toContainText(
      copy('comparison.change.unchanged').replace(
        '{percent}',
        formattedPercent(0)
      )
    )
  }
  await select(page, 'a', ['aahp'])
  await checkWaterAmount(scenario(page, 'a'), 131.4)
  await checkWaterAmount(scenario(page, 'b'), 131.4)
  await screenshot(page, 'desktop-water-results', table(current(page)))

  await metric(page, 'top', 'energy').click()
  await expect(
    page.getByTestId('renovation-bottom-controls').getByRole('textbox', {
      name: buildingCopy('panels.energy.water.resident_count'),
      exact: true,
    })
  ).toHaveValue('3')
  await metric(page, 'bottom', 'energy').click()
  await expect(scenario(page, 'a')).toContainText(copy('measure.aahp'))
  await expect(scenario(page, 'b')).toContainText(copy('measure.awhp'))
  await expect(scenario(page, 'b')).toContainText(copy('measure.windows'))
  await expect(recommended(page)).toContainText(copy('measure.solar'))
  record(
    'complete fixture, stable overall package, Water parity/editor, keyboard controls and independent comparison'
  )
}

const narrowDesktop = async (page) => {
  await selectFixture(page)
  await checkUpper(page, {
    unit: 'kWh',
    baseline: 45500,
    projected: 41401.92308,
  })
  evidence.narrow = await page.getByTestId('renovation-tab').evaluate((tab) => {
    const heading = tab.querySelector(
      '[data-testid="renovation-recommendation"] h2'
    )
    const style = getComputedStyle(heading)
    return {
      width: tab.clientWidth,
      columns: getComputedStyle(tab).gridTemplateColumns.split(' '),
      headingLines: Math.round(
        (heading.clientHeight - parseFloat(style.paddingBottom)) /
          parseFloat(style.lineHeight)
      ),
    }
  })
  expect(evidence.narrow.columns).toHaveLength(3)
  expect(evidence.narrow.headingLines).toBeGreaterThan(1)
  evidence.narrow.rowOffsets = { energy: await checkAlignment(page) }
  for (const category of ['cost', 'co2']) {
    await metric(page, 'top', category).click()
    evidence.narrow.rowOffsets[category] = await checkAlignment(page)
  }
  await metric(page, 'top', 'water').click()
  await checkWaterAmount(current(page), 87.6)
  await checkWaterAmount(recommended(page), 87.6)
  evidence.narrow.rowOffsets.water = await checkWaterAlignment(page)
  await metric(page, 'top', 'energy').click()
  await checkNoOverflow(page)
  await screenshot(page, 'narrow-desktop-upper-pair', table(current(page)))
  record('1100px desktop with wrapping heading, aligned rows and no overflow')
}

const mobile = async (page) => {
  await checkOverviewAlignment(page, 'mobile')
  await checkUpper(page, {
    unit: 'kWh',
    baseline: 45500,
    projected: 41401.92308,
  })
  const tab = page.getByTestId('renovation-tab')
  await expect
    .poll(() =>
      tab.evaluate(
        (element) =>
          getComputedStyle(element).gridTemplateColumns.split(' ').length
      )
    )
    .toBe(1)
  expect((await current(page).boundingBox()).y).toBeLessThan(
    (await recommended(page).boundingBox()).y
  )
  await checkNoOverflow(page)
  await checkHelpOrder(page)
  for (const side of ['a', 'b']) {
    await checkAmount(scenario(page, side), 'annualTotal', {
      amount: 45500,
      unit: 'kWh',
    })
    await checkAmount(scenario(page, side), 'perSquareMeter', {
      amount: 455,
      unit: 'kWh',
    })
    await expect(scenario(page, side)).toContainText(
      copy('comparison.change.unchanged').replace(
        '{percent}',
        formattedPercent(0)
      )
    )
    await checkScenarioAlignment(page, side)
  }
  await checkScenarioHelpOrder(page)
  await screenshot(page, 'mobile-current', table(current(page)))
  await screenshot(page, 'mobile-recommendation', table(recommended(page)))
  await screenshot(page, 'mobile-scenario-comparison', scenario(page, 'a'))

  await metric(page, 'top', 'water').focus()
  await page.keyboard.press('Enter')
  await checkWaterAmount(current(page), 87.6)
  await checkWaterAmount(recommended(page), 87.6)
  await metric(page, 'bottom', 'water').focus()
  await page.keyboard.press('Enter')
  await checkWaterAmount(scenario(page, 'a'), 87.6)
  await checkWaterAmount(scenario(page, 'b'), 87.6)
  await checkNoOverflow(page)
  await screenshot(page, 'mobile-water-current', table(current(page)))
  await screenshot(page, 'mobile-water-comparison', scenario(page, 'a'))
  await metric(page, 'top', 'energy').click()
  await metric(page, 'bottom', 'energy').click()

  await page.setViewportSize({ width: 320, height: 780 })
  await checkNoOverflow(page)
  expect((await current(page).boundingBox()).y).toBeLessThan(
    (await recommended(page).boundingBox()).y
  )
  await checkHelpOrder(page)
  await checkScenarioAlignment(page, 'a')
  await checkScenarioAlignment(page, 'b')
  await checkScenarioHelpOrder(page)
  await page
    .getByRole('button', { name: aria('collapse'), exact: true })
    .click()
  await page
    .getByRole('button', { name: aria('open_renovation'), exact: true })
    .click()
  await page
    .getByRole('tab', { name: aria('open_overview'), exact: true })
    .click()
  await expect(page.getByTestId('building-info-tab-page-basic')).toBeVisible()
  await openRenovation(page)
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
  await expect(table(recommended(page))).toBeVisible()
  record('380/320px stacked reading order, units and keyboard area help')

  await selectFixture(page, {
    floor_area: null,
    building_key: 'F114.1-in-memory-missing-area',
  })
  for (const [panel, amount] of [
    [current(page), 455],
    [recommended(page), 414.0192308],
  ]) {
    await expect(row(panel, 'annualTotal')).toHaveCount(0)
    await checkAmount(panel, 'perSquareMeter', { amount, unit: 'kWh' })
    await expect(panel).toContainText(copy('reason.missing-annual-area'))
  }
  for (const side of ['a', 'b']) {
    await expect(row(scenario(page, side), 'annualTotal')).toHaveCount(0)
    await checkAmount(scenario(page, side), 'perSquareMeter', {
      amount: 455,
      unit: 'kWh',
    })
    await expect(scenario(page, side)).toContainText(
      copy('reason.missing-annual-area')
    )
  }
  await screenshot(page, 'mobile-missing-area', table(recommended(page)))
  await metric(page, 'top', 'water').click()
  await expect(current(page)).toContainText(
    buildingCopy('missing_reason.causes.water-default')
  )
  await page
    .getByRole('switch', {
      name: buildingCopy('panels.energy.water.change_resident_count'),
      exact: true,
    })
    .click()
  await page
    .getByRole('textbox', {
      name: buildingCopy('panels.energy.water.resident_count'),
      exact: true,
    })
    .fill('3')
  await checkWaterAmount(current(page), 131.4)
  await checkWaterAmount(recommended(page), 131.4)
  await checkNoOverflow(page)
  await page
    .getByRole('button', {
      name: buildingCopy('provenance.view.open'),
      exact: true,
    })
    .click()
  const overviewWaterMissing = page.locator(
    '[data-missing-item-id="energyConsumption.water"]'
  )
  await expect(overviewWaterMissing).toContainText(
    buildingCopy('provenance.view.overview_water')
  )
  await expect(overviewWaterMissing).toContainText(
    buildingCopy('missing_reason.causes.water-default')
  )
  await page
    .getByRole('button', {
      name: buildingCopy('provenance.view.close'),
      exact: true,
    })
    .click()
  await checkWaterAmount(current(page), 131.4)

  await selectFixture(page, {
    construction_year: 2015,
    heating_energy_source: '09',
    floor_area: Number.MAX_VALUE,
    building_key: 'F114.1-in-memory-annual-overflow',
  })
  await current(page)
    .getByRole('button', { name: copy('component.electricity'), exact: true })
    .click()
  const projected = recommended(page)
  await expect(row(projected, 'annualTotal')).toHaveCount(0)
  await checkAmount(projected, 'perSquareMeter', { amount: 27.25, unit: 'kWh' })
  await expect(projected).toContainText(copy('measure.solar'))
  const area = new Intl.NumberFormat(values.locale, {
    maximumFractionDigits: 2,
  }).format(Number.MAX_VALUE)
  const disclosure = copy('basis.annual').replace('{area}', area)
  const reason = copy('reason.invalid-numerical-result')
  for (const panel of [current(page), projected]) {
    for (const locator of [
      panel.getByText(disclosure, { exact: true }),
      panel.getByText(reason, { exact: true }),
      row(panel, 'perSquareMeter'),
    ]) {
      await expect(locator).toBeVisible()
      expect(
        await locator.evaluate((element) => {
          const panel = element.closest('section').getBoundingClientRect()
          const range = document.createRange()
          range.selectNodeContents(element)
          const rects = Array.from(range.getClientRects())
          return (
            rects.length > 0 &&
            rects.every(
              ({ left, right }) =>
                left >= Math.max(0, panel.left) &&
                right <= Math.min(innerWidth, panel.right)
            )
          )
        })
      ).toBe(true)
    }
  }
  await screenshot(page, 'mobile-annual-overflow', table(projected))
  for (const side of ['a', 'b']) {
    await expect(row(scenario(page, side), 'annualTotal')).toHaveCount(0)
    await checkAmount(scenario(page, side), 'perSquareMeter', {
      amount: 107.8365385,
      unit: 'kWh',
    })
    await expect(scenario(page, side)).toContainText(reason)
  }
  record(
    '320px normalized rows, complete floor-area disclosure and numerical reason fit'
  )

  await selectFixture(page, {
    main_purpose: '99',
    building_key: 'F114.1-in-memory-unavailable',
  })
  await expect(recommended(page)).toContainText(copy('no_winner'))
  await expect(recommended(page)).not.toContainText(copy('measure.solar'))
  await expect(tab.getByTestId('renovation-consumption-values')).toHaveCount(0)
  await metric(page, 'top', 'water').click()
  await checkWaterAmount(current(page), 87.6)
  await expect(
    recommended(page).getByTestId('renovation-consumption-values')
  ).toHaveCount(0)
  await metric(page, 'bottom', 'water').click()
  await checkWaterAmount(scenario(page, 'a'), 87.6)
  await checkWaterAmount(scenario(page, 'b'), 87.6)
  await checkNoOverflow(page)
  record('normalized-only, unavailable model and available Water fixtures')
}

const projects = [
  ['real map', { width: 1920, height: 1080 }, realBuilding],
  ['desktop fixture', { width: 1920, height: 1080 }, desktop],
  ['narrow desktop fixture', { width: 1100, height: 900 }, narrowDesktop],
  ['mobile fixture', { width: 380, height: 900 }, mobile],
].filter(([name]) => !values.project || values.project === name)
if (!projects.length)
  throw new Error(`Unknown acceptance project: ${values.project}`)
const checkIsolation = async (runProject, signal) => {
  await runProject({
    chromium,
    signal,
    project: 'sentinels',
    viewport: { width: 521, height: 419 },
    async use(sentinelContext) {
      const open = async (tag) => {
        const page = await sentinelContext.newPage()
        await page.goto(`data:text/html,<title>${tag}</title><p>${tag}</p>`)
        const identity = () =>
          page.evaluate(() => ({
            title: document.title,
            url: location.href,
            width: innerWidth,
            height: innerHeight,
          }))
        return { page, identity, before: await identity() }
      }
      const first = await open('before attach')
      let second
      await runProject({
        chromium,
        signal,
        project: 'isolation fixture',
        viewport: { width: 734, height: 488 },
        async bootstrap() {
          second = await open('during bootstrap')
        },
        async use(context) {
          const page = await context.newPage()
          try {
            const popupPromise = page.waitForEvent('popup', { timeout: 5000 })
            await page.evaluate(() => {
              window.open('about:blank')
            })
            const popup = await popupPromise
            await popup.close()
            await page.setViewportSize({ width: 702, height: 449 })
            expect(
              await page.evaluate(() => [innerWidth, innerHeight])
            ).toEqual([702, 449])
          } finally {
            await page.close()
          }
        },
      })
      for (const sentinel of [first, second]) {
        expect(sentinel.before).toMatchObject({ width: 521, height: 419 })
        expect(await sentinel.identity()).toEqual(sentinel.before)
        await expect(sentinel.page.locator('p')).toHaveText(
          sentinel.before.title
        )
        await sentinel.page.close()
      }
    },
  })
  const fixtureTrace = evidence.chromeTrace.find(
    ({ project }) => project === 'isolation fixture'
  )
  for (const method of [
    'Target.setAutoAttach',
    'Browser.setDownloadBehavior',
    'Browser.setWindowBounds',
  ]) {
    expect(fixtureTrace.commands).toContainEqual(
      expect.objectContaining({ method, action: 'suppressed' })
    )
  }
  expect(
    fixtureTrace.commands.filter(({ action }) => action === 'blocked')
  ).toEqual([])
  const forwarded = fixtureTrace.commands.filter(
    ({ action }) => action === 'forwarded'
  )
  expect(forwarded).toContainEqual(
    expect.objectContaining({ method: 'Emulation.setDeviceMetricsOverride' })
  )
  expect(forwarded).toContainEqual(
    expect.objectContaining({ method: 'Target.attachToTarget' })
  )
  expect(
    forwarded.filter(
      ({ method, sessionId, browserContextId }) =>
        method === 'Browser.close' ||
        method === 'Browser.setWindowBounds' ||
        (method === 'Target.setAutoAttach' && !sessionId) ||
        (method === 'Browser.setDownloadBehavior' && !browserContextId)
    )
  ).toEqual([])
  record(
    'sentinels before attachment and during bootstrap survived scoped viewport and popup checks'
  )
}

const run = async () => {
  const stop = new AbortController()
  const onTerm = () =>
    stop.abort(new Error('Acceptance interrupted by SIGTERM'))
  const onInt = () => stop.abort(new Error('Acceptance interrupted by SIGINT'))
  process.once('SIGTERM', onTerm)
  process.once('SIGINT', onInt)
  let admission
  try {
    // Exact-candidate review runs from a separate checkout on the same worker.
    const root =
      process.env.CODEX_ORCH_IN_CONTAINER === '1'
        ? '/workspace/project/.dev'
        : '.dev'
    admission = acquireAdmission({
      root,
      reconcile: values['reconcile-cleanup'],
    })
    if (values['admission-check']) {
      console.log(JSON.stringify(admission.identity))
      return
    }
    if (values['reconcile-cleanup']) {
      await reconcileChrome(admission)
      return
    }
    if (values['output-dir']) {
      output = path.resolve(values['output-dir'])
      await fs.mkdir(output)
    } else {
      await fs.mkdir('.tmp', { recursive: true })
      output = await fs.mkdtemp(
        path.resolve('.tmp', `energy-renovation-${values.locale}-`)
      )
    }
    console.log(`Evidence: ${output}`)
    const failures = []
    const runProject = chromeProjects({
      admission,
      locale: values.locale,
      trace: evidence.chromeTrace,
    })
    const test = async (name, action) => {
      try {
        stop.signal.throwIfAborted()
        await action()
      } catch (error) {
        failures.push(error)
        evidence.failures.push({ name, error: inspect(error, { depth: 5 }) })
      }
    }
    if (values['isolation-check']) {
      await test('Chrome isolation', () =>
        checkIsolation(runProject, stop.signal))
    } else {
      const env = parseEnv(await fs.readFile('.env'))
      const baseUrl = `http://localhost:${process.env.DEV_PORT || env.DEV_PORT}`
      translations = JSON.parse(
        await fs.readFile(`i18n/energiakartta/${values.locale}.json`, 'utf8')
      )
      for (const [name, viewport, check] of projects) {
        await test(name, () =>
          runProject({
            chromium,
            signal: stop.signal,
            project: name,
            viewport,
            async use(context, signal) {
              await context.route(
                (url) =>
                  /\/(?:api\/energy\/saved-building|energy-data\/(?:user\/)?buildings)(?:\/|$)/.test(
                    url.pathname
                  ),
                (route) =>
                  ['GET', 'HEAD', 'OPTIONS'].includes(route.request().method())
                    ? route.continue()
                    : route.fulfill({ status: 405 })
              )
              const page = await context.newPage()
              const onPageError = (error) =>
                evidence.errors.push({ name, error: error.message })
              const onConsole = (message) => {
                if (message.type() === 'error')
                  evidence.errors.push({ name, error: message.text() })
              }
              const errors = []
              try {
                page.setDefaultTimeout(15_000)
                page.on('pageerror', onPageError)
                page.on('console', onConsole)
                await page.goto(`${baseUrl}/${values.locale}/energy`, {
                  waitUntil: 'domcontentloaded',
                  timeout: 60_000,
                })
                await page.waitForSelector('.maplibregl-canvas', {
                  timeout: 45_000,
                })
                await check(page)
              } catch (error) {
                errors.push(error)
              } finally {
                // The project finalizer closes this page with its context on interruption.
                if (!signal.aborted) {
                  try {
                    await bounded(page.close(), 2500, 'Playwright page closure')
                  } catch (error) {
                    errors.push(error)
                  }
                }
              }
              if (errors.length) throw new AggregateError(errors, name)
            },
          })
        )
        if (failures.length) break
      }
    }
    if (stop.signal.aborted && !failures.length)
      failures.push(stop.signal.reason)
    if (evidence.errors.length)
      failures.push(new Error('Page or console errors were captured'))
    else if (!failures.length) record('no page or console errors')
    try {
      await fs.writeFile(
        path.join(output, 'acceptance.json'),
        JSON.stringify(evidence, null, 2)
      )
    } catch (error) {
      failures.push(error)
    }
    if (failures.length)
      throw new AggregateError(failures, 'Renovation acceptance failed')
  } finally {
    admission?.close()
    process.removeListener('SIGTERM', onTerm)
    process.removeListener('SIGINT', onInt)
  }
}

await run()
