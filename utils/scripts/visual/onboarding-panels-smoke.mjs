#!/usr/bin/env node
import fs from 'node:fs/promises'
import path from 'node:path'
import { chromium, expect as playwrightExpect } from '@playwright/test'
import browserRuntime from './browserRuntime.js'
import playwrightContext from './playwrightContext.js'

// This check only uses the already-running service. Runtime setup/recovery belongs
// to runtime_doctor. No storage, global mock-auth or real account is modified.
const args = process.argv.slice(2)
let baseUrl = 'http://localhost:6900'
for (let index = 0; index < args.length; index++) {
  const arg = args[index]
  if (arg === '--no-start') continue
  if (arg === '--base-url') {
    baseUrl = args[++index]
    continue
  }
  if (arg.startsWith('--base-url=')) {
    baseUrl = arg.slice(11)
    continue
  }
  throw new Error(`Unknown argument: ${arg}`)
}
const base = new URL(baseUrl)
if (base.hostname === '127.0.0.1') base.hostname = 'localhost'
const artifacts = path.resolve('.tmp/f107-2-onboarding')
await fs.mkdir(artifacts, { recursive: true })
const browser = await chromium.launch(
  browserRuntime.getChromiumLaunchOptions({ browserMode: 'headless' })
)
const errors = []
const results = []
const expect = playwrightExpect.configure({ timeout: 10000 })

