import { SavedBuildingError } from './errors'
import {
  SavedBuildingV1Schema,
  SavedBuildingV2Schema,
  SavedBuildingPageV2Schema,
  SavedBuildingPageV1Schema,
  type SavedBuilding,
  type SavedBuildingSummary,
} from './schema'

export const isBuildingKey = (value: unknown): value is string => {
  if (typeof value !== 'string' || /\p{Cc}/u.test(value)) return false
  try {
    // encodeURIComponent also rejects unpaired UTF-16 surrogates.
    const bytes = encodeURIComponent(value).replace(
      /%[0-9A-F]{2}|./g,
      'x'
    ).length
    return bytes >= 1 && bytes <= 256
  } catch {
    return false
  }
}

const assertIdentity = (item: SavedBuilding | SavedBuildingSummary) => {
  const source = 'base' in item ? item.base : item.current_summary
  if (
    !isBuildingKey(item.building_key) ||
    item.revision < 1 ||
    item.last_known_summary.building_key !== item.building_key ||
    (source && source.building_key !== item.building_key) ||
    (item.base_status === 'available'
      ? !source || item.base_unavailable_reason != null
      : source !== null || !item.base_unavailable_reason)
  ) {
    throw new SavedBuildingError('contract')
  }
}

export const parseSavedBuilding = ({
  value,
  buildingKey,
}: {
  value: unknown
  buildingKey: string
}) => {
  const result = (
    typeof value === 'object' &&
    value !== null &&
    'schema_version' in value &&
    value.schema_version === 2
      ? SavedBuildingV2Schema
      : SavedBuildingV1Schema
  ).safeParse(value)
  if (!result.success || result.data.building_key !== buildingKey)
    throw new SavedBuildingError('contract')
  assertIdentity(result.data)
  const document = result.data
  if (
    document.base === null &&
    (document.effective.certificate != null ||
      document.effective.model != null ||
      document.effective.published_certificate != null)
  )
    throw new SavedBuildingError('contract')
  for (const [field, personal] of Object.entries(document.overrides)) {
    const provenance = document.field_provenance[`details.${field}`]
    if (
      document.effective.details[
        field as keyof typeof document.effective.details
      ] !== personal ||
      provenance?.origin !== 'user' ||
      provenance.is_override !== true ||
      (personal === null
        ? provenance.status !== 'user_unknown'
        : !['available', 'unsupported', 'invalid'].includes(provenance.status))
    )
      throw new SavedBuildingError('contract')
  }
  for (const [field, personal] of Object.entries(document.scenario_inputs)) {
    const effective = (
      document.effective.scenario_inputs as Record<string, unknown>
    )[field]
    const provenance = document.field_provenance[`scenario_inputs.${field}`]
    if (
      JSON.stringify(effective) !== JSON.stringify(personal) ||
      (document.schema_version === 2 &&
        (provenance?.origin !== 'user' ||
          provenance.is_override !== true ||
          provenance.status !==
            (personal === null ? 'user_unknown' : 'available')))
    )
      throw new SavedBuildingError('contract')
  }
  return document
}

export const parseSavedBuildingPage = (value: unknown) => {
  const result = (
    typeof value === 'object' &&
    value !== null &&
    'schema_version' in value &&
    value.schema_version === 2
      ? SavedBuildingPageV2Schema
      : SavedBuildingPageV1Schema
  ).safeParse(value)
  if (!result.success) throw new SavedBuildingError('contract')
  result.data.items.forEach(assertIdentity)
  return result.data
}

export const requireSavedBuildingETag = (value: string | null) => {
  if (!value || !/^"[\x21\x23-\x7e\x80-\xff]+"$/.test(value))
    throw new SavedBuildingError('contract')
  return value
}
