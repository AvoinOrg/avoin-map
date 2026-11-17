import {
  UtilitiesSchema,
  RenovationsSchema,
  UTILITIES_PROVENANCE_PATHS,
  RENOVATIONS_PROVENANCE_PATHS,
} from './utilities'
// Read DTOs from avoin-energy-map-service d0b3451b6c47cb34578411b754a1274af4cf0471
// src/api/building-contract-v1.schema.json. No defaults/coercion: sparse personal
// presence is preserved. Read quantities are finite, without new-input bounds.
import { z } from 'zod'
import {
  SystemsSchema,
  DefaultResolutionSchema,
  SourceIdSchema,
  SYSTEMS_PROVENANCE_PATHS,
} from './hvac'

export const IdentityV1Schema = z.strictObject({
  permanent_building_identifier: z.union([z.string(), z.null()]).optional(),
  property_identifier: z.union([z.string(), z.null()]).optional(),
  address_key: z.union([z.string(), z.null()]).optional(),
})
export type IdentityV1 = z.infer<typeof IdentityV1Schema>

export const CodeLabelV1Schema = z.strictObject({
  label_fi: z.union([z.string(), z.null()]).optional(),
  label_sv: z.union([z.string(), z.null()]).optional(),
  label_en: z.union([z.string(), z.null()]).optional(),
})
export type CodeLabelV1 = z.infer<typeof CodeLabelV1Schema>

export const CodeLabelsV1Schema = z.strictObject({
  main_purpose: z.union([CodeLabelV1Schema, z.null()]).optional(),
  heating_method: z.union([CodeLabelV1Schema, z.null()]).optional(),
  heating_energy_source: z.union([CodeLabelV1Schema, z.null()]).optional(),
})
export type CodeLabelsV1 = z.infer<typeof CodeLabelsV1Schema>

export const AvailabilityV1Schema = z.strictObject({
  status: z.enum([
    'available',
    'missing',
    'invalid',
    'unsupported',
    'not_projected',
    'source_unavailable',
    'user_unknown',
  ]),
  reason: z.union([z.string(), z.null()]).optional(),
})
export type AvailabilityV1 = z.infer<typeof AvailabilityV1Schema>

export const PublishedCertificateV1Schema = z.strictObject({
  source: z.literal('main').optional(),
  energy_class: z
    .union([z.enum(['A', 'B', 'C', 'D', 'E', 'F', 'G']), z.null()])
    .optional(),
  previous_class: z
    .union([z.enum(['A', 'B', 'C', 'D', 'E', 'F', 'G']), z.null()])
    .optional(),
  class_scale_year: z
    .union([z.union([z.literal(2013), z.literal(2018)]), z.null()])
    .optional(),
  valid_until: z.union([z.iso.date(), z.null()]).optional(),
  heated_net_area: z.union([z.number().finite(), z.null()]).optional(),
  ventilation_type_id: z.union([z.string(), z.null()]).optional(),
  ventilation_description_fi: z.union([z.string(), z.null()]).optional(),
  ventilation_description_sv: z.union([z.string(), z.null()]).optional(),
  recommendations_fi: z.union([z.string(), z.null()]).optional(),
  recommendations_sv: z.union([z.string(), z.null()]).optional(),
  field_availability: z.record(z.string(), AvailabilityV1Schema).optional(),
})
export type PublishedCertificateV1 = z.infer<
  typeof PublishedCertificateV1Schema
>

export const DetailsV1Schema = z.strictObject({
  completion_date: z.union([z.iso.date(), z.null()]).optional(),
  ventilation_category: z
    .union([z.enum(['mechanical', 'gravity', 'other', 'no_info']), z.null()])
    .optional(),
  address_fin: z.union([z.string(), z.null()]).optional(),
  postal_code: z.union([z.string(), z.null()]).optional(),
  postal_office_fin: z.union([z.string(), z.null()]).optional(),
  construction_year: z.union([z.number().int(), z.null()]).optional(),
  main_purpose: z.union([z.string(), z.null()]).optional(),
  heating_method: z.union([z.string(), z.null()]).optional(),
  heating_energy_source: z.union([z.string(), z.null()]).optional(),
  number_of_storeys: z.union([z.number().int(), z.null()]).optional(),
  apartment_count: z.union([z.number().int(), z.null()]).optional(),
  floor_area: z.union([z.number().finite(), z.null()]).optional(),
  total_area: z.union([z.number().finite(), z.null()]).optional(),
  gross_floor_area: z.union([z.number().finite(), z.null()]).optional(),
  heated_net_area: z.union([z.number().finite(), z.null()]).optional(),
  volume: z.union([z.number().finite(), z.null()]).optional(),
  ventilation_type_id: z.union([z.string(), z.null()]).optional(),
  ventilation_description: z.union([z.string(), z.null()]).optional(),
})
export type DetailsV1 = z.infer<typeof DetailsV1Schema>

