#!/usr/bin/env node
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import path from 'node:path'

import { chromium } from '@playwright/test'

import { connectDevChrome } from '/workspace/codex-orch/browser/client.mjs'

const FEATURE_ID = 'F110-ui-baseline-dropdown-page-repair'
const DEFAULT_BASE_URL = 'http://127.0.0.1:6900'
const VIEWPORTS = [
  { name: 'desktop', width: 1440, height: 1000 },
  { name: 'mobile', width: 390, height: 844 },
]
const ROUTES = [
  { id: 'home', path: '', heading: 'UI Baseline' },
  { id: 'content', path: '/content', heading: 'Content' },
  { id: 'dropdowns', path: '/dropdowns', heading: 'Dropdowns' },
  {
    id: 'tooltips-and-help',
    path: '/tooltips-and-help',
    heading: 'Tooltips and help',
  },
  {
    id: 'buttons-toggles',
    path: '/buttons-toggles',
    heading: 'Buttons and toggles',
  },
  { id: 'layers', path: '/layers', heading: 'Layers' },
  { id: 'inputs', path: '/inputs', heading: 'Inputs' },
  {
    id: 'notifications',
    path: '/notifications',
    heading: 'Notifications',
  },
  { id: 'panels', path: '/panels', heading: 'Panels' },
  { id: 'drawing', path: '/drawing', heading: 'Drawing' },
  { id: 'node-flow', path: '/node-flow', heading: 'NodeFlow' },
  { id: 'modals', path: '/modals', heading: 'Modals' },
  {
    id: 'buttons-alias',
    path: '/buttons',
    heading: 'Buttons and toggles',
  },
]

const parseArgs = (args) => {
  let baseUrl = DEFAULT_BASE_URL
  let output
  let noStart = false
  const routeIds = []
  const viewportNames = []

  for (let index = 0; index < args.length; index += 1) {
    const token = args[index]

    if (token === '--no-start') {
      noStart = true
      continue
    }
    if (token === '--base-url') {
      baseUrl = args[index + 1]
      index += 1
      continue
    }
    if (token.startsWith('--base-url=')) {
      baseUrl = token.slice('--base-url='.length)
      continue
    }
    if (token === '--output') {
      output = args[index + 1]
      index += 1
      continue
    }
    if (token.startsWith('--output=')) {
      output = token.slice('--output='.length)
      continue
    }
    if (token === '--route') {
      routeIds.push(...args[index + 1].split(','))
      index += 1
      continue
    }
    if (token.startsWith('--route=')) {
      routeIds.push(...token.slice('--route='.length).split(','))
      continue
    }
    if (token === '--viewport') {
      viewportNames.push(...args[index + 1].split(','))
      index += 1
      continue
    }
    if (token.startsWith('--viewport=')) {
      viewportNames.push(...token.slice('--viewport='.length).split(','))
      continue
    }

    throw new Error(`Unknown argument: ${token}`)
  }

  assert.equal(noStart, true, 'ui-baseline-smoke requires --no-start')

  return { baseUrl, output, routeIds, viewportNames }
}

const parsedArgs = parseArgs(process.argv.slice(2))
const baseUrl = new URL(parsedArgs.baseUrl)
const selectedRoutes =
  parsedArgs.routeIds.length === 0
    ? ROUTES
    : ROUTES.filter(({ id }) => parsedArgs.routeIds.includes(id))
const selectedViewports =
  parsedArgs.viewportNames.length === 0
    ? VIEWPORTS
    : VIEWPORTS.filter(({ name }) => parsedArgs.viewportNames.includes(name))
assert.equal(
  selectedRoutes.length,
  parsedArgs.routeIds.length || ROUTES.length,
  'Every --route value must name a ui-baseline route'
)
assert.equal(
  selectedViewports.length,
  parsedArgs.viewportNames.length || VIEWPORTS.length,
  'Every --viewport value must be desktop or mobile'
)
const timestamp = new Date().toISOString().replaceAll(/[:.]/g, '-')
const outputDir = path.resolve(
  parsedArgs.output ??
    `.dev/visual-regression/${FEATURE_ID}-${timestamp}`
)
await fs.mkdir(outputDir, { recursive: true })

