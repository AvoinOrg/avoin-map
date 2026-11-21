/** @jest-environment node */
import { createSavedBuildingPresentation } from './presentation'
import examples from './__fixtures__/personal-v2.json'
import { parseSavedBuilding, parseSavedBuildingPage } from './contract'
import { sourceBackedSavedBuilding } from './__fixtures__/documents'
const fixture = () => JSON.parse(JSON.stringify(examples.owner_detail_v2))
test('reviewed v2 detail/page and v1 remain distinct closed representations', () => {
  expect(
    parseSavedBuilding({
      value: fixture(),
      buildingKey: fixture().building_key,
    })
  ).toMatchObject({ schema_version: 2, document_schema_version: 2 })
  // Published example has available + null current_summary: fail closed, then
  // exercise the documented valid summary shape with a deterministic test value.
  expect(() => parseSavedBuildingPage(examples.owner_page_v2)).toThrow()
  const page = JSON.parse(JSON.stringify(examples.owner_page_v2))
  page.items[0].current_summary = {
    schema_version: 1,
    building_key: page.items[0].building_key,
    source_availability: {},
  }
  expect(parseSavedBuildingPage(page).schema_version).toBe(2)
  expect(sourceBackedSavedBuilding().schema_version).toBe(1)
  const value = fixture()
  value.document_schema_version = 1
  expect(
    parseSavedBuilding({ value, buildingKey: value.building_key })
      .schema_version
  ).toBe(2)
  for (const field of ['schema_version', 'document_schema_version']) {
    const wrong = fixture()
    wrong[field] = 3
    expect(() =>
      parseSavedBuilding({ value: wrong, buildingKey: wrong.building_key })
    ).toThrow()
  }
})
test('v2 rejects atomic members, provenance/effective mismatch and future input-status policy', () => {
  const value = fixture()
  value.scenario_inputs.personal_energy_class.extra = true
  expect(() =>
    parseSavedBuilding({ value, buildingKey: value.building_key })
  ).toThrow()
  const wrong = fixture()
  wrong.effective.scenario_inputs.personal_energy_class.grade = 'G'
  expect(() =>
    parseSavedBuilding({ value: wrong, buildingKey: wrong.building_key })
  ).toThrow()
  const policy = fixture()
  policy.input_status.property.policy_version = 'future'
  expect(() =>
    parseSavedBuilding({ value: policy, buildingKey: policy.building_key })
  ).toThrow()
})
test('typed saved presentation formats atomic class/year and zero cents without object coercion', () => {
  const value = fixture()
  const view = createSavedBuildingPresentation(
    parseSavedBuilding({ value, buildingKey: value.building_key })
  )
  expect(
    view.personal.some((row: { value: unknown }) =>
      String(row.value).includes('[object Object]')
    )
  ).toBe(false)
  expect(
    view.personal.find(
      (row: { field: string }) => row.field === 'personal_energy_class'
    ).value
  ).toContain('2018')
})
test('v2 reads select the representation explicitly, retain no-store and refuse a lossy v1 response', async () => {
  const { fetchSavedBuilding } = await import('./client')
  const value = fixture()
  const fetch = jest.fn(
    async () =>
      new Response(JSON.stringify(value), {
        headers: {
          'Cache-Control': 'no-store',
          etag: `"ub1:${value.saved_id}:${value.revision}"`,
        },
      })
  )
  const options = {
    origin: 'http://energy.test',
    buildingKey: value.building_key,
    personalSchemaVersion: 2 as const,
    signal: new AbortController().signal,
    getAccessToken: async () => ({
      ok: true as const,
      accessToken: 'synthetic',
      expiresAt: null,
    }),
    assertCurrent: () => {},
    fetch,
  }
  await fetchSavedBuilding(options)
  expect(fetch.mock.calls[0][0]).toBe(
    'http://energy.test/energy-data/user/buildings/' +
      encodeURIComponent(value.building_key) +
      '?personal_schema_version=2'
  )
  expect(fetch.mock.calls[0][1]).toMatchObject({
    cache: 'no-store',
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
  })
  fetch.mockResolvedValueOnce(
    new Response(JSON.stringify(sourceBackedSavedBuilding()), {
      headers: { 'Cache-Control': 'no-store', etag: '"v1"' },
    })
  )
  await expect(fetchSavedBuilding(options)).rejects.toMatchObject({
    kind: 'contract',
  })
})
test('v2 private labels count Unicode code points, and owner reads reject mismatched strong ETags', async () => {
  const value = fixture()
  value.display_name = '🏠'.repeat(120)
  expect(
    parseSavedBuilding({ value, buildingKey: value.building_key }).display_name
  ).toBe(value.display_name)
  value.display_name += '🏠'
  expect(() =>
    parseSavedBuilding({ value, buildingKey: value.building_key })
  ).toThrow()
  const { fetchSavedBuilding } = await import('./client')
  const valid = fixture()
  await expect(
    fetchSavedBuilding({
      origin: 'http://energy.test',
      buildingKey: valid.building_key,
      personalSchemaVersion: 2,
      signal: new AbortController().signal,
      assertCurrent: () => {},
      getAccessToken: async () => ({
        ok: true as const,
        accessToken: 'synthetic',
        expiresAt: null,
      }),
      fetch: jest.fn(
        async () =>
          new Response(JSON.stringify(valid), {
            headers: {
              'Cache-Control': 'no-store',
              etag: `"ub1:${valid.saved_id}:${valid.revision + 1}"`,
            },
          })
      ),
    })
  ).rejects.toMatchObject({ kind: 'contract' })
})
