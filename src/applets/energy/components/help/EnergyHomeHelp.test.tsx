import React from 'react'
import '@testing-library/jest-dom'
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'

import { AppThemeProvider } from '#/common/style/theme'
import {
  EnergyHomeHelpProvider,
  EnergyMapHelpHeaderTrigger,
  EnergyMapHelpPanelTrigger,
  useEnergyFooterHelpAnchor,
} from './EnergyHomeHelp'

let mockMobile = false
let mockSidebarOpen = false
let mockFooterReplacement: 'building' | 'area' | null = null
let mockFooterBounds: DOMRect | null = null
let mockMapControls: Record<string, HTMLElement> = {}
const mockReleasedOwners: string[] = []
const mockSetSidebarOpen = jest.fn((open: boolean) => {
  mockSidebarOpen = open
})

jest.mock('@tolgee/react', () => ({
  useTranslate: () => ({ t: (key: string) => key }),
  T: ({ keyName }: { keyName: string }) => <>{keyName}</>,
}))
jest.mock('#/common/hooks/ui/useIsMobile', () => ({
  useIsMobile: () => mockMobile,
}))
jest.mock('#/common/store', () => ({
  useUIStore: (selector: (state: unknown) => unknown) =>
    selector({
      isSidebarOpen: mockSidebarOpen,
      setIsSidebarOpen: mockSetSidebarOpen,
    }),
}))
jest.mock('#/common/hooks/map/useVisibleLayerGroupIds', () => ({
  useVisibleLayerGroupIds: () => [],
}))
jest.mock(
  'applets/energy/common/savedBuildings/SavedBuildingsProvider',
  () => ({ useSavedBuildings: () => ({ status: 'authenticated' }) })
)
jest.mock('#/components/context/slotsContext', () => ({
  IntoSlot: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}))
jest.mock('#/components/Map/MapControlAnchorContext', () => ({
  useMapControlAnchors: () => mockMapControls,
  useMapControlHelpRegistration: () => {},
}))
jest.mock(
  'applets/energy/common/savedBuildings/journey/EnergyJourneyProvider',
  () => ({
    useEnergyHelpOwner: (owner: string) => {
      const React = jest.requireActual<typeof import('react')>('react')
      const [active, setActive] = React.useState(false)
      const cancellation = React.useRef<(() => void) | null>(null)
      return {
        active,
        claim: React.useCallback(() => {
          setActive(true)
          return true
        }, []),
        release: React.useCallback(() => {
          mockReleasedOwners.push(owner)
          setActive(false)
        }, [owner]),
        registerCancellation: React.useCallback(
          (next: (() => void) | null) => {
            cancellation.current = next
          },
          []
        ),
      }
    },
  })
)
jest.mock('#/components/common/Onboarding/OnboardingPanel', () => ({
  isOnboardingTargetAvailable: (anchor: HTMLElement | null) =>
    Boolean(anchor?.isConnected && !anchor.hidden),
  OnboardingPanel: ({
    open,
    anchor,
    label,
    children,
    tipNavigation,
    onDismiss,
  }: {
    open: boolean
    anchor: HTMLElement | null
    label: string
    children: React.ReactNode
    tipNavigation?: {
      tipIndex: number
      tipCount: number
      onSelectTip: (tipIndex: number) => void
    }
    onDismiss: () => void
  }) =>
    open && anchor?.isConnected && !anchor.hidden ? (
      <div role="dialog" aria-label={label}>
        {children}
        {tipNavigation &&
          Array.from({ length: tipNavigation.tipCount }, (_, tipIndex) => (
            <button
              key={tipIndex}
              ref={(node) => {
                if (node && tipIndex === tipNavigation.tipIndex) node.focus()
              }}
              aria-current={
                tipIndex === tipNavigation.tipIndex ? 'step' : undefined
              }
              onClick={() => tipNavigation.onSelectTip(tipIndex)}
            >
              Tip {tipIndex + 1}
            </button>
          ))}
        <button onClick={onDismiss}>Close</button>
      </div>
    ) : null,
}))

const FooterTarget = () => {
  const setFooterAnchor = useEnergyFooterHelpAnchor()
  const setTarget = React.useCallback(
    (node: HTMLButtonElement | null) => {
      if (node) {
        node.getBoundingClientRect = () =>
          mockFooterBounds ??
          ({
            x: 0,
            y: 0,
            width: 0,
            height: 0,
            top: 0,
            right: 0,
            bottom: 0,
            left: 0,
            toJSON: () => ({}),
          } as DOMRect)
      }
      setFooterAnchor?.(node)
    },
    [setFooterAnchor]
  )
  return (
    <button
      ref={setTarget}
      hidden={!mockSidebarOpen || mockFooterReplacement != null}
    >
      Footer target
    </button>
  )
}

const renderHelp = (
  children: React.ReactNode = <FooterTarget />,
  prepareFooterTarget?: () => void
) =>
  render(
    <AppThemeProvider disableCssBaseline>
      <EnergyHomeHelpProvider prepareFooterTarget={prepareFooterTarget}>
        {children}
      </EnergyHomeHelpProvider>
    </AppThemeProvider>
  )

