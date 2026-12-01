import { z } from 'zod'

export const UTILITIES_PATH = 'scenario_inputs.utilities'
const amount = z.number().finite().min(0)
const year = z.number().int().min(1).max(9999)
export const UtilitiesSchema = z.strictObject({
  electricity: z
    .strictObject({
      grid_import_kwh: amount.nullable().optional(),
      calendar_year: year.nullable().optional(),
    })
    .nullable()
    .optional(),
  water: z
    .strictObject({
      supplied_volume_m3: amount.nullable().optional(),
      calendar_year: year.nullable().optional(),
    })
    .nullable()
    .optional(),
})
export type Utilities = z.infer<typeof UtilitiesSchema>
export const UTILITY_FIELDS = [
  {
    group: 'electricity',
    leaf: 'grid_import_kwh',
    name: 'electricity_amount',
    unit: 'kWh',
  },
  {
    group: 'electricity',
    leaf: 'calendar_year',
    name: 'electricity_year',
    unit: '',
  },
  {
    group: 'water',
    leaf: 'supplied_volume_m3',
    name: 'water_amount',
    unit: 'm³',
  },
  { group: 'water', leaf: 'calendar_year', name: 'water_year', unit: '' },
] as const
export type UtilityField = (typeof UTILITY_FIELDS)[number]
export type UtilitiesControl =
  `${typeof UTILITIES_PATH}.${UtilityField['group']}.${UtilityField['leaf']}`
export const utilityControl = (field: UtilityField): UtilitiesControl =>
  `${UTILITIES_PATH}.${field.group}.${field.leaf}`
export const UTILITIES_PROVENANCE_PATHS = [
  UTILITIES_PATH,
  `${UTILITIES_PATH}.electricity`,
  `${UTILITIES_PATH}.water`,
  ...UTILITY_FIELDS.map(utilityControl),
]
// Null ancestors mean unknown, rather than missing descendants.
export const utilityValue = (
  utilities: Utilities | null | undefined,
  field: UtilityField
) =>
  utilities === null || utilities?.[field.group] === null
    ? null
    : (utilities?.[field.group] as Record<string, number | null> | undefined)?.[
        field.leaf
      ]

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

export const RENOVATIONS_PATH = 'scenario_inputs.renovations'
const completed = z.strictObject({
  completed: z.boolean().nullable().optional(),
})
const insulation = completed
  .extend({
    execution_year: year.nullable().optional(),
    added_insulation_thickness_mm: amount.nullable().optional(),
  })
  .refine(
    (value) =>
      (!Object.hasOwn(value, 'execution_year') &&
        !Object.hasOwn(value, 'added_insulation_thickness_mm')) ||
      value.completed === true
  )
export const RenovationsSchema = z.strictObject({
  facade: completed.nullable().optional(),
  windows: completed.nullable().optional(),
  plumbing: completed.nullable().optional(),
  roof: completed.nullable().optional(),
  top_floor_insulation: insulation.nullable().optional(),
  drainage: completed.nullable().optional(),
  energy_smart_solutions: completed.nullable().optional(),
  energy_storage: completed.nullable().optional(),
})
export type Renovations = z.infer<typeof RenovationsSchema>
export const RENOVATION_CATEGORIES = [
  'facade',
  'windows',
  'plumbing',
  'roof',
  'top_floor_insulation',
  'drainage',
  'energy_smart_solutions',
  'energy_storage',
] as const satisfies readonly (keyof Renovations)[]
export type RenovationCategory = (typeof RENOVATION_CATEGORIES)[number]
export type RenovationDetail =
  | 'added_insulation_thickness_mm'
  | 'execution_year'
export type RenovationControl =
  `${typeof RENOVATIONS_PATH}.top_floor_insulation.${RenovationDetail}`
export const renovationControl = (
  detail: RenovationDetail
): RenovationControl => `${RENOVATIONS_PATH}.top_floor_insulation.${detail}`
export const submittedRenovationControl = (
  path: string
): RenovationControl | undefined =>
  (['added_insulation_thickness_mm', 'execution_year'] as const)
    .map(renovationControl)
    .find((control) => control === path)
export const RENOVATIONS_PROVENANCE_PATHS = [
  RENOVATIONS_PATH,
  ...RENOVATION_CATEGORIES.flatMap((key) => [
    `${RENOVATIONS_PATH}.${key}`,
    `${RENOVATIONS_PATH}.${key}.completed`,
  ]),
  renovationControl('execution_year'),
  renovationControl('added_insulation_thickness_mm'),
]
