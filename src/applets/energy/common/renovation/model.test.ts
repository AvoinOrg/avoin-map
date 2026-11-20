/** @jest-environment node */
import { resolveRenovationInputs } from './input'
import {
  calculatePercentage,
  canonicalizeSelection,
  compareRenovations,
  enumerateRecommendationSelections,
  evaluateScenario,
  rankCandidates,
  recommendOverallRenovation,
  recommendRenovations,
  resolveScenario,
} from './model'
import * as reference from './reference'
import { CURRENT_REFERENCE_DATA } from 'applets/energy/common/currentReferenceData'
import type { CurrentReferenceData } from 'applets/energy/common/currentReferenceData'
import type {
  EvaluationContext,
  MetricSelection,
  ResolvedInputs,
} from './types'

const contextFor = ({
  system = 'delec',
  year = 1990,
  area,
  type = '05',
  metric = { metric: 'energy', components: ['total'] },
  factors,
}: {
  system?: ResolvedInputs['system']
  year?: number
  area?: number
  type?: string
  metric?: MetricSelection
  factors?: CurrentReferenceData
} = {}): EvaluationContext => {
  const selectedBuilding = {
    id: 'id',
    buildingKey: 'key',
    source: 's',
    sourceLayer: 's',
    layerId: 's',
    properties: {
      main_purpose: type,
      construction_year: year,
      heating_energy_source: '10',
      heating_method: '01',
      floor_area: area,
    },
  }
  return {
    input: resolveRenovationInputs({
      selectedBuilding,
      currentHeating: {
        buildingKey: 'key',
        system,
        origin: 'explicit-current-system',
        snapshot: { heating_energy_source: '10', heating_method: '01' },
      },
    }),
    metric,
    factors,
  }
}
const availableInputs = (context = contextFor()) => {
  if (context.input.status !== 'available')
    throw new Error(JSON.stringify(context))
  return context.input.inputs
}
const amount = (context: EvaluationContext, selection: string[] = []) => {
  const scenario = evaluateScenario({ context, selection })
  if (scenario.result.status !== 'available')
    throw new Error(JSON.stringify(scenario.result))
  return scenario.result.value.amount
}
const factorsCopy = (): CurrentReferenceData =>
  JSON.parse(JSON.stringify(CURRENT_REFERENCE_DATA))
afterEach(() => jest.restoreAllMocks())

