import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const template = JSON.parse(
  await readFile(new URL('./synthetic-search-page.json', import.meta.url))
)
const owner = JSON.parse(
  await readFile(
    new URL(
      '../../../src/applets/energy/common/savedBuildings/__fixtures__/owner-contract.json',
      import.meta.url
    )
  )
)
export const canonicalFixture = (key = 'B-1') => ({
  ...globalThis.structuredClone(owner.owner_saved.base),
  building_key: key,
})
export const pageFixture = ({
  probe = 'address',
  empty = false,
  ambiguous = false,
} = {}) => {
  const page = globalThis.structuredClone(template)
  page.effective.limit = 20
  page.effective.probes = [probe]
  page.context.created_at = new Date().toISOString()
  page.context.expires_at = new Date(Date.now() + 240000).toISOString()
  if (ambiguous)
    page.results.push({
      ...globalThis.structuredClone(page.results[0]),
      building_key: 'B-2',
      identity: { namespace: 'energy-building-key', id: 'B-2', part: null },
    })
  if (empty) {
    page.results = []
    page.outcome = 'no_match_in_scope'
    page.categories[0].state = 'no_match'
    page.categories[0].code = 'no_match_in_scope'
  }
  page.pagination = {
    limit: 20,
    offset: 0,
    total_retained: page.results.length,
    has_more: false,
    next_cursor: null,
  }
  return page
}
// Routes, source payloads and synthetic sessions exist only in one fresh owned context.
// Every private mutation is refused; neither real identity nor private rows are created.
export const withCreationBrowser = async (
  { browser, viewport, app, real = false },
  run
) => {
  let context
  let state
  try {
    context = await browser.newContext({ viewport })
    state = {
      authenticated: false,
      mode: 'success',
      canonicalStatus: 200,
      writes: 0,
      confirmations: [],
      discovery: [],
      errors: [],
      sessionId: 'lookup-test-session',
      sessionReads: 0,
      holdCanonical: false,
      releaseCanonical: null,
    }
    const expiresAt = new Date(Date.now() + 3600000).toISOString()
    await context.route('**/api/auth/**', async (route) => {
      const name = new URL(route.request().url()).pathname
      if (name.endsWith('/get-session')) {
        state.sessionReads++
        return route.fulfill({
          json: state.authenticated
            ? {
                session: {
                  id: state.sessionId,
                  userId: 'lookup-test-user',
                  expiresAt,
                },
                user: {
                  id: 'lookup-test-user',
                  name: 'Synthetic lookup tester',
                  email: null,
                  image: null,
                },
              }
            : null,
          headers: { 'Cache-Control': 'no-store' },
        })
      }
      if (name.endsWith('/get-access-token'))
        return route.fulfill({
          json: {
            accessToken: 'synthetic-lookup-token',
            accessTokenExpiresAt: expiresAt,
            scopes: [],
          },
        })
      return route.fulfill({ status: 404, json: {} })
    })
    await context.route('**/api/userinfo', (route) =>
      route.fulfill({
        status: state.authenticated ? 200 : 401,
        json: state.authenticated
          ? { id: 'lookup-test-user', sub: 'lookup-test-user' }
          : {},
      })
    )
    await context.route(
      /\/(?:energy-data\/user\/buildings|api\/energy\/saved-building|energy-data\/building-(?:hvac|purpose)-choices)/,
      async (route) => {
        if (
          route.request().method() !== 'GET' &&
          route.request().method() !== 'OPTIONS'
        ) {
          state.writes++
          return route.abort()
        }
        return route.fulfill({
          status: 404,
          json: { detail: { code: 'not_found' } },
          headers: { 'Cache-Control': 'no-store' },
        })
      }
    )
    await context.route(
      'https://geosearch.avoin.org/v1/search?**',
      async (route) => {
        const request = route.request(),
          url = new URL(request.url())
        assert.equal(request.method(), 'GET')
        assert(!request.headers().authorization)
        assert(!request.headers().cookie)
        state.discovery.push({
          probe: url.searchParams.get('probes'),
          explicitScope:
            url.searchParams.get('categories') === 'buildings' &&
            url.searchParams.get('datasets') === 'energy-buildings',
        })
        if (real) {
          const response = await fetch(url, {
            headers: { Accept: 'application/json' },
            redirect: 'error',
            signal: AbortSignal.timeout(20000),
          })
          return route.fulfill({
            status: response.status,
            body: await response.text(),
            contentType: 'application/json',
            headers: { 'Cache-Control': 'no-store' },
          })
        }
        if (state.mode === 'failure')
          return route.fulfill({
            status: 503,
            json: {
              contract_version: 'unified-search-v1',
              error: {
                code: 'unavailable',
                message: 'Search request could not be completed',
              },
              categories: [],
            },
          })
        return route.fulfill({
          json: pageFixture({
            probe: url.searchParams.get('probes'),
            empty: state.mode === 'empty',
            ambiguous: state.mode === 'ambiguous',
          }),
          headers: { 'Cache-Control': 'no-store' },
        })
      }
    )
    await context.route('**/energy-data/buildings**', async (route) => {
      const request = route.request(),
        url = new URL(request.url())
      assert.equal(request.method(), 'GET')
      assert.equal(url.pathname, '/energy-data/buildings')
      assert.equal(url.search, '')
      const encoded = request.headers()['x-energy-building-key']
      assert(encoded)
      assert(!request.headers().authorization)
      assert(!request.headers().cookie)
      const key = Buffer.from(encoded, 'base64url').toString('utf8')
      let handled
      const handlerDone = new Promise((resolve) => {
        handled = resolve
      })
      const receipt = { key, fixedHeader: true, holdExpired: false }
      // Dispatch is not completion. A response must finish or the exact client
      // request must be cancelled, and our route handler must also have settled.
      const networkDone = request.response()
        .then(async (response) => {
          if (!response)
            return request.failure()?.errorText === 'net::ERR_ABORTED'
              ? 'cancelled' : 'failed'
          return (await response.finished()) ? 'failed' : 'delivered'
        })
        .catch(() => 'failed')
      receipt.terminal = Promise.all([networkDone, handlerDone])
        .then(([outcome]) => outcome)
      state.confirmations.push(receipt)
      try {
        if (state.holdCanonical)
          await new Promise((resolve) => {
            const timer = setTimeout(() => {
              receipt.holdExpired = true
              resolve()
            }, 10000)
            state.releaseCanonical = () => {
              clearTimeout(timer)
              resolve()
            }
          })
        if (real) {
          const response = await fetch(url, {
            headers: {
              Accept: 'application/json',
              'X-Energy-Building-Key': encoded,
            },
            redirect: 'error',
            signal: AbortSignal.timeout(20000),
          })
          return await route.fulfill({
            status: response.status,
            body: await response.text(),
            contentType: 'application/json',
            headers: { 'Cache-Control': 'no-store' },
          })
        }
        return await route.fulfill({
          status: state.canonicalStatus,
          json:
            state.canonicalStatus === 200
              ? canonicalFixture(key)
              : { detail: { code: 'synthetic_failure' } },
          headers: { 'Cache-Control': 'no-store' },
        })
      } catch (error) {
        if (request.failure()?.errorText !== 'net::ERR_ABORTED') throw error
      } finally {
        handled()
      }
    })
    const page = await context.newPage()
    page.on('pageerror', () => state.errors.push('page-error'))
    await run({ page, context, state, app })
    assert.equal(state.writes, 0, 'Lookup must never mutate private data')
    assert.deepEqual(state.errors, [], 'Application page errors')
  } finally {
    state?.releaseCanonical?.()
    await context?.close()
  }
}