const evidence = {
  feature: FEATURE_ID,
  baseUrl: baseUrl.href,
  command: process.argv.join(' '),
  startedAt: new Date().toISOString(),
  viewports: [],
  pageErrors: [],
  consoleErrors: [],
  failedRequests: [],
  errorResponses: [],
}

const routeUrl = (routePath = '') =>
  new URL(`/en/ui-baseline${routePath}`, baseUrl).href

const waitForMap = async (page) => {
  await page.locator('#map canvas.maplibregl-canvas').waitFor({
    state: 'visible',
    timeout: 30_000,
  })
  await page.waitForFunction(
    async () => {
      const { useMapInstanceStore } = await import(
        '/src/common/store/mapStore/mapInstanceStore.ts'
      )
      const map = useMapInstanceStore.getState()._map

      return Boolean(
        map &&
          map.isStyleLoaded() &&
          map.getCanvas().width > 0 &&
          map.getCanvas().height > 0
      )
    },
    undefined,
    { timeout: 30_000 }
  )
}

const waitForRoute = async (page, route) => {
  if (route.id === 'panels') {
    await page.getByTestId('ui-baseline-generic-panel-main').waitFor({
      state: 'visible',
      timeout: 30_000,
    })
  } else {
    await page
      .getByRole('heading', { name: route.heading, exact: true })
      .first()
      .waitFor({ state: 'visible', timeout: 30_000 })
  }
  await waitForMap(page)
  await page.locator('.sidebar-content-box:visible').first().waitFor({
    state: 'visible',
    timeout: 30_000,
  })
  await page.waitForTimeout(250)
}

const readLayout = (page) =>
  page.evaluate(async () => {
    const { useMapInstanceStore } = await import(
      '/src/common/store/mapStore/mapInstanceStore.ts'
    )
    const map = useMapInstanceStore.getState()._map
    const canvas = document.querySelector('#map canvas.maplibregl-canvas')
    const sidebar = document.querySelector('.sidebar-content-box')
    const activeElement = document.activeElement
    const toRect = (element) => {
      if (!element) return null
      const rect = element.getBoundingClientRect()

      return {
        x: rect.x,
        y: rect.y,
        width: rect.width,
        height: rect.height,
        right: rect.right,
        bottom: rect.bottom,
      }
    }

    return {
      scrollX: window.scrollX,
      scrollY: window.scrollY,
      documentScrollLeft: document.documentElement.scrollLeft,
      documentScrollTop: document.documentElement.scrollTop,
      horizontalOverflow:
        document.documentElement.scrollWidth - window.innerWidth,
      canvas: toRect(canvas),
      sidebar: toRect(sidebar),
      activeElement:
        activeElement?.getAttribute('aria-label') ??
        activeElement?.getAttribute('role') ??
        activeElement?.tagName ??
        null,
      map: map
        ? {
            styleLoaded: map.isStyleLoaded(),
            tilesLoaded: map.areTilesLoaded(),
            sourceCount: Object.keys(map.getStyle()?.sources ?? {}).length,
            layerCount: map.getStyle()?.layers?.length ?? 0,
          }
        : null,
    }
  })

const assertLayout = async (page, label) => {
  const layout = await readLayout(page)
  const viewport = page.viewportSize()

  assert(viewport, `${label}: viewport is unavailable`)
  assert.equal(layout.scrollX, 0, `${label}: window.scrollX`)
  assert.equal(layout.scrollY, 0, `${label}: window.scrollY`)
  assert.equal(
    layout.documentScrollLeft,
    0,
    `${label}: documentElement.scrollLeft`
  )
  assert.equal(
    layout.documentScrollTop,
    0,
    `${label}: documentElement.scrollTop`
  )
  assert(
    layout.horizontalOverflow <= 1,
    `${label}: document overflows horizontally by ${layout.horizontalOverflow}px`
  )
  assert(layout.canvas, `${label}: map canvas is missing`)
  assert(layout.canvas.width > 0, `${label}: map canvas has no width`)
  assert(layout.canvas.height > 0, `${label}: map canvas has no height`)
  assert(
    Math.abs(layout.canvas.x) <= 1 && Math.abs(layout.canvas.y) <= 1,
    `${label}: map canvas starts at ${layout.canvas.x},${layout.canvas.y}`
  )
  assert(
    layout.canvas.right >= viewport.width - 1 &&
      layout.canvas.bottom >= viewport.height - 1,
    `${label}: map canvas does not cover the viewport`
  )
  assert(
    (layout.map?.sourceCount ?? 0) > 0,
    `${label}: rendered map has no sources`
  )
  assert(
    (layout.map?.layerCount ?? 0) > 0,
    `${label}: rendered map has no layers`
  )

  return layout
}