it('reproduces the source example without rounding and rescales consistently', () => {
  const perM2 = contextFor()
  expect(amount(perM2)).toBe(246.1346154)
  expect(amount(perM2, ['aahp'])).toBe(208.0673077)
  const comparison = compareRenovations({ context: perM2, a: [], b: ['aahp'] })
  expect(comparison.b).toMatchObject({
    calculation: 'exact',
    normalized: {
      status: 'available',
      value: { amount: 208.0673077, unit: 'kWh/m²/year' },
    },
    change: {
      status: 'available',
      value: expect.closeTo(-15.46605, 4),
      direction: 'decrease',
    },
  })
  expect(comparison.baseline.normalized).toMatchObject({
    status: 'available',
    value: { amount: 246.1346154, unit: 'kWh/m²/year' },
  })
  const annual = contextFor({ area: 100 })
  expect(amount(annual)).toBeCloseTo(24613.46154, 7)
  expect(amount(annual, ['aahp'])).toBeCloseTo(20806.73077, 7)
  const doubled = compareRenovations({
    context: contextFor({ area: 200 }),
    a: [],
    b: ['aahp'],
  })
  const single = compareRenovations({ context: annual, a: [], b: ['aahp'] })
  if (
    doubled.b.annual?.status !== 'available' ||
    single.b.annual?.status !== 'available'
  )
    throw new Error('comparison unavailable')
  expect(doubled.b.annual.value.amount).toBe(
    single.b.annual.value.amount * 2
  )
  expect(doubled.b.change).toEqual(single.b.change)
  expect(recommendRenovations(annual).winner?.scenario.selection).toEqual(
    recommendRenovations(contextFor({ area: 200 })).winner?.scenario.selection
  )
})
it('canonicalizes the entire set and uses exact target rows against the original baseline', () => {
  expect(canonicalizeSelection(['solar', 'gshp', 'solar'])).toEqual(
    canonicalizeSelection(['gshp', 'solar'])
  )
  const input = availableInputs()
  for (const [selection, system, measure] of [
    [[], 'delec', 'default'],
    [['gshp'], 'gshp', 'default'],
    [['solar', 'gshp'], 'gshp', 'solar'],
    [['windows', 'awhp'], 'awhp', 'windows'],
  ] as const) {
    expect(resolveScenario({ inputs: input, selection })).toMatchObject({
      status: 'available',
      tuple: { system, measure },
    })
  }
  const sameSystem = evaluateScenario({
    context: contextFor({ system: 'gshp' }),
    selection: ['gshp'],
  })
  expect(sameSystem.result).toMatchObject({ status: 'available' })
  expect(amount(contextFor({ system: 'gshp' }), ['gshp'])).toBe(
    amount(contextFor({ system: 'gshp' }))
  )
})
it.each([
  [['solar', 'windows'], 'unsupported-combination'],
  [['aahp', 'solar'], 'unsupported-combination'],
  [['gshp', 'awhp'], 'conflicting-replacements'],
  [['roof-insulation', 'gshp'], 'unsupported-roof-insulation'],
  [['mystery', 'solar'], 'unsupported-measure'],
  [['gshp', 'aahp'], 'unsupported-tuple'],
])('retains unsupported whole selection %s', (selection, code) => {
  const scenario = evaluateScenario({ context: contextFor(), selection })
  expect(scenario.selection.measures).toEqual([...selection].sort())
  expect(scenario.result).toMatchObject({
    status: 'unavailable',
    reasons: expect.arrayContaining([expect.objectContaining({ code })]),
  })
  expect(scenario.intensity).toBeNull()
})
it('excludes unsupported apartment AAHP and duplicate unchanged rows from candidates', () => {
  const apartment = availableInputs(contextFor({ type: '06' }))
  expect(
    resolveScenario({ inputs: apartment, selection: ['aahp'] }).status
  ).toBe('unavailable')
  expect(enumerateRecommendationSelections(apartment)).toHaveLength(8)
  const pump = availableInputs(contextFor({ system: 'gshp' }))
  const candidates = enumerateRecommendationSelections(pump)
  expect(candidates).toHaveLength(5)
  expect(
    candidates.some(
      (c) => c.measures.includes('gshp') || c.measures.includes('aahp')
    )
  ).toBe(false)
  for (const candidate of candidates)
    expect(
      resolveScenario({ inputs: pump, selection: candidate.measures }).status
    ).toBe('available')
})
it('has metric-dependent winners using governed costs and fossil emissions', () => {
  const energy = recommendRenovations(
    contextFor({ system: 'wood', year: 1970 })
  )
  const cost = recommendRenovations(
    contextFor({ system: 'wood', year: 1970, metric: { metric: 'cost' } })
  )
  const co2 = recommendRenovations(
    contextFor({ system: 'wood', year: 1970, metric: { metric: 'co2' } })
  )
  expect(energy.winner?.scenario.selection.measures).toEqual([
    'gshp',
    'windows',
  ])
  expect(cost.winner?.scenario.selection.measures).toEqual(['gshp', 'windows'])
  expect(co2.winner?.scenario.selection.measures).toEqual(['solar'])
  expect(energy.winner?.saving).toMatchObject({
    saving: expect.closeTo(284.0769231, 6),
    unit: 'kWh/m²/year',
  })
  expect(cost.winner?.saving).toMatchObject({
    saving: expect.closeTo(14.93331548, 6),
    unit: 'EUR/m²/year',
  })
  expect(co2.winner?.saving).toMatchObject({
    saving: expect.closeTo(0.177836538, 7),
    unit: 'kg CO2/m²/year',
  })
  expect(
    co2.candidates.find(
      (c) => c.scenario.selection.measures.join() === 'gshp,windows'
    )?.saving
  ).toMatchObject({ saving: expect.any(Number) })
  const pumpCo2 = co2.candidates.find(
    (c) => c.scenario.selection.measures.join() === 'gshp,windows'
  )!.saving
  expect(pumpCo2.status === 'available' && pumpCo2.saving < 0).toBe(true)
  expect(
    recommendOverallRenovation(contextFor({ system: 'wood', year: 1970 }))
  ).toEqual({
    status: 'recommended',
    winner: {
      selection: canonicalizeSelection(['solar']),
      score: expect.closeTo(11.525103895, 8),
    },
    evidence: [
      { metric: 'energy', status: 'included' },
      { metric: 'cost', status: 'included' },
      { metric: 'co2', status: 'included' },
    ],
    reasons: [],
  })
  expect(co2.provenance.factors).toMatchObject({
    version: CURRENT_REFERENCE_DATA.version,
    lastReviewed: '2026-08-02',
    emissionFactors: {
      accountingBoundary:
        CURRENT_REFERENCE_DATA.emissionFactors.accountingBoundary,
    },
  })
})
it('evaluates selected energy components explicitly, using source total only for total', () => {
  const row = reference.lookupReference({
    type: 'dh',
    age: 'agegroup_4',
    system: 'delec',
    measure: 'default',
  })!
  expect(
    amount(
      contextFor({ metric: { metric: 'energy', components: ['heating'] } })
    )
  ).toBe(row.heat)
  expect(
    amount(
      contextFor({ metric: { metric: 'energy', components: ['electricity'] } })
    )
  ).toBe(row.elec)
  expect(
    amount(
      contextFor({
        metric: {
          metric: 'energy',
          components: ['heating', 'electricity', 'heating'],
        },
      })
    )
  ).toBe(row.heat + row.elec)
  const heat = recommendRenovations(
    contextFor({
      system: 'wood',
      year: 1970,
      metric: { metric: 'energy', components: ['heating'] },
    })
  )
  const electricity = recommendRenovations(
    contextFor({
      system: 'wood',
      year: 1970,
      metric: { metric: 'energy', components: ['electricity'] },
    })
  )
  expect(heat.winner?.scenario.selection.measures).toEqual(['gshp', 'windows'])
  expect(electricity.winner?.scenario.selection.measures).toEqual(['solar'])
  for (const components of [[], ['total', 'heating'], ['nonsense']]) {
    const context = contextFor({
      metric: {
        metric: 'energy',
        components: components as ('total' | 'heating')[],
      },
    })
    expect(recommendRenovations(context)).toMatchObject({
      status: 'unavailable',
      winner: null,
      reasons: expect.arrayContaining([
        expect.objectContaining({ code: 'unsupported-component' }),
      ]),
    })
  }
})
it.each([
  ['oil', 'lightFuelOil'],
  ['wood', 'pellet'],
  ['distr', 'districtHeat'],
  ['delec', 'electricity'],
  ['elecb', 'electricity'],
  ['awhp', 'electricity'],
  ['gshp', 'electricity'],
] as const)(
  'uses correct heat carrier for %s and changes it on replacement',
  (system, carrier) => {
    const context = contextFor({
      system,
      metric: { metric: 'cost' },
      area: 100,
    })
    const baseline = evaluateScenario({ context, selection: [] })
    expect(baseline.result).toMatchObject({
      value: { heatingCarrier: carrier },
    })
    const row = baseline.intensity!
    const prices =
      CURRENT_REFERENCE_DATA.annualEnergyCostPrices.byBuildingClass
        .detachedHouse
    expect(amount(context)).toBeCloseTo(
      ((row.heat * 100) / 1000) * prices[carrier].value +
        ((row.elec * 100) / 1000) * prices.electricity.value,
      8
    )
    expect(
      evaluateScenario({ context, selection: ['awhp'] }).result
    ).toMatchObject({ value: { heatingCarrier: 'electricity' } })
  }
)
it('uses apartment prices and returns annual cost/CO2 units with the same area basis', () => {
  const context = contextFor({
    type: '06',
    system: 'distr',
    area: 100,
    metric: { metric: 'cost' },
  })
  const row = evaluateScenario({ context, selection: [] }).intensity!
  expect(amount(context)).toBeCloseTo(
    row.heat * 0.1 * 103.03 + row.elec * 0.1 * 263.27,
    8
  )
  expect(evaluateScenario({ context, selection: [] }).result).toMatchObject({
    value: { unit: 'EUR/year', basis: { kind: 'annual', floorArea: 100 } },
  })
  expect(
    evaluateScenario({
      context: { ...context, metric: { metric: 'co2' } },
      selection: [],
    }).result
  ).toMatchObject({ value: { unit: 'kg CO2/year' } })
})
it('keeps valid factor zero and no-positive-improvement distinct from missing factors', () => {
  const factors = factorsCopy()
  Object.values(factors.emissionFactors.byCarrier).forEach((f) => {
    if (f.status === 'supported') Object.assign(f, { value: 0 })
  })
  const result = recommendRenovations(
    contextFor({ factors, metric: { metric: 'co2' } })
  )
  expect(result).toMatchObject({
    status: 'no-positive-improvement',
    winner: null,
    coverage: { isComplete: true },
    baseline: { result: { value: { amount: 0 } } },
  })
  expect(result.candidates[0].saving).toMatchObject({
    saving: 0,
    savingPercent: {
      status: 'unavailable',
      reasons: [{ code: 'nonpositive-denominator' }],
    },
  })
  Object.assign(factors.emissionFactors.byCarrier, {
    electricity: { status: 'unsupported', reason: 'not-supplied' },
  })
  const unavailable = recommendRenovations(
    contextFor({ factors, metric: { metric: 'co2' } })
  )
  expect(unavailable).toMatchObject({
    status: 'unavailable',
    winner: null,
    coverage: { isComplete: false },
    reasons: expect.arrayContaining([
      expect.objectContaining({
        code: 'missing-factor',
        carrier: 'electricity',
      }),
    ]),
  })
  expect(
    CURRENT_REFERENCE_DATA.emissionFactors.byCarrier.electricity.value
  ).toBe(45)
})
it('does not label a partial candidate search overall best, while retaining complete comparisons', () => {
  const original = reference.lookupReference
  jest.spyOn(reference, 'lookupReference').mockImplementation((tuple) => {
    const row = original(tuple)
    return row && tuple.system === 'wood'
      ? { ...row, elec: 0, total: row.heat }
      : row
  })
  const factors = factorsCopy()
  Object.assign(factors.annualEnergyCostPrices.byBuildingClass.detachedHouse, {
    electricity: { status: 'unsupported', reason: 'not-supplied' },
  })
  const context = contextFor({
    system: 'wood',
    metric: { metric: 'cost' },
    factors,
  })
  const result = recommendRenovations(context)
  expect(result.baseline.result.status).toBe('available')
  expect(result).toMatchObject({
    status: 'unavailable',
    winner: null,
    coverage: { isComplete: false },
  })
  expect(result.coverage.complete).toBeGreaterThan(0)
  expect(result.coverage.complete).toBeLessThan(result.coverage.eligible)
  const comparison = compareRenovations({ context, a: ['solar'], b: ['gshp'] })
  expect(comparison.a.normalized.status).toBe('available')
  expect(comparison.b.normalized.status).toBe('unavailable')
  expect(comparison.b.change.status).toBe('unavailable')
  const overall = recommendOverallRenovation(context)
  expect(overall).toMatchObject({
    status: 'recommended',
    evidence: [
      { metric: 'energy', status: 'included' },
      {
        metric: 'cost',
        status: 'excluded',
        reasons: expect.arrayContaining([
          expect.objectContaining({
            code: 'missing-factor',
            carrier: 'electricity',
          }),
        ]),
      },
      {
        metric: 'co2',
        status: 'excluded',
        reasons: [{ code: 'nonpositive-denominator' }],
      },
    ],
  })
  expect(overall.winner?.selection).toEqual(
    recommendRenovations({
      ...context,
      metric: { metric: 'energy', components: ['total'] },
    }).winner?.scenario.selection
  )
})

