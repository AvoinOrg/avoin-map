import {
  aggregateCompleteCurrentReferenceTotal,
  applyCurrentReferenceFactorToEnergy,
  resolveCurrentReferenceCarrier,
} from 'applets/energy/common/currentReferenceCalculations'
import { CURRENT_REFERENCE_DATA } from 'applets/energy/common/currentReferenceData'
import type { CurrentReferenceAppliedFactorResult } from 'applets/energy/common/currentReferenceCalculations'
import { lookupReference, RENOVATION_REFERENCE } from './reference'
import type {
  Availability,
  CandidateResult,
  CanonicalSelection,
  Comparison,
  EvaluationContext,
  InputResolution,
  MetricUnit,
  MetricValue,
  ModelProvenance,
  OverallRecommendation,
  Reason,
  Recommendation,
  ReferenceRow,
  ReferenceTuple,
  ResolvedInputs,
  SavingResult,
  ScenarioResult,
} from './types'

const LIMITATIONS = [
  'ida-ice-archetype-modeled-estimate-not-measured-validation',
  'source-intensity-per-heated-square-meter',
  'registry-floor-area-is-a-heated-area-proxy',
  'building-condition-unverified',
  'distribution-equipment-space-roof-ground-site-feasibility-unverified',
  'operational-fossil-accounting-not-lifecycle-emissions',
  'running-energy-cost-not-investment-or-payback-advice',
] as const
const compareIds = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0)
const unavailable = (
  ...reasons: Reason[]
): { status: 'unavailable'; reasons: readonly Reason[] } => ({
  status: 'unavailable',
  reasons,
})

export const canonicalizeSelection = (
  selection: readonly string[]
): CanonicalSelection => {
  const measures = [...new Set(selection)].sort(compareIds)
  return {
    measures,
    id: measures.length ? JSON.stringify(measures) : 'baseline',
  }
}
const baselineTuple = (input: ResolvedInputs): ReferenceTuple => ({
  type: input.type,
  age: input.age,
  system: input.system,
  measure: 'default',
})

export const resolveScenario = ({
  inputs,
  selection,
}: {
  inputs: ResolvedInputs
  selection: readonly string[]
}): Availability<{ tuple: ReferenceTuple; row: ReferenceRow }> & {
  selection: CanonicalSelection
} => {
  const canonical = canonicalizeSelection(selection)
  const selected = canonical.measures
  const reasons: Reason[] = []
  const replacements = selected.filter((s) => s === 'gshp' || s === 'awhp')
  const additions = selected.filter((s) =>
    ['aahp', 'solar', 'windows'].includes(s)
  )
  for (const token of selected) {
    if (token === 'roof-insulation')
      reasons.push({ code: 'unsupported-roof-insulation', selection: selected })
    else if (!['gshp', 'awhp', 'aahp', 'solar', 'windows'].includes(token))
      reasons.push({
        code: 'unsupported-measure',
        selection: selected,
        detail: token,
      })
  }
  if (replacements.length > 1)
    reasons.push({ code: 'conflicting-replacements', selection: selected })
  if (additions.length > 1)
    reasons.push({ code: 'unsupported-combination', selection: selected })
  if (reasons.length)
    return { ...unavailable(...reasons), selection: canonical }
  const tuple: ReferenceTuple = {
    ...baselineTuple(inputs),
    system: (replacements[0] as 'gshp' | 'awhp' | undefined) ?? inputs.system,
    measure:
      (additions[0] as 'aahp' | 'solar' | 'windows' | undefined) ?? 'default',
  }
  const row = lookupReference(tuple)
  return row
    ? { status: 'available', tuple, row, selection: canonical }
    : {
        ...unavailable({ code: 'unsupported-tuple', selection: selected }),
        selection: canonical,
      }
}

export const enumerateRecommendationSelections = (
  inputs: ResolvedInputs
): readonly CanonicalSelection[] => {
  const selections: string[][] = [['aahp'], ['solar'], ['windows']]
  for (const system of ['gshp', 'awhp']) {
    // Same-system replacements duplicate current-system additions/baseline.
    if (system !== inputs.system)
      for (const addition of [null, 'aahp', 'solar', 'windows'])
        selections.push(addition ? [system, addition] : [system])
  }
  return selections
    .flatMap((selection) => {
      const resolved = resolveScenario({ inputs, selection })
      return resolved.status === 'available' ? [resolved.selection] : []
    })
    .sort((a, b) => compareIds(a.id, b.id))
}