const popupOption = (popup, name) =>
  popup.locator('[role="option"]').filter({ hasText: name }).first()

const popupForControl = async (page, control, label) => {
  await page.waitForFunction(
    (element) => Boolean(element.getAttribute('aria-controls')),
    await control.elementHandle(),
    { timeout: 10_000 }
  )
  const popupId = await control.getAttribute('aria-controls')
  assert(popupId, `${label}: control has no aria-controls popup relationship`)

  return page.locator(`[id="${popupId}"]`)
}

const centerInSidebar = async (locator) => {
  await locator.evaluate((element) => {
    const scrollViewport = element.closest('.os-viewport')

    if (!scrollViewport) return

    const elementRect = element.getBoundingClientRect()
    const viewportRect = scrollViewport.getBoundingClientRect()
    scrollViewport.scrollTop +=
      elementRect.top -
      viewportRect.top -
      (viewportRect.height - elementRect.height) / 2
  })
}

const assertInsideViewport = async (locator, label) => {
  await locator.waitFor({ state: 'visible', timeout: 10_000 })
  const rect = await locator.boundingBox()
  const viewport = locator.page().viewportSize()

  assert(rect, `${label}: element has no bounds`)
  assert(viewport, `${label}: viewport is unavailable`)
  const geometry = `bounds ${JSON.stringify(rect)}, viewport ${JSON.stringify(
    viewport
  )}`
  assert(rect.x >= -1, `${label}: left edge is outside the viewport; ${geometry}`)
  assert(rect.y >= -1, `${label}: top edge is outside the viewport; ${geometry}`)
  assert(
    rect.x + rect.width <= viewport.width + 1,
    `${label}: right edge is outside the viewport; ${geometry}`
  )
  assert(
    rect.y + rect.height <= viewport.height + 1,
    `${label}: bottom edge is outside the viewport; ${geometry}`
  )
}

const openSelect = async (page, ariaLabel, interactionLabel) => {
  const trigger = page.getByLabel(ariaLabel, { exact: true }).first()
  await trigger.scrollIntoViewIfNeeded()
  await trigger.click()
  const popup = await popupForControl(page, trigger, interactionLabel)
  await assertInsideViewport(popup, interactionLabel)
  await assertLayout(page, `${interactionLabel} layout`)

  return { trigger, popup }
}

const selectPopupOption = async (popup, name) => {
  const option = popupOption(popup, name)
  await option.waitFor({ state: 'visible', timeout: 10_000 })
  await option.click()
}

