/** @jest-environment node */
import {
  resolveRenovationInputs,
  effectiveContextFromSavedBuilding,
  heatingSignalFromSavedBuilding,
} from './input'
import { evaluateScenario } from './model'
import type { FieldProvenanceV1 } from 'applets/energy/common/savedBuildings/schema'
import type { EnergymapSelectedBuilding } from 'applets/energy/common/types'
import type { CurrentHeatingSignal, EffectiveContext } from './types'
import { sourceBackedSavedBuilding } from 'applets/energy/common/savedBuildings/__fixtures__/documents'

const properties = {
  main_purpose: '05',
  construction_year: 1990,
  completion_date: '1960-01-01',
  heating_energy_source: '04',
  heating_method: '03',
  floor_area: 100,
}
const selected = (
  changes: Record<string, unknown> = {}
): EnergymapSelectedBuilding => ({
  id: 'unrelated-id',
  buildingKey: 'opaque key/Ä',
  source: 'test',
  sourceLayer: 'test',
  layerId: 'test',
  properties: { ...properties, ...changes },
})
const effective = (details: Record<string, unknown> = properties) =>
  ({
    buildingKey: selected().buildingKey,
    details,
    fieldProvenance: {} as Record<string, FieldProvenanceV1>,
    sourceAvailability: {},
  }) satisfies EffectiveContext
const resolve = (changes: Record<string, unknown> = {}) =>
  resolveRenovationInputs({ selectedBuilding: selected(changes) })
const inputs = (changes: Record<string, unknown> = {}) => {
  const result = resolve(changes)
  if (result.status !== 'available') throw new Error(JSON.stringify(result))
  return result.inputs
}

