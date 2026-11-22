/** @jest-environment node */
import { webcrypto } from 'node:crypto'
import { projectSystemsCopy, copyReplacesAnswers } from './copy'
import { SYSTEMS_PATH, HVAC_CAPABILITY } from '../../savedBuildings/hvac'
import { SavedBuildingV5Schema } from '../../savedBuildings/schema'
import examples from '../../savedBuildings/__fixtures__/personal-v5.json'
import type { DraftEntry } from '../controller'
Object.defineProperty(globalThis, 'crypto', {
  value: webcrypto,
  configurable: true,
})
const source = () =>
  SavedBuildingV5Schema.parse(structuredClone(examples.owner_read))
const destination = (values: DraftEntry['values'] = {}): DraftEntry => ({
  buildingKey: 'destination',
  canonical: null,
  baselineStatus: 'absent',
  baseline: null,
  values,
  edits: {},
  touched: {},
  acceptedSections: {},
  mutation: 'idle',
  error: null,
  reconciliation: null,
})
test('only the six personal paths enter intent; fresh UUIDs and primary preserve order, null and zero without mutating source', () => {
  const document = source(),
    before = structuredClone(document)
  Object.assign(document.overrides, {
    floor_area: 0,
    heating_method: null,
    ventilation_type_id: '0',
    ventilation_description: 'Manually recorded ventilation',
    address_fin: 'Never import',
    total_area: 999,
  })
  const snapshot = structuredClone(document)
  const first = projectSystemsCopy({ document, destination: destination() })
  expect(Object.keys(first)).toEqual([
    'overrides.floor_area',
    'overrides.heating_method',
    'overrides.ventilation_type_id',
    'overrides.ventilation_description',
    SYSTEMS_PATH,
  ])
  expect(first['overrides.floor_area']).toBe(0)
  expect(first['overrides.heating_method']).toBeNull()
  expect(first['overrides.ventilation_type_id']).toBe('0')
  const systems = first[SYSTEMS_PATH]!
  expect(systems.heated_quantities).toEqual(
    before.scenario_inputs.systems?.heated_quantities
  )
  expect(systems.equipment?.geothermal_installed).toBe(false)
  expect(systems.heating?.sources.map((s) => s.share_percent)).toEqual([
    65.5,
    0,
    null,
  ])
  expect(systems.heating?.primary_source_id).toBe(
    systems.heating?.sources[0].source_id
  )
  expect(systems.heating?.sources[0].source_id).not.toBe(
    before.scenario_inputs.systems?.heating?.sources[0].source_id
  )
  const second = projectSystemsCopy({
    document,
    destination: destination(first),
  })
  expect(second[SYSTEMS_PATH]?.heating?.sources[0].source_id).not.toBe(
    systems.heating?.sources[0].source_id
  )
  expect(document).toEqual(snapshot)
  expect(Object.isFrozen(systems.heating?.sources)).toBe(true)
})
test.each([
  [undefined, false],
  [null, true],
  [{ defaults_version: HVAC_CAPABILITY }, false],
  [
    { defaults_version: HVAC_CAPABILITY, heated_quantities: {}, equipment: {} },
    false,
  ],
  [{ defaults_version: HVAC_CAPABILITY, heating: { sources: [] } }, true],
  [
    {
      defaults_version: HVAC_CAPABILITY,
      equipment: { geothermal_installed: false },
    },
    true,
  ],
  [
    {
      defaults_version: HVAC_CAPABILITY,
      heated_quantities: { total_area_m2: 0, total_volume_m3: null },
    },
    true,
  ],
  [
    {
      defaults_version: HVAC_CAPABILITY,
      ventilation: { kind: 'selected', code: '0' },
    },
    true,
  ],
  [{ defaults_version: HVAC_CAPABILITY, cooling: null }, true],
])('sparse answer eligibility: %j', (systems, eligible) => {
  const raw = structuredClone(examples.owner_read)
  Object.assign(raw, {
    overrides: {},
    scenario_inputs: systems === undefined ? {} : { systems },
  })
  const document = SavedBuildingV5Schema.parse(raw)
  const set = projectSystemsCopy({ document, destination: destination() })
  expect(Object.hasOwn(set, SYSTEMS_PATH)).toBe(eligible)
  if (eligible) expect(set[SYSTEMS_PATH]).toEqual(systems)
})
test('pin-only systems do not erase destination systems when legacy scalars are copied', () => {
  const document = source()
  Object.assign(document, {
    overrides: { ventilation_description: null },
    scenario_inputs: { systems: { defaults_version: HVAC_CAPABILITY } },
  })
  expect(projectSystemsCopy({ document, destination: destination() })).toEqual({
    'overrides.ventilation_description': null,
  })
})
test('unsafe structures fail closed and no effective fallback supplies absent personal values', () => {
  const document = source()
  Object.assign(document, { overrides: {}, scenario_inputs: {} })
  expect(projectSystemsCopy({ document, destination: destination() })).toEqual(
    {}
  )
  Object.assign(document.scenario_inputs, {
    systems: { defaults_version: HVAC_CAPABILITY, coefficients: 1 },
  })
  expect(() =>
    projectSystemsCopy({ document, destination: destination() })
  ).toThrow()
})
test('overwrite detects explicit null and affected invalid raw input, preserving unaffected buffers', () => {
  const entry = destination({ 'overrides.floor_area': null })
  entry.buffers = {
    'scenario_inputs.systems:quantity:total_area_m2': {
      raw: '-',
      invalid: true,
    },
  }
  expect(
    copyReplacesAnswers({ entry, set: { 'overrides.floor_area': 0 } })
  ).toBe(true)
  expect(copyReplacesAnswers({ entry, set: { [SYSTEMS_PATH]: null } })).toBe(
    true
  )
  expect(
    copyReplacesAnswers({
      entry,
      set: { 'overrides.ventilation_type_id': '0' },
    })
  ).toBe(false)
})

test.each([undefined, null])(
  'primary pointer presence is retained: %s',
  (primary) => {
    const document = source()
    const heating = document.scenario_inputs.systems!.heating!
    if (primary === undefined) delete heating.primary_source_id
    else heating.primary_source_id = null
    const projected = projectSystemsCopy({
      document,
      destination: destination(),
    })[SYSTEMS_PATH]!
    expect(Object.hasOwn(projected.heating!, 'primary_source_id')).toBe(
      primary !== undefined
    )
    expect(projected.heating!.primary_source_id).toBe(primary)
  }
)

test('UUID allocation refuses source/current/baseline collisions', () => {
  const document = source(),
    entry = destination({ [SYSTEMS_PATH]: document.scenario_inputs.systems })
  const collision =
    document.scenario_inputs.systems!.heating!.sources[0].source_id
  const fresh = [
    '11111111-1111-4111-8111-111111111111',
    '22222222-2222-4222-8222-222222222222',
    '33333333-3333-4333-8333-333333333333',
  ]
  const ids = [collision, ...fresh]
  const set = projectSystemsCopy({
    document,
    destination: entry,
    uuid: () => ids.shift()!,
  })
  expect(set[SYSTEMS_PATH]?.heating?.sources.map((s) => s.source_id)).toEqual(
    fresh
  )
  expect(() =>
    projectSystemsCopy({ document, destination: entry, uuid: () => collision })
  ).toThrow('Unable to allocate')
})
