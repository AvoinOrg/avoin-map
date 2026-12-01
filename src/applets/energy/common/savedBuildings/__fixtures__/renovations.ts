import examples from './personal-v5.json'
import { RENOVATIONS_PATH, RENOVATIONS_PROVENANCE_PATHS } from '../utilities'
import { parseSavedBuilding } from '../contract'

export const renovationDocument = (renovations?: unknown, revision = 1) => {
  const document = JSON.parse(JSON.stringify(examples.owner_read))
  document.revision = revision
  for (const inputs of [
    document.scenario_inputs,
    document.effective.scenario_inputs,
  ]) {
    if (renovations === undefined) delete inputs.renovations
    else inputs.renovations = renovations
  }
  for (const path of RENOVATIONS_PROVENANCE_PATHS) {
    let value = renovations
    let ancestor: string = RENOVATIONS_PATH
    for (const key of path
      .slice(RENOVATIONS_PATH.length)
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

export const acceptedRenovations = (renovations?: unknown, revision = 1) => {
  const value = renovationDocument(renovations, revision)
  const document = parseSavedBuilding({
    value,
    buildingKey: value.building_key,
  })
  return { document, etag: `"ub1:${document.saved_id}:${document.revision}"` }
}
