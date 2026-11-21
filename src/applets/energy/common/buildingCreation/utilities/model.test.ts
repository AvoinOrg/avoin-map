/** @jest-environment node */
import { UTILITY_FIELDS, utilityValue } from '../../savedBuildings/utilities'
import { validateValues } from '../fields'
import { parseUtilityInput, changeUtility } from './model'
const [amount, year, water] = UTILITY_FIELDS
it.each([
  '0',
  '0.5',
  '12345,75',
  '9007199254740992',
  '1000000000000000128',
  '1e3',
])('accepts unrounded nonnegative amount %s', (raw) => {
  expect(parseUtilityInput({ field: amount, raw })).toBe(
    Number(raw.replace(',', '.'))
  )
})
it.each([
  '-',
  '-1',
  '1e',
  '1.',
  'Infinity',
  '1e309',
  '1e-999',
  '9007199254740993',
  'false',
])('retains invalid amount %s as a buffer', (raw) => {
  expect(parseUtilityInput({ field: amount, raw })).toBeUndefined()
})
it.each(['0', '10000', '2026', '2027', '2e3', '2025.0', '-1', '+2025'])(
  'rejects new year %s with injected UTC clock',
  (raw) => {
    expect(parseUtilityInput({ field: year, raw, year: 2026 })).toBeUndefined()
  }
)
it('accepts independent/unknown years and separates read bounds from submission', () => {
  expect(parseUtilityInput({ field: year, raw: '1', year: 2026 })).toBe(1)
  expect(parseUtilityInput({ field: year, raw: '', year: 2026 })).toBeNull()
  expect(
    validateValues(
      { 'scenario_inputs.utilities': { water: { calendar_year: 9999 } } },
      2026
    )
  ).toEqual(['scenario_inputs.utilities'])
  expect(
    validateValues(
      { 'scenario_inputs.utilities': { water: { calendar_year: 2025 } } },
      2026
    )
  ).toEqual([])
})
it('expands only edited sparse paths and retains null ancestors as unknown siblings', () => {
  expect(
    changeUtility({ utilities: undefined, field: amount, value: 0 })
  ).toEqual({ electricity: { grid_import_kwh: 0 } })
  expect(changeUtility({ utilities: null, field: amount, value: 0 })).toEqual({
    electricity: { grid_import_kwh: 0, calendar_year: null },
    water: null,
  })
  expect(
    changeUtility({
      utilities: { electricity: {}, water: { calendar_year: 2024 } },
      field: water,
      value: 1.25,
    })
  ).toEqual({
    electricity: {},
    water: { calendar_year: 2024, supplied_volume_m3: 1.25 },
  })
  expect(utilityValue(null, year)).toBeNull()
  expect(utilityValue({}, year)).toBeUndefined()
})
