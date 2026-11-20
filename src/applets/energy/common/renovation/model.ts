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
  ComparisonScenario,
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

type ComparisonPlan = Readonly<{
  selection: CanonicalSelection
  calculation: ComparisonScenario['calculation']
  contributors: readonly CanonicalSelection[]
  reasons: readonly Reason[]
}>

const resolveComparisonPlan = ({
  input,
  selection,
}: {
  input: InputResolution
  selection: readonly string[]
}): ComparisonPlan => {
  const canonical = canonicalizeSelection(selection)
  if (input.status === 'unavailable')
    return {
      selection: canonical,
      calculation: 'unavailable',
      contributors: [],
      reasons: input.reasons,
    }

  const exact = resolveScenario({
    inputs: input.inputs,
    selection: canonical.measures,
  })
  if (exact.status === 'available')
    return {
      selection: canonical,
      calculation: 'exact',
      contributors: [canonical],
      reasons: [],
    }
  if (
    !canonical.measures.length ||
    exact.reasons.some((reason) => reason.code === 'conflicting-replacements')
  )
    return {
      selection: canonical,
      calculation: 'unavailable',
      contributors: [],
      reasons: exact.reasons.filter(
        (reason) => reason.code !== 'unsupported-combination'
      ),
    }

  const resolveSubset = (measures: readonly string[]) => {
    const resolved = resolveScenario({ inputs: input.inputs, selection: measures })
    return resolved.status === 'available'
      ? { selection: resolved.selection, reasons: [] as readonly Reason[] }
      : { selection: resolved.selection, reasons: resolved.reasons }
  }
  const candidates: {
    contributors: CanonicalSelection[]
    uncovered: string[]
    reasons: Reason[]
  }[] = []
  for (let left = 0; left < canonical.measures.length; left += 1) {
    for (let right = left + 1; right < canonical.measures.length; right += 1) {
      const pair = resolveSubset([
        canonical.measures[left],
        canonical.measures[right],
      ])
      if (pair.reasons.length) continue
      const contributors = [pair.selection]
      const uncovered: string[] = []
      const reasons: Reason[] = []
      for (const measure of canonical.measures.filter(
        (_, index) => index !== left && index !== right
      )) {
        const singleton = resolveSubset([measure])
        if (singleton.reasons.length) {
          uncovered.push(measure)
          reasons.push(...singleton.reasons)
        } else contributors.push(singleton.selection)
      }
      candidates.push({ contributors, uncovered, reasons })
    }
  }

  const singletons = canonical.measures.map((measure) => resolveSubset([measure]))
  candidates.push({
    contributors: singletons.flatMap((candidate) =>
      candidate.reasons.length ? [] : [candidate.selection]
    ),
    uncovered: singletons.flatMap((candidate) =>
      candidate.reasons.length ? [...candidate.selection.measures] : []
    ),
    reasons: singletons.flatMap((candidate) => candidate.reasons),
  })
  const covered = (candidate: (typeof candidates)[number]) =>
    candidate.contributors.reduce(
      (total, contributor) => total + contributor.measures.length,
      0
    )
  const largestSubset = (candidate: (typeof candidates)[number]) =>
    Math.max(0, ...candidate.contributors.map((item) => item.measures.length))
  const signature = (candidate: (typeof candidates)[number]) =>
    candidate.contributors
      .map((item) => item.id)
      .sort(compareIds)
      .join('|')
  const best = candidates.sort(
    (left, right) =>
      covered(right) - covered(left) ||
      largestSubset(right) - largestSubset(left) ||
      compareIds(signature(left), signature(right))
  )[0]
  const contributors = [...best.contributors].sort((left, right) =>
    compareIds(left.id, right.id)
  )
  return best.uncovered.length
    ? {
        selection: canonical,
        calculation: 'unavailable',
        contributors,
        reasons: [
          {
            code: 'comparison-incomplete-coverage',
            selection: [...best.uncovered].sort(compareIds),
          },
          ...best.reasons,
        ],
      }
    : {
        selection: canonical,
        calculation: 'estimate',
        contributors,
        reasons: [],
      }
}

