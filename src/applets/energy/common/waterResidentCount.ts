export const parseResidentCount = (rawValue: string) => {
  if (rawValue.trim() === '') {
    return null
  }

  const value = Number(rawValue)
  return Number.isFinite(value) && Number.isInteger(value) ? value : null
}

export const normalizeResidentCountOnCommit = ({
  rawValue,
  defaultValue,
  minValue,
  maxValue,
}: {
  rawValue: string
  defaultValue: number | null
  minValue: number
  maxValue: number
}) => {
  const value = parseResidentCount(rawValue)
  if (value == null) {
    return defaultValue
  }

  return Math.min(maxValue, Math.max(minValue, value))
}

export const getValidManualResidentCount = ({
  rawValue,
  minValue,
  maxValue,
}: {
  rawValue: string
  minValue: number
  maxValue: number
}) => {
  const value = parseResidentCount(rawValue)
  if (value == null || value < minValue || value > maxValue) {
    return null
  }

  return value
}
