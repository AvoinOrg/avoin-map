import {
  formatYearFromDate,
  getCodeProperty,
  getNumberProperty,
} from 'applets/energy/common/buildingInfoEvidence'
import type { SavedBuilding } from 'applets/energy/common/savedBuildings/schema'
import type { EnergymapSelectedBuilding } from 'applets/energy/common/types'
import {
  lookupReference,
  RENOVATION_REFERENCE,
  resolveAgeGroup,
} from './reference'
import type {
  CurrentHeatingSignal,
  EffectiveContext,
  HeatingSystem,
  InputResolution,
  Reason,
} from './types'

export const effectiveContextFromSavedBuilding = (
  document: SavedBuilding
): EffectiveContext => ({
  buildingKey: document.building_key,
  details: document.effective.details,
  fieldProvenance: document.field_provenance,
  sourceAvailability: document.source_availability,
})

// Only call on a validated current saved response. Draft previews must never carry
// this hint forward; its dependency snapshot will reject changed heating fields.
export const heatingSignalFromSavedBuilding = (
  document: SavedBuilding
): CurrentHeatingSignal | undefined => {
  const prefix = document.effective.scenario_prefix
  const dependencies = ['heating_energy_source', 'heating_method'] as const
  if (
    !prefix ||
    dependencies.some(
      (field) =>
        document.field_provenance[`details.${field}`]?.status !== 'available' ||
        document.effective.details[field] == null
    ) ||
    document.effective.model_input_divergence?.some((field) =>
      dependencies.some((dependency) => field === `details.${dependency}`)
    )
  )
    return undefined
  return {
    buildingKey: document.building_key,
    system: prefix,
    origin: 'effective-scenario-prefix',
    snapshot: {
      heating_energy_source: document.effective.details.heating_energy_source,
      heating_method: document.effective.details.heating_method,
    },
  }
}