it('uses the current effective snapshot exclusively, preserving identity/provenance/source loss', () => {
  const context = effective({
    ...properties,
    main_purpose: '06',
    construction_year: 2018,
    heating_energy_source: '09',
    floor_area: 200,
  })
  context.fieldProvenance['details.floor_area'] = {
    origin: 'user',
    status: 'available',
    is_override: true,
  }
  const result = resolveRenovationInputs({
    selectedBuilding: selected(),
    effectiveContext: context,
  })
  expect(result).toMatchObject({
    status: 'available',
    inputs: {
      type: 'ab',
      age: 'agegroup_9',
      system: 'gshp',
      basis: { kind: 'annual', floorArea: 200, provenance: { origin: 'user' } },
    },
  })
  expect(
    resolveRenovationInputs({
      selectedBuilding: selected(),
      effectiveContext: { ...context, buildingKey: 'other' },
    })
  ).toMatchObject({
    status: 'unavailable',
    reasons: [{ code: 'identity-mismatch' }],
  })
  expect(
    resolveRenovationInputs({
      selectedBuilding: selected(),
      effectiveContext: effective({}),
    })
  ).toMatchObject({ status: 'unavailable' })
  expect(resolveRenovationInputs({ selectedBuilding: null })).toMatchObject({
    status: 'unavailable',
  })
})
it('recomputes for each current type/year/heating/area call even on the same mutable object', () => {
  const building = selected()
  const run = () => resolveRenovationInputs({ selectedBuilding: building })
  expect(run()).toMatchObject({
    inputs: { type: 'dh', age: 'agegroup_4', system: 'delec' },
  })
  Object.assign(building.properties, {
    main_purpose: 6,
    construction_year: 1975,
    heating_energy_source: 1,
    floor_area: 234,
  })
  expect(run()).toMatchObject({
    inputs: {
      type: 'ab',
      age: 'agegroup_1',
      system: 'distr',
      basis: { floorArea: 234 },
    },
  })
})
it('personal null and invalid years block stale completion dates; reset consumes current supplied source', () => {
  for (const value of [null, -10, 1990.5, NaN]) {
    const context = effective({ ...properties, construction_year: value })
    context.fieldProvenance['details.construction_year'] = {
      origin: 'user',
      status: value === null ? 'user_unknown' : 'invalid',
      is_override: true,
    }
    expect(
      resolveRenovationInputs({
        selectedBuilding: selected(),
        effectiveContext: context,
      })
    ).toMatchObject({
      status: 'unavailable',
      reasons: [
        expect.objectContaining({
          code: value === null ? 'personal-unknown' : 'invalid-input',
          field: 'construction_year',
        }),
      ],
    })
  }
  expect(
    resolveRenovationInputs({
      selectedBuilding: selected(),
      effectiveContext: effective({
        ...properties,
        construction_year: undefined,
        completion_date: '2008-12-31',
      }),
    })
  ).toMatchObject({ inputs: { year: 2008, age: 'agegroup_6' } })
})
it.each([
  '2000-02-30',
  '2001-13-01',
  'yesterday',
  '2000-01-01T25:00:00Z',
  null,
])('rejects malformed completion date %s', (completion_date) => {
  expect(
    resolve({ construction_year: undefined, completion_date })
  ).toMatchObject({ status: 'unavailable' })
})
it('uses strict calendar semantics and explicit years without an upper year cap', () => {
  expect(
    inputs({ construction_year: undefined, completion_date: '2000-02-29' }).year
  ).toBe(2000)
  expect(inputs({ construction_year: 10000 }).age).toBe('agegroup_9')
  expect(inputs({ construction_year: '1985' }).year).toBe(1985)
})
it.each([
  ['01', '01', 'distr'],
  ['02', '01', 'oil'],
  ['07', '01', 'wood'],
  ['09', '01', 'gshp'],
  ['04', '01', 'elecb'],
  ['04', '03', 'delec'],
  [4, 3, 'delec'],
])('resolves established codes %s/%s to %s', (source, method, system) => {
  expect(
    inputs({ heating_energy_source: source, heating_method: method }).system
  ).toBe(system)
})
it('keeps explicit AWHP separate, refuses stale/conflicting/ambiguous evidence', () => {
  const building = selected({
    heating_energy_source: '10',
    heating_method: '01',
  })
  const signal: CurrentHeatingSignal = {
    buildingKey: building.buildingKey,
    system: 'awhp',
    origin: 'explicit-current-system',
    snapshot: { heating_energy_source: '10', heating_method: '01' },
  }
  expect(resolveRenovationInputs({ selectedBuilding: building })).toMatchObject(
    { status: 'unavailable', reasons: [{ code: 'ambiguous-heating' }] }
  )
  expect(
    resolveRenovationInputs({
      selectedBuilding: building,
      currentHeating: signal,
    })
  ).toMatchObject({ inputs: { system: 'awhp' } })
  expect(
    resolveRenovationInputs({
      selectedBuilding: building,
      currentHeating: { ...signal, system: 'gshp' },
    })
  ).toMatchObject({ inputs: { system: 'gshp' } })
  building.properties.heating_energy_source = '09'
  expect(
    resolveRenovationInputs({
      selectedBuilding: building,
      currentHeating: signal,
    })
  ).toMatchObject({
    status: 'unavailable',
    reasons: [{ code: 'stale-heating-signal' }],
  })
  expect(
    resolveRenovationInputs({
      selectedBuilding: building,
      currentHeating: {
        ...signal,
        snapshot: { ...signal.snapshot, heating_energy_source: '09' },
      },
    })
  ).toMatchObject({
    status: 'unavailable',
    reasons: [{ code: 'conflicting-heating' }],
  })
  const context = effective({
    ...building.properties,
    heating_energy_source: null,
  })
  context.fieldProvenance['details.heating_energy_source'] = {
    origin: 'user',
    status: 'user_unknown',
  }
  expect(
    resolveRenovationInputs({
      selectedBuilding: building,
      effectiveContext: context,
      currentHeating: {
        ...signal,
        snapshot: { ...signal.snapshot, heating_energy_source: null },
      },
    })
  ).toMatchObject({
    status: 'unavailable',
    reasons: [{ code: 'personal-unknown' }],
  })
  for (const source of ['1101', '1104', 'heat pump'])
    expect(resolve({ heating_energy_source: source })).toMatchObject({
      status: 'unavailable',
      reasons: [{ code: 'unresolved-heating' }],
    })
})
it.each([undefined, null, 0, -10, Infinity, NaN])(
  'preserves per-m² basis without substituting other areas for %s',
  (floor_area) => {
    const result = inputs({
      floor_area,
      total_area: 500,
      gross_floor_area: 400,
      heated_net_area: 300,
      energy_certificate_heated_area: 250,
    })
    expect(result.basis).toMatchObject({
      kind: 'perSquareMeter',
      sourceAreaField: 'floor_area',
      limitations: [
        expect.objectContaining({ code: 'missing-annual-area' }),
        expect.anything(),
      ],
    })
  }
)
it.each(['01', '07', '0110'])(
  'rejects unsupported purpose %s',
  (main_purpose) =>
    expect(resolve({ main_purpose })).toMatchObject({
      status: 'unavailable',
      reasons: [expect.objectContaining({ code: 'unsupported-purpose' })],
    })
)
it('rejects absent heating tuples and missing purpose', () => {
  expect(
    resolve({ main_purpose: '06', heating_energy_source: '07' })
  ).toMatchObject({
    status: 'unavailable',
    reasons: [{ code: 'unsupported-tuple' }],
  })
  expect(resolve({ main_purpose: null })).toMatchObject({
    status: 'unavailable',
    reasons: expect.arrayContaining([
      expect.objectContaining({ code: 'missing-input' }),
    ]),
  })
})
it('ignores stored columns, certificate facts and saved source scenarios', () => {
  const clean = evaluateScenario({
    context: {
      input: resolve(),
      metric: { metric: 'energy', components: ['total'] },
    },
    selection: ['aahp'],
  })
  const dirty = evaluateScenario({
    context: {
      input: resolve({
        delec_default_total: 0,
        delec_aahp_total: 999999,
        awhp_default_total: 0,
        model: { consumption_scenarios: { delec_aahp_total: 0 } },
        energy_certificate_recommendations_fi: 'Use solar',
        resident_count: 999,
      }),
      metric: { metric: 'energy', components: ['total'] },
    },
    selection: ['aahp'],
  })
  expect(dirty).toEqual(clean)
})
it('adapts saved effective fields, ignores source model values and binds a usable prefix hint', () => {
  const document = sourceBackedSavedBuilding()
  const context = effectiveContextFromSavedBuilding(document)
  expect(context.details).toBe(document.effective.details)
  const building = { ...selected(), buildingKey: document.building_key }
  Object.assign(document.effective.details, {
    ...properties,
    heating_energy_source: '10',
    heating_method: '01',
  })
  document.effective.scenario_prefix = 'awhp'
  document.effective.model_input_divergence = []
  for (const field of Object.keys(properties))
    document.field_provenance[`details.${field}`] = {
      origin: 'ryhti',
      status: 'available',
    }
  const signal = heatingSignalFromSavedBuilding(document)!
  expect(signal.system).toBe('awhp')
  const input = resolveRenovationInputs({
    selectedBuilding: building,
    effectiveContext: context,
    currentHeating: signal,
  })
  expect(input).toMatchObject({ inputs: { system: 'awhp' } })
  const before = evaluateScenario({
    context: { input, metric: { metric: 'energy', components: ['total'] } },
    selection: [],
  })
  document.effective.model = null
  const after = evaluateScenario({
    context: {
      input: resolveRenovationInputs({
        selectedBuilding: building,
        effectiveContext: context,
        currentHeating: signal,
      }),
      metric: { metric: 'energy', components: ['total'] },
    },
    selection: [],
  })
  expect(after).toEqual(before)
  Object.assign(document.effective.details, { heating_energy_source: '09' })
  expect(
    resolveRenovationInputs({
      selectedBuilding: building,
      effectiveContext: context,
      currentHeating: signal,
    })
  ).toMatchObject({
    status: 'unavailable',
    reasons: [{ code: 'stale-heating-signal' }],
  })
  document.effective.model_input_divergence = ['details.heating_energy_source']
  expect(heatingSignalFromSavedBuilding(document)).toBeUndefined()
  document.field_provenance['details.heating_energy_source'] = {
    origin: 'user',
    status: 'user_unknown',
  }
  expect(heatingSignalFromSavedBuilding(document)).toBeUndefined()
})
it('allows supported personal effective details with unavailable source and never mutates inputs', () => {
  const details = { ...properties }
  const context = effective(details)
  for (const field of Object.keys(details))
    context.fieldProvenance[`details.${field}`] = {
      origin: 'user',
      status: 'available',
      is_override: true,
    }
  const unavailableContext: EffectiveContext = {
    ...context,
    sourceAvailability: { details: { status: 'source_unavailable' } },
  }
  const building = selected()
  const before = JSON.stringify({ building, unavailableContext })
  expect(
    resolveRenovationInputs({
      selectedBuilding: building,
      effectiveContext: unavailableContext,
    })
  ).toMatchObject({ status: 'available', inputs: { origin: 'effective' } })
  expect(JSON.stringify({ building, unavailableContext })).toBe(before)
})
it.each([-1, 0, NaN, Infinity, 1990.5])(
  'retains an invalid explicit year reason for %s',
  (construction_year) => {
    expect(
      resolve({ construction_year, completion_date: undefined })
    ).toMatchObject({
      status: 'unavailable',
      reasons: expect.arrayContaining([
        expect.objectContaining({
          code: 'invalid-input',
          field: 'construction_year',
        }),
      ]),
    })
  }
)
