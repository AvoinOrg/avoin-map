import React from 'react'
import '@testing-library/jest-dom'
import {
  fireEvent,
  render,
  screen,
  within,
  waitFor,
} from '@testing-library/react'
import { Tolgee, TolgeeProvider } from '@tolgee/react'
import { FormatIcu } from '@tolgee/format-icu'
import { AppThemeProvider } from '#/common/style/theme'
import en from '@i18n/energiakartta/en.json'
import fi from '@i18n/energiakartta/fi.json'
import type { EnergymapSelectedBuilding } from 'applets/energy/common/types'
import { resolveRenovationInputs } from 'applets/energy/common/renovation/input'
import {
  recommendRenovations,
  evaluateScenario,
  onNativeAreaBasis,
  compareRenovations,
} from 'applets/energy/common/renovation/model'
import * as reference from 'applets/energy/common/renovation/reference'
import { CURRENT_REFERENCE_DATA } from 'applets/energy/common/currentReferenceData'
import { useRenovationController } from './useRenovationController'
import { RenovationStateProvider } from './RenovationStateProvider'
import RenovationTab from './RenovationTab'
import {
  RenovationComparisonOutput,
  RenovationConsumptionResult,
  RenovationScenarioOutput,
} from './RenovationResults'

let mockOwner = 'owner-1'
jest.mock(
  'applets/energy/common/savedBuildings/SavedBuildingsProvider',
  () => ({
    useSavedBuildings: () => ({
      status: 'authenticated',
      scope: { identity: mockOwner },
      origin: 'http://test.invalid',
    }),
  })
)

export const building = (properties = {}): EnergymapSelectedBuilding => ({
  id: 'b',
  buildingKey: 'b',
  source: 's',
  sourceLayer: 's',
  layerId: 's',
  properties: {
    main_purpose: '05',
    construction_year: 1990,
    heating_energy_source: '04',
    heating_method: '03',
    floor_area: 100,
    ...properties,
  },
})
const Provider = ({
  children,
  locale = 'en',
}: {
  children: React.ReactNode
  locale?: string
}) => {
  const [tolgee] = React.useState(() =>
    Tolgee()
      .use(FormatIcu())
      .init({
        language: locale,
        defaultNs: 'energiakartta',
        staticData: { 'en:energiakartta': en, 'fi:energiakartta': fi },
      })
  )
  return (
    <TolgeeProvider tolgee={tolgee}>
      <AppThemeProvider disableCssBaseline>{children}</AppThemeProvider>
    </TolgeeProvider>
  )
}
const Harness = ({
  selected = building(),
  identity = 'owner/b',
  hidden = false,
  mobile = false,
  locale = 'en',
}: {
  selected?: EnergymapSelectedBuilding
  identity?: string
  hidden?: boolean
  mobile?: boolean
  locale?: string
}) => {
  const controller = useRenovationController(identity)
  return hidden ? null : (
    <RenovationTab
      input={resolveRenovationInputs({ selectedBuilding: selected })}
      readState="public"
      locale={locale}
      controller={controller}
      forceMobileLayout={mobile}
    />
  )
}
const top = () => screen.getByTestId('renovation-top-controls')
const recommendation = () => screen.getByTestId('renovation-recommendation')
const upperTable = (side: HTMLElement) =>
  within(side).getByTestId('renovation-consumption-values')
const clickMetric = (name: string) =>
  fireEvent.click(
    within(top()).getByRole('button', { name: `Display metric: ${name}` })
  )
const expectRows = (
  side: HTMLElement,
  symbol: string,
  annual: string,
  area: string
) => {
  const [whole, normalized] = upperTable(side).querySelectorAll<HTMLElement>(
    '[data-metric-value-id]'
  )
  expect(whole).toHaveAttribute('data-metric-value-id', 'annualTotal')
  expect(normalized).toHaveAttribute('data-metric-value-id', 'perSquareMeter')
  for (const [row, amount, basis] of [
    [whole, annual, 'all'],
    [normalized, area, 'm²'],
  ] as const) {
    expect(within(row).getByText(amount)).toBeInTheDocument()
    expect(within(row).getByText(symbol)).toBeInTheDocument()
    expect(within(row).getByText(`${symbol} / ${basis}`)).toBeInTheDocument()
  }
}
const bottom = () => screen.getByTestId('renovation-bottom-controls')
const a = () => screen.getByTestId('renovation-scenario-a')
const b = () => screen.getByTestId('renovation-scenario-b')
const select = async (side: 'A' | 'B', names: string[]) => {
  const trigger = screen.getByRole('combobox', {
    name: `Scenario ${side} renovations`,
  })
  fireEvent.click(trigger)
  await waitFor(
    () => expect(trigger).toHaveAttribute('aria-expanded', 'true'),
    { timeout: 5000 }
  )
  for (const name of names) {
    const option = await screen.findByRole(
      'option',
      { name },
      { timeout: 5000 }
    )
    fireEvent.mouseMove(option)
    fireEvent.click(option)
  }
  fireEvent.click(trigger)
  await waitFor(
    () => expect(trigger).toHaveAttribute('aria-expanded', 'false'),
    { timeout: 5000 }
  )
}

