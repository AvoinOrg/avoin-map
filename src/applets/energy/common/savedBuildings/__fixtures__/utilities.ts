import examples from './personal-v5.json'
import { UTILITIES_PATH, UTILITIES_PROVENANCE_PATHS } from '../utilities'
import { parseSavedBuilding } from '../contract'

// Rebuild deterministic v5 read attribution after a simulated sparse server edit.
export const utilityDocument = (utilities?: unknown, revision = 1) => {
  const document = JSON.parse(JSON.stringify(examples.owner_read))
  document.revision = revision
  for (const inputs of [
    document.scenario_inputs,
    document.effective.scenario_inputs,
  ]) {
    if (utilities === undefined) delete inputs.utilities
    else inputs.utilities = utilities
  }
  for (const path of UTILITIES_PROVENANCE_PATHS) {
    let value = utilities
    let ancestor: string = UTILITIES_PATH
    for (const key of path
      .slice(UTILITIES_PATH.length)
      .split('.')
      .filter(Boolean)) {
      if (value == null) break
      value = (value as Record<string, unknown>)[key]
      ancestor += '.' + key
    }
    const status =
      value === undefined
        ? 'missing'
        : value === null
          ? 'user_unknown'
          : 'available'
    const reason = value === undefined ? 'no_personal_default' : null
    document.field_provenance[path] = {
      status,
      reason,
      origin: value === undefined ? 'unavailable' : 'user',
      source: value === undefined ? null : ancestor,
      is_override: value !== undefined,
      dependencies: value === null && ancestor !== path ? [ancestor] : [],
    }
    document.source_availability[path] = { status, reason }
  }
  return document
}
export const acceptedUtilities = (utilities?: unknown, revision = 1) => {
  const value = utilityDocument(utilities, revision)
  const document = parseSavedBuilding({
    value,
    buildingKey: value.building_key,
  })
  return { document, etag: `"ub1:${document.saved_id}:${document.revision}"` }
}
