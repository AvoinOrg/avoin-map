import { formatEuroCents } from '../buildingCreation/property/inputs'
import type {
  AvailabilityV1,
  BuildingSummaryV1,
  CodeLabelV1,
  DetailsV1,
  FieldProvenanceV1,
  SavedBuilding,
} from './schema'

export const summaryAddress = (
  summary: Pick<
    BuildingSummaryV1,
    'address_fin' | 'postal_code' | 'postal_office_fin'
  > | null
) =>
  [
    summary?.address_fin,
    [summary?.postal_code, summary?.postal_office_fin]
      .filter(Boolean)
      .join(' '),
  ]
    .filter(Boolean)
    .join(', ')

export type SavedDetailRow = {
  field: string
  value: string | number | boolean | null | undefined
  unit?: string
  provenance?: FieldProvenanceV1
  availability?: AvailabilityV1
  codeLabel?: CodeLabelV1
  original?: DetailsV1[keyof DetailsV1]
  hasOriginal?: boolean
}
export const SAVED_DETAIL_FIELDS: (keyof DetailsV1)[] = [
  'address_fin',
  'postal_code',
  'postal_office_fin',
  'construction_year',
  'completion_date',
  'main_purpose',
  'heating_method',
  'heating_energy_source',
  'number_of_storeys',
  'apartment_count',
  'floor_area',
  'total_area',
  'gross_floor_area',
  'heated_net_area',
  'volume',
  'ventilation_type_id',
  'ventilation_description',
  'ventilation_category',
]
const units: Partial<Record<keyof DetailsV1, string>> = {
  floor_area: 'm²',
  total_area: 'm²',
  gross_floor_area: 'm²',
  heated_net_area: 'm²',
  volume: 'm³',
}

// A presentation projection only. The backend's effective values and provenance
// remain authoritative; no overlay, model recalculation or historical fallback.
export const createSavedBuildingPresentation = (
  document: SavedBuilding,
  language = 'en'
) => {
  const details = SAVED_DETAIL_FIELDS.map(
    (field): SavedDetailRow => ({
      field,
      value: document.effective.details[field],
      unit: units[field],
      codeLabel:
        document.base?.details[field] === document.effective.details[field] &&
        (field === 'main_purpose' ||
          field === 'heating_method' ||
          field === 'heating_energy_source')
          ? (document.base?.code_labels?.[field] ?? undefined)
          : undefined,
      provenance: document.field_provenance[`details.${field}`],
      availability: document.source_availability[`details.${field}`],
      hasOriginal:
        document.base !== null && Object.hasOwn(document.overrides, field),
      original: document.base?.details[field],
    })
  )
  const resident = {
    field: 'resident_count',
    value: document.effective.scenario_inputs.resident_count,
    provenance: document.field_provenance['scenario_inputs.resident_count'],
    availability:
      document.source_availability['scenario_inputs.resident_count'],
    presence: !Object.hasOwn(document.scenario_inputs, 'resident_count')
      ? 'absent'
      : document.scenario_inputs.resident_count === null
        ? 'unknown'
        : 'provided',
  } as const
  const personal: SavedDetailRow[] = Object.entries(
    document.effective.scenario_inputs
  )
    .filter(([field]) => field !== 'resident_count' && field !== 'systems')
    .map(([field, value]) => ({
      field,
      value:
        value && typeof value === 'object'
          ? 'grade' in value
            ? `${value.grade} (${value.scale})`
            : 'year' in value ? value.year : undefined
          : field === 'annual_maintenance_charge_eur_cents' &&
              typeof value === 'number'
            ? formatEuroCents(value, language)
            : value,
      unit:
        field === 'annual_maintenance_charge_eur_cents' ? 'EUR/a' : undefined,
      provenance: document.field_provenance[`scenario_inputs.${field}`],
      availability: document.source_availability[`scenario_inputs.${field}`],
    }))
  return { details, resident, personal }
}

export const SAVED_FIELD_LABELS = new Set([
  'permanent_building_identifier',
  'property_identifier',
  'address_key',
  'address_fin',
  'postal_code',
  'postal_office_fin',
  'construction_year',
  'completion_date',
  'main_purpose',
  'heating_method',
  'heating_energy_source',
  'number_of_storeys',
  'apartment_count',
  'floor_area',
  'total_area',
  'gross_floor_area',
  'heated_net_area',
  'volume',
  'ventilation_type_id',
  'ventilation_description',
  'ventilation_category',
  'resident_count',
  'personal_energy_class',
  'personal_energy_class_date',
  'apartment_studio_count',
  'apartment_two_room_count',
  'apartment_three_room_count',
  'apartment_four_plus_room_count',
  'annual_maintenance_charge_eur_cents',
  'certificate_id',
  'building_identifier',
  'version',
  'signed_at',
  'valid_until',
  'inspection_date',
  'energy_class',
  'previous_class',
  'class_scale_year',
  'history_count',
  'ventilation_type_label_fi',
  'ventilation_type_label_sv',
  'ventilation_description_fi',
  'ventilation_description_sv',
  'recommendations_fi',
  'recommendations_sv',
  'publication_comparison',
  'imported_at',
  'source',
  'heated_net_area_m2',
  'total_kwh_year',
  'completeness',
  'electricity',
  'district_heat',
  'district_cooling',
  'fossil_fuel',
  'renewable_fuel',
  'other',
  'modeled_energy_class',
  'modeled_energy_e_value',
  'reason',
  'area_source',
  'is_energy_class_modeled',
  'energy_class_year',
  'generated_at',
  'total',
  'heat',
  'elec',
  'captured_at',
  'source_observed_at',
  'longitude',
  'latitude',
  'resolved_at',
  'main',
  'ryhti_building',
  'ryhti_address',
  'ryhti_polygon',
  'certificate',
  'code_catalog',
  'upstream_modified_at',
  'source_field',
])