const checkDropdowns = async (page, viewportName) => {
  assert.equal(
    await page.locator('[role="listbox"]:visible').count(),
    0,
    `${viewportName}: dropdown page mounted with an open popup`
  )
  assert.equal(
    await page.getByLabel('Disabled select', { exact: true }).isDisabled(),
    true,
    `${viewportName}: disabled select is enabled`
  )
  assert.equal(
    await page.getByLabel('Disabled autocomplete', { exact: true }).isDisabled(),
    true,
    `${viewportName}: disabled autocomplete is enabled`
  )

  let opened = await openSelect(
    page,
    'Empty selection select',
    `${viewportName}: empty select popup`
  )
  await selectPopupOption(opened.popup, 'Heat demand')
  assert.match(await opened.trigger.textContent(), /Heat demand/)

  opened = await openSelect(
    page,
    'Scenario',
    `${viewportName}: labeled select popup`
  )
  await selectPopupOption(opened.popup, 'Emissions')
  assert.match(await opened.trigger.textContent(), /Emissions/)

  opened = await openSelect(
    page,
    'Inset select',
    `${viewportName}: inset select popup`
  )
  await selectPopupOption(opened.popup, 'Solar potential')
  assert.match(await opened.trigger.textContent(), /Solar potential/)

  opened = await openSelect(
    page,
    'Minimal selected select',
    `${viewportName}: minimal select popup`
  )
  await page.keyboard.press('Escape')
  await opened.popup.waitFor({ state: 'hidden', timeout: 10_000 })
  assert.equal(await opened.trigger.evaluate((node) => node === document.activeElement), true)

  const keyboardSelect = page.getByLabel('Focused select', { exact: true })
  await keyboardSelect.scrollIntoViewIfNeeded()
  await keyboardSelect.focus()
  await page.keyboard.press('Space')
  const keyboardPopup = await popupForControl(
    page,
    keyboardSelect,
    `${viewportName}: keyboard select`
  )
  await assertInsideViewport(
    keyboardPopup,
    `${viewportName}: keyboard select popup`
  )
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')
  assert.match(await keyboardSelect.textContent(), /Solar potential/)
  await assertLayout(page, `${viewportName}: keyboard selection`)

  const multiSelect = page.getByLabel('Open mixed-state multi-select', {
    exact: true,
  })
  await multiSelect.scrollIntoViewIfNeeded()
  await centerInSidebar(multiSelect)
  await multiSelect.click()
  const multiSelectPopup = await popupForControl(
    page,
    multiSelect,
    `${viewportName}: lower multi-select`
  )
  await assertInsideViewport(
    multiSelectPopup,
    `${viewportName}: lower multi-select popup`
  )
  await selectPopupOption(multiSelectPopup, 'Solar potential')
  await page.keyboard.press('Escape')
  assert.match(await multiSelect.textContent(), /Heat demand/)
  assert.match(await multiSelect.textContent(), /Solar potential/)
  await assertLayout(page, `${viewportName}: lower multi-select selection`)

  const autocomplete = page.getByLabel('Options autocomplete', { exact: true })
  await autocomplete.scrollIntoViewIfNeeded()
  await centerInSidebar(autocomplete)
  await autocomplete.fill('Harbor')
  const autocompletePopup = await popupForControl(
    page,
    autocomplete,
    `${viewportName}: autocomplete`
  )
  await assertInsideViewport(
    autocompletePopup,
    `${viewportName}: autocomplete popup`
  )
  await selectPopupOption(autocompletePopup, 'Harbor plan')
  const removeHarbor = page.getByRole('button', {
    name: 'Remove Harbor plan',
    exact: true,
  })
  await removeHarbor.waitFor({ state: 'visible', timeout: 10_000 })
  await removeHarbor.click()
  assert.equal(await removeHarbor.count(), 0)

  const noResults = page.getByLabel('No results autocomplete', { exact: true })
  await noResults.scrollIntoViewIfNeeded()
  await centerInSidebar(noResults)
  await noResults.click()
  await noResults.fill('zzzz')
  await page.waitForFunction(
    (element) => element.getAttribute('aria-expanded') === 'true',
    await noResults.elementHandle(),
    { timeout: 10_000 }
  )
  const autocompletePopupId = await autocompletePopup.getAttribute('id')
  await page.waitForFunction(
    (popupId) =>
      document.getElementById(popupId)?.getAttribute('aria-hidden') === 'true',
    autocompletePopupId,
    { timeout: 10_000 }
  )
  const noResultsPopup = await popupForControl(
    page,
    noResults,
    `${viewportName}: no-results autocomplete`
  )
  const noResultsSurface = noResultsPopup.locator('..')
  await assertInsideViewport(
    noResultsSurface,
    `${viewportName}: no-results popup`
  )
  await noResultsSurface.getByText('No results', { exact: true }).waitFor({
    state: 'visible',
    timeout: 10_000,
  })
  await page.keyboard.press('Escape')
  await assertLayout(page, `${viewportName}: no-results dismissal`)

  await page.goto(routeUrl(), {
    waitUntil: 'domcontentloaded',
    timeout: 30_000,
  })
  await waitForRoute(page, ROUTES[0])
  await page
    .getByRole('link', { name: 'Dropdowns', exact: true })
    .first()
    .click()
  await waitForRoute(page, ROUTES.find((route) => route.id === 'dropdowns'))
  opened = await openSelect(
    page,
    'Selected select',
    `${viewportName}: route-unmount popup`
  )
  await page.goBack({ waitUntil: 'domcontentloaded' })
  await waitForRoute(page, ROUTES[0])
  assert.equal(await page.locator('[role="listbox"]:visible').count(), 0)
  await page
    .getByRole('link', { name: 'Dropdowns', exact: true })
    .first()
    .click()
  await waitForRoute(page, ROUTES.find((route) => route.id === 'dropdowns'))
  await assertLayout(page, `${viewportName}: dropdown return navigation`)

  if (viewportName === 'mobile') {
    await page.getByRole('button', { name: 'Hide sidebar', exact: true }).click()
    await page
      .getByRole('button', { name: 'Show sidebar', exact: true })
      .waitFor({ state: 'visible', timeout: 10_000 })
    await assertLayout(page, 'mobile: dropdown map with sidebar closed')
    await page.screenshot({
      path: path.join(outputDir, 'dropdowns-mobile-map-visible.png'),
    })
    await page.getByRole('button', { name: 'Show sidebar', exact: true }).click()
    await page
      .getByRole('heading', { name: 'Dropdowns', exact: true })
      .waitFor({ state: 'visible', timeout: 10_000 })
  }
}

