import type {
  EnergymapEnergyScenarioPrefix,
  EnergymapEnergyMeasure,
} from 'applets/energy/common/buildingInfo'
import type {
  FieldProvenanceV1,
  SavedBuilding,
} from 'applets/energy/common/savedBuildings/schema'
import type {
  CurrentReferenceData,
  CurrentReferenceBuildingClass,
  CurrentReferenceEnergyCarrier,
} from 'applets/energy/common/currentReferenceData'

export type BuildingType = 'dh' | 'ab'
export type HeatingSystem = EnergymapEnergyScenarioPrefix
export type Measure = EnergymapEnergyMeasure
export type AgeGroup = `agegroup_${1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9}`
export type ReferenceTuple = Readonly<{
  type: BuildingType
  age: AgeGroup
  system: HeatingSystem
  measure: Measure
}>
export type ReferenceRow = ReferenceTuple &
  Readonly<{ heat: number; elec: number; total: number }>
export type ReasonCode =
  | 'missing-input'
  | 'invalid-input'
  | 'personal-unknown'
  | 'identity-mismatch'
  | 'unsupported-purpose'
  | 'unresolved-heating'
  | 'ambiguous-heating'
  | 'conflicting-heating'
  | 'stale-heating-signal'
  | 'unsupported-tuple'
  | 'unsupported-measure'
  | 'unsupported-combination'
  | 'conflicting-replacements'
  | 'unsupported-component'
  | 'unsupported-metric'
  | 'unsupported-water'
  | 'unsupported-investment'
  | 'unsupported-payback'
  | 'unsupported-roof-insulation'
  | 'missing-factor'
  | 'incomplete-coverage'
  | 'comparison-incomplete-coverage'
  | 'comparison-nonpositive-denominator'
  | 'invalid-numerical-result'
  | 'missing-annual-area'
  | 'nonpositive-denominator'
export type Reason = Readonly<{
  code: ReasonCode
  field?: string
  selection?: readonly string[]
  component?: string
  carrier?: CurrentReferenceEnergyCarrier
  detail?: string
}>
export type Availability<T> =
  | ({ status: 'available' } & T)
  | { status: 'unavailable'; reasons: readonly Reason[] }
export type AreaBasis = Readonly<{
  sourceAreaField: 'floor_area'
  provenance: FieldProvenanceV1 | null
  isHeatedAreaProxy: true
  limitations: readonly Reason[]
}> &
  (
    | Readonly<{ kind: 'annual'; floorArea: number }>
    | Readonly<{ kind: 'perSquareMeter'; floorArea: number | null }>
  )
// This is already-effective data, not an override envelope. No merge is performed.
export type EffectiveContext = Readonly<{
  buildingKey: string
  details: Readonly<Record<string, unknown>>
  fieldProvenance: Readonly<Record<string, FieldProvenanceV1>>
  sourceAvailability: SavedBuilding['source_availability']
}>
// Bind explicit evidence to the exact current dependencies, including raw representation.
export type CurrentHeatingSignal = Readonly<{
  buildingKey: string
  system: HeatingSystem
  origin: 'explicit-current-system' | 'effective-scenario-prefix'
  snapshot: Readonly<{
    heating_energy_source: unknown
    heating_method: unknown
  }>
}>
export type ResolvedInputs = Readonly<{
  buildingKey: string
  origin: 'selected-source' | 'effective'
  type: BuildingType
  year: number
  age: AgeGroup
  system: HeatingSystem
  yearField: 'construction_year' | 'completion_date'
  heatingEvidence: 'registry-codes' | CurrentHeatingSignal['origin']
  fields: Readonly<Record<string, FieldProvenanceV1 | null>>
  sourceAvailability: EffectiveContext['sourceAvailability'] | null
  basis: AreaBasis
  referenceVersion: string
}>
export type InputResolution = Availability<{ inputs: ResolvedInputs }>
export type SelectionToken =
  | 'aahp'
  | 'solar'
  | 'windows'
  | 'gshp'
  | 'awhp'
  | 'roof-insulation'