it('uses real model values, independent metrics/components and complete scenario selections', async () => {
  render(
    <Provider>
      <Harness />
    </Provider>
  )
  expect(
    await screen.findByTestId('renovation-recommendation')
  ).toHaveTextContent('Ground-source heat pump')
  expect(top()).toHaveTextContent('24,613') // same annual precision as the basic table
  expect(a()).toHaveTextContent('24,613 kWh')
  expect(a()).toHaveTextContent('0% — no change from the unchanged baseline')
  expect(screen.queryByTestId('renovation-difference')).toBeNull()
  await select('B', ['Air-to-water heat pump (AWHP)', 'Windows + doors'])
  await waitFor(() =>
    expect(b()).toHaveTextContent('Air-to-water heat pump (AWHP)')
  )
  expect(b()).toHaveTextContent('Windows + doors')
  expect(b()).not.toHaveTextContent('no exact reference row')
  const before = { a: a().textContent, b: b().textContent }
  fireEvent.click(
    within(top()).getByRole('button', { name: 'Display metric: Water' })
  )
  expect(
    within(top()).getByRole('button', { name: 'Display metric: Water' })
  ).toHaveAttribute('aria-pressed', 'true')
  expect(screen.getByTestId('renovation-recommendation')).toHaveTextContent(
    'Water-saving effects are unavailable'
  )
  expect(a().textContent).toBe(before.a)
  expect(b().textContent).toBe(before.b)
  fireEvent.click(
    within(bottom()).getByRole('button', {
      name: 'Comparison metric: Operational CO₂',
    })
  )
  expect(b()).toHaveTextContent('kg CO₂ / all')
  expect(
    within(top()).getByRole('button', { name: 'Display metric: Water' })
  ).toHaveAttribute('aria-pressed', 'true')
  fireEvent.click(
    within(top()).getByRole('button', {
      name: 'Display metric: Energy use',
    })
  )
  fireEvent.click(within(top()).getByRole('button', { name: 'Heating energy' }))
  expect(top()).not.toHaveTextContent('24,613')
  fireEvent.click(within(top()).getByRole('button', { name: 'Water heating' }))
  expect(
    within(top()).getByRole('button', { name: 'Water heating' })
  ).toHaveAttribute('aria-pressed', 'true')
  fireEvent.click(
    within(top()).getByRole('button', {
      name: 'Display metric: Energy use',
    })
  )
  expect(
    within(top()).getByRole('button', { name: 'Water heating' })
  ).toHaveAttribute('aria-pressed', 'true')
  expect(screen.getByTestId('renovation-recommendation')).toHaveTextContent(
    'Water heating is not modeled separately'
  )
})

