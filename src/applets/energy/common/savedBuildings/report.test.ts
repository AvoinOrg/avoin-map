import {
  sourceBackedSavedBuilding,
  historicalSavedBuilding,
} from './__fixtures__/documents'
import {
  resolveSavedReportInput,
  resolveSavedReportWater,
  savedReportObservations,
} from './report'

test('resolves only the accepted effective renovation tuple and keeps the certificate area independent', () => {
  const document = sourceBackedSavedBuilding()
  Object.assign(document.effective.details, {
    main_purpose: '06',
    construction_year: 1978,
    heating_method: '01',
    heating_energy_source: '01',
    floor_area: 156,
  })
  for (const field of [
    'main_purpose',
    'construction_year',
    'heating_method',
    'heating_energy_source',
    'floor_area',
  ]) {
    document.field_provenance['details.' + field] = {
      origin: 'user',
      status: 'available',
      is_override: true,
    }
  }
  const initial = resolveSavedReportInput(document)
  expect(initial).toMatchObject({
    status: 'available',
    inputs: {
      age: 'agegroup_3',
      system: 'distr',
      basis: { kind: 'annual', floorArea: 156, provenance: { origin: 'user' } },
    },
  })
  expect(document.effective.certificate?.heated_net_area).toBe(120)
  document.effective.details.construction_year = 1985
  document.effective.details.floor_area = null
  document.field_provenance['details.floor_area'].status = 'user_unknown'
  expect(resolveSavedReportInput(document)).toMatchObject({
    status: 'available',
    inputs: { age: 'agegroup_4', basis: { kind: 'perSquareMeter' } },
  })
  expect(resolveSavedReportInput(historicalSavedBuilding())).toMatchObject({
    status: 'unavailable',
  })
})

test('uses accepted Residents, distinguishes unknown from unset and limits defaults to residential use', () => {
  const document = sourceBackedSavedBuilding()
  document.effective.resident_count_applicability = 'residential'
  document.effective.details.floor_area = 160
  document.field_provenance['details.floor_area'] = {
    origin: 'user',
    status: 'available',
    is_override: true,
  }
  document.scenario_inputs.resident_count = 2
  const first = resolveSavedReportWater(document)
  expect(first).toMatchObject({
    count: 2,
    personal: true,
    estimate: { status: 'complete' },
  })
  document.scenario_inputs.resident_count = 4
  const next = resolveSavedReportWater(document)
  expect(next).toMatchObject({
    count: 4,
    personal: true,
    estimate: { status: 'complete' },
  })
  if (
    first.estimate.status === 'complete' &&
    next.estimate.status === 'complete'
  )
    expect(next.estimate.cubicMetersPerYear).toBeCloseTo(
      first.estimate.cubicMetersPerYear * 2,
      0
    )
  document.scenario_inputs.resident_count = null
  expect(resolveSavedReportWater(document)).toMatchObject({
    count: null,
    personal: true,
    estimate: { status: 'unsupported' },
  })
  delete document.scenario_inputs.resident_count
  expect(resolveSavedReportWater(document)).toMatchObject({
    personal: false,
    estimate: { status: 'complete' },
  })
  document.effective.resident_count_applicability = 'unsupported'
  expect(resolveSavedReportWater(document)).toMatchObject({
    applicable: false,
    estimate: { status: 'unsupported' },
  })
})

test('keeps independently dated whole-building observations and preserves zero and unknown', () => {
  const document = sourceBackedSavedBuilding()
  document.scenario_inputs.utilities = {
    electricity: { grid_import_kwh: 0, calendar_year: 2025 },
    water: { supplied_volume_m3: null, calendar_year: 2024 },
  }
  expect(savedReportObservations(document)).toMatchObject([
    { amount: 0, year: 2025 },
    { amount: null, year: 2024 },
  ])
  delete document.scenario_inputs.utilities.water
  expect(savedReportObservations(document)[1]).toMatchObject({
    amount: undefined,
    year: undefined,
  })
})