it.each([
  [90, 'aahp'],
  [89.99999999, 'solar'],
] as const)(
  'ranks overall scores without display rounding when solar uses %s',
  (solar, winner) => {
    const original = reference.lookupReference
    jest.spyOn(reference, 'lookupReference').mockImplementation((tuple) => {
      const row = original(tuple)
      if (!row) return row
      const total =
        tuple.system === 'delec' && tuple.measure === 'solar'
          ? solar
          : tuple.measure === 'aahp'
            ? 90
            : 100
      return { ...row, heat: 0, elec: total, total }
    })
    expect(
      recommendOverallRenovation(contextFor()).winner?.selection.measures
    ).toEqual([winner])
  }
)

it.each([
  [100, 'no-positive-improvement', 'included'],
  [0, 'unavailable', 'excluded'],
] as const)(
  'reports overall status when every scenario uses %s',
  (total, status, evidenceStatus) => {
    const original = reference.lookupReference
    jest.spyOn(reference, 'lookupReference').mockImplementation((tuple) => {
      const row = original(tuple)
      return row && { ...row, heat: 0, elec: total, total }
    })
    expect(recommendOverallRenovation(contextFor())).toMatchObject({
      status,
      winner: null,
      evidence: ['energy', 'cost', 'co2'].map((metric) => ({
        metric,
        status: evidenceStatus,
        ...(evidenceStatus === 'excluded' && {
          reasons: [{ code: 'nonpositive-denominator' }],
        }),
      })),
    })
  }
)