// Multiple real Base UI dropdown transitions and full model renders make this
// case heavier than a single interaction. Keep its timeout local to this case.
it('retains unsupported combinations and composable highlights; baseline and the valid opposite side remain visible', async () => {
  render(
    <Provider>
      <Harness />
    </Provider>
  )
  await screen.findByTestId('renovation-tab')
  await select('A', [
    'Roof insulation (numerical effect unavailable)',
    'Windows + doors',
    'Solar PV + solar thermal',
  ])
  expect(a()).toHaveTextContent(
    'Roof insulation remains selected and highlighted'
  )
  expect(a().querySelector('[data-part="roof"]')).toHaveAttribute(
    'data-highlighted',
    'true'
  )
  expect(a().querySelector('[data-part="windows"]')).toHaveAttribute(
    'data-highlighted',
    'true'
  )
  expect(a().querySelector('[data-part="solar"]')).toBeInTheDocument()
  expect(b()).toHaveTextContent('24,613 kWh')
  expect(screen.queryByTestId('renovation-difference')).toBeNull()
  fireEvent.click(
    screen.getByRole('button', { name: 'Clear scenario A to baseline' })
  )
  expect(a()).toHaveTextContent('24,613 kWh')
  await select('A', [
    'Ground-source heat pump (GSHP)',
    'Solar PV + solar thermal',
  ])
  expect(a()).toHaveTextContent('kWh / all')
  expect(a()).not.toHaveTextContent('no exact reference row')
  expect(a()).toHaveTextContent('less than the unchanged baseline')
  await select('A', [
    'Air-to-water heat pump (AWHP)',
    'Windows + doors',
  ])
  expect(a()).toHaveTextContent('Select only one replacement heating system')
  expect(a()).not.toHaveTextContent('Individual savings are not added')
  expect(a()).toHaveTextContent('Windows + doors')
  await select('A', ['Air-to-water heat pump (AWHP)'])
  expect(a()).toHaveAttribute('data-calculation', 'estimate')
  expect(a()).toHaveTextContent('Derived estimate')
  expect(a()).not.toHaveTextContent('Select only one replacement heating system')
}, 15000)

it('keeps a failed composed selection without presenting it as an estimate', async () => {
  render(
    <Provider>
      <Harness
        selected={building({
          construction_year: 1970,
          heating_energy_source: '02',
          heating_method: '01',
        })}
      />
    </Provider>
  )
  await screen.findByTestId('renovation-tab')
  fireEvent.click(
    within(bottom()).getByRole('button', { name: 'Heating energy' })
  )
  await select('A', [
    'Ground-source heat pump (GSHP)',
    'Air-to-air heat pump (AAHP)',
    'Solar PV + solar thermal',
    'Windows + doors',
  ])
  expect(a()).toHaveAttribute('data-calculation', 'unavailable')
  for (const label of [
    'Ground-source heat pump (GSHP)',
    'Air-to-air heat pump (AAHP)',
    'Solar PV + solar thermal',
    'Windows + doors',
  ])
    expect(a()).toHaveTextContent(label)
  expect(a()).toHaveTextContent('A finite valid result could not be calculated.')
  expect(a()).not.toHaveTextContent('Derived estimate')
  expect(
    within(a()).queryByTestId('renovation-consumption-values')
  ).toBeNull()
}, 15000)

it('moves one scenario from exact to estimated without changing the other scenario', async () => {
  render(
    <Provider>
      <Harness />
    </Provider>
  )
  await screen.findByTestId('renovation-tab')
  await select('A', [
    'Ground-source heat pump (GSHP)',
    'Solar PV + solar thermal',
  ])
  expect(a()).toHaveAttribute('data-calculation', 'exact')
  expect(a()).not.toHaveTextContent('Derived estimate')
  const scenarioA = a().textContent

  await select('B', [
    'Ground-source heat pump (GSHP)',
    'Solar PV + solar thermal',
  ])
  expect(b()).toHaveAttribute('data-calculation', 'exact')
  await select('B', ['Air-to-air heat pump (AAHP)'])
  expect(b()).toHaveAttribute('data-calculation', 'estimate')
  expect(b()).toHaveTextContent('Derived estimate')
  expect(b()).toHaveTextContent(
    'Calculated subsets: Air-to-air heat pump (AAHP); Ground-source heat pump (GSHP) + Solar PV + solar thermal.'
  )
  expect(b()).toHaveTextContent('9,781 kWh')
  expect(b()).toHaveTextContent('97.8 kWh')
  expect(b()).toHaveTextContent('-60.26% less than the unchanged baseline')
  expect(a().textContent).toBe(scenarioA)

  expect(
    within(a()).getByRole('button', {
      name: 'Scenario A · Floor area and annual estimate',
    })
  ).toBeInTheDocument()
  expect(
    within(b()).getByRole('button', {
      name: 'Scenario B · Floor area and annual estimate',
    })
  ).toBeInTheDocument()
  fireEvent.click(
    screen.getByRole('button', { name: 'Clear scenario B to baseline' })
  )
  expect(b()).toHaveAttribute('data-calculation', 'exact')
  expect(b()).not.toHaveTextContent('Derived estimate')
  expect(a().textContent).toBe(scenarioA)
}, 15000)

