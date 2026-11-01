// Reviewed personal HVAC transport: backend 3389e8ab, hvac-inputs-2026-10-31.1.
// No scientific defaults, inferred equipment, or business bounds on personal numbers.
import { z } from 'zod'

export const HVAC_CAPABILITY = 'hvac-inputs-2026-10-31.1' as const
export const HVAC_DIGEST =
  'sha256:35cafd2122dfddede9b81386df6bfcb714a17d148d02af538ebd339162e0aa58' as const
// Label lookup requires exact code identity; a historical foreign namespace
// must not acquire an official/product label merely by sharing a suffix.
export const HVAC_CHOICE_CODES = {
  heating: [
    '01',
    '02',
    '03',
    '04',
    '05',
    '06',
    '07',
    '08',
    '09',
    '10',
    '11',
    '1101',
    '1102',
    '1103',
    '1104',
    '99',
  ].map((code) => `ryhti:heating_energy_source:${code}`),
  cooling: [
    'air_cooler',
    'beam',
    'condensation',
    'district',
    'fan_coil',
    'floor',
    'heat_pump',
    'liquid_cooler',
    'other',
    'radiant_panel',
    'transfer',
    'ventilation',
    'water_chiller',
    'ice_rink',
  ].map((code) => `energy:cooling:${code}`),
  ventilation: ['0', '1', '2', '3', '4', '5', '6', '7', '8'],
} as const
export const isKnownHvacChoice = (
  group: keyof typeof HVAC_CHOICE_CODES,
  code: string
) => (HVAC_CHOICE_CODES[group] as readonly string[]).includes(code)
export const DefaultsVersionSchema = z.enum([
  HVAC_CAPABILITY,
  'hvac-defaults-2026-10-30.1',
])
export const SourceIdSchema = z
  .string()
  .regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/)
const code = z
  .string()
  .min(1)
  .max(64)
  .regex(/^[A-Za-z0-9_:-]+$/)
const number = z.number().finite().nullable().optional()
const unique = (values: readonly string[]) =>
  new Set(values).size === values.length
export const HeatingSourceSchema = z.strictObject({
  source_id: SourceIdSchema,
  source_code: code,
  share_percent: number,
})
export const HeatingSchema = z
  .strictObject({
    sources: z.array(HeatingSourceSchema).max(16),
    primary_source_id: SourceIdSchema.nullable().optional(),
  })
  .refine(
    (value) =>
      unique(value.sources.map((source) => source.source_id)) &&
      unique(value.sources.map((source) => source.source_code)) &&
      (value.primary_source_id == null ||
        value.sources.some(
          (source) => source.source_id === value.primary_source_id
        ))
  )
export const QUANTITY_KEYS = [
  'total_area_m2',
  'total_volume_m3',
  'residential_area_m2',
  'residential_volume_m3',
] as const
export const EQUIPMENT_KEYS = [
  'geothermal_installed',
  'solar_panels_installed',
  'energy_storage_ready',
] as const
export const HeatedQuantitiesSchema = z.strictObject({
  total_area_m2: number,
  total_volume_m3: number,
  residential_area_m2: number,
  residential_volume_m3: number,
})
const selectedCodes = (min: number, max: number) =>
  z.array(code).min(min).max(max).refine(unique)
export const CoolingSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('none') }),
  z.strictObject({ kind: z.literal('selected'), codes: selectedCodes(1, 14) }),
])
export const VentilationSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('none') }),
  z.strictObject({ kind: z.literal('selected'), code }),
  z.strictObject({ kind: z.literal('multiple'), codes: selectedCodes(2, 9) }),
])
export const EquipmentSchema = z.strictObject({
  geothermal_installed: z.boolean().nullable().optional(),
  solar_panels_installed: z.boolean().nullable().optional(),
  energy_storage_ready: z.boolean().nullable().optional(),
})
export const SystemsSchema = z.strictObject({
  defaults_version: DefaultsVersionSchema,
  heating: HeatingSchema.nullable().optional(),
  heated_quantities: HeatedQuantitiesSchema.nullable().optional(),
  cooling: CoolingSchema.nullable().optional(),
  ventilation: VentilationSchema.nullable().optional(),
  equipment: EquipmentSchema.nullable().optional(),
})
export type Systems = z.infer<typeof SystemsSchema>
export type HeatingSource = z.infer<typeof HeatingSourceSchema>
export const DeferredCoefficientsSchema = z.strictObject({
  status: z.literal('deferred'),
  reason: z.literal('owner_deferred'),
  numeric_defaults: z.null(),
  editable: z.literal(false),
  attribution_editable: z.literal(false),
  reset_available: z.literal(false),
  required_for_save: z.literal(false),
  required_for_completion: z.literal(false),
})
export const DefaultResolutionSchema = z.strictObject({
  defaults_version: DefaultsVersionSchema.nullable(),
  status: z.enum([
    'not_requested',
    'pinned_no_scientific_defaults',
    'pin_unavailable',
  ]),
  capability_version: z.literal(HVAC_CAPABILITY),
  coefficients: DeferredCoefficientsSchema,
})
export const SYSTEMS_PATH = 'scenario_inputs.systems' as const
export const SYSTEMS_PROVENANCE_PATHS = [
  SYSTEMS_PATH,
  `${SYSTEMS_PATH}.heating`,
  `${SYSTEMS_PATH}.heating.sources`,
  `${SYSTEMS_PATH}.heating.primary_source_id`,
  `${SYSTEMS_PATH}.heated_quantities`,
  ...QUANTITY_KEYS.map((key) => `${SYSTEMS_PATH}.heated_quantities.${key}`),
  `${SYSTEMS_PATH}.cooling`,
  `${SYSTEMS_PATH}.ventilation`,
  `${SYSTEMS_PATH}.equipment`,
  ...EQUIPMENT_KEYS.map((key) => `${SYSTEMS_PATH}.equipment.${key}`),
] as const
