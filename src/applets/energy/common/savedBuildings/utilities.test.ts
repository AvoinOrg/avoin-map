/** @jest-environment node */
import { parseSavedBuilding, parseSavedBuildingPage } from './contract'
import { UtilitiesSchema } from './utilities'
import examples from './__fixtures__/personal-v5.json'
import { utilityDocument } from './__fixtures__/utilities'
import { renovationDocument } from './__fixtures__/renovations'

it('parses reviewed backend owner/list v5 with HVAC and renovations intact', () => {
  const result = parseSavedBuilding({
    value: examples.owner_read,
    buildingKey: examples.owner_read.building_key,
  })
  expect(result).toEqual(examples.owner_read)
  expect(parseSavedBuildingPage(examples.summary_page)).toEqual(
    examples.summary_page
  )
  for (const version of [1, 2, 3, 4, 6]) {
    for (const field of ['schema_version', 'document_schema_version']) {
      const value = { ...examples.owner_read, [field]: version }
      expect(() =>
        parseSavedBuilding({ value, buildingKey: value.building_key })
      ).toThrow()
      const page = {
        ...examples.summary_page,
        items: [{ ...examples.summary_page.items[0], [field]: version }],
      }
      expect(() => parseSavedBuildingPage(page)).toThrow()
    }
    expect(() =>
      parseSavedBuildingPage({
        ...examples.summary_page,
        schema_version: version,
      })
    ).toThrow()
  }
})
it.each([
  undefined,
  null,
  {},
  { electricity: null },
  { water: {} },
  { electricity: { grid_import_kwh: 0 } },
  { water: { calendar_year: 9999 } },
])('retains sparse state %j without normalizing reads', (utilities) => {
  const value = utilityDocument(utilities)
  expect(
    parseSavedBuilding({ value, buildingKey: value.building_key })
  ).toEqual(value)
})
it('retains a structurally valid stored renovation year outside the current write range', () => {
  const value = renovationDocument({
    top_floor_insulation: { completed: true, execution_year: 9999 },
  })
  expect(
    parseSavedBuilding({ value, buildingKey: value.building_key })
      .scenario_inputs.renovations
  ).toEqual({
    top_floor_insulation: { completed: true, execution_year: 9999 },
  })
})
it.each([
  { electricity: { grid_import_kwh: '0' } },
  { water: { supplied_volume_m3: false } },
  { electricity: { grid_import_kwh: -1 } },
  { electricity: { grid_import_kwh: Infinity } },
  { electricity: { calendar_year: 0 } },
  { water: { calendar_year: 1.1 } },
  { meter: 'x' },
])('rejects closed or invalid utility payload %j', (value) =>
  expect(UtilitiesSchema.safeParse(value).success).toBe(false)
)
it.each([
  'projection',
  'source',
  'dependencies',
  'availability',
  'override',
  'new-version',
  'renovations',
])('fails closed on incoherent %s', (kind) => {
  const value = utilityDocument(null)
  const path = 'scenario_inputs.utilities.water.calendar_year'
  if (kind === 'projection') value.effective.scenario_inputs.utilities = {}
  if (kind === 'source') value.field_provenance[path].source = 'certificate'
  if (kind === 'dependencies') value.field_provenance[path].dependencies = []
  if (kind === 'availability')
    value.source_availability[path].status = 'available'
  if (kind === 'override') value.field_provenance[path].is_override = false
  if (kind === 'new-version') value.schema_version = 6
  if (kind === 'renovations') value.scenario_inputs.renovations.meter = 1
  expect(() =>
    parseSavedBuilding({ value, buildingKey: value.building_key })
  ).toThrow()
})