it('refreshes same-building inputs, preserves state through remount/mobile, and resets on building/owner changes', async () => {
  const { rerender } = render(
    <Provider>
      <Harness />
    </Provider>
  )
  await select('B', ['Air-to-air heat pump (AAHP)'])
  rerender(
    <Provider>
      <Harness selected={building({ floor_area: 200 })} mobile />
    </Provider>
  )
  expect(b()).toHaveTextContent('41,613 kWh')
  expect(upperTable(top())).toHaveTextContent('49,227 kWh')
  rerender(
    <Provider>
      <Harness hidden />
    </Provider>
  )
  rerender(
    <Provider>
      <Harness />
    </Provider>
  )
  expect(b()).toHaveTextContent('Air-to-air heat pump (AAHP)')
  rerender(
    <Provider>
      <Harness
        selected={building({ main_purpose: '99', floor_area: undefined })}
      />
    </Provider>
  )
  expect(b()).toHaveTextContent('Air-to-air heat pump (AAHP)')
  expect(b()).toHaveTextContent('detached houses and apartment buildings only')
  expect(screen.queryByTestId('renovation-consumption-values')).toBeNull()
  expect(recommendation()).toHaveTextContent(
    'An overall modeled recommendation is unavailable'
  )
  expect(recommendation()).not.toHaveTextContent('Ground-source heat pump')
  expect(
    screen.getAllByRole('button', { name: /metric: Water$/ })
  ).toHaveLength(2)
  rerender(
    <Provider>
      <Harness identity="another-owner/b" />
    </Provider>
  )
  expect(b()).toHaveTextContent('Unchanged baseline')
  expect(b()).not.toHaveTextContent('Air-to-air heat pump (AAHP)')
})

it.each(['en', 'fi'])(
  'renders per-m², sparse reasons and model limitations with resolved translations (%s)',
  async (locale) => {
    render(
      <Provider locale={locale}>
        <Harness
          locale={locale}
          selected={building({ floor_area: 0, heating_energy_source: '07' })}
          mobile
        />
      </Provider>
    )
    expect(await screen.findByTestId('renovation-tab')).not.toHaveTextContent(
      'renovation_model.'
    )
    expect(a()).toHaveTextContent('kWh / m²')
    for (const side of [top(), recommendation()]) {
      const rows = upperTable(side).querySelectorAll('[data-metric-value-id]')
      expect(rows).toHaveLength(1)
      expect(rows[0]).toHaveAttribute('data-metric-value-id', 'perSquareMeter')
      expect(rows[0]).toHaveTextContent('kWh / m²')
      expect(side).toHaveTextContent(
        locale === 'en' ? 'Annual output requires' : 'Vuositulos edellyttää'
      )
    }
    expect(a()).toHaveTextContent(
      locale === 'en' ? 'Annual output requires' : 'Vuositulos edellyttää'
    )
    expect(screen.getByTestId('renovation-recommendation')).toHaveTextContent(
      'IDA ICE'
    )
    expect(
      screen.getByTestId('renovation-static-information')
    ).not.toHaveTextContent(/rapid payback|doubles insulation/i)
  }
)

it('renders a valid zero without truthiness pruning', async () => {
  const input = resolveRenovationInputs({ selectedBuilding: building() })
  const factors = JSON.parse(JSON.stringify(CURRENT_REFERENCE_DATA))
  for (const carrier of Object.keys(factors.emissionFactors.byCarrier))
    Object.assign(factors.emissionFactors.byCarrier, {
      [carrier]: { status: 'supported', value: 0 },
    })
  const comparison = compareRenovations({
    context: { input, metric: { metric: 'co2' }, factors },
    a: [],
    b: ['aahp'],
  })
  expect(comparison.a.normalized).toMatchObject({
    status: 'available',
    value: { amount: 0 },
  })
  expect(comparison.a.change.status).toBe('unavailable')
  expect(
    recommendRenovations({ input, metric: { metric: 'co2' }, factors }).status
  ).toBe('no-positive-improvement')
  render(
    <Provider>
      <RenovationComparisonOutput
        scenario={comparison.a}
        basis={input.status === 'available' ? input.inputs.basis : undefined}
        locale="en"
        label="Scenario A"
      />
    </Provider>
  )
  expect((await screen.findAllByText('0')).length).toBeGreaterThan(0)
})