const checkHomeNavigation = async (page, viewportName) => {
  const categoryLinks = page.getByRole('navigation', {
    name: 'UI baseline categories',
  })
  assert.equal(
    await categoryLinks.getByRole('link').count(),
    11,
    `${viewportName}: home category link count`
  )
  await categoryLinks
    .getByRole('link', { name: 'Dropdowns', exact: true })
    .click()
  await waitForRoute(page, ROUTES.find((route) => route.id === 'dropdowns'))
  await assertLayout(page, `${viewportName}: home to dropdowns navigation`)
  await page.goBack({ waitUntil: 'domcontentloaded' })
  await waitForRoute(page, ROUTES[0])
}

const checkSiblingInteraction = async (page, route, viewportName) => {
  const label = `${viewportName}: ${route.id}`

  switch (route.id) {
    case 'home':
      await checkHomeNavigation(page, viewportName)
      break
    case 'content': {
      const image = page.getByRole('img', { name: 'Illustrated green forest' })
      await image.waitFor({ state: 'visible', timeout: 10_000 })
      assert(
        await image.evaluate((element) => element.complete && element.naturalWidth > 0),
        `${label}: content illustration did not load`
      )
      await page.goto(routeUrl(), {
        waitUntil: 'domcontentloaded',
        timeout: 30_000,
      })
      await waitForRoute(page, ROUTES[0])
      await page
        .getByRole('link', { name: 'Content', exact: true })
        .first()
        .click()
      await waitForRoute(page, route)
      break
    }
    case 'dropdowns':
      await checkDropdowns(page, viewportName)
      break
    case 'tooltips-and-help': {
      const trigger = page.getByRole('button', {
        name: 'Top direction hover tooltip button',
        exact: true,
      })
      await trigger.scrollIntoViewIfNeeded()
      await trigger.hover()
      const tooltip = page.locator(
        '[data-slot="ui-baseline-tooltip-hover-top"]'
      )
      await tooltip.waitFor({ state: 'visible', timeout: 10_000 })
      await page
        .getByRole('heading', { name: 'Tooltips and help', exact: true })
        .hover()
      await tooltip.waitFor({ state: 'hidden', timeout: 10_000 })
      break
    }
    case 'buttons-toggles':
    case 'buttons-alias': {
      const checkbox = page.getByRole('checkbox', {
        name: 'Interactive checkbox',
        exact: true,
      })
      await checkbox.scrollIntoViewIfNeeded()
      await checkbox.check()
      assert.equal(await checkbox.isChecked(), true)
      await checkbox.uncheck()
      break
    }
    case 'layers': {
      const toggle = page.getByRole('button', {
        name: 'Toggle interactive custom layer',
        exact: true,
      })
      await toggle.scrollIntoViewIfNeeded()
      assert.equal(await toggle.getAttribute('aria-expanded'), 'false')
      await toggle.click()
      assert.equal(await toggle.getAttribute('aria-expanded'), 'true')
      await toggle.click()
      break
    }
    case 'inputs': {
      const textInput = page.getByLabel('Empty area name', { exact: true })
      await textInput.fill('Harbor district')
      assert.equal(await textInput.inputValue(), 'Harbor district')
      const areaInput = page.getByLabel('Area', { exact: true })
      await areaInput.scrollIntoViewIfNeeded()
      await areaInput.focus()
      await page.keyboard.press('ArrowUp')
      assert.match(await areaInput.inputValue(), /25/)
      break
    }
    case 'notifications': {
      await page.getByRole('button', { name: 'info', exact: true }).click()
      await page
        .getByText(/UI baseline info notification/, { exact: false })
        .waitFor({ state: 'visible', timeout: 10_000 })
      await page
        .getByRole('button', { name: 'Close notification', exact: true })
        .click()
      break
    }
    case 'panels':
      await page.getByTestId('ui-baseline-generic-panel-main').waitFor({
        state: 'visible',
        timeout: 10_000,
      })
      await page
        .getByRole('button', { name: 'Close panel configuration', exact: true })
        .click()
      await page.getByTestId('ui-baseline-generic-panel-main').waitFor({
        state: 'hidden',
        timeout: 10_000,
      })
      await page.getByTestId('ui-baseline-panels-reopen').click()
      await page.getByTestId('ui-baseline-generic-panel-main').waitFor({
        state: 'visible',
        timeout: 10_000,
      })
      break
    case 'drawing': {
      if (viewportName === 'mobile') {
        await page
          .getByRole('button', { name: 'Hide sidebar', exact: true })
          .click()
      }
      const quit = page.getByRole('button', {
        name: 'Quit editing',
        exact: true,
      })
      await quit.waitFor({ state: 'visible', timeout: 15_000 })
      await quit.click()
      await page
        .getByRole('button', { name: 'Draw a polygon', exact: true })
        .click()
      await quit.waitFor({ state: 'visible', timeout: 10_000 })
      if (viewportName === 'mobile') {
        await page
          .getByRole('button', { name: 'Show sidebar', exact: true })
          .click()
      }
      break
    }
    case 'node-flow': {
      const accordion = page.getByRole('button', {
        name: 'Import source data',
        exact: true,
      })
      assert.equal(await accordion.getAttribute('aria-expanded'), 'true')
      await accordion.click()
      assert.equal(await accordion.getAttribute('aria-expanded'), 'false')
      await accordion.click()
      break
    }
    case 'modals': {
      const trigger = page.getByRole('button', {
        name: 'Open ClickableModal baseline modal',
        exact: true,
      })
      await trigger.click()
      const dialog = page.getByRole('dialog', {
        name: 'Open ClickableModal baseline modal',
        exact: true,
      })
      await assertInsideViewport(dialog, `${label}: ClickableModal`)
      await dialog.getByRole('button', { name: 'close', exact: true }).click()
      await dialog.waitFor({ state: 'hidden', timeout: 10_000 })
      assert.equal(await trigger.evaluate((node) => node === document.activeElement), true)
      break
    }
    default:
      throw new Error(`${label}: no interaction is defined`)
  }

  await assertLayout(page, `${label}: after interaction`)
}

