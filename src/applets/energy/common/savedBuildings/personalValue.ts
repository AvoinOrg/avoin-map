// Presence-aware structural values: object allocation/key order is immaterial;
// collection order, omission and null are material. Never share mutable descendants.
export const equalPersonalValue = (a: unknown, b: unknown): boolean => {
  if (a === b) return true
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false
  if (Array.isArray(a) || Array.isArray(b))
    return (
      Array.isArray(a) &&
      Array.isArray(b) &&
      a.length === b.length &&
      a.every((value, index) => equalPersonalValue(value, b[index]))
    )
  const left = a as Record<string, unknown>,
    right = b as Record<string, unknown>
  return (
    Object.keys(left).length === Object.keys(right).length &&
    Object.keys(left).every(
      (key) =>
        Object.hasOwn(right, key) && equalPersonalValue(left[key], right[key])
    )
  )
}
export const immutableValue = <T>(value: T): T => {
  if (!value || typeof value !== 'object') return value
  const copy = Array.isArray(value)
    ? value.map((child) => immutableValue(child))
    : Object.fromEntries(
        Object.entries(value).map(([key, child]) => [
          key,
          immutableValue(child),
        ])
      )
  return Object.freeze(copy) as T
}

// JavaScript's shortest number spelling may hide the exact integer represented
// by a binary64 value. Use the exact integer for display and JSON transport so
// an accepted value cannot change when it crosses the provider boundary.
export const formatPersonalNumber = (value: number) =>
  Number.isInteger(value) ? BigInt(value).toString() : String(value)
