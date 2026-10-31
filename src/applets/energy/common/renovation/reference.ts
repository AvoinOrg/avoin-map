import { REFERENCE_ROWS } from './reference.generated'
import type { AgeGroup, ReferenceTuple } from './types'

export { RENOVATION_REFERENCE } from './reference.generated'
export const resolveAgeGroup = (year: number): AgeGroup | null => {
  if (!Number.isInteger(year) || !Number.isFinite(year) || year <= 0)
    return null
  const index = [1975, 1977, 1984, 2002, 2007, 2009, 2011, 2017].findIndex(
    (end) => year <= end
  )
  return `agegroup_${index === -1 ? 9 : index + 1}` as AgeGroup
}
const tupleKey = (tuple: ReferenceTuple) =>
  `${tuple.type}/${tuple.age}/${tuple.system}/${tuple.measure}`
const rowsByTuple = new Map(REFERENCE_ROWS.map((row) => [tupleKey(row), row]))
export const lookupReference = (tuple: ReferenceTuple) =>
  rowsByTuple.get(tupleKey(tuple)) ?? null
