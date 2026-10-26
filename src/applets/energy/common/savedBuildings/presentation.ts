import type {
  AvailabilityV1,
  CodeLabelV1,
  DetailsV1,
  FieldProvenanceV1,
  SavedBuildingV1,
} from './schema'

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
export const createSavedBuildingPresentation = (document: SavedBuildingV1) => {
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
  return { details, resident }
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
