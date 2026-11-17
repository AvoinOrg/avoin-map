import type { DraftEntry } from '../controller'
import { createPreview, dirtyPaths } from '../controller'
import { type PersonalValues, type WritablePath } from '../fields'
import { PROPERTY_REQUIRED_PATHS } from 'applets/energy/common/savedBuildings/schema'
import type { PurposeCatalog } from './catalog'

export const PROPERTY_PATHS = [
  'display_name',
  'overrides.main_purpose',
  'overrides.construction_year',
  'scenario_inputs.personal_energy_class',
  'scenario_inputs.personal_energy_class_date',
  'scenario_inputs.resident_count',
  'scenario_inputs.apartment_studio_count',
  'scenario_inputs.apartment_two_room_count',
  'scenario_inputs.apartment_three_room_count',
  'scenario_inputs.apartment_four_plus_room_count',
  'scenario_inputs.annual_maintenance_charge_eur_cents',
] as const satisfies readonly WritablePath[]
export type PropertyPath = (typeof PROPERTY_PATHS)[number]

export { parseEuroCents, formatEuroCents, parsePropertyInput } from './inputs'
export const validateProperty = (
  values: Readonly<PersonalValues>,
  catalog: PurposeCatalog | null
) => {
  const code = values['overrides.main_purpose']
  return code != null &&
    !catalog?.choices.some(
      (choice) => choice.code === code && choice.selectable
    )
    ? (['overrides.main_purpose'] as const)
    : []
}
// The two systems-owned dependencies are existing floor_area (registry m²) and
// heating_method. They are read here and never owned/edited by this section.
export const propertyCompletion = (
  entry: DraftEntry,
  catalog: PurposeCatalog | null
) => {
  const requiredOverrides = PROPERTY_REQUIRED_PATHS.map(
    (path) => path.replace('details.', 'overrides.') as WritablePath
  )
  if (
    entry.baseline &&
    entry.baseline.document.schema_version !== 1 &&
    (entry.baseline.document.schema_version === 3 ||
      entry.baseline.document.schema_version === 5 ||
      catalog) &&
    !dirtyPaths(entry, requiredOverrides).length
  )
    return entry.baseline.document.input_status.property
  const preview = createPreview(entry)
  const missing_paths: string[] = [],
    unavailable_paths: string[] = []
  for (const path of PROPERTY_REQUIRED_PATHS) {
    const leaf = path.slice(8) as keyof typeof preview.details
    const override = path.replace('details.', 'overrides.') as WritablePath
    const value = preview.details[leaf]
    const provenance = preview.provenance[path]
    if (
      entry.buffers?.[override]?.invalid ||
      !provenance ||
      [
        'source_unavailable',
        'not_projected',
        'invalid',
        'unsupported',
      ].includes(provenance.status)
    ) {
      unavailable_paths.push(path)
    } else if (value == null) missing_paths.push(path)
    else if (
      path === 'details.main_purpose' &&
      !catalog?.choices.some((c) => c.code === value && c.selectable)
    )
      unavailable_paths.push(path)
  }
  return {
    completeness: unavailable_paths.length
      ? ('unavailable' as const)
      : missing_paths.length
        ? ('incomplete' as const)
        : ('complete' as const),
    missing_paths,
    unavailable_paths,
  }
}
