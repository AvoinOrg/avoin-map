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
  compareRenovations,
} from 'applets/energy/common/renovation/model'
import { CURRENT_REFERENCE_DATA } from 'applets/energy/common/currentReferenceData'
import { useRenovationController } from './useRenovationController'
import { RenovationStateProvider } from './RenovationStateProvider'
import RenovationTab from './RenovationTab'
import { RenovationScenarioOutput } from './RenovationResults'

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
  expect(top()).toHaveTextContent('24,613.46') // 100 m² fixture assumption
  expect(a()).toHaveTextContent('24,613.46')
  expect(screen.getByTestId('renovation-difference')).toHaveTextContent(
    '0% relative to scenario A'
  )
  await select('B', ['Air-to-water heat pump (AWHP)', 'Windows + doors'])
  await waitFor(() =>
    expect(b()).toHaveTextContent('Air-to-water heat pump (AWHP)')
  )
  expect(b()).toHaveTextContent('Windows + doors')
  expect(b()).not.toHaveTextContent('no exact reference row')
  const before = b().textContent
  fireEvent.click(
    within(top()).getByRole('button', { name: 'Recommendation metric: Water' })
  )
  expect(
    within(top()).getByRole('button', { name: 'Recommendation metric: Water' })
  ).toHaveAttribute('aria-pressed', 'true')
  expect(screen.getByTestId('renovation-recommendation')).toHaveTextContent(
    'Water-saving effects are unavailable'
  )
  expect(b().textContent).toBe(before)
  fireEvent.click(
    within(bottom()).getByRole('button', {
      name: 'Comparison metric: Operational CO₂',
    })
  )
  expect(b()).toHaveTextContent('kg CO₂/year')
  expect(
    within(top()).getByRole('button', { name: 'Recommendation metric: Water' })
  ).toHaveAttribute('aria-pressed', 'true')
  fireEvent.click(
    within(top()).getByRole('button', {
      name: 'Recommendation metric: Energy use',
    })
  )
  fireEvent.click(
    within(top()).getByRole('checkbox', { name: 'Heating energy' })
  )
  expect(top()).not.toHaveTextContent('24,613.46')
  fireEvent.click(
    within(top()).getByRole('checkbox', { name: 'Water heating' })
  )
  expect(
    within(top()).getByRole('checkbox', { name: 'Water heating' })
  ).toBeChecked()
  fireEvent.click(
    within(top()).getByRole('button', {
      name: 'Recommendation metric: Energy use',
    })
  )
  expect(
    within(top()).getByRole('checkbox', { name: 'Water heating' })
  ).toBeChecked()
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
  expect(b()).toHaveTextContent('24,613.46')
  expect(screen.getByTestId('renovation-difference')).not.toHaveTextContent(
    '0% relative'
  )
  fireEvent.click(
    screen.getByRole('button', { name: 'Clear scenario A to baseline' })
  )
  expect(a()).toHaveTextContent('24,613.46')
  await select('A', [
    'Ground-source heat pump (GSHP)',
    'Solar PV + solar thermal',
  ])
  expect(a()).toHaveTextContent('kWh/year')
  expect(a()).not.toHaveTextContent('no exact reference row')
  expect(screen.getByTestId('renovation-difference')).toHaveTextContent(
    'A uses less than B'
  )
  await select('A', ['Air-to-water heat pump (AWHP)'])
  expect(a()).toHaveTextContent('Select only one replacement heating system')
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
  expect(b()).toHaveTextContent('41,613.46')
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
    expect(a()).toHaveTextContent(
      locale === 'en' ? 'kWh/m²/year' : 'kWh/m²/vuosi'
    )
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
  expect(comparison.difference).toMatchObject({
    status: 'available',
    amount: 0,
    percentRelativeToA: { status: 'unavailable' },
  })
  expect(
    recommendRenovations({ input, metric: { metric: 'co2' }, factors }).status
  ).toBe('no-positive-improvement')
  render(
    <Provider>
      <RenovationScenarioOutput scenario={comparison.a} locale="en" />
    </Provider>
  )
  expect(await screen.findByText('0')).toBeInTheDocument()
})