it('retains unresolved input reasons instead of choosing a package', () => {
  const input = {
    status: 'unavailable',
    reasons: [{ code: 'identity-mismatch' }],
  } as const
  expect(recommendOverallRenovation({ input })).toEqual({
    ...input,
    evidence: [],
    winner: null,
  })
})
it('ranks strictly positive unrounded values and exact ties by stable ID', () => {
  const candidates = recommendRenovations(contextFor())
    .candidates.slice(0, 3)
    .map((candidate, i) => ({
      ...candidate,
      saving: {
        status: 'available' as const,
        baseline: 100,
        scenario: 99,
        saving: i === 2 ? 1.00000001 : 1,
        savingPercent: { status: 'available' as const, value: 1 },
        unit: 'kWh/year' as const,
        basis: availableInputs().basis,
      },
    }))
  expect(rankCandidates(candidates)[0]).toBe(candidates[2])
  const tied = candidates.slice(0, 2)
  expect(rankCandidates(tied).map((c) => c.scenario.selection.id)).toEqual(
    rankCandidates([...tied].reverse()).map((c) => c.scenario.selection.id)
  )
  expect(rankCandidates(tied)[0].scenario.selection.id).toBe(
    tied.map((c) => c.scenario.selection.id).sort()[0]
  )
  expect(
    rankCandidates(
      tied.map((c) => ({ ...c, saving: { ...c.saving, saving: 0 } }))
    )
  ).toHaveLength(0)
})
it('compares each independent scenario with the same unchanged baseline', () => {
  const context = contextFor()
  const unchanged = compareRenovations({ context, a: [], b: [] })
  expect(unchanged.a.change).toMatchObject({
    value: 0,
    direction: 'unchanged',
  })
  expect(unchanged.b.change).toEqual(unchanged.a.change)
  const comparison = compareRenovations({
    context,
    a: ['aahp'],
    b: ['solar'],
  })
  expect(comparison.a.change).toMatchObject({
    value: expect.closeTo(-15.46605, 4),
    direction: 'decrease',
  })
  expect(comparison.b.change).toMatchObject({
    value: expect.any(Number),
    direction: 'decrease',
  })
  const unsupported = compareRenovations({
    context,
    a: ['roof-insulation'],
    b: [],
  })
  expect(unsupported.a.normalized.status).toBe('unavailable')
  expect(unsupported.b.normalized.status).toBe('available')
})
it('preserves valid absolute zeros while rejecting a zero comparison baseline', () => {
  const original = reference.lookupReference
  jest.spyOn(reference, 'lookupReference').mockImplementation((tuple) => {
    const row = original(tuple)
    return row ? { ...row, heat: 0, elec: 0, total: 0 } : row
  })
  const context = contextFor()
  expect(amount(context, ['solar'])).toBe(0)
  const comparison = compareRenovations({
    context,
    a: ['solar'],
    b: [],
  })
  expect(comparison.a.normalized).toMatchObject({
    status: 'available',
    value: { amount: 0 },
  })
  expect(comparison.a.change).toMatchObject({
    status: 'unavailable',
    reasons: [{ code: 'comparison-nonpositive-denominator' }],
  })
  for (const denominator of [0, -10])
    expect(calculatePercentage({ difference: 1, denominator })).toMatchObject({
      status: 'unavailable',
      reasons: [{ code: 'nonpositive-denominator' }],
    })
})
it('prefers an exact package, then estimates from the largest compatible subsets', () => {
  const comparison = compareRenovations({
    context: contextFor({ area: 100 }),
    a: ['solar', 'gshp'],
    b: ['aahp', 'solar', 'gshp'],
  })
  expect(comparison.a).toMatchObject({
    selection: canonicalizeSelection(['gshp', 'solar']),
    calculation: 'exact',
    contributors: [canonicalizeSelection(['gshp', 'solar'])],
  })
  expect(comparison.b).toMatchObject({
    selection: canonicalizeSelection(['aahp', 'gshp', 'solar']),
    calculation: 'estimate',
    contributors: [
      canonicalizeSelection(['aahp']),
      canonicalizeSelection(['gshp', 'solar']),
    ],
    normalized: {
      status: 'available',
      value: { amount: expect.closeTo(97.8076923, 6) },
    },
    annual: {
      status: 'available',
      value: { amount: expect.closeTo(9780.76923, 5) },
    },
    change: {
      status: 'available',
      value: expect.closeTo(-60.26252, 4),
      direction: 'decrease',
    },
  })
})