const provenanceFor = (context: EvaluationContext): ModelProvenance => {
  const factors = context.factors ?? CURRENT_REFERENCE_DATA
  return {
    input: context.input,
    metric: context.metric,
    sourceProvenance: RENOVATION_REFERENCE.sourceProvenance,
    referenceVersion: RENOVATION_REFERENCE.version,
    schemaVersion: RENOVATION_REFERENCE.schemaVersion,
    sources: RENOVATION_REFERENCE.sources,
    factors: {
      buildingClass:
        context.input.status === 'available'
          ? context.input.inputs.type === 'dh'
            ? 'detachedHouse'
            : 'apartmentBuilding'
          : null,
      version: factors.version,
      lastReviewed: factors.lastReviewed,
      provenance: factors.provenance,
      annualEnergyCostPrices: factors.annualEnergyCostPrices,
      emissionFactors: factors.emissionFactors,
    },
    limitations: LIMITATIONS,
  }
}

const metricIssue = (context: EvaluationContext): Reason | null => {
  const metric = context.metric
  if (metric.metric === 'water') return { code: 'unsupported-water' }
  if (metric.metric === 'investment') return { code: 'unsupported-investment' }
  if (metric.metric === 'payback') return { code: 'unsupported-payback' }
  if (metric.metric === 'energy') {
    const components = [...new Set(metric.components)]
    if (
      !components.length ||
      components.some(
        (c) => !['total', 'heating', 'electricity'].includes(c)
      ) ||
      (components.includes('total') && components.length !== 1)
    )
      return { code: 'unsupported-component', selection: components }
  } else if (metric.metric !== 'cost' && metric.metric !== 'co2')
    return { code: 'unsupported-metric' }
  return null
}

const scaleIntensity = ({
  intensity,
  scale,
}: {
  intensity: number
  scale: number
}): number | null => {
  const value = intensity * scale
  return Number.isFinite(value) &&
    value >= 0 &&
    !(value === 0 && intensity > 0 && scale > 0)
    ? value
    : null
}
const evaluateMetric = ({
  row,
  context,
  inputs,
}: {
  row: ReferenceRow
  context: EvaluationContext
  inputs: ResolvedInputs
}): Availability<{ value: MetricValue }> => {
  const issue = metricIssue(context)
  if (issue) return unavailable(issue)
  const { metric } = context.metric
  const scale = inputs.basis.kind === 'annual' ? inputs.basis.floorArea : 1
  const carrier = resolveCurrentReferenceCarrier(row.system)
  if (carrier.status !== 'supported')
    return unavailable({ code: 'unresolved-heating' })
  const annual = inputs.basis.kind === 'annual'
  const unit: MetricUnit =
    metric === 'energy'
      ? annual
        ? 'kWh/year'
        : 'kWh/m²/year'
      : metric === 'cost'
        ? annual
          ? 'EUR/year'
          : 'EUR/m²/year'
        : annual
          ? 'kg CO2/year'
          : 'kg CO2/m²/year'
  const complete = (
    amount: number,
    components: MetricValue['components']
  ): Availability<{ value: MetricValue }> =>
    Number.isFinite(amount) && amount >= 0
      ? {
          status: 'available',
          value: {
            amount,
            components,
            unit,
            basis: inputs.basis,
            heatingCarrier: carrier.value,
          },
        }
      : unavailable({ code: 'invalid-numerical-result' })
  if (context.metric.metric === 'energy') {
    const components = context.metric.components
    const intensity = components.includes('total')
      ? row.total
      : (components.includes('heating') ? row.heat : 0) +
        (components.includes('electricity') ? row.elec : 0)
    const amount = scaleIntensity({ intensity, scale })
    return amount === null
      ? unavailable({ code: 'invalid-numerical-result' })
      : complete(amount, null)
  }
  const heat = scaleIntensity({ intensity: row.heat, scale })
  const elec = scaleIntensity({ intensity: row.elec, scale })
  if (heat === null || elec === null)
    return unavailable({ code: 'invalid-numerical-result' })
  const factors = context.factors ?? CURRENT_REFERENCE_DATA
  const byCarrier =
    metric === 'cost'
      ? factors.annualEnergyCostPrices.byBuildingClass[
          inputs.type === 'dh' ? 'detachedHouse' : 'apartmentBuilding'
        ]
      : factors.emissionFactors.byCarrier
  const heating = applyCurrentReferenceFactorToEnergy({
    component: 'heating',
    energyKwh: heat,
    factorPerMwh: byCarrier[carrier.value],
  })
  const electricity = applyCurrentReferenceFactorToEnergy({
    component: 'electricity',
    energyKwh: elec,
    factorPerMwh: byCarrier.electricity,
  })
  const total = aggregateCompleteCurrentReferenceTotal({ heating, electricity })
  if (total.status !== 'complete') {
    const factorReason = (
      result: CurrentReferenceAppliedFactorResult,
      component: string
    ): Reason[] =>
      result.status === 'complete'
        ? []
        : [
            {
              code:
                [
                  'non-finite-result',
                  'non-representable-result',
                  'non-finite-input',
                ].includes(result.reason) && result.field !== 'factorPerMwh'
                  ? 'invalid-numerical-result'
                  : 'missing-factor',
              component,
              carrier: component === 'heating' ? carrier.value : 'electricity',
              detail: result.reason,
            },
          ]
    const reasons = [
      ...factorReason(heating, 'heating'),
      ...factorReason(electricity, 'electricity'),
    ]
    return unavailable(
      ...(reasons.length
        ? reasons
        : [{ code: 'invalid-numerical-result' as const }])
    )
  }
  return complete(total.total, {
    heating: total.heating,
    electricity: total.electricity,
  })
}

