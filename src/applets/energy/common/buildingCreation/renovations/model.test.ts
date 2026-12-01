/** @jest-environment node */
import { encodeWriteBody, validateValues } from '../fields'
import {
  RENOVATIONS_PATH as R,
  RENOVATION_CATEGORIES,
  changeRenovationCompleted,
  changeRenovationDetail,
  hasExplicitRenovationAnswer,
  invalidRenovationControls,
  parseRenovationInput,
  renovationCompleted,
  renovationControl,
  renovationDetail,
} from './model'

test('the eight categories preserve missing, unknown, false and true answers', () => {
  expect(RENOVATION_CATEGORIES).toEqual([
    'facade',
    'windows',
    'plumbing',
    'roof',
    'top_floor_insulation',
    'drainage',
    'energy_smart_solutions',
    'energy_storage',
  ])
  let renovations = changeRenovationCompleted({
    renovations: undefined,
    category: 'facade',
    value: false,
  })
  renovations = changeRenovationCompleted({
    renovations,
    category: 'windows',
    value: null,
  })
  renovations = changeRenovationCompleted({
    renovations,
    category: 'plumbing',
    value: true,
  })
  expect(renovationCompleted(renovations, 'roof')).toBeUndefined()
  expect(renovationCompleted(renovations, 'facade')).toBe(false)
  expect(renovationCompleted(renovations, 'windows')).toBeNull()
  expect(renovationCompleted(renovations, 'plumbing')).toBe(true)
  expect(hasExplicitRenovationAnswer({})).toBe(false)
  expect(hasExplicitRenovationAnswer(renovations)).toBe(true)
  expect(hasExplicitRenovationAnswer(null)).toBe(true)
})

test('editing through null preserves unknown siblings and disabling insulation clears its details', () => {
  const expanded = changeRenovationCompleted({
    renovations: null,
    category: 'top_floor_insulation',
    value: true,
  })
  expect(expanded.facade).toBeNull()
  const detailed = changeRenovationDetail({
    renovations: changeRenovationDetail({
      renovations: expanded,
      detail: 'added_insulation_thickness_mm',
      value: 0.5,
    }),
    detail: 'execution_year',
    value: 2026,
  })
  expect(renovationDetail(detailed, 'added_insulation_thickness_mm')).toBe(0.5)
  expect(renovationDetail(detailed, 'execution_year')).toBe(2026)
  expect(
    changeRenovationCompleted({
      renovations: detailed,
      category: 'top_floor_insulation',
      value: false,
    }).top_floor_insulation
  ).toEqual({ completed: false })
})

test('detail parsing accepts zero, fractions and current UTC year but rejects invalid or future values', () => {
  expect(
    parseRenovationInput({
      detail: 'added_insulation_thickness_mm',
      raw: '0',
    })
  ).toBe(0)
  expect(
    parseRenovationInput({
      detail: 'added_insulation_thickness_mm',
      raw: '230,5',
    })
  ).toBe(230.5)
  expect(
    parseRenovationInput({ detail: 'execution_year', raw: '2026', year: 2026 })
  ).toBe(2026)
  expect(
    parseRenovationInput({ detail: 'execution_year', raw: '2027', year: 2026 })
  ).toBeUndefined()
  expect(
    parseRenovationInput({
      detail: 'added_insulation_thickness_mm',
      raw: '-1',
    })
  ).toBeUndefined()
  expect(
    parseRenovationInput({
      detail: 'added_insulation_thickness_mm',
      raw: '',
    })
  ).toBeNull()
})

test('submission validation maps only edited invalid detail controls and preserves exact decimals', () => {
  const value = {
    top_floor_insulation: {
      completed: true,
      added_insulation_thickness_mm: 0,
      execution_year: 2027,
    },
  }
  expect(invalidRenovationControls(value, 2026)).toEqual([
    renovationControl('execution_year'),
  ])
  expect(validateValues({ [R]: value }, 2026)).toEqual([R])
  const body = encodeWriteBody({
    method: 'PATCH',
    etag: '"test"',
    body: {
      schema_version: 5,
      set: { scenario_inputs: { renovations: value } },
      unset: [],
    },
  })
  expect(body).toContain('"added_insulation_thickness_mm":0')
  expect(JSON.parse(body)).toEqual({
    schema_version: 5,
    set: { scenario_inputs: { renovations: value } },
    unset: [],
  })
})