export const GeometryV1Schema = z.strictObject({
  srid: z.union([z.literal(3857), z.literal(4326)]),
  source: z.enum([
    'main.polygon',
    'main.point',
    'polygons.polygon',
    'buildings.point',
  ]),
  geometry: z.unknown(),
})
export type GeometryV1 = z.infer<typeof GeometryV1Schema>

export const LocationV1Schema = z.strictObject({
  longitude: z.number().finite(),
  latitude: z.number().finite(),
  srid: z.literal(4326).optional(),
})
export type LocationV1 = z.infer<typeof LocationV1Schema>

export const SelectionV1Schema = z.strictObject({
  address_variants: z.number().int().optional(),
  geometry_variants: z.number().int().optional(),
  geometry_source: z.union([z.string(), z.null()]).optional(),
  geometry_status: AvailabilityV1Schema,
  address_policy: z.literal('usable_then_C_lexical').optional(),
  geometry_policy: z.literal('polygon_then_point_EWKB').optional(),
})
export type SelectionV1 = z.infer<typeof SelectionV1Schema>

export const ConsumptionComponentV1Schema = z.strictObject({
  carrier: z.enum([
    'electricity',
    'district_heat',
    'district_cooling',
    'fossil_fuel',
    'renewable_fuel',
    'other',
  ]),
  annual_kwh: z.number().finite(),
  source_slot: z.union([z.number().int(), z.null()]).optional(),
  name: z.union([z.string(), z.null()]).optional(),
})
export type ConsumptionComponentV1 = z.infer<
  typeof ConsumptionComponentV1Schema
>

export const CertificateConsumptionV1Schema = z.strictObject({
  schema_version: z.literal(1),
  basis: z.literal('standardized_calculation'),
  unit: z.literal('kWh/year'),
  building_identifier: z.string(),
  certificate_id: z.string(),
  certificate_version: z.union([z.literal(2013), z.literal(2018)]),
  signed_at: z.union([z.iso.date(), z.null()]),
  valid_until: z.union([z.iso.date(), z.null()]),
  heated_net_area_m2: z.union([z.number().finite(), z.null()]),
  components: z.array(ConsumptionComponentV1Schema),
  completeness: z.enum(['complete', 'partial']),
  total_kwh_year: z.union([z.number().finite(), z.null()]),
})
export type CertificateConsumptionV1 = z.infer<
  typeof CertificateConsumptionV1Schema
>

export const CertificateV1Schema = z.strictObject({
  certificate_id: z.union([z.string(), z.null()]).optional(),
  version: z.union([z.number().int(), z.null()]).optional(),
  building_identifier: z.union([z.string(), z.null()]).optional(),
  signed_at: z.union([z.iso.date(), z.null()]).optional(),
  valid_until: z.union([z.iso.date(), z.null()]).optional(),
  inspection_date: z.union([z.iso.date(), z.null()]).optional(),
  imported_at: z.union([z.iso.datetime({ offset: true }), z.null()]).optional(),
  energy_class: z
    .union([z.enum(['A', 'B', 'C', 'D', 'E', 'F', 'G']), z.null()])
    .optional(),
  previous_class: z
    .union([z.enum(['A', 'B', 'C', 'D', 'E', 'F', 'G']), z.null()])
    .optional(),
  class_scale_year: z
    .union([z.union([z.literal(2013), z.literal(2018)]), z.null()])
    .optional(),
  history_count: z.union([z.number().int(), z.null()]).optional(),
  heated_net_area: z.union([z.number().finite(), z.null()]).optional(),
  ventilation_type_id: z.union([z.string(), z.null()]).optional(),
  ventilation_type_label_fi: z.union([z.string(), z.null()]).optional(),
  ventilation_type_label_sv: z.union([z.string(), z.null()]).optional(),
  ventilation_description_fi: z.union([z.string(), z.null()]).optional(),
  ventilation_description_sv: z.union([z.string(), z.null()]).optional(),
  recommendations_fi: z.union([z.string(), z.null()]).optional(),
  recommendations_sv: z.union([z.string(), z.null()]).optional(),
  consumption: z.union([CertificateConsumptionV1Schema, z.null()]).optional(),
  publication_comparison: z.enum(['agrees', 'differs', 'unknown']).optional(),
  field_availability: z.record(z.string(), AvailabilityV1Schema).optional(),
})
export type CertificateV1 = z.infer<typeof CertificateV1Schema>