const combineComparisonValues = ({
  baseline,
  contributors,
}: {
  baseline: MetricValue
  contributors: readonly MetricValue[]
}): Availability<{ value: MetricValue }> => {
  if (contributors.some((value) => value.unit !== baseline.unit))
    return unavailable({ code: 'invalid-numerical-result' })
  const amount = contributors.reduce(
    (total, value) => total + (value.amount - baseline.amount),
    baseline.amount
  )
  return Number.isFinite(amount) && amount >= 0
    ? {
        status: 'available',
        value: { ...baseline, amount, components: null },
      }
    : unavailable({ code: 'invalid-numerical-result' })
}

const evaluateComparisonPlan = ({
  context,
  plan,
}: {
  context: EvaluationContext
  plan: ComparisonPlan
}): Availability<{ value: MetricValue }> => {
  const issue = metricIssue(context)
  if (plan.calculation === 'unavailable')
    return unavailable(...plan.reasons, ...(issue ? [issue] : []))
  if (plan.calculation === 'exact')
    return evaluateScenario({
      context,
      selection: plan.selection.measures,
    }).result

  const baseline = evaluateScenario({ context, selection: [] }).result
  const contributors = plan.contributors.map(
    ({ measures }) => evaluateScenario({ context, selection: measures }).result
  )
  const reasons = [baseline, ...contributors].flatMap((result) =>
    result.status === 'unavailable' ? result.reasons : []
  )
  return reasons.length || baseline.status === 'unavailable'
    ? unavailable(...reasons)
    : combineComparisonValues({
        baseline: baseline.value,
        contributors: contributors.flatMap((result) =>
          result.status === 'available' ? [result.value] : []
        ),
      })
}

const comparisonChange = ({
  baseline,
  scenario,
}: {
  baseline: Availability<{ value: MetricValue }>
  scenario: Availability<{ value: MetricValue }>
}): ComparisonScenario['change'] => {
  if (baseline.status === 'unavailable' || scenario.status === 'unavailable')
    return unavailable(
      ...(baseline.status === 'unavailable' ? baseline.reasons : []),
      ...(scenario.status === 'unavailable' ? scenario.reasons : [])
    )
  const difference = scenario.value.amount - baseline.value.amount
  const percentage = calculatePercentage({
    difference,
    denominator: baseline.value.amount,
  })
  if (percentage.status === 'unavailable')
    return unavailable(
      ...percentage.reasons.map((reason) =>
        reason.code === 'nonpositive-denominator'
          ? { ...reason, code: 'comparison-nonpositive-denominator' as const }
          : reason
      )
    )
  return {
    status: 'available',
    value: percentage.value,
    direction:
      percentage.value < 0
        ? 'decrease'
        : percentage.value > 0
          ? 'increase'
          : 'unchanged',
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
  const normalizedContext = {
    ...context,
    input: onNativeAreaBasis(context.input),
  }
  const baseline = {
    normalized: evaluateScenario({
      context: normalizedContext,
      selection: [],
    }).result,
    ...(context.input.status === 'available' &&
    context.input.inputs.basis.kind === 'annual'
      ? {
          annual: evaluateScenario({ context, selection: [] }).result,
        }
      : {}),
  }
  const scenario = (selection: readonly string[]): ComparisonScenario => {
    const plan = resolveComparisonPlan({ input: context.input, selection })
    const normalized = evaluateComparisonPlan({
      context: normalizedContext,
      plan,
    })
    const annual =
      context.input.status === 'available' &&
      context.input.inputs.basis.kind === 'annual'
        ? evaluateComparisonPlan({ context, plan })
        : undefined
    const calculation =
      plan.calculation === 'estimate' &&
      normalized.status === 'unavailable' &&
      (!annual || annual.status === 'unavailable')
        ? 'unavailable'
        : plan.calculation
    return {
      selection: plan.selection,
      calculation,
      contributors: plan.contributors,
      normalized,
      ...(annual ? { annual } : {}),
      change: comparisonChange({
        baseline: baseline.normalized,
        scenario: normalized,
      }),
    }
  }
  return {
    baseline,
    a: scenario(a),
    b: scenario(b),
    provenance: provenanceFor(context),
  }
}
