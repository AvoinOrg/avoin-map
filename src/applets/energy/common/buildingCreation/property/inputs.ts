import { validateValues, type PersonalValues } from '../fields'
import type { PropertyPath } from './model'
// No Number('') and no float multiplication. FI comma and ungrouped EN dot are
// accepted deliberately; grouping, exponent notation and excess precision fail.
export const parseEuroCents = (raw: string): number | null | undefined => {
  const text = raw.trim()
  if (!text) return null
  if (!/^\d+(?:[.,]\d{1,2})?$/.test(text)) return undefined
  const [whole, fraction = ''] = text.split(/[.,]/)
  const cents = BigInt(whole) * 100n + BigInt(fraction.padEnd(2, '0'))
  return cents <= 99_999_999_999n ? Number(cents) : undefined
}
export const formatEuroCents = (cents: number, language = 'en') => {
  const text = String(cents).padStart(3, '0')
  return text.slice(0, -2) + (language === 'fi' ? ',' : '.') + text.slice(-2)
}
export const parsePropertyInput = ({
  path,
  raw,
  year = new Date().getUTCFullYear(),
}: {
  path: PropertyPath
  raw: string
  year?: number
}): PersonalValues[PropertyPath] | undefined => {
  if (path === 'display_name') {
    const value = raw.trim() || null
    return validateValues({ [path]: value }, year).length ? undefined : value
  }
  if (!raw.trim()) return null
  let value: PersonalValues[PropertyPath]
  if (path === 'overrides.main_purpose') value = raw
  else if (path === 'scenario_inputs.personal_energy_class') {
    const [grade, scale] = raw.split('|')
    if (!grade && !scale) return null
    value = { grade, scale: Number(scale) } as PersonalValues[PropertyPath]
  } else {
    const number =
      path === 'scenario_inputs.annual_maintenance_charge_eur_cents'
        ? parseEuroCents(raw)
        : /^\d+$/.test(raw.trim())
          ? Number(raw.trim())
          : undefined
    if (number === undefined) return undefined
    value =
      path === 'scenario_inputs.personal_energy_class_date' && number !== null
        ? { precision: 'year', year: number }
        : number
  }
  return validateValues({ [path]: value }, year).length ? undefined : value
}