it('uses singleton composition and resolves equal pair covers canonically', () => {
  const singleton = compareRenovations({
    context: contextFor(),
    a: ['solar', 'aahp'],
    b: [],
  }).a
  expect(singleton).toMatchObject({
    calculation: 'estimate',
    contributors: [
      canonicalizeSelection(['aahp']),
      canonicalizeSelection(['solar']),
    ],
  })
  const forward = compareRenovations({
    context: contextFor(),
    a: ['windows', 'gshp', 'solar'],
    b: [],
  }).a
  const reverse = compareRenovations({
    context: contextFor(),
    a: ['solar', 'gshp', 'windows'],
    b: [],
  }).a
  expect(forward.contributors).toEqual(reverse.contributors)
  expect(forward.contributors).toEqual([
    canonicalizeSelection(['gshp', 'solar']),
    canonicalizeSelection(['windows']),
  ])
})

it('retains full unavailable selections and explains uncovered and conflicting measures', () => {
  const uncovered = compareRenovations({
    context: contextFor(),
    a: ['aahp', 'roof-insulation'],
    b: [],
  }).a
  expect(uncovered).toMatchObject({
    selection: canonicalizeSelection(['aahp', 'roof-insulation']),
    calculation: 'unavailable',
    contributors: [canonicalizeSelection(['aahp'])],
    normalized: {
      status: 'unavailable',
      reasons: expect.arrayContaining([
        {
          code: 'comparison-incomplete-coverage',
          selection: ['roof-insulation'],
        },
        expect.objectContaining({ code: 'unsupported-roof-insulation' }),
      ]),
    },
  })
  const conflict = compareRenovations({
    context: contextFor(),
    a: ['gshp', 'awhp', 'solar', 'windows'],
    b: [],
  }).a
  expect(conflict).toMatchObject({
    selection: canonicalizeSelection(['gshp', 'awhp', 'solar', 'windows']),
    calculation: 'unavailable',
    contributors: [],
    normalized: {
      reasons: expect.arrayContaining([
        expect.objectContaining({ code: 'conflicting-replacements' }),
      ]),
    },
  })
  expect(conflict.normalized).not.toMatchObject({
    reasons: expect.arrayContaining([
      expect.objectContaining({ code: 'unsupported-combination' }),
    ]),
  })
  expect(
    compareRenovations({
      context: contextFor(),
      a: ['gshp', 'solar', 'windows'],
      b: [],
    }).a
  ).toMatchObject({
    calculation: 'estimate',
    contributors: [
      canonicalizeSelection(['gshp', 'solar']),
      canonicalizeSelection(['windows']),
    ],
    normalized: { status: 'available' },
  })
})