const browser = await connectDevChrome(chromium)

try {
  for (const viewport of selectedViewports) {
    const viewportEvidence = {
      viewport,
      routes: [],
    }
    evidence.viewports.push(viewportEvidence)

    for (const route of selectedRoutes) {
      const currentRoute = `${viewport.name}/${route.id}`
      const routeEvidence = { id: route.id, status: 'running' }
      viewportEvidence.routes.push(routeEvidence)
      const context = await browser.newContext({
        viewport: { width: viewport.width, height: viewport.height },
        locale: 'en-US',
      })

      try {
        const page = await context.newPage()
      page.on('pageerror', (error) => {
        evidence.pageErrors.push({ route: currentRoute, message: error.message })
      })
      page.on('console', (message) => {
        if (message.type() === 'error') {
          evidence.consoleErrors.push({
            route: currentRoute,
            message: message.text(),
          })
        }
      })
      page.on('requestfailed', (request) => {
        evidence.failedRequests.push({
          route: currentRoute,
          type: request.resourceType(),
          url: request.url(),
          error: request.failure()?.errorText,
        })
      })
      page.on('response', (response) => {
        if (response.status() >= 400) {
          evidence.errorResponses.push({
            route: currentRoute,
            type: response.request().resourceType(),
            status: response.status(),
            url: response.url(),
          })
        }
      })

        await page.goto(routeUrl(route.path), {
          waitUntil: 'domcontentloaded',
          timeout: 30_000,
        })
        await waitForRoute(page, route)
        routeEvidence.initialLayout = await assertLayout(
          page,
          `${currentRoute}: initial layout`
        )

        if (route.id === 'dropdowns') {
          await page.reload({ waitUntil: 'domcontentloaded', timeout: 30_000 })
          await waitForRoute(page, route)
          routeEvidence.reloadLayout = await assertLayout(
            page,
            `${currentRoute}: reload layout`
          )
        }

        await checkSiblingInteraction(page, route, viewport.name)
        const screenshot = `${viewport.name}-${route.id}.png`
        await page.screenshot({ path: path.join(outputDir, screenshot) })
        routeEvidence.screenshot = screenshot
        routeEvidence.status = 'passed'
      } catch (error) {
        routeEvidence.status = 'failed'
        routeEvidence.error =
          error instanceof Error ? error.stack ?? error.message : String(error)
      } finally {
        await context.close()
      }
    }
  }
} finally {
  await browser.close()
  evidence.finishedAt = new Date().toISOString()
  await fs.writeFile(
    path.join(outputDir, 'results.json'),
    `${JSON.stringify(evidence, null, 2)}\n`
  )
}