it('projects a stable whole-building package through every available display metric', async () => {
  render(
    <Provider>
      <Harness
        selected={building({
          heating_energy_source: '07',
          construction_year: 1970,
        })}
      />
    </Provider>
  )
  await screen.findByTestId('renovation-tab')
  const expectSolar = () => {
    expect(
      within(recommendation()).getByRole('heading', {
        name: 'Renovation recommendations',
      })
    ).toBeInTheDocument()
    expect(
      within(recommendation()).getByRole('heading', {
        name: 'Energy recommendations',
      })
    ).toBeInTheDocument()
    expect(recommendation()).toHaveTextContent(
      'No modeled measure recommended.'
    )
    expect(recommendation()).toHaveTextContent('Solar PV + solar thermal')
    expect(recommendation()).not.toHaveTextContent(
      /Ground-source heat pump|Windows \+ doors|Baseline X₀|Xₛ|Energy certificate advice/
    )
  }
  expectSolar()
  expectRows(top(), 'kWh', '45,500', '455')
  expectRows(recommendation(), 'kWh', '41,402', '414')
  clickMetric('Running energy cost')
  expectRows(top(), '€', '4,249', '42.5')
  expectRows(recommendation(), '€', '3,854', '38.5')
  expectSolar()
  clickMetric('Operational CO₂')
  expectRows(top(), 'kg CO₂', '109', '1.1')
  expectRows(recommendation(), 'kg CO₂', '92', '0.9')
  expectSolar()
  clickMetric('Energy use')
  fireEvent.click(within(top()).getByRole('button', { name: 'Electricity' }))
  expectRows(top(), 'kWh', '2,430', '24.3')
  expectRows(recommendation(), 'kWh', '2,035', '20.3')
  expectSolar()
  clickMetric('Water')
  expectSolar()
  expect(recommendation()).toHaveTextContent(
    'Water-saving effects are unavailable'
  )
  expect(
    within(recommendation()).queryByTestId('renovation-consumption-values')
  ).toBeNull()
  clickMetric('Energy use')
  expect(
    within(top()).getByRole('button', { name: 'Electricity' })
  ).toHaveAttribute('aria-pressed', 'true')
  fireEvent.click(within(top()).getByRole('button', { name: 'Water heating' }))
  expectSolar()
  expect(recommendation()).toHaveTextContent(
    'Water heating is not modeled separately'
  )
  expect(recommendation()).toHaveTextContent(
    'Included in ranking: Total energy'
  )
  expect(a()).toHaveTextContent('45,500')
})

it('shows the localized message when usable evidence yields no positive overall score', async () => {
  const lookup = reference.lookupReference
  const rows = jest.spyOn(reference, 'lookupReference').mockImplementation(
    (tuple) => {
      const row = lookup(tuple)
      return row && { ...row, heat: 0, elec: 100, total: 100 }
    }
  )
  try {
    render(
      <Provider locale="fi">
        <Harness locale="fi" />
      </Provider>
    )
    expect(
      await within(recommendation()).findByText(
        'Yksikään toimenpidepaketti ei saanut positiivista kokonaispistemäärää.'
      )
    ).toBeVisible()
  } finally {
    rows.mockRestore()
  }
})

it('keeps valid zero and a valid opposite table when a ranking category is excluded', async () => {
  const model = await import('applets/energy/common/renovation/model')
  const evaluate = model.evaluateScenario
  const rank = model.recommendOverallRenovation
  const lookup = reference.lookupReference
  const factors = JSON.parse(JSON.stringify(CURRENT_REFERENCE_DATA))
  // Solar has no purchased electricity in this fixture. Only it can show cost
  // without the electricity price, and the wood baseline still needs that price.
  const rows = jest
    .spyOn(reference, 'lookupReference')
    .mockImplementation((tuple) => {
      const row = lookup(tuple)
      return row && tuple.system === 'wood' && tuple.measure === 'solar'
        ? { ...row, elec: 0, total: row.heat }
        : row
    })
  factors.annualEnergyCostPrices.byBuildingClass.detachedHouse.electricity = {
    status: 'unsupported',
    reason: 'not-supplied',
  }
  const ranking = jest
    .spyOn(model, 'recommendOverallRenovation')
    .mockImplementation((context) => rank({ ...context, factors }))
  const evaluator = jest
    .spyOn(model, 'evaluateScenario')
    .mockImplementation((args) =>
      evaluate({ ...args, context: { ...args.context, factors } })
    )
  try {
    render(
      <Provider>
        <Harness
          selected={building({
            heating_energy_source: '07',
            construction_year: 1970,
          })}
        />
      </Provider>
    )
    await screen.findByTestId('renovation-tab')
    clickMetric('Running energy cost')
    expect(top()).toHaveTextContent(
      'A required price or emissions factor is missing'
    )
    expect(
      within(top()).queryByTestId('renovation-consumption-values')
    ).toBeNull()
    expectRows(recommendation(), '€', '3,526', '35.3')
    expect(recommendation()).toHaveTextContent('Solar PV + solar thermal')
    expect(recommendation()).toHaveTextContent(
      'Excluded from ranking: Running energy cost'
    )
    clickMetric('Operational CO₂')
    expectRows(top(), 'kg CO₂', '109', '1.1')
    expectRows(recommendation(), 'kg CO₂', '0', '0')
  } finally {
    evaluator.mockRestore()
    ranking.mockRestore()
    rows.mockRestore()
  }
})