it('keeps an exact absolute value when its unchanged baseline factor is missing', () => {
  const factors = factorsCopy()
  factors.emissionFactors.byCarrier.pellet = {
    status: 'unsupported',
    reason: 'not-supplied',
  }
  const scenario = compareRenovations({
    context: contextFor({
      system: 'wood',
      year: 1970,
      metric: { metric: 'co2' },
      factors,
    }),
    a: ['gshp'],
    b: [],
  }).a
  expect(scenario.normalized.status).toBe('available')
  expect(scenario.change).toMatchObject({
    status: 'unavailable',
    reasons: expect.arrayContaining([
      expect.objectContaining({ code: 'missing-factor', carrier: 'pellet' }),
    ]),
  })
})

it('reports increases, missing area, annual overflow and zero-emission percentages', () => {
  const increase = compareRenovations({
    context: contextFor({
      system: 'wood',
      year: 1970,
      metric: { metric: 'co2' },
    }),
    a: ['gshp'],
    b: [],
  }).a
  expect(increase.change).toMatchObject({
    status: 'available',
    direction: 'increase',
    value: expect.any(Number),
  })

  const withoutArea = compareRenovations({
    context: contextFor(),
    a: ['aahp'],
    b: [],
  }).a
  expect(withoutArea.normalized.status).toBe('available')
  expect(withoutArea.annual).toBeUndefined()

  const overflow = compareRenovations({
    context: contextFor({ area: Number.MAX_VALUE }),
    a: ['aahp'],
    b: [],
  }).a
  expect(overflow.normalized.status).toBe('available')
  expect(overflow.annual).toMatchObject({
    status: 'unavailable',
    reasons: expect.arrayContaining([
      expect.objectContaining({ code: 'invalid-numerical-result' }),
    ]),
  })

  const factors = factorsCopy()
  for (const carrier of Object.keys(factors.emissionFactors.byCarrier))
    factors.emissionFactors.byCarrier[carrier] = {
      status: 'supported',
      value: 0,
    }
  const zero = compareRenovations({
    context: contextFor({ metric: { metric: 'co2' }, factors }),
    a: ['aahp'],
    b: [],
  }).a
  expect(zero.normalized).toMatchObject({
    status: 'available',
    value: { amount: 0 },
  })
  expect(zero.change).toMatchObject({
    status: 'unavailable',
    reasons: [{ code: 'comparison-nonpositive-denominator' }],
  })
})

