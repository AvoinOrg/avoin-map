import assert from 'node:assert/strict'
import { parseArgs } from 'node:util'
import { mkdir, mkdtemp, writeFile, readFile } from 'node:fs/promises'
import { execFileSync } from 'node:child_process'
import { chromium, expect as baseExpect } from '@playwright/test'
import { connectDevChrome } from '/workspace/codex-orch/browser/client.mjs'
import {
  withCreationBrowser,
  findRenderedBuilding,
} from '../test/energyCreation/browser.mjs'

const { values } = parseArgs({
  options: {
    'no-start': { type: 'boolean' },
    'base-url': { type: 'string', default: 'http://localhost:6900' },
    output: { type: 'string', default: '.tmp/f10742-lookup' },
    real: { type: 'boolean', default: false },
  },
})
assert(
  values['no-start'],
  'This runner requires --no-start and borrows the existing app'
)
const branch = execFileSync('git', ['branch', '--show-current'], {
  encoding: 'utf8',
}).trim()
assert.equal(branch, 'energiakartta')
const base = 'fec68d2a60abf6a1ae626d53f278f8e883e971dd'
assert(
  (
    await readFile(
      '.codex-orch/features/F107.4.2-address-and-identifier-selection/branch-selection.md',
      'utf8'
    )
  ).includes(base)
)
await mkdir(values.output, { recursive: true })
const output = await mkdtemp(`${values.output}/run-`)
const ledger = {
  branch,
  base,
  pin: '569c0b948bcab61bac76f3ee035316b9c85f41e37b5e2111a04492ffc48b094c',
  app: 'local existing runtime',
  auth: 'synthetic; fresh contexts, no real login',
  discovery: values.real
    ? 'real public source through anonymous server-side browser route relay'
    : 'synthetic closed-contract pages',
  canonical: values.real
    ? 'real F007 through anonymous fixed-header relay'
    : 'synthetic canonical DTO/status',
  cors: 'local intercepted transport; deployed frontend origin not verified',
  privateState: 'synthetic absent read; mutations refused',
  tiles: 'unmocked actual published source',
  outcome: 'incomplete',
  cases: [],
  cleanup_policy: 'Finalizers close owned contexts and disconnect only this client; incomplete runs require outcome review.',
}
const labels = {
  address: 'Building address',
  property_identifier: 'Property identifier',
  permanent_building_identifier: 'Permanent building identifier',
}
const samples = {
  address: 'Koekatu 1',
  property_identifier: '00123456789012',
  permanent_building_identifier: ' 001Å/% ',
}
const expect = baseExpect.configure({ timeout: 30000 })
// A request receipt and the old enabled action do not prove acceptance: confirmed
// detail intentionally stays usable while a replacement read is pending.
const expectAcceptedBuilding = async ({ page, key, entry }) => {
  await expect(
    page.getByRole('status').filter({ hasText: 'Confirming building…' })
  ).toHaveCount(0)
  await expect(page.getByRole('alert')).toHaveCount(0)
  await expect(
    page.getByRole('button', { name: 'Use this building', exact: true })
  ).toBeEnabled()
  await expect
    .poll(() =>
      page.evaluate(
        async ({ key, entry, valuesReal }) => {
          const { useMapStore } = await import(
            '/src/common/store/mapStore/index.ts'
          )
          const { useMapInstanceStore } = await import(
            '/src/common/store/mapStore/mapInstanceStore.ts'
          )
          const source = 'energymap_building_polygons'
          const selected = useMapStore.getState().selectedFeatures.filter(
            (feature) =>
              feature.source === source && feature.sourceLayer === source
          )
          const map = useMapInstanceStore.getState()._map
          return {
            detail:
              document.querySelector('[data-testid="energy-creation-page"]')
                ?.textContent.includes(`Canonical building key: ${key}`) ?? false,
            publicSelection:
              entry === 'map'
                ? selected.length === 1 && selected[0].properties.building_key === key
                : selected.length === 0,
            rendered: !valuesReal || (map?.queryRenderedFeatures({
              layers: ['energymap_building_polygons-fill'],
            }).some((feature) => feature.properties?.building_key === key) ?? false),
            highlighted:
              map?.getFeatureState({ source, sourceLayer: source, id: key })
                .selected === true,
          }
        },
        { key, entry, valuesReal: values.real }
      )
    )
    .toEqual({ detail: true, publicSelection: true, highlighted: true, rendered: true })
}
const chooseName = /Choose and confirm building/
const route = '/en/energy/create-building'
let browser
let completed = false
try {
  browser = await connectDevChrome(chromium)
  for (const viewport of [
    { width: 1440, height: 900 },
    { width: 380, height: 834 },
    { width: 380, height: 645 },
    { width: 940, height: 900 },
  ]) {
    console.log(
      JSON.stringify({
        viewport,
        phase: 'start',
        source: values.real ? 'real-relayed' : 'synthetic',
      })
    )
    await withCreationBrowser(
      { browser, viewport, app: values['base-url'], real: values.real },
      async ({ page, state, app }) => {
        await page.goto(app + route)
        await expect(page.getByTestId('energy-creation-page')).toBeVisible()
        await expect(
          page.getByText('Sign in', { exact: true }).first()
        ).toBeVisible()
        ledger.cases.push({
          id: 'signed-out-direct-entry',
          viewport,
          passed: true,
        })
        state.authenticated = true
        await page.reload()
        await expect(
          page.getByLabel('Building address', { exact: true })
        ).toBeVisible()
        await page.getByRole('dialog', { name: 'Building selection', exact: true })
          .getByRole('button', { name: 'Done', exact: true }).click()
        await page.getByTestId('building-lookup').scrollIntoViewIfNeeded()
        await page.screenshot({
          path: `${output}/${viewport.width}x${viewport.height}-entry.png`,
        })
        let expectedKey
        if (values.real) {
          await page
            .getByRole('button', { name: 'Select on map', exact: true })
            .click()
          const sample = await findRenderedBuilding(page)
          const before = state.confirmations.length
          await page.mouse.click(sample.x, sample.y)
          await expect.poll(() => state.confirmations.length).toBe(before + 1)
          assert.equal(state.confirmations.at(-1).key, sample.key)
          await expectAcceptedBuilding({ page, key: sample.key, entry: 'map' })
          expectedKey = sample.key
          Object.assign(samples, {
            address: sample.address,
            property_identifier: sample.property_identifier,
            permanent_building_identifier: sample.permanent_building_identifier,
          })
          ledger.cases.push({
            id: 'real-rendered-polygon-click',
            viewport,
            passed: true,
            tileKeyEqualsConfirmedKey: true,
          })
        }
        for (const probe of Object.keys(samples)) {
          if (probe !== 'address')
            await page
              .getByLabel('Identifier type', { exact: true })
              .selectOption(probe)
          const input = page.getByLabel(labels[probe], { exact: true })
          await input.fill(samples[probe])
          await input.press('Enter')
          const choices = page.getByRole('button', { name: chooseName })
          await expect(choices.first()).toBeVisible({ timeout: 25000 })
          const before = state.confirmations.length
          const choice = expectedKey
            ? choices.filter({ hasText: expectedKey }).first()
            : choices.first()
          if (values.real) await page.evaluate(async () => {
            const { useMapInstanceStore } = await import('/src/common/store/mapStore/mapInstanceStore.ts')
            useMapInstanceStore.getState()._map.jumpTo({ zoom: 20 })
          })
          await choice.focus()
          await page.keyboard.press('Enter')
          await expect.poll(() => state.confirmations.length).toBe(before + 1)
          await expectAcceptedBuilding({
            page,
            key: state.confirmations.at(-1).key,
            entry: 'lookup',
          })
          if (expectedKey)
            assert.equal(state.confirmations.at(-1).key, expectedKey)
          ledger.cases.push({
            id: `${probe}-explicit-choice`,
            viewport,
            passed: true,
            exactHeader: state.confirmations.at(-1).fixedHeader,
            renderedAfterOverzoom: values.real,
          })
          await page.screenshot({
            path: `${output}/${viewport.width}x${viewport.height}-${probe}.png`,
          })
          await page
            .getByRole('button', { name: 'Dismiss search results' })
            .click()
          await expect(input).toBeFocused()
          const details = page.getByRole('button', {
            name: 'Building details and sources',
            exact: true,
          })
          await details.scrollIntoViewIfNeeded()
          const target = await details.boundingBox()
          assert(target, 'Building details action has no pointer target')
          // One physical click: input blur must not move the action between
          // pointer-down and pointer-up. Do not retry or use keyboard activation.
          await page.mouse.click(
            target.x + target.width / 2,
            target.y + target.height / 2
          )
          await expect(page.getByTestId('creation-canonical-detail')).toBeVisible()
          ledger.cases.push({
            id: `${probe}-details-first-pointer-after-dismiss`,
            viewport,
            passed: true,
          })
          await page.screenshot({
            path: `${output}/${viewport.width}x${viewport.height}-${probe}-detail.png`,
          })
          await page.getByRole('button', { name: 'Back', exact: true }).click()
          await expect(page.getByTestId('creation-canonical-detail')).toHaveCount(0)
        }
        if (values.real) {
          await page
            .getByRole('button', { name: 'Select on map', exact: true })
            .click()
          await page.screenshot({
            path: `${output}/${viewport.width}x${viewport.height}-lookup-highlight.png`,
          })
          const afterLookup = await findRenderedBuilding(page)
          const before = state.confirmations.length
          await page.mouse.click(afterLookup.x, afterLookup.y)
          await expect.poll(() => state.confirmations.length).toBe(before + 1)
          assert.equal(state.confirmations.at(-1).key, afterLookup.key)
          await expectAcceptedBuilding({ page, key: afterLookup.key, entry: 'map' })
          ledger.cases.push({
            id: 'real-rendered-polygon-after-lookup',
            viewport,
            passed: true,
            tileKeyEqualsConfirmedKey: true,
          })
        }
        if (!values.real)
          for (const probe of Object.keys(samples)) {
            if (probe !== 'address')
              await page
                .getByLabel('Identifier type', { exact: true })
                .selectOption(probe)
            state.mode = 'ambiguous'
            const input = page.getByLabel(labels[probe], { exact: true })
            await input.fill(samples[probe])
            await input.press('Enter')
            await expect(
              page.getByRole('button', { name: chooseName })
            ).toHaveCount(2)
            const before = state.confirmations.length
            await page
              .getByRole('button', { name: 'Dismiss search results' })
              .click()
            assert.equal(state.confirmations.length, before)
            state.mode = 'empty'
            await input.press('Enter')
            await expect(
              page.getByText('No matches in the searched source scope.')
            ).toBeVisible()
            await page
              .getByRole('button', { name: 'Dismiss search results' })
              .click()
            ledger.cases.push({
              id: `${probe}-ambiguous-cancel-and-no-match`,
              viewport,
              passed: true,
              discovery: 'synthetic',
            })
          }
        await page
          .getByRole('button', { name: 'Use this building', exact: true })
          .click()
        await expect(
          page.getByRole('button', { name: /1\. Property details/ })
        ).toBeVisible()
        await expect(
          page.getByRole('button', { name: /4\. Completed renovations/ })
        ).toBeDisabled()
        ledger.cases.push({
          id: 'NodeFlow-numbered-sections-honest-unavailable',
          viewport,
          passed: true,
        })
        if (!values.real) {
          await page
            .getByRole('button', { name: /1\. Property details/ })
            .click()
          const year = page.getByLabel('Construction year', { exact: true })
          await year.fill('invalid raw')
          await page.getByRole('button', { name: 'Back', exact: true }).click()
          await page
            .getByRole('button', { name: 'Add building', exact: true })
            .click()
          state.mode = 'ambiguous'
          await page
            .getByLabel('Building address', { exact: true })
            .fill(samples.address)
          await page
            .getByLabel('Building address', { exact: true })
            .press('Enter')
          const different = page
            .getByRole('button', { name: chooseName })
            .filter({ hasText: 'B-2' })
          state.canonicalStatus = 404
          await different.click()
          await expect(
            page.getByRole('alert').filter({
              hasText: 'The building was not found in the current source.',
            })
          ).toBeVisible()
          state.canonicalStatus = 200
          await different.click()
          await page
            .getByRole('button', { name: 'Stay here', exact: true })
            .click()
          await page
            .getByRole('button', { name: 'Use this building', exact: true })
            .click()
          await page
            .getByRole('button', { name: /1\. Property details/ })
            .click()
          await expect(
            page.getByLabel('Construction year', { exact: true })
          ).toHaveValue('invalid raw')
          await page.getByRole('button', { name: 'Back', exact: true }).click()
          await page
            .getByRole('button', { name: 'Add building', exact: true })
            .click()
          // Opening another NodeFlow section unmounts and retires the old lookup query.
          await page
            .getByLabel('Building address', { exact: true })
            .fill(samples.address)
          await page
            .getByLabel('Building address', { exact: true })
            .press('Enter')
          await page
            .getByRole('button', { name: chooseName })
            .filter({ hasText: 'B-2' })
            .click()
          await page
            .getByRole('button', {
              name: 'Discard changes and continue',
              exact: true,
            })
            .click()
          await expect(
            page.getByText('Canonical building key: B-2', { exact: true })
          ).toBeVisible()
          ledger.cases.push({
            id: 'actual-raw-buffer-canonical-refusal-stay-discard',
            viewport,
            passed: true,
          })
          state.holdCanonical = true
          await page
            .getByRole('button', { name: chooseName })
            .filter({ hasText: 'B-1' })
            .click()
          await expect
            .poll(() => typeof state.releaseCanonical)
            .toBe('function')
          const held = state.confirmations.at(-1)
          const reads = state.sessionReads
          state.sessionId = 'lookup-replacement-session'
          await page.evaluate(async () => {
            const auth = await import('/src/common/auth/client.tsx')
            auth.notifyAuthSessionChanged()
          })
          await expect.poll(() => state.sessionReads).toBeGreaterThan(reads)
          await expect.poll(() => page.evaluate(async () => {
            const { authClient } = await import('/src/common/auth/client.tsx')
            return authClient.$store.atoms.session.get().data?.session?.id
          })).toBe(state.sessionId)
          await expect(page.getByRole('status').filter({ hasText: 'Confirming building…' })).toHaveCount(0)
          await expect(
            page.getByRole('button', { name: 'Use this building', exact: true })
          ).toBeEnabled()
          state.holdCanonical = false
          state.releaseCanonical()
          const outcome = await Promise.race([
            held.terminal,
            new Promise((resolve) => {
              const timer = setTimeout(() => resolve('uncertain'), 10000)
              held.terminal.finally(() => clearTimeout(timer))
            }),
          ])
          assert(['delivered', 'cancelled'].includes(outcome), 'Held request did not settle')
          assert.equal(held.holdExpired, false, 'Held response expired before release')
          // Let the application's queued response/effects render before checking
          // the retained card; B-2 is visible throughout the pending request.
          await page.evaluate(() => new Promise((resolve) =>
            requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
          ))
          await expect(page.getByRole('status').filter({ hasText: 'Confirming building…' })).toHaveCount(0)
          await expect(page.getByRole('dialog', { name: 'Leave this draft?', exact: true })).toHaveCount(0)
          await expect(page.getByText('Canonical building key: B-1', { exact: true })).toHaveCount(0)
          await expect(
            page.getByText('Canonical building key: B-2', { exact: true })
          ).toBeVisible()
          ledger.cases.push({
            id: 'core-session-change-fences-delayed-confirmation',
            viewport,
            terminal: outcome,
            passed: true,
            auth: 'synthetic core responses',
          })
        }
        await page
          .getByRole('link', { name: 'Back to saved buildings', exact: true })
          .click()
        await expect(
          page.getByTestId('energy-saved-buildings-page')
        ).toBeVisible()
        await expect
          .poll(() =>
            page.evaluate(async (keys) => {
              const { useMapStore } = await import(
                '/src/common/store/mapStore/index.ts'
              )
              const { useMapInstanceStore } = await import(
                '/src/common/store/mapStore/mapInstanceStore.ts'
              )
              const source = 'energymap_building_polygons'
              const selected = useMapStore.getState().selectedFeatures
              const map = useMapInstanceStore.getState()._map
              return keys.every((key) => {
                const publicSelected = selected.some(
                  (feature) =>
                    feature.source === source &&
                    feature.sourceLayer === source &&
                    feature.properties.building_key === key
                )
                return (
                  (map?.getFeatureState({ source, sourceLayer: source, id: key })
                    .selected === true) === publicSelected
                )
              })
            }, [...new Set(state.confirmations.map(({ key }) => key))])
          )
          .toBe(true)
        ledger.cases.push({
          id: 'route-exit-clears-only-owned-highlight',
          viewport,
          passed: true,
        })
        await page
          .getByRole('link', { name: 'Add building', exact: true })
          .click()
        await expect(page.getByTestId('energy-creation-page')).toBeVisible()
        ledger.cases.push({
          id: 'saved-collection-create-action',
          viewport,
          passed: true,
        })

        if (!values.real) {
          state.mode = 'success'
          await page.goto(app + '/fi/energy/create-building')
          await page
            .getByLabel('Rakennuksen osoite', { exact: true })
            .fill('Koekatu 1')
          await page
            .getByLabel('Rakennuksen osoite', { exact: true })
            .press('Enter')
          await expect(
            page.getByRole('button', { name: /Valitse ja tarkista rakennus/ })
          ).toBeVisible()
          await page.screenshot({
            path: `${output}/${viewport.width}x${viewport.height}-fi.png`,
          })
          ledger.cases.push({
            id: 'Finnish-lookup-copy-and-ICU',
            viewport,
            passed: true,
          })
        }
        assert.equal(
          await page.evaluate(() =>
            Object.keys(localStorage).some((k) => /lookup|draft/i.test(k))
          ),
          false
        )
        ledger.cases.push({
          id: 'zero-private-writes-and-no-draft-storage',
          viewport,
          passed: state.writes === 0,
        })
      }
    )
  }
  completed = true
} finally {
  try {
    await browser?.close() // Disconnect only this client; preserve the development Chrome service.
    if (completed) ledger.outcome = 'passed'
  } finally {
    await writeFile(`${output}/ledger.json`, JSON.stringify(ledger, null, 2))
  }
}

console.log(
  JSON.stringify({
    passed: ledger.cases.length,
    output,
    realSource: values.real,
  })
)
