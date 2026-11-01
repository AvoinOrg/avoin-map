/** @jest-environment node */
import {
  parsePersonalNumber,
  replaceSource,
  selectSources,
  updateSource,
} from './model'
import {
  HVAC_CAPABILITY,
  SystemsSchema,
  SYSTEMS_PATH,
} from '../../savedBuildings/hvac'
import { snapshotValues, equalPersonalValue, validateValues } from '../fields'
import { shareControl, submittedControl } from './controls'

const first = {
  source_id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  source_code: 'ryhti:heating_energy_source:01',
  share_percent: 0,
}
const second = {
  source_id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
  source_code: 'ryhti:heating_energy_source:04',
  share_percent: null,
}
const systems = {
  defaults_version: HVAC_CAPABILITY,
  heating: { sources: [first, second], primary_source_id: first.source_id },
}

test.each([
  '0',
  '-1',
  '100.001',
  '1,25',
  '.5',
  '-.5',
  '9007199254740992',
  '9007199254740994',
  '1e20',
  '1.0000000000000001',
])('finite personal number %s', (raw) =>
  expect(parsePersonalNumber(raw).kind).toBe('value')
)
test.each([
  '-',
  '+',
  '.',
  ',',
  '1e',
  '1,2.3',
  'NaN',
  'Infinity',
  '1e309',
  '1e100',
  '9007199254740993',
  '9007199254740993.0',
  '90071992547409930e-1',
  'true',
  '0x10',
])('rejects invalid/partial/inexact integer %s', (raw) =>
  expect(parsePersonalNumber(raw).kind).toBe('invalid')
)
test('blank is omission, not zero or unknown', () =>
  expect(parsePersonalNumber(' ')).toEqual({ kind: 'empty' }))
test('personal finite numeric semantics add no physical or cross-field bounds', () => {
  for (const n of [-100, 0, 1.234567, 101, 1e100])
    expect(
      validateValues({
        [SYSTEMS_PATH]: {
          ...systems,
          heating: { sources: [{ ...first, share_percent: n }] },
          heated_quantities: {
            total_area_m2: -1,
            residential_area_m2: 999,
            total_volume_m3: 0,
            residential_volume_m3: n,
          },
        },
      })
    ).toEqual([])
  for (const n of [false, '1', Infinity, NaN])
    expect(
      SystemsSchema.safeParse({
        ...systems,
        heated_quantities: { total_area_m2: n },
      }).success
    ).toBe(false)
})
test('source identity and shares survive reorder/primary change, replacements get fresh IDs and readd drops answers', () => {
  const reordered = selectSources({
    systems,
    codes: [second.source_code, first.source_code],
  })
  expect(reordered.heating?.sources).toEqual([second, first])
  expect(reordered.heating?.primary_source_id).toBe(first.source_id)
  const replaced = replaceSource({
    systems,
    id: first.source_id,
    code: 'ryhti:heating_energy_source:09',
    uuid: () => 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
  })
  expect(replaced.heating?.primary_source_id).toBe(
    'cccccccc-cccc-4ccc-8ccc-cccccccccccc'
  )
  expect(replaced.heating?.sources[0]).not.toHaveProperty('share_percent')
  const removed = selectSources({ systems, codes: [second.source_code] })
  expect(removed.heating?.primary_source_id).toBeNull()
  const readded = selectSources({
    systems: removed,
    codes: [second.source_code, first.source_code],
    uuid: () => 'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
  })
  expect(readded.heating?.sources[1]).not.toHaveProperty('share_percent')
  expect(
    updateSource({ systems, source: { ...first, share_percent: -10 } }).heating
      ?.sources[1]
  ).toEqual(second)
})
test('snapshots are deep, structural equality preserves sparse distinctions and collection ordering', () => {
  const original = structuredClone(systems),
    saved = snapshotValues({ [SYSTEMS_PATH]: original })
  original.heating.sources[0].share_percent = 99
  expect(saved[SYSTEMS_PATH]?.heating?.sources[0].share_percent).toBe(0)
  expect(Object.isFrozen(saved[SYSTEMS_PATH]?.heating?.sources)).toBe(true)
  expect(
    equalPersonalValue(systems, {
      heating: systems.heating,
      defaults_version: HVAC_CAPABILITY,
    })
  ).toBe(true)
  expect(
    equalPersonalValue(systems, {
      ...systems,
      heating: { ...systems.heating, sources: [second, first] },
    })
  ).toBe(false)
  for (const value of [
    null,
    {},
    { equipment: { geothermal_installed: false } },
    { equipment: { geothermal_installed: null } },
  ])
    expect(equalPersonalValue({}, value)).toBe(equalPersonalValue(value, {}))
  expect(equalPersonalValue({ a: undefined }, {})).toBe(false)
})
test('error indices resolve from the submitted UUID snapshot', () => {
  expect(
    submittedControl({
      systems,
      location: [
        'body',
        'set',
        'scenario_inputs',
        'systems',
        'heating',
        'sources',
        1,
        'share_percent',
      ],
    })
  ).toBe(shareControl(second.source_id))
})
test('closed variants reject duplicates, dangling primary, coefficient slots and none with codes', () => {
  for (const bad of [
    { ...systems, coefficients: {} },
    { ...systems, heating: { sources: [first, first] } },
    {
      ...systems,
      heating: { sources: [first], primary_source_id: second.source_id },
    },
    { ...systems, cooling: { kind: 'none', codes: [] } },
    { ...systems, ventilation: { kind: 'multiple', codes: ['0', '0'] } },
  ])
    expect(SystemsSchema.safeParse(bad).success).toBe(false)
  expect(
    SystemsSchema.safeParse({
      defaults_version: HVAC_CAPABILITY,
      ventilation: { kind: 'selected', code: '0' },
      equipment: { geothermal_installed: false },
    }).success
  ).toBe(true)
})

test('editing a null ancestor preserves its explicit unknown siblings', async () => {
  const { editableSystems, editableQuantities, editableEquipment } =
    await import('./model')
  const parent = editableSystems(null)
  expect(parent).toMatchObject({
    heating: null,
    heated_quantities: null,
    cooling: null,
    ventilation: null,
    equipment: null,
  })
  expect({
    ...editableQuantities(parent.heated_quantities),
    total_area_m2: 0,
  }).toEqual({
    total_area_m2: 0,
    total_volume_m3: null,
    residential_area_m2: null,
    residential_volume_m3: null,
  })
  expect({
    ...editableEquipment(parent.equipment),
    geothermal_installed: false,
  }).toEqual({
    geothermal_installed: false,
    solar_panels_installed: null,
    energy_storage_ready: null,
  })
  expect(editableSystems(undefined)).toEqual({
    defaults_version: HVAC_CAPABILITY,
  })
  expect(editableQuantities(undefined)).toEqual({})
  expect(editableEquipment(undefined)).toEqual({})
  expect(
    selectSources({
      systems: parent,
      codes: [first.source_code],
      uuid: () => first.source_id,
    }).heating?.primary_source_id
  ).toBeNull()
})