it('retains selections across the existing editor route unmount and drops them on an owner switch', async () => {
  const Route = ({ editing = false }: { editing?: boolean }) => (
    <Provider>
      <RenovationStateProvider>
        {editing ? <p>Existing editor route</p> : <Harness />}
      </RenovationStateProvider>
    </Provider>
  )
  const view = render(<Route />)
  await screen.findByTestId('renovation-tab')
  fireEvent.click(
    within(top()).getByRole('button', { name: 'Display metric: Water' })
  )
  await select('B', ['Air-to-air heat pump (AAHP)'])
  view.rerender(<Route editing />)
  view.rerender(<Route />)
  expect(
    within(top()).getByRole('button', { name: 'Display metric: Water' })
  ).toHaveAttribute('aria-pressed', 'true')
  expect(b()).toHaveTextContent('Air-to-air heat pump (AAHP)')
  mockOwner = 'owner-2'
  view.rerender(<Route />)
  expect(b()).toHaveTextContent('Unchanged baseline')
  expect(
    within(top()).getByRole('button', {
      name: 'Display metric: Energy use',
    })
  ).toHaveAttribute('aria-pressed', 'true')
  mockOwner = 'owner-1'
})

it('labels an effective personal floor-area override instead of implying an official registry value', async () => {
  const selected = building({ heated_net_area: 999 })
  const input = resolveRenovationInputs({
    selectedBuilding: selected,
    effectiveContext: {
      buildingKey: selected.buildingKey,
      details: { ...selected.properties, floor_area: 200 }, // explicit fixture assumption
      fieldProvenance: {
        'details.floor_area': {
          origin: 'user',
          status: 'available',
          is_override: true,
        },
      },
      sourceAvailability: {},
    },
  })
  const baseline = recommendRenovations({
    input,
    metric: { metric: 'energy', components: ['total'] },
  }).baseline
  render(
    <Provider>
      <RenovationScenarioOutput scenario={baseline} locale="en" />
    </Provider>
  )
  expect(
    await screen.findByText('Floor-area source: personal input.')
  ).toBeInTheDocument()
  expect(screen.getByText(/registry floor area 200 m²/)).toBeInTheDocument()
  expect(screen.queryByText(/999 m²/)).not.toBeInTheDocument()
})

it('shares controls and table, preserves modeled total and restores it after the last component is cleared', async () => {
  render(
    <Provider>
      <Harness />
    </Provider>
  )
  const values = await within(top()).findByTestId(
    'renovation-consumption-values'
  )
  const total = values.textContent
  expect(
    within(top()).getByTestId('energy-consumption-presentation')
  ).not.toContainElement(values)
  expect(upperTable(recommendation())).not.toBe(values)
  expect(
    within(bottom()).queryByTestId('renovation-consumption-values')
  ).toBeNull()
  expect(
    within(top()).queryByRole('button', { name: 'Total energy' })
  ).toBeNull()
  const heating = within(top()).getByRole('button', { name: 'Heating energy' })
  expect(heating).toHaveAttribute('aria-pressed', 'false')
  fireEvent.click(heating)
  expect(values.textContent).not.toBe(total)
  fireEvent.click(heating)
  expect(values.textContent).toBe(total)
  expect(heating).toHaveAttribute('aria-pressed', 'false')
  fireEvent.click(heating)
  fireEvent.click(within(top()).getByRole('button', { name: 'Electricity' }))
  const expected = recommendRenovations({
    input: resolveRenovationInputs({ selectedBuilding: building() }),
    metric: { metric: 'energy', components: ['heating', 'electricity'] },
  }).baseline.result
  expect(expected.status).toBe('available')
  if (expected.status === 'available')
    expect(values).toHaveTextContent(
      new Intl.NumberFormat('en', { maximumFractionDigits: 0 }).format(
        expected.value.amount
      )
    )
})

