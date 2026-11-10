const fs = require('node:fs/promises')
const path = require('node:path')

// A failed close leaves ownership uncertain: stop acquiring resources and fail.
class TeardownError extends AggregateError {}

const closeOwned = async ({ close, failure, message }) => {
  try {
    await close()
  } catch (error) {
    throw new TeardownError([failure, error].filter(Boolean), message)
  }
}

const withBrowser = async ({ connect, run }) => {
  const browser = await connect()
  let failure
  try {
    return await run(browser)
  } catch (error) {
    failure = error
    throw error
  } finally {
    // Disconnect this client; preserve the Chrome service.
    await closeOwned({ close: () => browser.close(), failure, message: 'Browser disconnect failed' })
  }
}

const withPage = async ({ browser, viewport, run }) => {
  const context = await browser.newContext({ viewport })
  let failure
  try {
    const page = await context.newPage()
    page.setDefaultTimeout(15000)
    page.setDefaultNavigationTimeout(30000)
    return await run(page)
  } catch (error) {
    failure = error
    throw error
  } finally {
    // Includes this context's pages and popups only.
    await closeOwned({ close: () => context.close(), failure, message: 'Owned context closure uncertain' })
  }
}

const describeError = (error) => ({
  message: error.message,
  stack: error.stack,
  errors: error.errors?.map(describeError),
})

