/** @jest-environment node */
import {
  buildingUrl,
  fetchCanonicalBuilding,
  validateMutationResult,
} from './client'
import { sourceBackedSavedBuilding } from '../savedBuildings/__fixtures__/documents'
afterEach(() => jest.restoreAllMocks())
test.each([404, 409, 503])(
  'canonical %s is explicit and cannot confirm',
  async (status) => {
    global.fetch = jest.fn(async () => new Response('{}', { status }))
    await expect(
      fetchCanonicalBuilding({
        origin: 'http://local.test',
        buildingKey: '0001',
        signal: new AbortController().signal,
      })
    ).rejects.toMatchObject({
      status,
      kind: ({ 404: 'missing', 409: 'ambiguous', 503: 'unavailable' } as const)[
        status
      ],
    })
  }
)
test('canonical key equality and closed source schema are mandatory', async () => {
  const document = sourceBackedSavedBuilding()
  global.fetch = jest.fn(
    async () => new Response(JSON.stringify(document.base))
  )
  await expect(
    fetchCanonicalBuilding({
      origin: 'http://local.test',
      buildingKey: 'different',
      signal: new AbortController().signal,
    })
  ).rejects.toMatchObject({ kind: 'contract' })
  const canonical = document.base!
  Object.assign(canonical, { owner: 'forbidden' })
  await expect(
    fetchCanonicalBuilding({
      origin: 'http://local.test',
      buildingKey: canonical.building_key,
      signal: new AbortController().signal,
    })
  ).rejects.toMatchObject({ kind: 'contract' })
})
test('strong ETag must exactly agree with saved UUID and revision', () => {
  const document = sourceBackedSavedBuilding()
  for (const etag of [
    null,
    'W/"weak"',
    '"other"',
    `"ub1:${document.saved_id}:${document.revision + 1}"`,
  ])
    expect(() =>
      validateMutationResult({
        value: document,
        etag,
        buildingKey: document.building_key,
      })
    ).toThrow()
})
test('whole-key encoding preserves slash, reserved characters, Unicode, leading zeroes and dot keys', () => {
  for (const key of ['a/b', 'a/share', '%', '?', '#', 'åäö', '0001'])
    expect(buildingUrl({ origin: 'http://local.test', buildingKey: key })).toBe(
      'http://local.test/energy-data/user/buildings/' +
        encodeURIComponent(key) +
        '?personal_schema_version=2'
    )
  for (const key of ['.', '..'])
    expect(
      buildingUrl({
        origin: 'http://local.test',
        buildingKey: key,
        canonical: true,
      })
    ).toBe(
      '/api/energy/saved-building?' +
        new URLSearchParams({ building_key: key, kind: 'canonical' })
    )
})