it('rejects a negative derived total instead of presenting invalid arithmetic', () => {
  const original = reference.lookupReference
  jest.spyOn(reference, 'lookupReference').mockImplementation((tuple) => {
    const row = original(tuple)
    if (!row) return row
    const total = tuple.measure === 'default' ? 100 : 10
    return { ...row, heat: 0, elec: total, total }
  })
  expect(
    compareRenovations({
      context: contextFor(),
      a: ['aahp', 'solar'],
      b: [],
    }).a
  ).toMatchObject({
    calculation: 'unavailable',
    normalized: {
      status: 'unavailable',
      reasons: [{ code: 'invalid-numerical-result' }],
    },
  })
})
it.each(['water', 'investment', 'payback'] as const)(
  'keeps %s unavailable without fallback to energy',
  (metric) => {
    const result = recommendRenovations(contextFor({ metric: { metric } }))
    expect(result).toMatchObject({
      status: 'unavailable',
      winner: null,
      reasons: expect.arrayContaining([
        expect.objectContaining({ code: `unsupported-${metric}` }),
      ]),
    })
  }
)
it('rejects overflow/underflow on a fixed basis instead of switching scenarios to per-m²', () => {
  for (const area of [Number.MAX_VALUE, Number.MIN_VALUE]) {
    const context = contextFor({ area, metric: { metric: 'cost' } })
    const scenario = evaluateScenario({ context, selection: [] })
    expect(scenario.result).toMatchObject({
      status: 'unavailable',
      reasons: expect.arrayContaining([
        expect.objectContaining({ code: 'invalid-numerical-result' }),
      ]),
    })
    expect(availableInputs(context).basis.kind).toBe('annual')
  }
  expect(
    calculatePercentage({
      difference: Number.MAX_VALUE,
      denominator: Number.MIN_VALUE,
    }).status
  ).toBe('unavailable')
})

it('keeps the same native ranking evidence when annual scaling cannot be represented', () => {
  const fixture = { system: 'gshp', year: 2015 } as const
  const withoutArea = recommendOverallRenovation(contextFor(fixture))
  expect(withoutArea.winner?.selection.measures).toEqual(['solar'])
  expect(
    recommendOverallRenovation(
      contextFor({ ...fixture, area: Number.MAX_VALUE })
    )
  ).toEqual(withoutArea)
})

it('retains the explicitly typed selectable water-heating request as unsupported', () => {
  const metric: MetricSelection = {
    metric: 'energy',
    components: ['waterHeating'],
  }
  const result = recommendRenovations(contextFor({ metric }))
  expect(result.status).toBe('unavailable')
  expect(result.winner).toBeNull()
  expect(result.reasons).toContainEqual({
    code: 'unsupported-component',
    selection: ['waterHeating'],
  })
})