const routeFailures = evidence.viewports.flatMap(({ viewport, routes }) =>
  routes
    .filter(({ status }) => status !== 'passed')
    .map(({ id, error }) => `${viewport.name}/${id}: ${error}`)
)
const localHostnames = new Set([baseUrl.hostname, '127.0.0.1', 'localhost'])
const relevantRequestFailures = evidence.failedRequests.filter(({ type, url }) => {
  const requestUrl = new URL(url)

  return (
    localHostnames.has(requestUrl.hostname) ||
    ['document', 'script', 'stylesheet'].includes(type)
  )
})
const relevantErrorResponses = evidence.errorResponses.filter(({ url }) =>
  localHostnames.has(new URL(url).hostname)
)
const failures = [
  ...routeFailures,
  ...evidence.pageErrors.map(
    ({ route, message }) => `${route}: page error: ${message}`
  ),
  ...evidence.consoleErrors.map(
    ({ route, message }) => `${route}: console error: ${message}`
  ),
  ...relevantRequestFailures.map(
    ({ route, type, url, error }) =>
      `${route}: failed ${type} request ${url}: ${error}`
  ),
  ...relevantErrorResponses.map(
    ({ route, status, url }) => `${route}: HTTP ${status} from ${url}`
  ),
]

if (failures.length > 0) {
  throw new Error(
    `ui-baseline smoke failed; evidence: ${path.join(
      outputDir,
      'results.json'
    )}\n${failures.join('\n')}`
  )
}

console.log(
  `ui-baseline smoke passed (${selectedViewports.length} viewports, ${selectedRoutes.length} routes); evidence: ${outputDir}`
)