export const ScenarioQuantityV1Schema = z.strictObject({
  status: z.enum([
    'available',
    'missing',
    'invalid',
    'unsupported',
    'not_projected',
    'source_unavailable',
    'user_unknown',
  ]),
  reason: z.union([z.string(), z.null()]).optional(),
  value: z.union([z.number().finite(), z.null()]).optional(),
  unit: z.literal('kWh/m\u00b2/year').optional(),
})
export type ScenarioQuantityV1 = z.infer<typeof ScenarioQuantityV1Schema>

export const ModelV1Schema = z.strictObject({
  modeled_energy_class: z
    .union([z.enum(['A', 'B', 'C', 'D', 'E', 'F', 'G']), z.null()])
    .optional(),
  modeled_energy_e_value: z.union([z.number().finite(), z.null()]).optional(),
  reason: z.union([z.string(), z.null()]).optional(),
  area_source: z.union([z.string(), z.null()]).optional(),
  energy_class: z
    .union([z.enum(['A', 'B', 'C', 'D', 'E', 'F', 'G']), z.null()])
    .optional(),
  is_energy_class_modeled: z.union([z.boolean(), z.null()]).optional(),
  energy_class_year: z.union([z.number().int(), z.null()]).optional(),
  consumption_scenarios: z
    .partialRecord(
      z.enum(['awhp', 'delec', 'distr', 'elecb', 'gshp', 'oil', 'wood']),
      z.partialRecord(
        z.enum(['default', 'aahp', 'solar', 'windows']),
        z.partialRecord(
          z.enum(['total', 'heat', 'elec']),
          ScenarioQuantityV1Schema
        )
      )
    )
    .optional(),
  field_availability: z.record(z.string(), AvailabilityV1Schema).optional(),
  context: z.literal('source_based_not_recalculated').optional(),
  generated_at: z
    .union([z.iso.datetime({ offset: true }), z.null()])
    .optional(),
})
export type ModelV1 = z.infer<typeof ModelV1Schema>

export const SourceV1Schema = z.strictObject({
  status: z.enum([
    'available',
    'missing',
    'invalid',
    'unsupported',
    'not_projected',
    'source_unavailable',
    'user_unknown',
  ]),
  reason: z.union([z.string(), z.null()]).optional(),
  upstream_modified_at: z
    .union([z.iso.datetime({ offset: true }), z.null()])
    .optional(),
  timestamp_status: z
    .enum(['known', 'missing', 'invalid', 'unknown'])
    .optional(),
  imported_at: z.union([z.iso.datetime({ offset: true }), z.null()]).optional(),
})
export type SourceV1 = z.infer<typeof SourceV1Schema>

export const SourcesV1Schema = z.strictObject({
  main: SourceV1Schema,
  ryhti_building: SourceV1Schema,
  ryhti_address: SourceV1Schema,
  ryhti_polygon: SourceV1Schema,
  certificate: SourceV1Schema,
  code_catalog: SourceV1Schema,
})
export type SourcesV1 = z.infer<typeof SourcesV1Schema>

export const FieldProvenanceV1Schema = z.strictObject({
  status: z.enum([
    'available',
    'missing',
    'invalid',
    'unsupported',
    'not_projected',
    'source_unavailable',
    'user_unknown',
  ]),
  reason: z.union([z.string(), z.null()]).optional(),
  origin: z.enum([
    'ryhti',
    'certificate',
    'model',
    'user',
    'derived',
    'unavailable',
  ]),
  source: z.union([z.string(), z.null()]).optional(),
  source_observed_at: z
    .union([z.iso.datetime({ offset: true }), z.null()])
    .optional(),
  upstream_modified_at: z
    .union([z.iso.datetime({ offset: true }), z.null()])
    .optional(),
  is_override: z.boolean().optional(),
  dependencies: z.array(z.string()).optional(),
  source_language: z.union([z.enum(['fi', 'sv']), z.null()]).optional(),
})
export type FieldProvenanceV1 = z.infer<typeof FieldProvenanceV1Schema>