export type CanonicalSelection = Readonly<{
  id: string
  measures: readonly string[]
}>
export type MetricSelection =
  | {
      metric: 'energy'
      components: readonly (
        | 'total'
        | 'heating'
        | 'electricity'
        | 'waterHeating'
      )[]
    }
  | { metric: 'cost' | 'co2' | 'water' | 'investment' | 'payback' }
export type MetricUnit =
  | 'kWh/year'
  | 'kWh/m²/year'
  | 'EUR/year'
  | 'EUR/m²/year'
  | 'kg CO2/year'
  | 'kg CO2/m²/year'
export type FactorProvenance = Pick<
  CurrentReferenceData,
  | 'version'
  | 'lastReviewed'
  | 'provenance'
  | 'annualEnergyCostPrices'
  | 'emissionFactors'
> &
  Readonly<{ buildingClass: CurrentReferenceBuildingClass | null }>
export type MetricValue = Readonly<{
  amount: number
  unit: MetricUnit
  basis: AreaBasis
  components: Readonly<{ heating: number; electricity: number }> | null
  heatingCarrier: CurrentReferenceEnergyCarrier
}>
export type ScenarioResult = Readonly<{
  provenance: ModelProvenance
  selection: CanonicalSelection
  originalBaseline: ReferenceTuple | null
  target: ReferenceTuple | null
  intensity: ReferenceRow | null
  compatibility: 'represented-tuple' | 'unavailable'
  result: Availability<{ value: MetricValue }>
}>
export type SavingResult = Availability<{
  baseline: number
  scenario: number
  saving: number
  savingPercent: Availability<{ value: number }>
  unit: MetricUnit
  basis: AreaBasis
}>
export type EvaluationContext = Readonly<{
  input: InputResolution
  metric: MetricSelection
  factors?: CurrentReferenceData
}>
export type ModelProvenance = Readonly<{
  metric: MetricSelection
  sourceProvenance: string
  input: InputResolution
  referenceVersion: string
  schemaVersion: number
  sources: readonly Readonly<{ type: string; file: string; sha256: string }>[]
  factors: FactorProvenance
  limitations: readonly string[]
}>
export type CandidateResult = Readonly<{
  scenario: ScenarioResult
  saving: SavingResult
}>
export type Recommendation = Readonly<{
  status: 'recommended' | 'no-positive-improvement' | 'unavailable'
  reasons: readonly Reason[]
  baseline: ScenarioResult
  candidates: readonly CandidateResult[]
  coverage: { eligible: number; complete: number; isComplete: boolean }
  winner: CandidateResult | null
  provenance: ModelProvenance
}>
export type OverallRecommendation = Readonly<{
  status: Recommendation['status']
  winner: Readonly<{ selection: CanonicalSelection; score: number }> | null
  evidence: readonly (Readonly<{ metric: 'energy' | 'cost' | 'co2' }> &
    (
      | { status: 'included' }
      | { status: 'excluded'; reasons: readonly Reason[] }
    ))[]
  reasons: readonly Reason[]
}>
export type ComparisonScenario = Readonly<{
  selection: CanonicalSelection
  calculation: 'exact' | 'estimate' | 'unavailable'
  contributors: readonly CanonicalSelection[]
  normalized: Availability<{ value: MetricValue }>
  annual?: Availability<{ value: MetricValue }>
  change: Availability<{
    value: number
    direction: 'decrease' | 'increase' | 'unchanged'
  }>
}>
export type Comparison = Readonly<{
  baseline: Readonly<{
    normalized: Availability<{ value: MetricValue }>
    annual?: Availability<{ value: MetricValue }>
  }>
  a: ComparisonScenario
  b: ComparisonScenario
  provenance: ModelProvenance
}>