beforeEach(() => {
  mockMobile = false
  mockSidebarOpen = false
  mockFooterReplacement = null
  mockFooterBounds = null
  mockReleasedOwners.length = 0
  mockSetSidebarOpen.mockClear()
  const map = document.createElement('button')
  const layers = document.createElement('button')
  const sidebarToggle = document.createElement('button')
  document.body.append(map, layers, sidebarToggle)
  mockMapControls = { map, 'overlay-layers': layers, 'sidebar-toggle': sidebarToggle }
})

afterEach(() => {
  Object.values(mockMapControls).forEach((anchor) => anchor.remove())
  localStorage.clear()
})

it.each([
  ['a closed sidebar', false, null],
  ['an expanded building panel', true, 'building'],
  ['an area detail panel', true, 'area'],
] as const)(
  'reveals the footer from %s and keeps all three tour marks replayable',
  async (_state, sidebarOpen, replacement) => {
    mockSidebarOpen = sidebarOpen
    mockFooterReplacement = replacement
    const prepareFooterTarget = jest.fn(() => {
      mockFooterReplacement = null
    })
    const view = renderHelp(<FooterTarget />, prepareFooterTarget)
  fireEvent.click(
    screen.getByRole('button', { name: 'onboarding.map.replay_label' })
  )
  await screen.findByRole('dialog', {
    name: 'onboarding.map.introduction.label',
  })

    const expectSelectedTip = async (tip: number) => {
      const selected = screen.getByRole('button', { name: `Tip ${tip}` })
      await waitFor(() => expect(selected).toHaveFocus())
      expect(selected).toHaveAttribute('aria-current', 'step')
      expect(screen.getAllByRole('button', { name: /Tip/ })).toHaveLength(3)
    }

    await expectSelectedTip(1)
    fireEvent.click(screen.getByRole('button', { name: 'Tip 2' }))
    await screen.findByRole('dialog', { name: 'onboarding.map.layers.label' })
    await expectSelectedTip(2)
    fireEvent.click(screen.getByRole('button', { name: 'Tip 3' }))
  expect(mockSetSidebarOpen).toHaveBeenLastCalledWith(true)
    expect(prepareFooterTarget).toHaveBeenCalledTimes(1)
  view.rerender(
    <AppThemeProvider disableCssBaseline>
        <EnergyHomeHelpProvider prepareFooterTarget={prepareFooterTarget}>
        <FooterTarget />
      </EnergyHomeHelpProvider>
    </AppThemeProvider>
  )
  await screen.findByRole('dialog', { name: 'onboarding.map.footer.label' })
    await expectSelectedTip(3)

  fireEvent.click(screen.getByRole('button', { name: 'Tip 2' }))
  await screen.findByRole('dialog', { name: 'onboarding.map.layers.label' })
    await expectSelectedTip(2)
  fireEvent.click(screen.getByRole('button', { name: 'Tip 1' }))
  await screen.findByRole('dialog', {
    name: 'onboarding.map.introduction.label',
  })
    await expectSelectedTip(1)

  fireEvent.click(screen.getByRole('button', { name: 'Close' }))
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  fireEvent.click(
    screen.getByRole('button', { name: 'onboarding.map.replay_label' })
  )
  await screen.findByRole('dialog', {
    name: 'onboarding.map.introduction.label',
  })
    await expectSelectedTip(1)
  }
)

it('cancels and releases a footer jump that stays unreachable', async () => {
  jest.useFakeTimers()
  try {
    mockSidebarOpen = true
    mockFooterReplacement = 'building'
    const view = renderHelp(<FooterTarget />, jest.fn())
    fireEvent.click(
      screen.getByRole('button', { name: 'onboarding.map.replay_label' })
    )
    await screen.findByRole('dialog', {
      name: 'onboarding.map.introduction.label',
    })

    fireEvent.click(screen.getByRole('button', { name: 'Tip 3' }))
    view.rerender(
      <AppThemeProvider disableCssBaseline>
        <EnergyHomeHelpProvider prepareFooterTarget={jest.fn()}>
          <FooterTarget />
        </EnergyHomeHelpProvider>
      </AppThemeProvider>
    )
    await act(async () => {
      await jest.advanceTimersByTimeAsync(500)
    })

    await waitFor(() => expect(mockReleasedOwners).toContain('map'))
    expect(screen.queryByRole('dialog')).toBeNull()
  } finally {
    jest.useRealTimers()
  }
})