export const evaluateScenario = ({
  context,
  selection,
}: {
  context: EvaluationContext
  selection: readonly string[]
}): ScenarioResult => {
  const canonical = canonicalizeSelection(selection)
  const issue = metricIssue(context)
  if (context.input.status !== 'available')
    return {
      provenance: provenanceFor(context),
      selection: canonical,
      originalBaseline: null,
      target: null,
      intensity: null,
      compatibility: 'unavailable',
      result: unavailable(...context.input.reasons, ...(issue ? [issue] : [])),
    }
  const inputs = context.input.inputs
  const resolved = resolveScenario({ inputs, selection })
  return {
    provenance: provenanceFor(context),
    selection: canonical,
    originalBaseline: baselineTuple(inputs),
    target: resolved.status === 'available' ? resolved.tuple : null,
    intensity: resolved.status === 'available' ? resolved.row : null,
    compatibility:
      resolved.status === 'available' ? 'represented-tuple' : 'unavailable',
    result:
      resolved.status === 'available'
        ? evaluateMetric({ row: resolved.row, context, inputs })
        : unavailable(...resolved.reasons, ...(issue ? [issue] : [])),
  }
}

export const calculatePercentage = ({
  difference,
  denominator,
}: {
  difference: number
  denominator: number
}): Availability<{ value: number }> => {
  if (!Number.isFinite(difference) || !Number.isFinite(denominator))
    return unavailable({ code: 'invalid-numerical-result' })
  if (denominator <= 0) return unavailable({ code: 'nonpositive-denominator' })
  const value = (difference / denominator) * 100
  return Number.isFinite(value) && !(value === 0 && difference !== 0)
    ? { status: 'available', value }
    : unavailable({ code: 'invalid-numerical-result' })
}
const savingBetween = ({
  baseline,
  scenario,
}: {
  baseline: ScenarioResult
  scenario: ScenarioResult
}): SavingResult => {
  if (
    baseline.result.status === 'unavailable' ||
    scenario.result.status === 'unavailable'
  )
    return unavailable(
      ...(baseline.result.status === 'unavailable'
        ? baseline.result.reasons
        : []),
      ...(scenario.result.status === 'unavailable'
        ? scenario.result.reasons
        : [])
    )
  const x0 = baseline.result.value
  const xs = scenario.result.value
  const saving = x0.amount - xs.amount
  if (!Number.isFinite(saving))
    return unavailable({ code: 'invalid-numerical-result' })
  return {
    status: 'available',
    baseline: x0.amount,
    scenario: xs.amount,
    saving,
    savingPercent: calculatePercentage({
      difference: saving,
      denominator: x0.amount,
    }),
    unit: x0.unit,
    basis: x0.basis,
  }
}

// Also exported for deterministic ranking of independently evaluated fixtures.
export const rankCandidates = (
  candidates: readonly CandidateResult[]
): readonly CandidateResult[] =>
  candidates
    .filter(
      (candidate) =>
        candidate.saving.status === 'available' && candidate.saving.saving > 0
    )
    .sort((a, b) => {
      if (a.saving.status !== 'available' || b.saving.status !== 'available')
        return 0
      return (
        b.saving.saving - a.saving.saving ||
        compareIds(a.scenario.selection.id, b.scenario.selection.id)
      )
    })
