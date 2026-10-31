/** @jest-environment node */
import {
  parseEuroCents,
  formatEuroCents,
  parsePropertyInput,
  PROPERTY_PATHS,
  propertyCompletion,
} from './model'
import { sameValue, snapshotValues, validateValues } from '../fields'
import { PurposeCatalogSchema } from './catalog'
import { sourceBackedSavedBuilding } from '../../savedBuildings/__fixtures__/documents'
import type { DraftEntry } from '../controller'
import { catalogFixture } from './catalog.fixture'
const entry = (): DraftEntry => ({
  buildingKey: 'test',
  canonical: sourceBackedSavedBuilding().base,
  baselineStatus: 'absent',
  baseline: null,
  values: { display_name: null },
  touched: {},
  acceptedSections: {},
  edits: {},
  mutation: 'idle',
  error: null,
  reconciliation: null,
})
test('eleven paths with no certificate/member ownership', () => {
  expect(PROPERTY_PATHS).toHaveLength(11)
  expect(new Set(PROPERTY_PATHS).size).toBe(11)
  expect(
    PROPERTY_PATHS.some(
      (p) => p.includes('certificate') || p.endsWith('.grade')
    )
  ).toBe(false)
})
test.each([
  ['', null],
  [' ', null],
  ['0', 0],
  ['0.01', 1],
  ['1234.56', 123456],
  ['1234,56', 123456],
  ['999999999.99', 99999999999],
  ['001.20', 120],
  ['1.234', undefined],
  ['1,234.56', undefined],
  ['1e2', undefined],
  ['-1', undefined],
  ['NaN', undefined],
  ['1 000', undefined],
  ['1000000000', undefined],
])('exact EUR parser %s', (raw, expected) =>
  expect(parseEuroCents(String(raw))).toBe(expected)
)
test.each([0, 1, 123456, 99999999999])('exact cents round trip %s', (cents) => {
  expect(parseEuroCents(formatEuroCents(cents, 'fi'))).toBe(cents)
  expect(parseEuroCents(formatEuroCents(cents, 'en'))).toBe(cents)
})
test('strict integer and UTC input bounds, independent class/year and null', () => {
  for (const raw of ['0', '1.5', '1e2', '-1', 'Infinity', '10001'])
    expect(
      parsePropertyInput({ path: 'scenario_inputs.resident_count', raw })
    ).toBeUndefined()
  expect(
    parsePropertyInput({ path: 'scenario_inputs.resident_count', raw: ' ' })
  ).toBeNull()
  expect(
    parsePropertyInput({
      path: 'scenario_inputs.apartment_studio_count',
      raw: '0',
    })
  ).toBe(0)
  expect(
    parsePropertyInput({
      path: 'overrides.construction_year',
      raw: '2031',
      year: 2026,
    })
  ).toBe(2031)
  expect(
    parsePropertyInput({
      path: 'overrides.construction_year',
      raw: '2032',
      year: 2026,
    })
  ).toBeUndefined()
  expect(
    parsePropertyInput({
      path: 'scenario_inputs.personal_energy_class_date',
      raw: '2026',
      year: 2026,
    })
  ).toEqual({ precision: 'year', year: 2026 })
  expect(
    parsePropertyInput({
      path: 'scenario_inputs.personal_energy_class_date',
      raw: '2027',
      year: 2026,
    })
  ).toBeUndefined()
  expect(
    parsePropertyInput({
      path: 'scenario_inputs.personal_energy_class',
      raw: 'C|',
    })
  ).toBeUndefined()
  expect(
    parsePropertyInput({
      path: 'scenario_inputs.personal_energy_class',
      raw: '|',
    })
  ).toBeNull()
  expect(
    parsePropertyInput({
      path: 'scenario_inputs.personal_energy_class',
      raw: 'C|2013',
    })
  ).toEqual({ grade: 'C', scale: 2013 })
  expect(
    validateValues({
      'scenario_inputs.personal_energy_class': {
        grade: 'C',
        scale: 2013,
        extra: 1,
      },
    } as never)
  ).toHaveLength(1)
})
test('atomic equality preserves presence and immutable snapshots', () => {
  const path = 'scenario_inputs.personal_energy_class'
  const a = { [path]: { grade: 'C', scale: 2013 } } as const
  expect(
    sameValue({ a, b: { [path]: { grade: 'C', scale: 2013 } }, path })
  ).toBe(true)
  expect(
    sameValue({ a, b: { [path]: { grade: 'C', scale: 2018 } }, path })
  ).toBe(false)
  expect(sameValue({ a: {}, b: { [path]: null }, path })).toBe(false)
  const snapshot = snapshotValues(a)
  expect(snapshot[path]).not.toBe(a[path])
  expect(Object.isFrozen(snapshot[path])).toBe(true)
})
test('catalog pin and adoption are mandatory; DRAFT remains selectable and missing labels remain data', () => {
  const catalog = catalogFixture()
  expect(catalog.choices.map((c) => c.code)).toEqual([
    '01',
    '02',
    '03',
    '04',
    '05',
    '06',
    '07',
  ])
  expect(
    PurposeCatalogSchema.safeParse({ ...catalog, product_support: 'pending' })
      .success
  ).toBe(false)
  expect(
    PurposeCatalogSchema.safeParse({
      ...catalog,
      catalog_version: 'sha256:' + '0'.repeat(64),
    }).success
  ).toBe(false)
  expect(
    PurposeCatalogSchema.safeParse({ ...catalog, choices: [] }).success
  ).toBe(false)
  expect(
    PurposeCatalogSchema.safeParse({
      ...catalog,
      choices: catalog.choices.map((c) => ({ ...c, label_en: null })),
    }).success
  ).toBe(true)
})
test('completion counts only four dependencies: optional answers, zero area, null, catalog/source outage', () => {
  const draft = entry(),
    catalog = catalogFixture()
  draft.canonical!.details = {
    main_purpose: '01',
    construction_year: 2000,
    floor_area: 0,
    heating_method: '01',
  }
  draft.canonical!.field_provenance = Object.fromEntries(
    ['main_purpose', 'construction_year', 'floor_area', 'heating_method'].map(
      (leaf) => ['details.' + leaf, { origin: 'ryhti', status: 'available' }]
    )
  )
  expect(propertyCompletion(draft, catalog).completeness).toBe('complete')
  draft.values['overrides.main_purpose'] = null
  expect(propertyCompletion(draft, null)).toMatchObject({
    completeness: 'incomplete',
    missing_paths: ['details.main_purpose'],
  })
  delete draft.values['overrides.main_purpose']
  expect(propertyCompletion(draft, null).unavailable_paths).toEqual([
    'details.main_purpose',
  ])
  draft.canonical = null
  expect(propertyCompletion(draft, catalog).unavailable_paths).toHaveLength(4)
})
