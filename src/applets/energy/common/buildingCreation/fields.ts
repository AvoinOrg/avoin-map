import { z } from 'zod'
import { UtilitiesSchema, RenovationsSchema } from '../savedBuildings/utilities'
import { SystemsSchema } from '../savedBuildings/hvac'
import {
  immutableValue,
  equalPersonalValue,
} from '../savedBuildings/personalValue'
export { equalPersonalValue } from '../savedBuildings/personalValue'
import {
  PersonalEnergyClassV2Schema,
  PersonalEstimateYearV2Schema,
} from '../savedBuildings/schema'

// Closed NEW-input contract, distinct from the deliberately permissive read DTOs.
const text = (max: number, multiline = false) =>
  z
    .string()
    .refine(
      (value) =>
        [...value].length >= 1 &&
        [...value].length <= max &&
        value.trim().length > 0 &&
        !/\p{Cc}/u.test(multiline ? value.replace(/[\n\t]/g, '') : value)
    )
const quantity = (max: number) => z.number().finite().min(0).max(max)
const code = text(16)
export const writeFields = {
  'scenario_inputs.utilities': UtilitiesSchema.nullable(),
  'scenario_inputs.renovations': RenovationsSchema.nullable(),
  'scenario_inputs.systems': SystemsSchema.nullable(),
  display_name: text(120).nullable(),
  'overrides.address_fin': text(300).nullable(),
  'overrides.postal_code': z
    .string()
    .regex(/^[0-9]{5}$/)
    .nullable(),
  'overrides.postal_office_fin': text(150).nullable(),
  'overrides.construction_year': z.number().int().min(1).nullable(),
  'overrides.main_purpose': code.nullable(),
  'overrides.heating_method': code.nullable(),
  'overrides.heating_energy_source': code.nullable(),
  'overrides.number_of_storeys': quantity(1000).int().nullable(),
  'overrides.apartment_count': quantity(1_000_000).int().nullable(),
  'overrides.floor_area': quantity(10_000_000).nullable(),
  'overrides.total_area': quantity(10_000_000).nullable(),
  'overrides.gross_floor_area': quantity(10_000_000).nullable(),
  'overrides.heated_net_area': quantity(10_000_000).nullable(),
  'overrides.volume': quantity(1_000_000_000).nullable(),
  'overrides.ventilation_type_id': z
    .string()
    .regex(/^[0-8]$/)
    .nullable(),
  'overrides.ventilation_description': text(4000, true).nullable(),
  'scenario_inputs.personal_energy_class':
    PersonalEnergyClassV2Schema.nullable(),
  'scenario_inputs.personal_energy_class_date':
    PersonalEstimateYearV2Schema.nullable(),
  'scenario_inputs.apartment_studio_count': quantity(1_000_000)
    .int()
    .nullable(),
  'scenario_inputs.apartment_two_room_count': quantity(1_000_000)
    .int()
    .nullable(),
  'scenario_inputs.apartment_three_room_count': quantity(1_000_000)
    .int()
    .nullable(),
  'scenario_inputs.apartment_four_plus_room_count': quantity(1_000_000)
    .int()
    .nullable(),
  'scenario_inputs.annual_maintenance_charge_eur_cents': quantity(
    99_999_999_999
  )
    .int()
    .nullable(),
  'scenario_inputs.resident_count': z
    .number()
    .int()
    .min(1)
    .max(10_000)
    .nullable(),
} as const
export type WritablePath = keyof typeof writeFields
export type PersonalValues = {
  [P in WritablePath]?: z.infer<(typeof writeFields)[P]>
}
export type SectionIntent = { set?: PersonalValues; unset?: WritablePath[] }
export type SectionId = 'property' | 'systems' | 'utilities' | 'renovations'
export const SECTION_IDS: readonly SectionId[] = [
  'property',
  'systems',
  'utilities',
  'renovations',
]
export const isWritablePath = (path: string): path is WritablePath =>
  Object.hasOwn(writeFields, path)
export const validateValues = (
  values: PersonalValues,
  year = new Date().getUTCFullYear()
) => {
  const invalid: WritablePath[] = []
  for (const [path, value] of Object.entries(values)) {
    if (!isWritablePath(path)) throw new Error('Unsupported personal field')
    if (
      !writeFields[path].safeParse(value).success ||
      (path === 'scenario_inputs.utilities' &&
        value != null &&
        typeof value === 'object' &&
        ['electricity', 'water'].some((group) => {
          const observation = (
            value as Record<string, { calendar_year?: number | null } | null>
          )[group]
          return (
            observation?.calendar_year != null &&
            observation.calendar_year >= year
          )
        })) ||
      (path === 'overrides.construction_year' &&
        typeof value === 'number' &&
        value > year + 5) ||
      (path === 'scenario_inputs.personal_energy_class_date' &&
        value !== null &&
        typeof value === 'object' &&
        'year' in value &&
        Number(value.year) > year)
    )
      invalid.push(path)
  }
  return invalid
}
export const sameValue = ({
  a,
  b,
  path,
}: {
  a: PersonalValues
  b: PersonalValues
  path: WritablePath
}) =>
  Object.hasOwn(a, path) === Object.hasOwn(b, path) &&
  equalPersonalValue(a[path], b[path])
export const nestValues = (values: PersonalValues) => {
  const result: {
    display_name?: string | null
    overrides?: Record<string, unknown>
    scenario_inputs?: Record<string, unknown>
  } = {}
  for (const [path, value] of Object.entries(values)) {
    if (!isWritablePath(path) || value === undefined)
      throw new Error('Unsupported personal field')
    if (path === 'display_name') result.display_name = value as string | null
    else {
      const [container, leaf] = path.split('.') as [
        'overrides' | 'scenario_inputs',
        string,
      ]
      ;(result[container] ??= {})[leaf] = value
    }
  }
  return result
}
export const encodeWriteBody = (body: unknown) => {
  const encoded = JSON.stringify(body)
  if (new TextEncoder().encode(encoded).length > 32 * 1024)
    throw new Error('Personal document exceeds 32 KiB')
  return encoded
}

export const snapshotValues = (values: PersonalValues): PersonalValues =>
  Object.fromEntries(
    Object.entries(values).map(([path, value]) => [path, immutableValue(value)])
  )
