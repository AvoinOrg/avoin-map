/** @jest-environment node */
import examples from './__fixtures__/owner-contract.json'
import { fetchSavedBuilding, fetchSavedBuildingsPage } from './client'
import {
  isBuildingKey,
  parseSavedBuilding,
  parseSavedBuildingPage,
} from './contract'
import { resolveBuildingApiOrigin } from './config'

const options = () => ({
  origin: 'https://energy.example.test',
  signal: new AbortController().signal,
  assertCurrent: jest.fn(),
  getAccessToken: jest.fn(async () => ({
    ok: true as const,
    accessToken: 'opaque-provider-token',
    accessTokenExpiresAt: null,
    scopes: [],
  })),
  fetch: jest.fn(),
})
const document = () => JSON.parse(JSON.stringify(examples.owner_saved))
const reply = (
  body: unknown,
  etag = `"ub1:${examples.owner_saved.saved_id}:${examples.owner_saved.revision}"`
) =>
  new Response(JSON.stringify(body), {
    status: 200,
    headers: { ETag: etag, 'Cache-Control': 'no-store' },
  })

it('reads the committed owner document/page, preserving sparse absent/null/zero and exact ETag', async () => {
  const o = options()
  o.fetch.mockResolvedValue(reply(document()))
  const result = await fetchSavedBuilding({
    ...o,
    buildingKey: examples.owner_saved.building_key,
  })
  expect(result.etag).toBe(
    `"ub1:${examples.owner_saved.saved_id}:${examples.owner_saved.revision}"`
  )
  expect(result.document.overrides).toEqual({ floor_area: 0, total_area: null })
  expect(result.document.overrides).not.toHaveProperty('heated_net_area')
  expect(parseSavedBuildingPage(examples.owner_list)).toEqual(
    examples.owner_list
  )
  const [, init] = o.fetch.mock.calls[0]
  expect(init).toMatchObject({
    method: 'GET',
    cache: 'no-store',
    credentials: 'omit',
    redirect: 'error',
    referrerPolicy: 'no-referrer',
    headers: { Authorization: 'Bearer opaque-provider-token' },
  })
  expect(init.headers).not.toHaveProperty('If-None-Match')
})
it.each(['a/b', 'a/share', '%2F', 'a?b#c+ d"', 'Ää 🏠'])(
  'encodes the whole key exactly once: %s',
  async (key) => {
    const value = document()
    value.building_key = key
    value.base.building_key = key
    value.last_known_summary.building_key = key
    const o = options()
    o.fetch.mockResolvedValue(reply(value))
    await fetchSavedBuilding({ ...o, buildingKey: key })
    expect(o.fetch.mock.calls[0][0]).toBe(
      o.origin +
        '/energy-data/user/buildings/' +
        encodeURIComponent(key) +
        '?personal_schema_version=5'
    )
  }
)
it('validates exact UTF-8 length without trimming or Unicode normalization', () => {
  expect(isBuildingKey('é'.repeat(128))).toBe(true)
  expect(isBuildingKey('é'.repeat(129))).toBe(false)
  expect(isBuildingKey(' ')).toBe(true)
  expect(isBuildingKey('\ud800')).toBe(false)
  for (const key of ['', '\n', '\u007f', '\u0085'])
    expect(isBuildingKey(key)).toBe(false)
})
it.each([
  'building_key',
  'base',
  'history',
  'schema',
  'numeric',
  'extra',
  'status',
])('rejects malformed/cross-identity contract: %s', (kind) => {
  const value = document()
  if (kind === 'building_key') value.building_key = 'another'
  if (kind === 'base') value.base.building_key = 'another'
  if (kind === 'history') value.last_known_summary.building_key = 'another'
  if (kind === 'schema') value.schema_version = 2
  if (kind === 'numeric') value.effective.details.floor_area = '0'
  if (kind === 'extra') value.owner = 'untrusted'
  if (kind === 'status') value.base = null
  expect(() =>
    parseSavedBuilding({
      value,
      buildingKey: examples.owner_saved.building_key,
    })
  ).toThrow('contract')
})
it('accepts finite source quantities outside new-input bounds and deprecated saved codes', () => {
  const value = document()
  value.base.details.floor_area = 20_000_000
  value.overrides.ventilation_type_id = 'deprecated'
  value.effective.details.ventilation_type_id = 'deprecated'
  value.field_provenance['details.ventilation_type_id'] = {
    origin: 'user',
    status: 'available',
    is_override: true,
  }
  expect(
    parseSavedBuilding({ value, buildingKey: value.building_key }).base?.details
      .floor_area
  ).toBe(20_000_000)
})
it.each([null, 'unquoted', 'W/"weak"', '""'])(
  'requires a readable strong quoted ETag: %s',
  async (etag) => {
    const o = options()
    const response = reply(document())
    response.headers.delete('ETag')
    if (etag) response.headers.set('ETag', etag)
    o.fetch.mockResolvedValue(response)
    await expect(
      fetchSavedBuilding({
        ...o,
        buildingKey: examples.owner_saved.building_key,
      })
    ).rejects.toMatchObject({ kind: 'contract' })
  }
)
it('always fetches fresh source even with the same saved-state ETag', async () => {
  const o = options()
  const changed = document()
  changed.base.details.floor_area = 99
  o.fetch
    .mockResolvedValueOnce(reply(document()))
    .mockResolvedValueOnce(reply(changed))
  const a = await fetchSavedBuilding({
    ...o,
    buildingKey: examples.owner_saved.building_key,
  })
  const b = await fetchSavedBuilding({
    ...o,
    buildingKey: examples.owner_saved.building_key,
  })
  expect(a.etag).toBe(b.etag)
  expect(b.document.base?.details.floor_area).toBe(99)
})
it.each([
  [401, 'unauthenticated'],
  [403, 'forbidden'],
  [404, 'not-found'],
  [422, 'invalid-request'],
  [503, 'unavailable'],
])('distinguishes sanitized HTTP %s', async (status, kind) => {
  const o = options()
  o.fetch.mockImplementation(
    async () =>
      new Response(
        status === 404
          ? '{"detail":{"code":"saved_building_not_found"}}'
          : 'private arbitrary upstream text',
        {
          status: Number(status),
          headers: { 'Cache-Control': 'no-store' },
        }
      )
  )
  await expect(
    fetchSavedBuilding({ ...o, buildingKey: 'known' })
  ).rejects.toMatchObject({ kind, status })
  expect(o.fetch).toHaveBeenCalledTimes(status === 401 ? 2 : 1)
})
it('sends the v5 selector and limit/cursor and preserves an opaque cursor', async () => {
  const o = options()
  o.fetch.mockImplementation(async () => reply(examples.owner_list))
  await fetchSavedBuildingsPage(o)
  expect(new URL(o.fetch.mock.calls[0][0]).search).toBe(
    '?limit=20&personal_schema_version=5'
  )
  await fetchSavedBuildingsPage({ ...o, limit: 2, cursor: 'opaque%2F+/=?' })
  expect([...new URL(o.fetch.mock.calls[1][0]).searchParams]).toEqual([
    ['limit', '2'],
    ['cursor', 'opaque%2F+/=?'],
    ['personal_schema_version', '5'],
  ])
  for (const limit of [0, 101, 1.5])
    await expect(
      fetchSavedBuildingsPage({ ...o, limit })
    ).rejects.toMatchObject({ kind: 'invalid-request' })
})
it('aborts during pending token acquisition, fetch and body parsing without visible errors', async () => {
  for (const stage of ['before', 'token', 'fetch', 'body']) {
    const o = options()
    const controller = new AbortController()
    o.signal = controller.signal
    if (stage === 'before') controller.abort()
    if (stage === 'token')
      o.getAccessToken.mockImplementation(async () => {
        controller.abort()
        return {
          ok: true,
          accessToken: 'opaque',
          accessTokenExpiresAt: null,
          scopes: [],
        }
      })
    o.fetch.mockImplementation(async () => {
      if (stage === 'fetch') controller.abort()
      return {
        status: 200,
        json: async () => {
          if (stage === 'body') controller.abort()
          return document()
        },
        headers: new Headers({ ETag: '"tag"', 'Cache-Control': 'no-store' }),
      }
    })
    await expect(
      fetchSavedBuilding({
        ...o,
        buildingKey: examples.owner_saved.building_key,
      })
    ).rejects.toMatchObject({ name: 'AbortError' })
  }
})
it('sanitizes provider/network errors and refuses invalid origins', async () => {
  const o = options()
  o.getAccessToken.mockRejectedValue(new Error('secret-token'))
  await expect(
    fetchSavedBuilding({ ...o, buildingKey: 'key' })
  ).rejects.toMatchObject({ message: 'Saved building read: unavailable' })
  for (const origin of [
    undefined,
    'https://user:pass@example.test',
    'https://x/path',
    '//x',
    'https://x?q',
    'https://x#f',
  ])
    expect(() => resolveBuildingApiOrigin(origin)).toThrow('configuration')
})
it('shares v5 whole-key URL and exact accepted-result validation with the writer', async () => {
  const { ownerBuildingUrl, validateOwnerResult } = await import('./client')
  const { default: v5 } = await import('./__fixtures__/personal-v5.json')
  const o = options(),
    value = v5.owner_read
  const tag = `"ub1:${value.saved_id}:${value.revision}"`
  o.fetch.mockResolvedValue(reply(value, tag))
  const accepted = await fetchSavedBuilding({
    ...o,
    buildingKey: value.building_key,
    personalSchemaVersion: 5,
  })
  expect(accepted).toEqual(
    validateOwnerResult({ value, etag: tag, buildingKey: value.building_key })
  )
  expect(o.fetch.mock.calls[0][0]).toBe(
    ownerBuildingUrl({ origin: o.origin, buildingKey: value.building_key })
  )
  expect(ownerBuildingUrl({ origin: o.origin, buildingKey: '..' })).toBe(
    '/api/energy/saved-building?building_key=..&personal_schema_version=5&expected_origin=' +
      encodeURIComponent(o.origin)
  )
  expect(
    ownerBuildingUrl({ origin: o.origin, buildingKey: 'a/b%?é' })
  ).toContain('/a%2Fb%25%3F%C3%A9?personal_schema_version=5')
  for (const etag of [
    null,
    'W/' + tag,
    '"other"',
    `"ub1:${value.saved_id}:${value.revision + 1}"`,
  ])
    expect(() =>
      validateOwnerResult({ value, etag, buildingKey: value.building_key })
    ).toThrow()
})

it.each([
  [404, '{}', 'no-store'],
  [404, '{"detail":{"code":"saved_building_not_found"}}', null],
  [200, '{}', null],
])('rejects unqualified owner indication %s', async (status, body, cache) => {
  const o = options()
  o.fetch.mockResolvedValue(
    new Response(body, {
      status,
      headers: cache ? { 'Cache-Control': cache } : undefined,
    })
  )
  await expect(
    fetchSavedBuilding({
      ...o,
      buildingKey: 'known',
      personalSchemaVersion: 5,
    })
  ).rejects.toMatchObject({ kind: 'contract' })
})