export const recommendRenovations = (
  context: EvaluationContext
): Recommendation => {
  const baseline = evaluateScenario({ context, selection: [] })
  const selections =
    context.input.status === 'available'
      ? enumerateRecommendationSelections(context.input.inputs)
      : []
  const candidates = selections.map((selection) => {
    const scenario = evaluateScenario({
      context,
      selection: selection.measures,
    })
    return { scenario, saving: savingBetween({ baseline, scenario }) }
  })
  const complete = candidates.filter(
    (c) => c.saving.status === 'available'
  ).length
  const isComplete =
    baseline.result.status === 'available' && complete === candidates.length
  const ranked = rankCandidates(candidates)
  const reasons =
    baseline.result.status === 'unavailable' ? baseline.result.reasons : []
  const missingReasons = candidates.flatMap((c) =>
    c.saving.status === 'unavailable' ? c.saving.reasons : []
  )
  return {
    status: !isComplete
      ? 'unavailable'
      : ranked.length
        ? 'recommended'
        : 'no-positive-improvement',
    reasons: isComplete
      ? []
      : [...reasons, { code: 'incomplete-coverage' }, ...missingReasons],
    baseline,
    candidates,
    coverage: { eligible: candidates.length, complete, isComplete },
    winner: isComplete ? (ranked[0] ?? null) : null,
    provenance: provenanceFor(context),
  }
}

export const onNativeAreaBasis = (input: InputResolution): InputResolution => {
  if (
    input.status === 'unavailable' ||
    input.inputs.basis.kind === 'perSquareMeter'
  )
    return input
  const { inputs } = input
  return {
    ...input,
    inputs: { ...inputs, basis: { ...inputs.basis, kind: 'perSquareMeter' } },
  }
}

const overallMetrics = [
  { metric: 'energy', components: ['total'] },
  { metric: 'cost' },
  { metric: 'co2' },
] as const

const categoryPercentages = ({
  context,
  selections,
}: {
  context: EvaluationContext
  selections: readonly CanonicalSelection[]
}): Availability<{ percentages: readonly number[] }> => {
  const baseline = evaluateScenario({ context, selection: [] })
  if (baseline.result.status === 'unavailable') return baseline.result
  if (baseline.result.value.amount <= 0)
    return unavailable({ code: 'nonpositive-denominator' })

  const comparisons = selections.map(({ measures }) => {
    const scenario = evaluateScenario({ context, selection: measures })
    const saving = savingBetween({ baseline, scenario })
    return saving.status === 'available' ? saving.savingPercent : saving
  })
  const reasons = comparisons.flatMap((comparison) =>
    comparison.status === 'unavailable' ? comparison.reasons : []
  )
  return reasons.length
    ? unavailable(...reasons)
    : {
        status: 'available',
        percentages: comparisons.flatMap((comparison) =>
          comparison.status === 'available' ? [comparison.value] : []
        ),
      }
}

export const recommendOverallRenovation = ({
  input,
  factors,
}: Pick<EvaluationContext, 'input' | 'factors'>): OverallRecommendation => {
  if (input.status === 'unavailable')
    return { ...input, evidence: [], winner: null }

  const selections = enumerateRecommendationSelections(input.inputs)
  const normalized = onNativeAreaBasis(input)
  const categories = overallMetrics.map((metric) => ({
    metric: metric.metric,
    result: categoryPercentages({
      context: { input: normalized, factors, metric },
      selections,
    }),
  }))
  const included = categories.flatMap(({ result }) =>
    result.status === 'available' ? [result.percentages] : []
  )
  const evidence: OverallRecommendation['evidence'] = categories.map(
    ({ metric, result }) =>
      result.status === 'available'
        ? { metric, status: 'included' }
        : { metric, status: 'excluded', reasons: result.reasons }
  )
  let winner: OverallRecommendation['winner'] = null
  if (included.length) {
    // Selections are already sorted by canonical ID. An exact tie keeps the first.
    for (const [index, selection] of selections.entries()) {
      const score =
        included.reduce((sum, values) => sum + values[index], 0) /
        included.length
      if (score > (winner?.score ?? 0)) winner = { selection, score }
    }
  }
  return {
    status: winner
      ? 'recommended'
      : included.length
        ? 'no-positive-improvement'
        : 'unavailable',
    winner,
    evidence,
    reasons: [],
  }
}

export const compareRenovations = ({
  context,
  a,
  b,
}: {
  context: EvaluationContext
  a: readonly string[]
  b: readonly string[]
}): Comparison => {
  const scenarioA = evaluateScenario({ context, selection: a })
  const scenarioB = evaluateScenario({ context, selection: b })
  const saving = savingBetween({ baseline: scenarioA, scenario: scenarioB })
  return {
    a: scenarioA,
    b: scenarioB,
    difference:
      saving.status === 'unavailable'
        ? saving
        : {
            status: 'available',
            amount: saving.saving,
            direction:
              saving.saving > 0
                ? 'b-lower'
                : saving.saving < 0
                  ? 'a-lower'
                  : 'equal',
            percentRelativeToA: saving.savingPercent,
            unit: saving.unit,
            basis: saving.basis,
          },
    provenance: provenanceFor(context),
  }
}
