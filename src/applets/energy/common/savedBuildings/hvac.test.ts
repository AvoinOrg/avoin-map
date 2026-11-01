/** @jest-environment node */
import examples from './__fixtures__/personal-v3.json'
import { parseSavedBuilding, parseSavedBuildingPage } from './contract'
import { HvacCatalogSchema } from './hvacCatalog'
import { SystemsSchema } from './hvac'
import { SavedBuildingV3Schema } from './schema'

const clone = () => structuredClone(examples.owner_read)
test('reviewed v3 owner/list/catalog artifacts use the closed contract', () => {
  expect(SavedBuildingV3Schema.safeParse(examples.owner_read).success).toBe(
    true
  )
  expect(
    parseSavedBuilding({
      value: examples.owner_read,
      buildingKey: examples.owner_read.building_key,
    }).schema_version
  ).toBe(3)
  expect(parseSavedBuildingPage(examples.owner_page).schema_version).toBe(3)
  expect(
    HvacCatalogSchema.parse(examples.catalog).personal_schema_version
  ).toBe(3)
})
test.each(
  Object.entries(examples).filter(
    ([name]) =>
      !['owner_read', 'shared_read', 'owner_page', 'catalog'].includes(name)
  )
)('reviewed write example %s retains sparse S', (_name, sample) => {
  const body = sample as {
    scenario_inputs?: { systems?: unknown }
    set?: { scenario_inputs?: { systems?: unknown } }
  }
  const input = (body.scenario_inputs ?? body.set?.scenario_inputs)?.systems
  if (input != null) expect(SystemsSchema.safeParse(input).success).toBe(true)
})
test('rejects unknown versions, fields, identity/provenance corruption and coefficient injection', () => {
  const bad = clone()
  bad.systems_source_provenance[0].source_id =
    bad.systems_source_provenance[1].source_id
  expect(() =>
    parseSavedBuilding({ value: bad, buildingKey: bad.building_key })
  ).toThrow()
  const wrong = clone()
  wrong.effective.scenario_inputs.systems.heating.sources[0].share_percent = 0
  expect(() =>
    parseSavedBuilding({ value: wrong, buildingKey: wrong.building_key })
  ).toThrow()
  const missing = clone()
  delete (missing.field_provenance as Record<string, unknown>)[
    'scenario_inputs.systems.equipment'
  ]
  expect(() =>
    parseSavedBuilding({ value: missing, buildingKey: missing.building_key })
  ).toThrow()
  for (const value of [
    { ...examples.owner_read, schema_version: 4 },
    { ...examples.owner_read, coefficient: 10 },
  ])
    expect(() =>
      parseSavedBuilding({
        value,
        buildingKey: examples.owner_read.building_key,
      })
    ).toThrow()
  expect(
    HvacCatalogSchema.safeParse({
      ...examples.catalog,
      catalog_version: 'sha256:unknown',
    }).success
  ).toBe(false)
})

test('historical/unavailable choice provenance retains known source shares', () => {
  for (const status of ['unsupported', 'source_unavailable'] as const) {
    const value = clone()
    value.field_provenance['scenario_inputs.systems.heating.sources'].status =
      status
    value.source_availability[
      'scenario_inputs.systems.heating.sources'
    ].status = status
    value.systems_source_provenance[0].source_code.status = status
    expect(
      parseSavedBuilding({ value, buildingKey: value.building_key })
        .scenario_inputs
    ).toEqual(value.scenario_inputs)
  }
})

test('all 16 reviewed fixtures are accounted for; shared read carries the same personal systems', () => {
  expect(Object.keys(examples)).toHaveLength(16)
  expect(examples.shared_read.scenario_inputs.systems).toEqual(
    examples.owner_read.scenario_inputs.systems
  )
  expect(
    SystemsSchema.safeParse(examples.shared_read.scenario_inputs.systems)
      .success
  ).toBe(true)
})

test('historical foreign namespaces never acquire labels from a matching catalog suffix', async () => {
  const { isKnownHvacChoice } = await import('./hvac')
  expect(isKnownHvacChoice('heating', 'ryhti:heating_energy_source:09')).toBe(
    true
  )
  expect(isKnownHvacChoice('heating', 'vendor:09')).toBe(false)
  expect(isKnownHvacChoice('cooling', 'vendor:heat_pump')).toBe(false)
  expect(isKnownHvacChoice('ventilation', 'vendor:0')).toBe(false)
})