it('shows an absolute zero and an unavailable percentage for the lower comparison', async () => {
  const model = await import('applets/energy/common/renovation/model')
  const actualCompare = model.compareRenovations
  const factors = JSON.parse(JSON.stringify(CURRENT_REFERENCE_DATA))
  for (const carrier of Object.keys(factors.emissionFactors.byCarrier))
    factors.emissionFactors.byCarrier[carrier] = {
      status: 'supported',
      value: 0,
    }
  const comparison = jest
    .spyOn(model, 'compareRenovations')
    .mockImplementation((args) =>
      actualCompare({ ...args, context: { ...args.context, factors } })
    )
  try {
    render(
      <Provider>
        <Harness />
      </Provider>
    )
    await screen.findByTestId('renovation-tab')
    fireEvent.click(
      within(bottom()).getByRole('button', {
        name: 'Comparison metric: Operational CO₂',
      })
    )
    for (const scenario of [a(), b()]) {
      expect(scenario).toHaveTextContent('0 kg CO₂')
      expect(
        within(scenario).getByText(/percentage change is unavailable/i)
      ).toBeVisible()
      expect(scenario).not.toHaveTextContent(/0% relative|0% less|0% more/)
    }
    expect(screen.queryByTestId('renovation-difference')).toBeNull()
  } finally {
    comparison.mockRestore()
  }
})

it.each([100, 100.3, Number.MAX_VALUE])(
  'reads the modeled solar electricity intensity directly at %s m²',
  async (floor_area) => {
    const solar = reference.lookupReference({
      type: 'dh',
      age: 'agegroup_8',
      system: 'gshp',
      measure: 'solar',
    })
    if (!solar) throw new Error('Solar fixture unavailable')
    expect(solar.elec).toBe(27.25)
    render(
      <Provider>
        <Harness
          selected={building({
            construction_year: 2015,
            heating_energy_source: '09',
            heating_method: '01',
            floor_area,
          })}
        />
      </Provider>
    )
    await screen.findByTestId('renovation-tab')
    fireEvent.click(within(top()).getByRole('button', { name: 'Electricity' }))
    expect(recommendation()).toHaveTextContent('Solar PV + solar thermal')
    const normalized = new Intl.NumberFormat('en', {
      maximumFractionDigits: 1,
    }).format(solar.elec)
    expect(normalized).toBe('27.3')
    const table = upperTable(recommendation())
    const projectedAnnual = solar.elec * floor_area
    if (Number.isFinite(projectedAnnual)) {
      expectRows(
        recommendation(),
        'kWh',
        new Intl.NumberFormat('en', { maximumFractionDigits: 0 }).format(
          projectedAnnual
        ),
        normalized
      )
    } else {
      expect(
        table.querySelector('[data-metric-value-id="annualTotal"]')
      ).toBeNull()
      expect(
        table.querySelector('[data-metric-value-id="perSquareMeter"]')
      ).toHaveTextContent(normalized)
      const numericalReason = 'A finite valid result could not be calculated.'
      expect(recommendation()).toHaveTextContent(numericalReason)
      expect(recommendation()).toHaveTextContent(/registry floor area/)
    }
  }
)

it.each(['en', 'fi'])(
  'renders annual and normalized modeled Energy with basic-table precision and units (%s)',
  async (locale) => {
    const input = resolveRenovationInputs({ selectedBuilding: building() })
    if (input.status !== 'available') throw new Error('Fixture unavailable')
    const metric = { metric: 'energy', components: ['total'] } as const
    const annual = evaluateScenario({
      context: { input, metric },
      selection: [],
    })
    const normalized = evaluateScenario({
      context: { input: onNativeAreaBasis(input), metric },
      selection: [],
    })
    if (
      annual.result.status !== 'available' ||
      normalized.result.status !== 'available'
    )
      throw new Error('Fixture unavailable')
    render(
      <Provider locale={locale}>
        <RenovationConsumptionResult
          annual={annual.result}
          normalized={normalized.result}
          basis={input.inputs.basis}
          locale={locale}
        />
      </Provider>
    )
    const table = await screen.findByTestId('renovation-consumption-values')
    const rows = table.querySelectorAll('[data-metric-value-id]')
    expect(rows).toHaveLength(2)
    expect(rows[0]).toHaveAttribute('data-metric-value-id', 'annualTotal')
    expect(rows[0]).toHaveTextContent(
      new Intl.NumberFormat(locale, { maximumFractionDigits: 0 })
        .format(annual.result.value.amount)
        .replace(/\u00a0/g, ' ')
    )
    expect(rows[0]).toHaveTextContent(
      locale === 'fi' ? 'kWh / Kaikki' : 'kWh / all'
    )
    expect(rows[1]).toHaveAttribute('data-metric-value-id', 'perSquareMeter')
    expect(rows[1]).toHaveTextContent(
      new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(
        normalized.result.value.amount
      )
    )
    expect(rows[1]).toHaveTextContent('kWh / m²')
    expect(
      screen.getAllByText(
        /registry floor area 100 m²|rekisterin kerrosalaa 100 m²/
      ).length
    ).toBeGreaterThan(0)
  }
)