it('changes the visible winner with metric and components, and reports a preserved reference price gap', async () => {
  const { rerender } = render(
    <Provider>
      <Harness
        selected={building({
          heating_energy_source: '07',
          construction_year: 1970,
        })}
      />
    </Provider>
  )
  const recommendation = () => screen.getByTestId('renovation-recommendation')
  expect(
    await screen.findByTestId('renovation-recommendation')
  ).toHaveTextContent('Ground-source heat pump (GSHP) + Windows + doors')
  fireEvent.click(
    within(top()).getByRole('button', {
      name: 'Recommendation metric: Operational CO₂',
    })
  )
  expect(recommendation()).toHaveTextContent('Solar PV + solar thermal')
  expect(recommendation()).toHaveTextContent('kg CO₂/year')
  fireEvent.click(
    within(top()).getByRole('button', {
      name: 'Recommendation metric: Energy use',
    })
  )
  fireEvent.click(within(top()).getByRole('checkbox', { name: 'Electricity' }))
  expect(recommendation()).toHaveTextContent('Solar PV + solar thermal')
  fireEvent.click(
    within(top()).getByRole('button', { name: 'Recommendation metric: Water' })
  )
  fireEvent.click(
    within(top()).getByRole('button', {
      name: 'Recommendation metric: Energy use',
    })
  )
  expect(
    within(top()).getByRole('checkbox', { name: 'Electricity' })
  ).toBeChecked()
  rerender(
    <Provider>
      <Harness
        selected={building({ main_purpose: '06', heating_energy_source: '01' })}
      />
    </Provider>
  )
  fireEvent.click(
    within(top()).getByRole('button', {
      name: 'Recommendation metric: Running energy cost',
    })
  )
  expect(recommendation()).toHaveTextContent(
    'Pellet (wood proxy)Price: Unavailable EUR/MWh'
  )
})

it('shows no positive improvement and a valid zero A-minus-B even when the percentage is unavailable', async () => {
  const model = await import('applets/energy/common/renovation/model')
  const actualRecommend = model.recommendRenovations
  const actualCompare = model.compareRenovations
  const factors = JSON.parse(JSON.stringify(CURRENT_REFERENCE_DATA))
  for (const carrier of Object.keys(factors.emissionFactors.byCarrier))
    factors.emissionFactors.byCarrier[carrier] = {
      status: 'supported',
      value: 0,
    }
  // Inject a controlled factor snapshot while retaining the real model and inputs.
  const recommendation = jest
    .spyOn(model, 'recommendRenovations')
    .mockImplementation((context) => actualRecommend({ ...context, factors }))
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
      within(top()).getByRole('button', {
        name: 'Recommendation metric: Operational CO₂',
      })
    )
    expect(screen.getByTestId('renovation-recommendation')).toHaveTextContent(
      'No strictly positive modeled saving was found'
    )
    fireEvent.click(
      within(bottom()).getByRole('button', {
        name: 'Comparison metric: Operational CO₂',
      })
    )
    expect(a()).toHaveTextContent('0 kg CO₂/year')
    expect(screen.getByTestId('renovation-difference')).toHaveTextContent(
      '0 kg CO₂/year'
    )
    expect(screen.getByTestId('renovation-difference')).toHaveTextContent(
      'A percentage is unavailable'
    )
    expect(screen.getByTestId('renovation-difference')).not.toHaveTextContent(
      '0% relative'
    )
    factors.emissionFactors.byCarrier.electricity = {
      status: 'unsupported',
      reason: 'not-supplied',
    }
    fireEvent.click(
      within(top()).getByRole('button', {
        name: 'Recommendation metric: Energy use',
      })
    )
    fireEvent.click(
      within(top()).getByRole('button', {
        name: 'Recommendation metric: Operational CO₂',
      })
    )
    expect(screen.getByTestId('renovation-recommendation')).toHaveTextContent(
      'A required price or emissions factor is missing'
    )
    expect(screen.getByTestId('renovation-recommendation')).toHaveTextContent(
      'No overall winner can be established'
    )
  } finally {
    recommendation.mockRestore()
    comparison.mockRestore()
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
    within(top()).getByRole('button', { name: 'Recommendation metric: Water' })
  )
  await select('B', ['Air-to-air heat pump (AAHP)'])
  view.rerender(<Route editing />)
  view.rerender(<Route />)
  expect(
    within(top()).getByRole('button', { name: 'Recommendation metric: Water' })
  ).toHaveAttribute('aria-pressed', 'true')
  expect(b()).toHaveTextContent('Air-to-air heat pump (AAHP)')
  mockOwner = 'owner-2'
  view.rerender(<Route />)
  expect(b()).toHaveTextContent('Unchanged baseline')
  expect(
    within(top()).getByRole('button', {
      name: 'Recommendation metric: Energy use',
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
