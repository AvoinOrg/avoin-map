import {
  UTILITIES_PATH,
  UTILITY_FIELDS,
  utilityControl,
  utilityValue,
  changeUtility,
  type Utilities,
  type UtilityField,
} from 'applets/energy/common/savedBuildings/utilities'
import { parsePersonalNumber } from '../systems/model'

export { utilityValue, changeUtility }
export const submittedUtilityControl = (path: string) =>
  UTILITY_FIELDS.map(utilityControl).find((control) => control === path)
export const parseUtilityInput = ({
  field,
  raw,
  year = new Date().getUTCFullYear(),
}: {
  field: UtilityField
  raw: string
  year?: number
}): number | null | undefined => {
  if (!raw.trim()) return null
  if (field.leaf === 'calendar_year') {
    if (!/^[0-9]+$/.test(raw.trim())) return undefined
    const value = Number(raw)
    return Number.isInteger(value) &&
      value >= 1 &&
      value <= 9999 &&
      value < year
      ? value
      : undefined
  }
  if (/[.,]$/.test(raw.trim()) || raw.trim().length > 1024) return undefined
  const result = parsePersonalNumber(raw)
  return result.kind === 'value' && result.value >= 0 ? result.value : undefined
}
export const invalidUtilityControls = (
  utilities: Utilities | null | undefined,
  year = new Date().getUTCFullYear()
) =>
  UTILITY_FIELDS.filter((field) => {
    const value = utilityValue(utilities, field)
    return (
      value != null &&
      (field.leaf === 'calendar_year'
        ? !Number.isInteger(value) || value < 1 || value > 9999 || value >= year
        : !Number.isFinite(value) || value < 0)
    )
  }).map(utilityControl)
export const UTILITIES_PATHS = [UTILITIES_PATH] as const
