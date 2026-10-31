// Deterministic dev/test presentation data. Never used by the product read path.
import examples from './owner-contract.json'
import { parseSavedBuilding } from '../contract'

export const sourceBackedSavedBuilding = () => {
  const value = JSON.parse(JSON.stringify(examples.owner_saved))
  value.display_name = 'Personal home'
  value.base.details.floor_area = 140
  value.base.details.total_area = 180
  value.effective.certificate = {
    certificate_id: 'selected-2026',
    energy_class: 'B',
    heated_net_area: 120,
    class_scale_year: 2018,
    publication_comparison: 'differs',
    field_availability: {},
  }
  value.effective.published_certificate = {
    source: 'main',
    energy_class: 'D',
    heated_net_area: 99,
    field_availability: {},
  }
  value.effective.model = {
    context: 'source_based_not_recalculated',
    modeled_energy_class: 'C',
    modeled_energy_e_value: 150,
    generated_at: null,
    field_availability: {},
    consumption_scenarios: {
      oil: {
        default: {
          total: { status: 'available', value: 0, unit: 'kWh/m²/year' },
        },
      },
    },
  }
  value.effective.model_input_divergence = ['details.floor_area']
  return parseSavedBuilding({ value, buildingKey: value.building_key })
}

export const historicalSavedBuilding = () => {
  const value = sourceBackedSavedBuilding()
  value.display_name = 'Historical home'
  value.base = null
  value.base_status = 'unavailable'
  value.base_unavailable_reason = 'missing'
  value.effective.certificate = null
  value.effective.published_certificate = null
  value.effective.model = null
  for (const field of Object.keys(
    value.effective.details
  ) as (keyof typeof value.effective.details)[]) {
    if (!Object.hasOwn(value.overrides, field))
      Object.assign(value.effective.details, { [field]: null })
  }
  value.effective.scenario_inputs = { resident_count: null }
  value.scenario_inputs = { resident_count: null }
  return parseSavedBuilding({ value, buildingKey: value.building_key })
}

// Representation-only test upgrade; genuine v1 fixtures above remain unchanged.
export const personalV2SavedBuilding = () => {
  const value = sourceBackedSavedBuilding()
  return {
    ...value,
    schema_version: 2 as const,
    document_schema_version: 2 as const,
    input_status: {
      property: {
        policy_version: 'property-required-inputs-2026-10-29' as const,
        saveable: true as const,
        completeness: 'incomplete' as const,
        missing_paths: ['details.heating_method' as const],
        unavailable_paths: [],
      },
    },
  }
}