const smoke = async ({ baseUrl, outputDir }) => {
  const { chromium, expect: playwrightExpect } = require('@playwright/test')
  const expect = playwrightExpect.configure({ timeout: 15000 })
  const { connectDevChrome } = await import('/workspace/codex-orch/browser/client.mjs')
  await fs.mkdir(outputDir, { recursive: true })
  const artifactDir = await fs.mkdtemp(path.join(outputDir, 'layer-toggle-'))
  // Chrome runs on the VM. localhost reaches the same published server and
  // avoids the dev runtime's numeric-loopback hydration issue.
  const origin = new URL(baseUrl)
  if (origin.hostname === '127.0.0.1') origin.hostname = 'localhost'
  const report = { baseUrl, testedOrigin: origin.origin, browser: { identityVerified: false, kind: 'development-only Chrome' }, cases: [] }
  const viewports = [{ width: 1440, height: 1000 }, { width: 390, height: 844 }]
  const scenarios = [
    { id: 'icon-alignment', route: '/en/dev/component-fixtures/layer-toggle-row/icon-alignment', fixture: true },
    { id: 'colored-variant-alignment', route: '/en/dev/component-fixtures/layer-toggle-row/colored-variant-alignment', fixture: true },
    { id: 'carbon', route: '/fi/carbon' },
    { id: 'ui-baseline', route: '/en/ui-baseline/layers' },
  ]
  try {
    const response = await fetch(baseUrl, { signal: AbortSignal.timeout(10000) })
    if (!response.ok) throw new Error(`Dev server probe failed: ${response.status}`)
    await withBrowser({
      connect: () => connectDevChrome(chromium, process.env.CODEX_ORCH_DEV_CHROME_CDP || 'http://172.17.0.1:9223'),
      run: async (browser) => {
        report.browser.identityVerified = true
        for (const viewport of viewports) {
          for (const scenario of scenarios) {
            const result = { ...scenario, viewport, measurements: [], screenshots: [], checks: [], pageErrors: [], failures: [] }
            report.cases.push(result)
            const check = (condition, message) => {
              result.checks.push({ message, passed: condition })
              if (!condition) result.failures.push(message)
            }
            try {
              await withPage({ browser, viewport, run: async (page) => {
                page.on('pageerror', (error) => result.pageErrors.push(error.message))
                const response = await page.goto(new URL(scenario.route, origin).href, { waitUntil: 'domcontentloaded' })
                if (!response?.ok()) throw new Error(`Route failed: ${response?.status()}`)
                result.actualUrl = page.url()
                await page.waitForFunction(() => document.fonts.status === 'loaded')
                const row = (name) => page.getByRole('button', { name, exact: true })
                const highlight = (target) => target.locator('[data-slot="layer-visible-highlight"]')
                const ready = async (target) => {
                  await expect(target).toBeVisible()
                  await expect(target).toBeEnabled()
                  await target.evaluate((element) => element.scrollIntoView({ block: 'center' }))
                  await page.waitForFunction((name) => {
                    const button = [...document.querySelectorAll('button')].find((element) => element.getAttribute('aria-label') === name)
                    return button && Object.keys(button).some((key) => key.startsWith('__reactProps$') && typeof button[key]?.onClick === 'function')
                  }, await target.getAttribute('aria-label'))
                }
                const capture = async ({ target, state }) => {
                  await target.scrollIntoViewIfNeeded()
                  const filename = `${scenario.id}-${viewport.width}-${state}.png`
                  try {
                    await target.screenshot({ path: path.join(artifactDir, filename), timeout: 15000 })
                    result.screenshots.push(filename)
                  } catch (error) {
                    result.failures.push(`Screenshot unavailable (${state}): ${error.message}`)
                  }
                }
                const measure = async ({ target, state, colored = true }) => {
                  await target.scrollIntoViewIfNeeded()
                  const geometry = await target.evaluate((element) => {
                    const rect = (node) => {
                      if (!node) return null
                      const { x, y, width, height } = node.getBoundingClientRect()
                      return { x, y, width, height }
                    }
                    const slot = element.querySelector('[data-slot="layer-status-icon-slot"]')
                    const bubble = element.querySelector('[data-slot="layer-visible-highlight"]')
                    const eye = element.querySelector('[data-slot="layer-colored-visible-eye"]')
                    const trailing = element.querySelector('[data-slot="layer-trailing-action-slot"]') || element.parentElement.querySelector('a[data-slot="layer-trailing-action-slot"]')
                    return {
                      row: rect(element), slot: rect(slot), label: rect(slot.nextElementSibling),
                      bubble: rect(bubble), eye: rect(eye), trailing: rect(trailing),
                      bubbleStyle: bubble ? { background: getComputedStyle(bubble).backgroundColor, border: getComputedStyle(bubble).border, radius: getComputedStyle(bubble).borderRadius } : null,
                      eyeStyle: eye ? { color: getComputedStyle(eye).color, transform: getComputedStyle(eye).transform } : null,
                    }
                  })
                  const delta = geometry.eye && geometry.bubble
                    ? geometry.eye.x + geometry.eye.width / 2 - geometry.bubble.x - geometry.bubble.width / 2 : null
                  result.measurements.push({ state, ...geometry, centerDelta: delta })
                  if (colored) {
                    await capture({ target: target.locator('..'), state })
                    check(delta !== null && Math.abs(delta) <= 0.5, `${state}: eye centered (delta=${delta})`)
                    check(geometry.bubble?.width === 24 && geometry.bubble?.height === 16 && geometry.eye?.width === 16 && geometry.eye?.height === 16, `${state}: bubble/eye dimensions`)
                  }
                  return geometry
                }
                const sameLayout = ({ before, after, state }) => {
                  for (const part of ['row', 'slot', 'label', 'trailing']) {
                    if (!before[part] && !after[part]) continue
                    check(Boolean(before[part] && after[part]) && ['x', 'width', 'height'].every((key) => Math.abs(before[part][key] - after[part][key]) <= 0.5), `${state}: stable ${part} geometry`)
                  }
                }
                const toggle = async ({ target, state }) => {
                  await ready(target)
                  if (await highlight(target).count() === 0) {
                    await target.click()
                    await expect(highlight(target)).toBeVisible()
                  }
                  const before = await measure({ target, state: `${state}-enabled` })
                  await target.click()
                  await expect(highlight(target)).toHaveCount(0)
                  const hidden = await measure({ target, state: `${state}-hidden`, colored: false })
                  sameLayout({ before, after: hidden, state: `${state}-hidden` })
                  await target.click()
                  await expect(highlight(target)).toBeVisible()
                  const after = await measure({ target, state: `${state}-reenabled` })
                  sameLayout({ before, after, state: `${state}-reenabled` })
                }
                if (scenario.fixture) {
                  await expect(page.locator(`[data-testid="component-fixture-ready"][data-component-fixture-id="layer-toggle-row"][data-component-fixture-state="${scenario.id}"]`)).toBeVisible()
                  if (scenario.id === 'icon-alignment') {
                    const geometries = []
                    for (const status of ['hidden', 'visible', 'colored', 'processing', 'disabled']) {
                      geometries.push(await measure({ target: row(`Toggle ${status} alignment fixture`), state: status, colored: status === 'colored' }))
                    }
                    for (const geometry of geometries) {
                      check(Math.abs(geometry.label.x - geometries[0].label.x) <= 0.5 && geometry.slot.width === 32 && geometry.slot.height === 24, 'Consistent label start and status slot dimensions')
                    }
                  } else {
                    for (const variant of ['base', 'accordion', 'link']) {
                      const hidden = await measure({ target: row(`Toggle hidden ${variant} layer fixture`), state: `${variant}-hidden`, colored: false })
                      const visible = await measure({ target: row(`Toggle colored ${variant} layer fixture`), state: `${variant}-visible` })
                      sameLayout({ before: hidden, after: visible, state: variant })
                    }
                  }
                  await capture({ target: page.getByTestId('component-fixture-canvas'), state: 'fixture' })
                } else if (scenario.id === 'carbon') {
                  await toggle({ target: row('Toggle vegetation carbon layer'), state: 'vegetation' })
                } else {
                  await ready(row('Toggle base visibility comparison layer'))
                  await measure({ target: row('Toggle Colored visible layer'), state: 'static' })
                  await toggle({ target: row('Toggle base visibility comparison layer'), state: 'base' })
                  const admin = row('Toggle admin link comparison layer')
                  await toggle({ target: admin, state: 'admin' })
                  const before = await measure({ target: admin, state: 'before-link' })
                  const url = page.url()
                  await page.getByRole('link', { name: 'Open admin link comparison layer', exact: true }).click()
                  await expect(highlight(admin)).toBeVisible()
                  check(page.url() === url, 'Example link does not navigate')
                  const after = await measure({ target: admin, state: 'after-link' })
                  sameLayout({ before, after, state: 'independent-link' })
                  const accordion = row('Toggle interactive custom layer')
                  await ready(accordion)
                  await expect(accordion).toHaveAttribute('aria-expanded', 'false')
                  await accordion.click()
                  await expect(accordion).toHaveAttribute('aria-expanded', 'true')
                  await expect(page.locator(`[id="${await accordion.getAttribute('aria-controls')}"]`)).toBeVisible()
                  await accordion.click()
                  await expect(accordion).toHaveAttribute('aria-expanded', 'false')
                  await expect(page.locator(`[id="${await accordion.getAttribute('aria-controls')}"]`)).toBeHidden()
                  result.checks.push({ message: 'Accordion opens/closes through normal handler', passed: true })
                  const disabled = row('Toggle Disabled layer')
                  await expect(disabled).toHaveAttribute('aria-disabled', 'true')
                  const disabledBefore = await disabled.innerHTML()
                  // DOM click exercises the disabled handler; Playwright correctly
                  // refuses a user click on aria-disabled controls.
                  await disabled.evaluate((element) => element.click())
                  check(await disabled.innerHTML() === disabledBefore, 'Disabled row remains inert')
                }
                check(result.pageErrors.length === 0, 'No page errors')
                await page.close()
              } })
            } catch (error) {
              result.failures.push(describeError(error))
              if (result.screenshots.length === 0) result.screenshotUnavailable = 'Case failed before an evidence screenshot could be captured'
              if (error instanceof TeardownError) throw error
            } finally {
              result.passed = result.failures.length === 0
              console.log(`${scenario.id} ${viewport.width}: ${result.passed ? 'PASS' : 'FAIL'}`)
            }
          }
        }
      },
    })
  } catch (error) {
    report.fatal = describeError(error)
  } finally {
    report.passed = !report.fatal && report.cases.length === 8 && report.cases.every((result) => result.passed)
    await fs.writeFile(path.join(artifactDir, 'report.json'), JSON.stringify(report, null, 2))
    console.log(`Evidence: ${artifactDir}/report.json`)
  }
  return report.passed
}

const main = async () => {
  const args = process.argv.slice(2)
  if (!args.includes('--no-start')) throw new Error('--no-start is required; reuse the existing dev server')
  const value = (name, fallback) => args.find((arg) => arg.startsWith(`${name}=`))?.slice(name.length + 1) || fallback
  const passed = await smoke({
    baseUrl: value('--base-url', 'http://127.0.0.1:6900'),
    outputDir: path.resolve(value('--output-dir', '.dev/visual-regression')),
  })
  if (!passed) process.exitCode = 1
}

module.exports = { withBrowser, withPage, TeardownError }
if (require.main === module) main().catch((error) => { console.error(error); process.exitCode = 1 })
