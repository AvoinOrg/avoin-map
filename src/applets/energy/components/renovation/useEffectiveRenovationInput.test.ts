import { resolveEffectiveRenovationInput } from './useEffectiveRenovationInput'
import { sourceBackedSavedBuilding } from 'applets/energy/common/savedBuildings/__fixtures__/documents'
import type { DraftEntry } from 'applets/energy/common/buildingCreation/controller'
import type { EnergymapSelectedBuilding } from 'applets/energy/common/types'
import { recommendRenovations } from 'applets/energy/common/renovation/model'

const properties = {
  main_purpose: '05',
  construction_year: 1990,
  heating_energy_source: '04',
  heating_method: '03',
  floor_area: 100,
}
const selectedBuilding: EnergymapSelectedBuilding = {
  id: 'unrelated',
  buildingKey: 'opaque/Ä',
  source: 's',
  sourceLayer: 's',
  layerId: 's',
  properties,
}
const document = () => {
  const d = sourceBackedSavedBuilding()
  d.building_key = selectedBuilding.buildingKey
  d.display_name = null
  d.overrides = {}
  d.scenario_inputs = {}
  d.effective.details = { ...properties }
  d.effective.scenario_prefix = 'delec'
  d.field_provenance = Object.fromEntries(
    Object.keys(properties).map((field) => [
      `details.${field}`,
      { origin: 'ryhti', status: 'available', is_override: false },
    ])
  )
  return d
}
const draft = (): DraftEntry => ({
  buildingKey: selectedBuilding.buildingKey,
  canonical: {
    ...document().base!,
    building_key: selectedBuilding.buildingKey,
    details: { ...properties },
    field_provenance: document().field_provenance,
  },
  baselineStatus: 'present',
  baseline: { document: document(), etag: '"etag"' },
  values: { display_name: null },
  touched: {},
  acceptedSections: {},
  edits: {},
  mutation: 'idle',
  error: null,
  reconciliation: null,
})
const run = (
  changes: Partial<Parameters<typeof resolveEffectiveRenovationInput>[0]> = {}
) =>
  resolveEffectiveRenovationInput({
    selectedBuilding,
    status: 'authenticated',
    document: changes.draft?.baseline?.document,
    ...changes,
  })

it('distinguishes guest, unresolved owner, definitive absence and retained current reads', () => {
  expect(
    run({ status: 'unauthenticated', document: document(), draft: draft() })
  ).toMatchObject({
    readState: 'public',
    input: { inputs: { origin: 'selected-source' } },
  })
  expect(run()).toMatchObject({
    readState: 'pending',
    input: { status: 'unavailable' },
  })
  expect(run({ status: 'loading' })).toMatchObject({ readState: 'pending' })
  expect(run({ errorKind: 'not-found' })).toMatchObject({
    readState: 'public',
    input: { status: 'available' },
  })
  expect(run({ errorKind: 'network' })).toMatchObject({
    readState: 'failed',
    input: { status: 'unavailable' },
  })
  expect(run({ document: document(), errorKind: 'network' })).toMatchObject({
    readState: 'retained',
    input: { status: 'available' },
  })
  expect(
    run({ document: { ...document(), building_key: 'other' } })
  ).toMatchObject({ input: { reasons: [{ code: 'identity-mismatch' }] } })
})
it('uses projected draft before saved and map; explicit unknown and invalid buffers cannot retain a winner', () => {
  expect(run({ draft: draft() }).readState).toBe('saved')
  const entry = draft()
  entry.values['overrides.construction_year'] = 2019
  entry.values['overrides.floor_area'] = 200
  expect(
    run({ document: entry.baseline!.document, draft: entry })
  ).toMatchObject({
    readState: 'draft',
    input: { inputs: { year: 2019, basis: { floorArea: 200 } } },
  })
  entry.values['overrides.construction_year'] = null
  expect(run({ draft: entry }).input).toMatchObject({
    status: 'unavailable',
    reasons: expect.arrayContaining([
      { code: 'personal-unknown', field: 'construction_year' },
    ]),
  })
  delete entry.values['overrides.construction_year']
  entry.buffers = { 'overrides.floor_area': { raw: '-', invalid: true } }
  const invalid = run({ draft: entry }).input
  expect(invalid).toMatchObject({
    status: 'unavailable',
    reasons: [{ code: 'invalid-input', field: 'floor_area' }],
  })
  expect(
    recommendRenovations({
      input: invalid,
      metric: { metric: 'energy', components: ['total'] },
    }).winner
  ).toBeNull()
  entry.buffers = {}
  delete entry.values['overrides.floor_area']
  entry.canonical!.details.floor_area = 300
  expect(run({ draft: entry }).input).toMatchObject({
    inputs: { year: 1990, basis: { floorArea: 300 } },
  })
})
it('invalidates the earlier heating hint without rebinding it, and recomputes every current tuple field', () => {
  const entry = draft()
  entry.values = {
    'overrides.main_purpose': '06',
    'overrides.construction_year': 2005,
    'overrides.heating_energy_source': '09',
  }
  expect(run({ draft: entry }).input).toMatchObject({
    status: 'available',
    inputs: { type: 'ab', year: 2005, system: 'gshp' },
  })
  entry.values['overrides.heating_energy_source'] = '04'
  entry.values['overrides.heating_method'] = '04'
  expect(run({ draft: entry }).input).toMatchObject({ status: 'unavailable' })
  entry.values['overrides.heating_method'] = null
  expect(run({ draft: entry }).input).toMatchObject({ status: 'unavailable' })
})
it('keeps valid personal values on canonical source loss, and gates unresolved drafts', () => {
  const entry = draft()
  entry.canonical = null
  entry.values = {
    'overrides.main_purpose': '05',
    'overrides.construction_year': 1980,
    'overrides.heating_energy_source': '09',
    'overrides.heating_method': '01',
    'overrides.floor_area': 150,
  }
  expect(run({ draft: entry }).input).toMatchObject({
    status: 'available',
    inputs: { year: 1980, system: 'gshp' },
  })
  entry.baselineStatus = 'loading'
  expect(run({ draft: entry })).toMatchObject({
    readState: 'pending',
    input: { status: 'unavailable' },
  })
  entry.baselineStatus = 'unavailable'
  expect(run({ draft: entry })).toMatchObject({ readState: 'failed' })
})

it('does not retain private documents or drafts after definitive read failures', () => {
  expect(
    run({ document: document(), draft: draft(), errorKind: 'forbidden' })
  ).toMatchObject({ readState: 'failed', input: { status: 'unavailable' } })
})

it('gates an obsolete draft until the current saved document or absence is rebased', () => {
  const entry = draft()
  const newer = {
    ...document(),
    revision: entry.baseline!.document.revision + 1,
  }
  expect(run({ document: newer, draft: entry })).toMatchObject({
    readState: 'pending',
    input: { status: 'unavailable' },
  })
  expect(run({ errorKind: 'not-found', draft: entry })).toMatchObject({
    readState: 'pending',
    input: { status: 'unavailable' },
  })
  expect(run({ document: undefined, draft: entry })).toMatchObject({
    readState: 'pending',
    input: { status: 'unavailable' },
  })
})