export const CanonicalBuildingV1Schema = z.strictObject({
  schema_version: z.literal(1),
  building_key: z.string(),
  base_status: z.literal('available').optional(),
  identity: IdentityV1Schema,
  code_labels: CodeLabelsV1Schema.optional(),
  published_certificate: z
    .union([PublishedCertificateV1Schema, z.null()])
    .optional(),
  details: DetailsV1Schema,
  geometry: z.union([GeometryV1Schema, z.null()]).optional(),
  location: z.union([LocationV1Schema, z.null()]).optional(),
  selection: SelectionV1Schema,
  certificate: z.union([CertificateV1Schema, z.null()]).optional(),
  model: ModelV1Schema,
  sources: SourcesV1Schema,
  source_observed_at: z
    .union([z.iso.datetime({ offset: true }), z.null()])
    .optional(),
  timestamp_status: z.literal('unknown').optional(),
  resolved_at: z.iso.datetime({ offset: true }),
  field_provenance: z.record(z.string(), FieldProvenanceV1Schema),
  source_availability: z.record(z.string(), AvailabilityV1Schema),
})
export type CanonicalBuildingV1 = z.infer<typeof CanonicalBuildingV1Schema>

export const BuildingOverridesV1Schema = z.strictObject({
  address_fin: z.union([z.string(), z.null()]).optional(),
  postal_code: z.union([z.string(), z.null()]).optional(),
  postal_office_fin: z.union([z.string(), z.null()]).optional(),
  construction_year: z.union([z.number().int(), z.null()]).optional(),
  main_purpose: z.union([z.string(), z.null()]).optional(),
  heating_method: z.union([z.string(), z.null()]).optional(),
  heating_energy_source: z.union([z.string(), z.null()]).optional(),
  number_of_storeys: z.union([z.number().int(), z.null()]).optional(),
  apartment_count: z.union([z.number().int(), z.null()]).optional(),
  floor_area: z.union([z.number().finite(), z.null()]).optional(),
  total_area: z.union([z.number().finite(), z.null()]).optional(),
  gross_floor_area: z.union([z.number().finite(), z.null()]).optional(),
  heated_net_area: z.union([z.number().finite(), z.null()]).optional(),
  volume: z.union([z.number().finite(), z.null()]).optional(),
  ventilation_type_id: z.union([z.string(), z.null()]).optional(),
  ventilation_description: z.union([z.string(), z.null()]).optional(),
})
export type BuildingOverridesV1 = z.infer<typeof BuildingOverridesV1Schema>

export const ScenarioInputsV1Schema = z.strictObject({
  resident_count: z.union([z.number().int(), z.null()]).optional(),
})
export type ScenarioInputsV1 = z.infer<typeof ScenarioInputsV1Schema>

export const EffectiveV1Schema = z.strictObject({
  published_certificate: z
    .union([PublishedCertificateV1Schema, z.null()])
    .optional(),
  details: DetailsV1Schema,
  scenario_inputs: ScenarioInputsV1Schema,
  certificate: z.union([CertificateV1Schema, z.null()]).optional(),
  model: z.union([ModelV1Schema, z.null()]).optional(),
  model_input_divergence: z.array(z.string()).optional(),
  scenario_prefix: z
    .union([
      z.enum(['awhp', 'delec', 'distr', 'elecb', 'gshp', 'oil', 'wood']),
      z.null(),
    ])
    .optional(),
  resident_count_applicability: z.enum([
    'residential',
    'unsupported',
    'unknown',
  ]),
})
export type EffectiveV1 = z.infer<typeof EffectiveV1Schema>

export const LastKnownBuildingSummaryV1Schema = z.strictObject({
  schema_version: z.literal(1),
  building_key: z.string(),
  name: z.null().optional(),
  address_fin: z.union([z.string(), z.null()]).optional(),
  postal_code: z.union([z.string(), z.null()]).optional(),
  postal_office_fin: z.union([z.string(), z.null()]).optional(),
  location: z.union([LocationV1Schema, z.null()]).optional(),
  source_observed_at: z
    .union([z.iso.datetime({ offset: true }), z.null()])
    .optional(),
  source_availability: z.record(z.string(), AvailabilityV1Schema),
  captured_at: z.iso.datetime({ offset: true }),
})
export type LastKnownBuildingSummaryV1 = z.infer<
  typeof LastKnownBuildingSummaryV1Schema
