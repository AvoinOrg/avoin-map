import {
  UTILITIES_PATH,
  UTILITY_FIELDS,
  utilityControl,
  utilityValue,
  type Utilities,
  type UtilityField,
} from 'applets/energy/common/savedBuildings/utilities'
import { parsePersonalNumber } from '../systems/model'

export { utilityValue }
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
export const changeUtility = ({
  utilities,
  field,
  value,
}: {
  utilities: Utilities | null | undefined
  field: UtilityField
  value: number | null
}): Utilities => {
  const section =
    utilities === null ? { electricity: null, water: null } : { ...utilities }
  const group = section[field.group]
  const unknown =
    field.group === 'electricity'
      ? { grid_import_kwh: null, calendar_year: null }
      : { supplied_volume_m3: null, calendar_year: null }
  return {
    ...section,
    [field.group]: {
      ...(group === null ? unknown : group),
      [field.leaf]: value,
    },
  }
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
