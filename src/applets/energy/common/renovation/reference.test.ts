/** @jest-environment node */
import { REFERENCE_ROWS, RENOVATION_REFERENCE } from './reference.generated'
import { lookupReference, resolveAgeGroup } from './reference'

it('contains exactly the complete source matrix and full precision quantities', () => {
  expect(RENOVATION_REFERENCE.version).toBe('ida-ice-renovation-2026-01-12-v1')
  expect(REFERENCE_ROWS).toHaveLength(369)
  expect(REFERENCE_ROWS.filter((r) => r.type === 'dh')).toHaveLength(234)
  expect(REFERENCE_ROWS.filter((r) => r.type === 'ab')).toHaveLength(135)
  expect(REFERENCE_ROWS.filter((r) => r.measure === 'default')).toHaveLength(
    108
  )
  expect(REFERENCE_ROWS.filter((r) => r.measure !== 'default')).toHaveLength(
    261
  )
  expect(
    new Set(
      REFERENCE_ROWS.map((r) => `${r.type}/${r.age}/${r.system}/${r.measure}`)
    ).size
  ).toBe(369)
  for (const row of REFERENCE_ROWS) {
    expect(lookupReference(row)).toBe(row)
    for (const value of [row.heat, row.elec, row.total]) {
      expect(Number.isFinite(value)).toBe(true)
      expect(value).toBeGreaterThanOrEqual(0)
    }
    expect(Math.abs(row.heat + row.elec - row.total)).toBeLessThan(1e-5)
  }
  for (const type of ['dh', 'ab'] as const)
    for (const system of [
      'oil',
      'wood',
      'elecb',
      'delec',
      'distr',
      'awhp',
      'gshp',
    ] as const)
      for (const measure of ['default', 'aahp', 'solar', 'windows'] as const) {
        const expected =
          !(type === 'ab' && ['wood', 'elecb'].includes(system)) &&
          !(
            measure === 'aahp' &&
            (type === 'ab' || ['awhp', 'gshp'].includes(system))
          )
        expect(
          REFERENCE_ROWS.filter(
            (r) =>
              r.type === type && r.system === system && r.measure === measure
          )
        ).toHaveLength(expected ? 9 : 0)
      }
})
it.each([
  [1, 1],
  [1975, 1],
  [1976, 2],
  [1977, 2],
  [1978, 3],
  [1984, 3],
  [1985, 4],
  [2002, 4],
  [2003, 5],
  [2007, 5],
  [2008, 6],
  [2009, 6],
  [2010, 7],
  [2011, 7],
  [2012, 8],
  [2017, 8],
  [2018, 9],
  [100000, 9],
])('maps year %s to exact age group %s', (year, group) =>
  expect(resolveAgeGroup(year)).toBe(`agegroup_${group}`)
)
it.each([0, -1, 1985.5, NaN, Infinity])('rejects invalid year %s', (year) =>
  expect(resolveAgeGroup(year)).toBeNull()
)