>

export const SavedBuildingV1Schema = z.strictObject({
  schema_version: z.literal(1),
  building_key: z.string(),
  base_status: z.enum(['available', 'unavailable']),
  base_unavailable_reason: z
    .union([z.enum(['missing', 'ambiguous', 'source_unavailable']), z.null()])
    .optional(),
  base: z.union([CanonicalBuildingV1Schema, z.null()]),
  overrides: BuildingOverridesV1Schema,
  scenario_inputs: ScenarioInputsV1Schema,
  effective: EffectiveV1Schema,
  field_provenance: z.record(z.string(), FieldProvenanceV1Schema),
  source_availability: z.record(z.string(), AvailabilityV1Schema),
  source_observed_at: z.union([z.iso.datetime({ offset: true }), z.null()]),
  last_known_summary: LastKnownBuildingSummaryV1Schema,
  saved_id: z
    .string()
    .regex(
      /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/
    ),
  display_name: z.union([z.string(), z.null()]),
  revision: z.number().int(),
  created_at: z.iso.datetime({ offset: true }),
  updated_at: z.iso.datetime({ offset: true }),
  share_enabled: z.boolean().optional(),
})
export type SavedBuildingV1 = z.infer<typeof SavedBuildingV1Schema>

export const BuildingSummaryV1Schema = z.strictObject({
  schema_version: z.literal(1),
  building_key: z.string(),
  name: z.null().optional(),
  address_fin: z.union([z.string(), z.null()]).optional(),
  postal_code: z.union([z.string(), z.null()]).optional(),
  postal_office_fin: z.union([z.string(), z.null()]).optional(),
  location: z.union([LocationV1Schema, z.null()]).optional(),
  source_observed_at: z
    .union([z.iso.datetime({ offset: true }), z.null()])
    .optional(),
  source_availability: z.record(z.string(), AvailabilityV1Schema),
})
export type BuildingSummaryV1 = z.infer<typeof BuildingSummaryV1Schema>

export const SavedBuildingSummaryV1Schema = z.strictObject({
  schema_version: z.literal(1),
  saved_id: z
    .string()
    .regex(
      /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/
    ),
  building_key: z.string(),
  display_name: z.union([z.string(), z.null()]),
  revision: z.number().int(),
  created_at: z.iso.datetime({ offset: true }),
  updated_at: z.iso.datetime({ offset: true }),
  share_enabled: z.boolean().optional(),
  base_status: z.enum(['available', 'unavailable']),
  base_unavailable_reason: z.union([
    z.enum(['missing', 'ambiguous', 'source_unavailable']),
    z.null(),
  ]),
  current_summary: z.union([BuildingSummaryV1Schema, z.null()]),
  last_known_summary: LastKnownBuildingSummaryV1Schema,
})
export type SavedBuildingSummaryV1 = z.infer<
  typeof SavedBuildingSummaryV1Schema
>

export const SavedBuildingPageV1Schema = z.strictObject({
  schema_version: z.literal(1),
  items: z.array(SavedBuildingSummaryV1Schema),
  next_cursor: z.union([z.string(), z.null()]),
})
export type SavedBuildingPageV1 = z.infer<typeof SavedBuildingPageV1Schema>

// Reviewed F004.2 b5999d4 personal representation. Canonical/base remains v1.
export const PersonalEnergyClassV2Schema = z.strictObject({
  grade: z.enum(['A', 'B', 'C', 'D', 'E', 'F', 'G']),
  scale: z.union([z.literal(2013), z.literal(2018)]),
})
export const PersonalEstimateYearV2Schema = z.strictObject({
  precision: z.literal('year'),
  year: z.number().int().min(1).max(9999),
})
const apartmentCount = z
  .number()
  .int()
  .min(0)
  .max(1_000_000)
  .nullable()
  .optional()