it('waits for the footer slide-in before opening its tip', async () => {
  mockSidebarOpen = true
  mockFooterBounds = {
    x: -380,
    y: 700,
    width: 380,
    height: 80,
    top: 700,
    right: 0,
    bottom: 780,
    left: -380,
    toJSON: () => ({}),
  }
  renderHelp(<FooterTarget />, jest.fn())
  fireEvent.click(
    screen.getByRole('button', { name: 'onboarding.map.replay_label' })
  )
  await screen.findByRole('dialog', {
    name: 'onboarding.map.introduction.label',
  })

  fireEvent.click(screen.getByRole('button', { name: 'Tip 3' }))
  expect(
    screen.queryByRole('dialog', { name: 'onboarding.map.footer.label' })
  ).not.toBeInTheDocument()

  mockFooterBounds = {
    x: 10,
    y: 600,
    width: 380,
    height: 80,
    top: 600,
    right: 390,
    bottom: 680,
    left: 10,
    toJSON: () => ({}),
  }
  fireEvent.transitionEnd(screen.getByRole('button', { name: 'Footer target' }))

  await screen.findByRole('dialog', { name: 'onboarding.map.footer.label' })
  await waitFor(() =>
    expect(screen.getByRole('button', { name: 'Tip 3' })).toHaveFocus()
  )
})

it('selects a footer target that becomes ready at the reveal deadline', async () => {
  jest.useFakeTimers()
  try {
    mockSidebarOpen = true
    mockFooterBounds = {
      x: -380,
      y: 700,
      width: 380,
      height: 80,
      top: 700,
      right: 0,
      bottom: 780,
      left: -380,
      toJSON: () => ({}),
    }
    renderHelp(<FooterTarget />, jest.fn())
    fireEvent.click(
      screen.getByRole('button', { name: 'onboarding.map.replay_label' })
    )
    await screen.findByRole('dialog', {
      name: 'onboarding.map.introduction.label',
    })

    fireEvent.click(screen.getByRole('button', { name: 'Tip 3' }))
    await act(async () => {
      await jest.advanceTimersByTimeAsync(499)
    })
    expect(
      screen.queryByRole('dialog', { name: 'onboarding.map.footer.label' })
    ).not.toBeInTheDocument()
    mockFooterBounds = {
      x: 10,
      y: 600,
      width: 380,
      height: 80,
      top: 600,
      right: 390,
      bottom: 680,
      left: 10,
      toJSON: () => ({}),
    }
    await act(async () => {
      await jest.advanceTimersByTimeAsync(1)
    })

    await screen.findByRole('dialog', {
      name: 'onboarding.map.footer.label',
    })
    expect(screen.getByRole('button', { name: 'Tip 3' })).toHaveFocus()
    expect(screen.getAllByRole('button', { name: /Tip/ })).toHaveLength(3)
  } finally {
    jest.useRealTimers()
  }
})

it('releases each mobile toggle hint when the sidebar action changes', async () => {
  mockMobile = true
  mockSidebarOpen = true
  const view = renderHelp(<EnergyMapHelpHeaderTrigger />)

  const actionRow = document.querySelector(
    '[data-slot="energy-map-help-action-row"]'
  )
  expect(actionRow).toBeInTheDocument()

  const openMapTrigger = screen.getByRole('button', {
    name: 'onboarding.sidebar_toggle.open-map.replay_label',
  })
  expect(
    actionRow?.querySelector('[aria-label="onboarding.map.replay_label"]')
  ).toBeInTheDocument()
  expect(openMapTrigger).toHaveStyle({
    position: 'fixed',
    right: '1.15625rem',
    bottom: '4.4375rem',
    width: '40px',
    height: '40px',
  })
  fireEvent.click(openMapTrigger)
  await screen.findByRole('dialog', {
    name: 'onboarding.sidebar_toggle.open-map.label',
  })

  mockSidebarOpen = false
  view.rerender(
    <AppThemeProvider disableCssBaseline>
      <EnergyHomeHelpProvider>
        <EnergyMapHelpHeaderTrigger />
      </EnergyHomeHelpProvider>
    </AppThemeProvider>
  )
  expect(
    screen.queryByRole('dialog', {
      name: 'onboarding.sidebar_toggle.open-map.label',
    })
  ).toBeNull()
  fireEvent.click(
    screen.getByRole('button', {
      name: 'onboarding.sidebar_toggle.return-buildings.replay_label',
    })
  )
  await screen.findByRole('dialog', {
    name: 'onboarding.sidebar_toggle.return-buildings.label',
  })

  mockSidebarOpen = true
  view.rerender(
    <AppThemeProvider disableCssBaseline>
      <EnergyHomeHelpProvider>
        <EnergyMapHelpHeaderTrigger />
      </EnergyHomeHelpProvider>
    </AppThemeProvider>
  )
  expect(
    screen.queryByRole('dialog', {
      name: 'onboarding.sidebar_toggle.return-buildings.label',
    })
  ).toBeNull()
})

it('starts Map Help from a mobile panel control and moves focus return to the map action', async () => {
  mockMobile = true
  mockSidebarOpen = true
  renderHelp(
    <div data-testid="mobile-panel-controls">
      <EnergyMapHelpPanelTrigger />
    </div>
  )

  fireEvent.click(
    within(screen.getByTestId('mobile-panel-controls')).getByRole('button', {
      name: 'onboarding.map.replay_label',
    })
  )

  expect(mockSetSidebarOpen).toHaveBeenLastCalledWith(false)
  await screen.findByRole('dialog', {
    name: 'onboarding.map.introduction.label',
  })
  expect(screen.getByRole('button', { name: 'Tip 1' })).toHaveFocus()
})