export const resolveRenovationInputs = ({
  selectedBuilding,
  effectiveContext,
  currentHeating,
}: {
  selectedBuilding?: EnergymapSelectedBuilding | null
  effectiveContext?: EffectiveContext
  currentHeating?: CurrentHeatingSignal
}): InputResolution => {
  const buildingKey =
    selectedBuilding?.buildingKey ?? effectiveContext?.buildingKey
  if (!buildingKey)
    return {
      status: 'unavailable',
      reasons: [{ code: 'missing-input', field: 'selectedBuilding' }],
    }
  if (
    (effectiveContext && effectiveContext.buildingKey !== buildingKey) ||
    (currentHeating && currentHeating.buildingKey !== buildingKey)
  ) {
    return {
      status: 'unavailable',
      reasons: [{ code: 'identity-mismatch', field: 'buildingKey' }],
    }
  }
  const properties =
    effectiveContext?.details ?? selectedBuilding?.properties ?? {}
  const provenance = (field: string) =>
    effectiveContext?.fieldProvenance[`details.${field}`] ?? null
  const fieldIssue = (field: string): Reason | null => {
    const p = provenance(field)
    if (
      p?.status === 'user_unknown' ||
      (p?.origin === 'user' && properties[field] === null)
    )
      return { code: 'personal-unknown', field }
    if (p?.status === 'invalid') return { code: 'invalid-input', field }
    if (p && !['available', 'unsupported'].includes(p.status))
      return { code: 'missing-input', field, detail: p.status }
    return null
  }
  const missingOrInvalid = (field: string): Reason =>
    fieldIssue(field) ?? {
      code:
        properties[field] == null || properties[field] === ''
          ? 'missing-input'
          : 'invalid-input',
      field,
    }
  const reasons: Reason[] = []
  const purpose = getCodeProperty(properties, 'main_purpose')
  const type = purpose === '05' ? 'dh' : purpose === '06' ? 'ab' : null
  const purposeIssue = fieldIssue('main_purpose')
  if (purposeIssue || !type)
    reasons.push(
      purposeIssue ??
        (purpose === null
          ? missingOrInvalid('main_purpose')
          : {
              code: 'unsupported-purpose',
              field: 'main_purpose',
              detail: purpose,
            })
    )

  let year = getNumberProperty(properties, 'construction_year')
  let yearField: 'construction_year' | 'completion_date' = 'construction_year'
  const yearIssue = fieldIssue(yearField)
  const explicitYearInvalid =
    properties.construction_year != null &&
    properties.construction_year !== '' &&
    (year === null || resolveAgeGroup(year) === null)
  const personalYearBlocksFallback =
    provenance(yearField)?.origin === 'user' &&
    (yearIssue !== null || year === null || resolveAgeGroup(year) === null)
  if (
    (year === null || resolveAgeGroup(year) === null) &&
    !personalYearBlocksFallback
  ) {
    yearField = 'completion_date'
    const fromDate = fieldIssue(yearField)
      ? null
      : formatYearFromDate(properties.completion_date)
    year = fromDate === null ? null : Number(fromDate)
  }
  const age = year === null ? null : resolveAgeGroup(year)
  if (personalYearBlocksFallback || !age || fieldIssue(yearField))
    reasons.push(
      personalYearBlocksFallback
        ? (yearIssue ?? missingOrInvalid('construction_year'))
        : missingOrInvalid(yearField)
    )

  if (!age && !personalYearBlocksFallback && explicitYearInvalid)
    reasons.push({ code: 'invalid-input', field: 'construction_year' })

  const source = getCodeProperty(properties, 'heating_energy_source')
  const method = getCodeProperty(properties, 'heating_method')
  const heatingIssues = ['heating_energy_source', 'heating_method']
    .map(fieldIssue)
    .filter((r): r is Reason => r !== null)
  let system: HeatingSystem | null = null
  if (source === '01') system = 'distr'
  if (source === '02') system = 'oil'
  if (source === '07') system = 'wood'
  if (source === '09') system = 'gshp'
  if (source === '04' && method === '01') system = 'elecb'
  if (source === '04' && method === '03') system = 'delec'
  let heatingEvidence: 'registry-codes' | CurrentHeatingSignal['origin'] =
    'registry-codes'
  if (heatingIssues.length) reasons.push(...heatingIssues)
  else if (currentHeating) {
    if (
      currentHeating.snapshot.heating_energy_source !==
        properties.heating_energy_source ||
      currentHeating.snapshot.heating_method !== properties.heating_method
    ) {
      reasons.push({ code: 'stale-heating-signal', field: 'heating' })
    } else if (system !== null && system !== currentHeating.system) {
      reasons.push({ code: 'conflicting-heating', field: 'heating' })
    } else {
      system = currentHeating.system
      heatingEvidence = currentHeating.origin
    }
  } else if (system === null) {
    reasons.push({
      code:
        source === null
          ? 'missing-input'
          : source === '04' || source === '10'
            ? 'ambiguous-heating'
            : 'unresolved-heating',
      field: 'heating_energy_source',
    })
  }
  const areaIssue = fieldIssue('floor_area')
  const area = areaIssue ? null : getNumberProperty(properties, 'floor_area')
  const validArea = area !== null && area > 0
  if (
    type &&
    age &&
    system &&
    !lookupReference({ type, age, system, measure: 'default' })
  )
    reasons.push({ code: 'unsupported-tuple', field: 'heating' })
  if (reasons.length || !type || year === null || !age || !system)
    return { status: 'unavailable', reasons }
  return {
    status: 'available',
    inputs: {
      buildingKey,
      type,
      year,
      age,
      system,
      heatingEvidence,
      yearField,
      referenceVersion: RENOVATION_REFERENCE.version,
      origin: effectiveContext ? 'effective' : 'selected-source',
      sourceAvailability: effectiveContext?.sourceAvailability ?? null,
      fields: Object.fromEntries(
        [
          'main_purpose',
          'construction_year',
          'completion_date',
          'heating_energy_source',
          'heating_method',
          'floor_area',
        ].map((field) => [field, provenance(field)])
      ),
      basis: {
        ...(validArea
          ? { kind: 'annual' as const, floorArea: area }
          : { kind: 'perSquareMeter' as const, floorArea: area }),
        sourceAreaField: 'floor_area',
        provenance: provenance('floor_area'),
        isHeatedAreaProxy: true,
        limitations: validArea
          ? []
          : [
              { code: 'missing-annual-area', field: 'floor_area' },
              areaIssue ?? missingOrInvalid('floor_area'),
            ],
      },
    },
  }
}