export const ScenarioInputsV2Schema = ScenarioInputsV1Schema.extend({
  personal_energy_class: PersonalEnergyClassV2Schema.nullable().optional(),
  personal_energy_class_date:
    PersonalEstimateYearV2Schema.nullable().optional(),
  apartment_studio_count: apartmentCount,
  apartment_two_room_count: apartmentCount,
  apartment_three_room_count: apartmentCount,
  apartment_four_plus_room_count: apartmentCount,
  annual_maintenance_charge_eur_cents: z
    .number()
    .int()
    .min(0)
    .max(99_999_999_999)
    .nullable()
    .optional(),
  resident_count: z.number().int().min(1).max(10_000).nullable().optional(),
})
export const PROPERTY_REQUIRED_PATHS = [
  'details.main_purpose',
  'details.construction_year',
  'details.floor_area',
  'details.heating_method',
] as const
export const PropertyInputStatusV2Schema = z
  .strictObject({
    policy_version: z.literal('property-required-inputs-2026-10-29'),
    saveable: z.literal(true),
    completeness: z.enum(['complete', 'incomplete', 'unavailable']),
    missing_paths: z.array(z.enum(PROPERTY_REQUIRED_PATHS)),
    unavailable_paths: z.array(z.enum(PROPERTY_REQUIRED_PATHS)),
  })
  .refine((status) => {
    const all = [...status.missing_paths, ...status.unavailable_paths]
    return (
      new Set(all).size === all.length &&
      status.completeness ===
        (status.unavailable_paths.length
          ? 'unavailable'
          : status.missing_paths.length
            ? 'incomplete'
            : 'complete')
    )
  })
const personalProvenanceKeys = new Set([
  ...Object.keys(DetailsV1Schema.shape).map((key) => `details.${key}`),
  ...Object.keys(IdentityV1Schema.shape).map((key) => `identity.${key}`),
  ...Object.keys(ScenarioInputsV2Schema.shape).map(
    (key) => `scenario_inputs.${key}`
  ),
  'display_name',
])
const privateLabelV2Schema = z
  .string()
  .refine((value) => [...value].length <= 120)
  .nullable()
export const SavedBuildingV2Schema = SavedBuildingV1Schema.extend({
  schema_version: z.literal(2),
  document_schema_version: z.union([z.literal(1), z.literal(2)]),
  display_name: privateLabelV2Schema,
  scenario_inputs: ScenarioInputsV2Schema,
  field_provenance: z.record(
    z.string().refine((key) => personalProvenanceKeys.has(key)),
    FieldProvenanceV1Schema
  ),
  source_availability: z.record(
    z
      .string()
      .refine(
        (key) =>
          personalProvenanceKeys.has(key) ||
          ['geometry', 'source_observed_at'].includes(key)
      ),
    AvailabilityV1Schema
  ),
  effective: EffectiveV1Schema.extend({
    scenario_inputs: ScenarioInputsV2Schema,
  }),
  input_status: z.strictObject({ property: PropertyInputStatusV2Schema }),
})
export type SavedBuildingV2 = z.infer<typeof SavedBuildingV2Schema>
export const SavedBuildingSummaryV2Schema = SavedBuildingSummaryV1Schema.extend(
  {
    schema_version: z.literal(2),
    document_schema_version: z.union([z.literal(1), z.literal(2)]),
    display_name: privateLabelV2Schema,
  }
)
export const SavedBuildingPageV2Schema = SavedBuildingPageV1Schema.extend({
  schema_version: z.literal(2),
  items: z.array(SavedBuildingSummaryV2Schema),
})
export const ScenarioInputsV3Schema = ScenarioInputsV2Schema.extend({
  systems: SystemsSchema.nullable().optional(),
})
const v3Keys = new Set([...personalProvenanceKeys, ...SYSTEMS_PROVENANCE_PATHS])
export const SystemsInputStatusV3Schema = z
  .strictObject({
    policy_version: z.literal('property-required-inputs-2026-10-29'),
    saveable: z.literal(true),
    completeness: z.enum(['complete', 'incomplete', 'unavailable']),
    missing_paths: z.array(
      z.enum(['details.floor_area', 'details.heating_method'])
    ),
    unavailable_paths: z.array(
      z.enum(['details.floor_area', 'details.heating_method'])
    ),
  })
  .refine(
    (status) =>
      new Set([...status.missing_paths, ...status.unavailable_paths]).size ===
        status.missing_paths.length + status.unavailable_paths.length &&
      status.completeness ===
        (status.unavailable_paths.length
          ? 'unavailable'
          : status.missing_paths.length
            ? 'incomplete'
            : 'complete')
  )
