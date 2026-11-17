import { UTILITIES_PATH, UTILITIES_PROVENANCE_PATHS } from './utilities'
import { equalPersonalValue } from './personalValue'
import { SYSTEMS_PATH, SYSTEMS_PROVENANCE_PATHS } from './hvac'
import { SavedBuildingError } from './errors'
import {
  SavedBuildingV1Schema,
  SavedBuildingV2Schema,
  SavedBuildingV3Schema,
  SavedBuildingV5Schema,
  SavedBuildingPageV5Schema,
  SavedBuildingPageV3Schema,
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
    value.schema_version === 5
      ? SavedBuildingV5Schema
      : typeof value === 'object' &&
          value !== null &&
          'schema_version' in value &&
          value.schema_version === 3
        ? SavedBuildingV3Schema
        : typeof value === 'object' &&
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
      !equalPersonalValue(effective, personal) ||
      (document.schema_version !== 1 &&
        (provenance?.origin !== 'user' ||
          provenance.is_override !== true ||
          provenance.status !==
            (personal === null ? 'user_unknown' : 'available')))
    )
      throw new SavedBuildingError('contract')
  }
  if (document.schema_version === 3 || document.schema_version === 5) {
    const systems = document.scenario_inputs.systems
    if (
      !equalPersonalValue(
        document.effective.scenario_inputs.systems,
        systems
      ) ||
      Object.hasOwn(document.scenario_inputs, 'systems') !==
        Object.hasOwn(document.effective.scenario_inputs, 'systems')
    )
      throw new SavedBuildingError('contract')
    for (const path of SYSTEMS_PROVENANCE_PATHS) {
      const suffix = path.slice(SYSTEMS_PATH.length).split('.').filter(Boolean)
      let value: unknown = systems
      let ancestor = SYSTEMS_PATH as string
      for (const key of suffix) {
        if (value == null) break
        value = (value as Record<string, unknown>)[key]
        ancestor += '.' + key
      }
      const provenance = document.field_provenance[path],
        availability = document.source_availability[path]
      const expected =
        value === undefined
          ? 'missing'
          : value === null
            ? 'user_unknown'
            : 'available'
      const choiceGroup = [
        `${SYSTEMS_PATH}.heating.sources`,
        `${SYSTEMS_PATH}.cooling`,
        `${SYSTEMS_PATH}.ventilation`,
      ].includes(path)
      const validStatus =
        provenance &&
        (provenance.status === expected ||
          (expected === 'available' &&
            choiceGroup &&
            ['unsupported', 'source_unavailable'].includes(provenance.status)))
      if (
        !provenance ||
        !availability ||
        !validStatus ||
        availability.status !== provenance.status ||
        provenance.origin !== (value === undefined ? 'unavailable' : 'user') ||
        provenance.is_override !== (value !== undefined) ||
        (value === null &&
          (provenance.source !== ancestor ||
            (ancestor !== path &&
              !provenance.dependencies?.includes(ancestor)))) ||
        (value === undefined && provenance.reason !== 'no_personal_default')
      )
        throw new SavedBuildingError('contract')
    }
    const sources = systems?.heating?.sources ?? []
    if (document.systems_source_provenance.length !== sources.length)
      throw new SavedBuildingError('contract')
    for (const [index, source] of sources.entries()) {
      const provenance = document.systems_source_provenance[index]
      if (
        provenance.source_id !== source.source_id ||
        provenance.source_code.origin !== 'user' ||
        !['available', 'unsupported', 'source_unavailable'].includes(
          provenance.source_code.status
        ) ||
        provenance.source_code.is_override !== true ||
        provenance.source_code.source !== `${SYSTEMS_PATH}.heating.sources` ||
        provenance.share_percent.is_override !==
          (source.share_percent !== undefined) ||
        (source.share_percent !== undefined &&
          provenance.share_percent.source !==
            `${SYSTEMS_PATH}.heating.sources`) ||
        provenance.share_percent.status !==
          (source.share_percent === undefined
            ? 'missing'
            : source.share_percent === null
              ? 'user_unknown'
              : 'available') ||
        provenance.share_percent.origin !==
          (source.share_percent === undefined ? 'unavailable' : 'user')
      )
        throw new SavedBuildingError('contract')
    }
    if (
      document.systems_defaults.defaults_version !==
        (systems?.defaults_version ?? null) ||
      (systems == null && document.systems_defaults.status !== 'not_requested')
    )
      throw new SavedBuildingError('contract')
  }
  if (document.schema_version === 5) {
    const utilities = document.scenario_inputs.utilities
    if (
      !equalPersonalValue(
        utilities,
        document.effective.scenario_inputs.utilities
      ) ||
      Object.hasOwn(document.scenario_inputs, 'utilities') !==
        Object.hasOwn(document.effective.scenario_inputs, 'utilities')
    )
      throw new SavedBuildingError('contract')
    for (const path of UTILITIES_PROVENANCE_PATHS) {
      let value: unknown = utilities
      let ancestor: string = UTILITIES_PATH
      for (const key of path
        .slice(UTILITIES_PATH.length)
        .split('.')
        .filter(Boolean)) {
        if (value == null) break
        value = (value as Record<string, unknown>)[key]
        ancestor += '.' + key
      }
      const provenance = document.field_provenance[path]
      const availability = document.source_availability[path]
      const status =
        value === undefined
          ? 'missing'
          : value === null
            ? 'user_unknown'
            : 'available'
      if (
        !provenance ||
        !availability ||
        provenance.status !== status ||
        availability.status !== status ||
        availability.reason !== provenance.reason ||
        provenance.origin !== (value === undefined ? 'unavailable' : 'user') ||
        provenance.is_override !== (value !== undefined) ||
        (value !== undefined && provenance.source !== ancestor) ||
        (value === undefined && provenance.source != null) ||
        (value === null &&
          ancestor !== path &&
          !provenance.dependencies?.includes(ancestor)) ||
        (value === undefined &&
          (provenance.reason !== 'no_personal_default' ||
            availability.reason !== 'no_personal_default'))
      )
        throw new SavedBuildingError('contract')
    }
  }
  return document
}

export const parseSavedBuildingPage = (value: unknown) => {
  const result = (
    typeof value === 'object' &&
    value !== null &&
    'schema_version' in value &&
    value.schema_version === 5
      ? SavedBuildingPageV5Schema
      : typeof value === 'object' &&
          value !== null &&
          'schema_version' in value &&
          value.schema_version === 3
        ? SavedBuildingPageV3Schema
        : typeof value === 'object' &&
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