export const findRenderedBuilding = async (page) => {
  await page.evaluate(async () => {
    const { useMapInstanceStore } = await import(
      '/src/common/store/mapStore/mapInstanceStore.ts'
    )
    const map = useMapInstanceStore.getState()._map
    assertMap(map)
    function assertMap(value) {
      if (!value) throw new Error('Creation map is not ready')
    }
    map.jumpTo({ center: [24.945, 60.17], zoom: 16 })
  })
  let sample = null
  for (let attempt = 0; attempt < 30 && !sample; attempt++) {
    sample = await page.evaluate(async () => {
      const { useMapInstanceStore } = await import(
        '/src/common/store/mapStore/mapInstanceStore.ts'
      )
      const map = useMapInstanceStore.getState()._map
      const layer = 'energymap_building_polygons-fill'
      if (!map?.getLayer(layer)) return null
      const canvas = map.getCanvas(),
        width = canvas.clientWidth,
        height = canvas.clientHeight
      for (let y = 100; y < height - 100; y += 8)
        for (let x = width < 600 ? 35 : 450; x < width - 90; x += 8) {
          const feature = map
            .queryRenderedFeatures([x, y], { layers: [layer] })
            .find(
              (f) =>
                typeof f.properties?.building_key === 'string' &&
                typeof f.properties?.property_identifier === 'string' &&
                /^[0-9]{14}$/.test(f.properties.property_identifier) &&
                typeof f.properties?.permanent_building_identifier ===
                  'string' &&
                typeof f.properties?.address_fin === 'string'
            )
          if (feature)
            return {
              x,
              y,
              key: feature.properties.building_key,
              address: feature.properties.address_fin,
              property_identifier: feature.properties.property_identifier,
              permanent_building_identifier:
                feature.properties.permanent_building_identifier,
            }
        }
      return null
    })
    if (!sample) await page.waitForTimeout(1000)
  }
  assert(sample, 'No eligible real rendered polygon in bounded sample window')
  return sample
}