export const SavedBuildingV3Schema = SavedBuildingV2Schema.extend({
  schema_version: z.literal(3),
  document_schema_version: z.union([z.literal(1), z.literal(2), z.literal(3)]),
  scenario_inputs: ScenarioInputsV3Schema,
  effective: EffectiveV1Schema.extend({
    scenario_inputs: ScenarioInputsV3Schema,
  }),
  field_provenance: z.record(
    z.string().refine((key) => v3Keys.has(key)),
    FieldProvenanceV1Schema
  ),
  source_availability: z.record(
    z
      .string()
      .refine(
        (key) =>
          v3Keys.has(key) || ['geometry', 'source_observed_at'].includes(key)
      ),
    AvailabilityV1Schema
  ),
  input_status: z.strictObject({
    property: PropertyInputStatusV2Schema,
    systems: SystemsInputStatusV3Schema,
  }),
  systems_defaults: DefaultResolutionSchema,
  systems_source_provenance: z
    .array(
      z.strictObject({
        source_id: SourceIdSchema,
        source_code: FieldProvenanceV1Schema,
        share_percent: FieldProvenanceV1Schema,
      })
    )
    .max(16),
})
export const SavedBuildingSummaryV3Schema = SavedBuildingSummaryV2Schema.extend(
  {
    schema_version: z.literal(3),
    document_schema_version: z.union([
      z.literal(1),
      z.literal(2),
      z.literal(3),
    ]),
  }
)
export const SavedBuildingPageV3Schema = SavedBuildingPageV2Schema.extend({
  schema_version: z.literal(3),
  items: z.array(SavedBuildingSummaryV3Schema),
})
export type SavedBuildingV3 = z.infer<typeof SavedBuildingV3Schema>
// Reviewed personal-v5 envelope; canonical source DTOs remain v1.
export const ScenarioInputsV5Schema = ScenarioInputsV3Schema.extend({
  renovations: RenovationsSchema.nullable().optional(),
  utilities: UtilitiesSchema.nullable().optional(),
})
const v5Keys = new Set([
  ...v3Keys,
  ...RENOVATIONS_PROVENANCE_PATHS,
  ...UTILITIES_PROVENANCE_PATHS,
])
const documentVersion = z.union([
  z.literal(1),
  z.literal(2),
  z.literal(3),
  z.literal(4),
  z.literal(5),
])
export const SavedBuildingV5Schema = SavedBuildingV3Schema.extend({
  schema_version: z.literal(5),
  document_schema_version: documentVersion,
  scenario_inputs: ScenarioInputsV5Schema,
  effective: EffectiveV1Schema.extend({
    scenario_inputs: ScenarioInputsV5Schema,
  }),
  field_provenance: z.record(
    z.string().refine((key) => v5Keys.has(key)),
    FieldProvenanceV1Schema
  ),
  source_availability: z.record(
    z
      .string()
      .refine(
        (key) =>
          v5Keys.has(key) || ['geometry', 'source_observed_at'].includes(key)
      ),
    AvailabilityV1Schema
  ),
})
export type SavedBuildingV5 = z.infer<typeof SavedBuildingV5Schema>
export const SavedBuildingSummaryV5Schema = SavedBuildingSummaryV3Schema.extend(
  {
    schema_version: z.literal(5),
    document_schema_version: documentVersion,
  }
)
export const SavedBuildingPageV5Schema = SavedBuildingPageV3Schema.extend({
  schema_version: z.literal(5),
  items: z.array(SavedBuildingSummaryV5Schema),
})
export type SavedBuilding =
  | SavedBuildingV1
  | SavedBuildingV2
  | SavedBuildingV3
  | SavedBuildingV5
export type SavedBuildingSummary =
  | SavedBuildingSummaryV1
  | z.infer<typeof SavedBuildingSummaryV2Schema>
  | z.infer<typeof SavedBuildingSummaryV3Schema>
  | z.infer<typeof SavedBuildingSummaryV5Schema>
export type SavedBuildingPage =
  | SavedBuildingPageV1
  | z.infer<typeof SavedBuildingPageV2Schema>
  | z.infer<typeof SavedBuildingPageV3Schema>
  | z.infer<typeof SavedBuildingPageV5Schema>