it.each([undefined, 0])(
  'keeps the normalized-only model output and missing-area explanation without inventing an annual row (%s)',
  async (floor_area) => {
    const metric = { metric: 'energy', components: ['heating'] } as const
    const scenario = recommendRenovations({
      input: resolveRenovationInputs({
        selectedBuilding: building({ floor_area }),
      }),
      metric,
    }).baseline
    render(
      <Provider>
        <RenovationConsumptionResult
          normalized={scenario.result}
          basis={
            scenario.result.status === 'available'
              ? scenario.result.value.basis
              : undefined
          }
          locale="en"
        />
      </Provider>
    )
    const table = await screen.findByTestId('renovation-consumption-values')
    expect(table.querySelectorAll('[data-metric-value-id]')).toHaveLength(1)
    expect(
      table.querySelector('[data-metric-value-id="annualTotal"]')
    ).toBeNull()
    expect(
      table.querySelector('[data-metric-value-id="perSquareMeter"]')
    ).toHaveTextContent('kWh / m²')
    expect(screen.getByText(/Annual output requires/)).toBeInTheDocument()
  }
)

it('retains personal area provenance, zero values and unavailable model reasons in the shared table', async () => {
  const metric = { metric: 'energy', components: ['total'] } as const
  const selected = building()
  const scenario = recommendRenovations({
    input: resolveRenovationInputs({
      selectedBuilding: selected,
      effectiveContext: {
        buildingKey: selected.buildingKey,
        details: { ...selected.properties, floor_area: 200 },
        fieldProvenance: {
          'details.floor_area': {
            origin: 'user',
            status: 'available',
            is_override: true,
          },
        },
        sourceAvailability: {},
      },
    }),
    metric,
  }).baseline
  if (scenario.result.status !== 'available')
    throw new Error('Fixture unavailable')
  const zero = {
    ...scenario,
    result: {
      ...scenario.result,
      value: { ...scenario.result.value, amount: 0 },
    },
  }
  const view = render(
    <Provider>
      <RenovationConsumptionResult
        annual={zero.result}
        normalized={{
          ...zero.result,
          value: {
            ...zero.result.value,
            basis: { ...zero.result.value.basis, kind: 'perSquareMeter' },
          },
        }}
        basis={zero.result.value.basis}
        locale="en"
      />
    </Provider>
  )
  const table = await screen.findByTestId('renovation-consumption-values')
  expect(
    table.querySelector('[data-metric-value-id="annualTotal"]')
  ).toHaveTextContent('0 kWh')
  expect(
    table.querySelector('[data-metric-value-id="perSquareMeter"]')
  ).toHaveTextContent('0 kWh')
  expect(
    screen.getAllByText('Floor-area source: personal input.').length
  ).toBeGreaterThan(0)
  expect(
    screen.getAllByText(/registry floor area 200 m²/).length
  ).toBeGreaterThan(0)
  const unavailable = recommendRenovations({
    input: resolveRenovationInputs({ selectedBuilding: building() }),
    metric: { metric: 'energy', components: ['waterHeating'] },
  }).baseline
  view.rerender(
    <Provider>
      <RenovationConsumptionResult
        normalized={unavailable.result}
        locale="en"
      />
    </Provider>
  )
  expect(screen.queryByTestId('renovation-consumption-values')).toBeNull()
  expect(
    screen.getByText(/Water heating is not modeled separately/)
  ).toBeInTheDocument()
})