try {
  for (const viewport of [
    { width: 1440, height: 900 },
    { width: 390, height: 844 },
  ]) {
    const context = await browser.newContext(
      playwrightContext.buildPlaywrightContextOptions({ viewport })
    )
    const page = await context.newPage()
    page.on('pageerror', (error) => errors.push(error.message))
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text())
    })
    const button = (name) => page.getByRole('button', { name, exact: true })
    const popup = () =>
      page.getByRole('dialog', { name: 'Opastus', exact: true })
    const run = () => page.getByTestId('onboarding-run')
    const next = () => button('Seuraava')
    const done = () => button('Valmis')
    const closed = async () => {
      await expect(popup()).toHaveCount(0)
    }
    const active = async (id) => {
      await expect(page.getByTestId('onboarding-panel-ready')).toBeVisible()
      await expect(run()).toContainText(`active; tip: ${id}`)
      await expect(popup()).toHaveCount(1)
    }
    const goto = async (state, locale = 'fi') => {
      await page.goto(
        new URL(
          `/${locale}/dev/component-fixtures/onboarding-panels/${state}`,
          base
        ).href
      )
      await page.getByTestId('component-fixture-ready').waitFor()
    }
    const replay = async () => {
      await button('Replay journey').click()
      await expect(popup()).toBeVisible()
    }
    const assertGeometry = async () => {
      await expect
        .poll(async () => {
          const dialog = await popup().boundingBox()
          if (!dialog) return false
          const size = page.viewportSize()
          return (
            dialog.x >= 9 &&
            dialog.y >= 9 &&
            dialog.x + dialog.width <= size.width - 9 &&
            dialog.y + dialog.height <= size.height - 9
          )
        })
        .toBe(true)
      const readGeometry = () =>
        page.getByTestId('onboarding-arrow').evaluate((arrow) => {
          const rect = (node) => {
            const box = node.getBoundingClientRect()
            return {
              x: box.x,
              y: box.y,
              right: box.right,
              bottom: box.bottom,
              width: box.width,
              height: box.height,
            }
          }
          const target = document.querySelector(
            `[aria-label="${document.querySelector('[data-testid="onboarding-run"]').textContent.includes('tip: account') ? 'Fixture account' : 'Fixture saved buildings'}"]`
          )
          return {
            side: arrow.dataset.side,
            arrow: rect(arrow),
            target: rect(target),
            popup: rect(arrow.closest('[role="dialog"]')),
          }
        })
      await expect
        .poll(async () => {
          const { side, arrow, target } = await readGeometry()
          return side === 'right' || side === 'left'
            ? Math.abs(
                arrow.y + arrow.height / 2 - (target.y + target.height / 2)
              )
            : Math.abs(
                arrow.x + arrow.width / 2 - (target.x + target.width / 2)
              )
        })
        .toBeLessThan(3)
      const { side, arrow, target, popup: box } = await readGeometry()
      if (side === 'right' || side === 'left') {
        expect(
          Math.abs(arrow.y + arrow.height / 2 - (target.y + target.height / 2))
        ).toBeLessThan(3)
        expect(
          Math.abs(side === 'right' ? arrow.right - box.x : arrow.x - box.right)
        ).toBeLessThan(2)
      } else {
        expect(
          Math.abs(arrow.x + arrow.width / 2 - (target.x + target.width / 2))
        ).toBeLessThan(3)
        expect(
          Math.abs(
            side === 'bottom' ? arrow.bottom - box.y : arrow.y - box.bottom
          )
        ).toBeLessThan(2)
      }
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= window.innerWidth
        )
      ).toBe(true)
      return side
    }

    console.log(
      `[onboarding] ${viewport.width}: session, progression, keyboard`
    )
    await goto('session-journey')
    await closed()
    await button('Simulate sign in').click()
    await active('saved-buildings')
    await expect(next()).toBeFocused()
    await expect(popup()).not.toHaveAttribute('aria-modal', 'true')
    await expect(page.getByRole('tooltip')).toHaveCount(0)
    const firstSide = await assertGeometry()
    if (viewport.width === 1440) expect(firstSide).toBe('right')
    await page.screenshot({
      path: path.join(artifacts, `saved-buildings-${viewport.width}.png`),
    })
    await page.keyboard.press('Shift+Tab')
    await expect(button('Sulje opastus')).toBeFocused()
    await page.keyboard.press('Tab')
    await expect(next()).toBeFocused()
    await page.keyboard.press('Enter')
    await active('account')
    await expect(done()).toBeFocused()
    const accountSide = await assertGeometry()
    if (viewport.width === 1440) expect(accountSide).toBe('left')
    await button('Refresh fixture session').click()
    await active('account')
    await page.screenshot({
      path: path.join(artifacts, `account-${viewport.width}.png`),
    })
    await done().focus()
    await page.keyboard.press('Space')
    await closed()
    await expect(button('Fixture account')).toBeFocused()
    await expect(run()).toContainText('completed; tip: none')
    await expect(run()).toContainText('ends: 1')
    await button('Start same journey').click()
    await button('Refresh fixture session').click()
    await closed()
    await replay()
    await active('saved-buildings')
    await button('Simulate sign out').click()
    await closed()
    await expect(run()).toContainText('reason: eligibility-lost')
    await button('Simulate sign in').click()
    await closed()
    await replay()
    await page.keyboard.press('Escape')
    await closed()
    await expect(button('Fixture saved buildings')).toBeFocused()
    await button('Start same journey').click()
    await closed()

    console.log(
      `[onboarding] ${viewport.width}: responsive CSS target visibility and terminal cancellation`
    )
    await goto('saved-buildings')
    await active('saved-buildings')
    const target = page.getByRole('button', {
      name: 'Fixture saved buildings',
      exact: true,
      includeHidden: true,
    })
    const targetBounds = await target.boundingBox()
    const breakpoint = viewport.width === 1440 ? 1000 : 375
    await page.addStyleTag({
      content: `@media (max-width: ${breakpoint}px) {
        [aria-label="Fixture saved buildings"] { visibility: hidden !important; }
      }`,
    })
    await expect(target).toHaveCSS('visibility', 'visible')
    await page.setViewportSize({
      width: viewport.width === 1440 ? 900 : 360,
      height: viewport.height,
    })
    await expect(target).toHaveCSS('visibility', 'hidden')
    expect(await target.boundingBox()).toMatchObject({
      width: targetBounds.width,
      height: targetBounds.height,
    })
    await closed()
    await expect(run()).toContainText('cancelled; tip: none')
    await expect(run()).toContainText('reason: target-lost')
    await expect(run()).toContainText('ends: 1')
    await page.screenshot({
      path: path.join(artifacts, `responsive-target-hidden-${viewport.width}.png`),
    })
    await page.setViewportSize(viewport)
    await expect(target).toHaveCSS('visibility', 'visible')
    await button('Start same journey').click()
    await closed()
    await expect(run()).toContainText('ends: 1')
    await replay()
    await active('saved-buildings')
    await assertGeometry()
    await page.screenshot({
      path: path.join(artifacts, `responsive-target-replay-${viewport.width}.png`),
    })

    console.log(
      `[onboarding] ${viewport.width}: pages, nonmodal targets, movement, target loss`
    )
    await goto('multipage')
    await active('saved-buildings')
    await expect(button('Edellinen sivu')).toBeDisabled()
    await next().click()
    await expect(page.getByTestId('onboarding-page-copy')).toContainText(
      'Page two'
    )
    await expect(next()).toBeFocused()
    await expect(popup().getByRole('status')).toHaveText('Sivu 2/2')
    await page.keyboard.press('Shift+Tab')
    await expect(button('Edellinen sivu')).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(page.getByTestId('onboarding-page-copy')).toContainText(
      'Page one'
    )
    await expect(next()).toBeFocused()
    await next().click()
    await next().click()
    await active('account')
    await expect(button('Edellinen sivu')).toHaveCount(0)
    await expect(run()).toContainText('page: 1')
    await done().click()
    await closed()
    await expect(run()).toContainText('ends: 1')
    await replay()
    await button('Fixture saved buildings').click()
    await expect(run()).toContainText('target clicks: 1')
    await active('saved-buildings')
    await button('Move and resize targets').click()
    await assertGeometry()
    await page.getByTestId('onboarding-scroll-container').evaluate((node) => {
      node.scrollTop = 50
    })
    await assertGeometry()
    await page.setViewportSize({
      width: viewport.width === 1440 ? 720 : 360,
      height: viewport.height,
    })
    await assertGeometry()
    await page.setViewportSize(viewport)
    await page.getByTestId('onboarding-scroll-container').evaluate((node) => {
      node.scrollTop = 500
    })
    await closed()
    await expect(run()).toContainText('reason: target-lost')
    await page.getByTestId('onboarding-scroll-container').evaluate((node) => {
      node.scrollTop = 50
    })
    await closed()
    await replay()
    await button('Hide targets').click()
    await closed()
    await expect(run()).toContainText('reason: target-lost')
    await button('Show targets').click()
    await button('Start same journey').click()
    await closed()
    await replay()
    await button('Unmount targets').click()
    await closed()
    await button('Mount targets').click()
    await closed()
    await replay()
    await button('Sulje opastus').click()
    await closed()
    await button('Unmount targets').click()
    await button('Replay journey').click()
    await closed()
    await expect(run()).toContainText('idle; tip: none')
    await button('Mount targets').click()
    await active('saved-buildings')
    await button('Change owner scope').click()
    await closed()
    await expect(run()).toContainText('reason: scope-changed')
    await button('Start same journey').click()
    await closed()
    await replay()
    await next().click()
    await page.getByRole('link', { name: 'Leave onboarding fixture' }).click()
    await expect(page).toHaveURL(/color-picker-with-popover\/closed-swatch/)
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await page.goBack()
    await active('saved-buildings') // New owner: persistence is caller policy.
    await button('Replay journey').click()
    await page.getByRole('link', { name: 'Leave onboarding fixture' }).click()
    await expect(page.getByRole('dialog')).toHaveCount(0)

    console.log(
      `[onboarding] ${viewport.width}: English, narrow and short viewport, scrollable content`
    )
    await goto('saved-buildings', 'en')
    await expect(
      page.getByRole('dialog', { name: 'Onboarding', exact: true })
    ).toBeVisible()
    await expect(button('Done')).toBeFocused()
    await expect(page.getByRole('dialog')).toContainText(
      'Add more detailed building information'
    )
    await goto('saved-buildings')
    await active('saved-buildings')
    await button('Toggle long content').click()
    for (const size of [
      { width: 320, height: 568 },
      { width: 390, height: 360 },
    ]) {
      await page.setViewportSize(size)
      // Keep the real target within its nested viewport while resizing the window.
      await button('Fixture saved buildings').scrollIntoViewIfNeeded()
      await expect(popup()).toBeVisible()
      await assertGeometry()
      await expect(done()).toBeInViewport()
      await expect(button('Sulje opastus')).toBeInViewport()
      expect(
        await popup()
          .locator('[data-onboarding-content]')
          .evaluate((node) => node.scrollHeight > node.clientHeight)
      ).toBe(true)
    }
    await page.screenshot({
      path: path.join(artifacts, `short-long-content-${viewport.width}.png`),
    })
    await done().click()
    await closed()
    await page.setViewportSize(viewport)
    await goto('compact-help')
    await active('saved-buildings')
    await assertGeometry()
    await expect(button('Sulje opastus')).toBeFocused()
    await page.screenshot({
      path: path.join(artifacts, `compact-help-${viewport.width}.png`),
    })
    await page.keyboard.press('Escape')
    await closed()
    results.push({ viewport, status: 'passed' })
    await context.close()
  }
  expect(errors).toEqual([])
  await fs.writeFile(
    path.join(artifacts, 'interaction-report.json'),
    JSON.stringify({ results, errors }, null, 2)
  )
  console.log('[onboarding] desktop/mobile interactions passed')
} catch (error) {
  await fs.writeFile(
    path.join(artifacts, 'interaction-report.json'),
    JSON.stringify({ results, errors, failure: String(error) }, null, 2)
  )
  throw error
} finally {
  await browser.close()
}
