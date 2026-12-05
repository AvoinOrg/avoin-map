import {
  calculateCurrentReferenceAnnualWater,
  deriveCurrentReferenceResidentCount,
} from 'applets/energy/common/currentReferenceCalculations'
import {
  effectiveContextFromSavedBuilding,
  heatingSignalFromSavedBuilding,
  resolveRenovationInputs,
} from 'applets/energy/common/renovation/input'
import type { SavedBuilding } from './schema'
import { UTILITY_FIELDS, utilityValue } from './utilities'

// Resolve the reference model from accepted effective purpose, construction
// year, heating source and method, and registry floor area with their provenance.
// The certificate carries its own consumption area and dates. Published model
// facts, HVAC declarations and completed work retain their source context.
export const resolveSavedReportInput = (document: SavedBuilding) =>
  resolveRenovationInputs({
    effectiveContext: effectiveContextFromSavedBuilding(document),
    currentHeating: heatingSignalFromSavedBuilding(document),
  })

// Apply the residential occupancy default only for an unanswered count.
// The separately stored supplied-water observation has its own basis and year.
export const resolveSavedReportWater = (document: SavedBuilding) => {
  const { effective, field_provenance: provenance } = document
  const personal = document.scenario_inputs.resident_count
  const applicable = effective.resident_count_applicability === 'residential'
  const areaProvenance = provenance['details.floor_area']
  const defaultCount = deriveCurrentReferenceResidentCount(
    areaProvenance?.status === 'available' || !areaProvenance
      ? effective.details.floor_area
      : undefined
  )
  const count = applicable
    ? personal === undefined && defaultCount.status === 'complete'
      ? defaultCount.residentCount
      : personal
    : undefined
  return {
    count,
    applicable,
    personal: personal !== undefined,
    estimate: calculateCurrentReferenceAnnualWater(count),
  }
}

// Observations are whole-building annual values, each with its own optional
// date. A numeric zero, explicit unknown and an unanswered field stay distinct.
export const savedReportObservations = (document: SavedBuilding) => {
  const utilities = document.scenario_inputs.utilities
  return UTILITY_FIELDS.filter((field) => field.leaf !== 'calendar_year').map(
    (field) => ({
      field,
      amount: utilityValue(utilities, field),
      year: utilities?.[field.group]?.calendar_year,
    })
  )
}
