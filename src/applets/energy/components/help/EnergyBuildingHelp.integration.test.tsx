import React from 'react'
import '@testing-library/jest-dom'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'

import { AppThemeProvider } from '#/common/style/theme'
import { SidebarPanelExtensionTabRail } from '#/components/Sidebar/SidebarPanelExtension'
import type { SidebarPanelExtensionTabMetadata } from '#/common/types/sidebar'
import { useEnergyHelpOwner } from 'applets/energy/common/savedBuildings/journey/EnergyJourneyProvider'
import { BuildingInfoActionRail } from 'applets/energy/components/BuildingInfoPanel'
import { EnergyBuildingHelp } from './EnergyBuildingHelp'

const claimAttempts: boolean[] = []
let rejectInitialAutomaticClaim = false
let mockActiveHelpOwner: string | null = null
const mockHelpOwnerListeners = new Set<() => void>()

const mockNotifyHelpOwners = () => {
  mockHelpOwnerListeners.forEach((listener) => listener())
}

const mockClaimHelpOwner = (owner: string, explicit: boolean) => {
  if (owner === 'building') {
    claimAttempts.push(explicit)
    if (!mockActiveHelpOwner && rejectInitialAutomaticClaim && !explicit)
      return false
  }
  if (mockActiveHelpOwner && mockActiveHelpOwner !== owner && !explicit)
    return false
  mockActiveHelpOwner = owner
  mockNotifyHelpOwners()
  return true
}

const mockReleaseHelpOwner = (owner: string) => {
  if (mockActiveHelpOwner !== owner) return
  mockActiveHelpOwner = null
  mockNotifyHelpOwners()
}

jest.mock('@tolgee/react', () => ({
  useTranslate: () => ({
    t: (key: string, params?: { current?: number; total?: number }) =>
      key === 'onboarding.tip_position'
        ? `${key}.${params?.current}.${params?.total}`
        : key,
  }),
  T: ({ keyName }: { keyName: string }) => <>{keyName}</>,
}))
jest.mock(
  'applets/energy/common/savedBuildings/journey/EnergyJourneyProvider',
  () => ({
    useEnergyHelpOwner: (owner: string) => {
      const ReactRuntime = jest.requireActual<typeof import('react')>('react')
      const [, setVersion] = ReactRuntime.useState(0)
      ReactRuntime.useEffect(() => {
        const update = () => setVersion((current) => current + 1)
        mockHelpOwnerListeners.add(update)
        return () => {
          mockHelpOwnerListeners.delete(update)
        }
      }, [])
      return {
        active: mockActiveHelpOwner === owner,
        claim: ReactRuntime.useCallback(
          (explicit = false) => mockClaimHelpOwner(owner, explicit),
          [owner]
        ),
        release: ReactRuntime.useCallback(
          () => mockReleaseHelpOwner(owner),
          [owner]
        ),
        registerCancellation: jest.fn(),
      }
    },
  })
)

type Layout =
  | 'expanded-desktop'
  | 'expanded-mobile'
  | 'collapsed-desktop'
  | 'collapsed-mobile'
  | 'expanded-fullscreen'
  | 'replacing'

const bounds = (left: number) => ({
  x: left,
  y: 100,
  width: 44,
  height: 44,
  top: 100,
  right: left + 44,
  bottom: 144,
  left,
  toJSON: () => ({}),
})

const makeVisible = (node: HTMLButtonElement | null, left: number) => {
  if (!node) return null
  const rect = bounds(left)
  node.getBoundingClientRect = jest.fn(() => rect)
  node.getClientRects = jest.fn(() => [rect] as unknown as DOMRectList)
  return node
}

const Harness = ({
  layout,
  hasOverview = true,
  hasRenovation = true,
  autoEligible = true,
  withCompetingOwner = false,
}: {
  layout: Layout
  hasOverview?: boolean
  hasRenovation?: boolean
  autoEligible?: boolean
  withCompetingOwner?: boolean
}) => {
  const [overviewAnchor, setOverviewAnchor] =
    React.useState<HTMLButtonElement | null>(null)
  const [renovationAnchor, setRenovationAnchor] =
    React.useState<HTMLButtonElement | null>(null)
  const [replayAnchor, setReplayAnchor] =
    React.useState<HTMLButtonElement | null>(null)
  const [replaySignal, setReplaySignal] = React.useState(0)
  const collapsed = layout.startsWith('collapsed')
  const mobile = layout === 'collapsed-mobile'
  const expandedMobile = layout === 'expanded-mobile'
  const overviewLeft = expandedMobile ? 180 : 100
  const renovationLeft = expandedMobile ? 380 : 300
  const setModeAnchor = React.useCallback(
    (mode: 'twoPanel' | 'threePanel', node: HTMLButtonElement | null) => {
      const visible = makeVisible(node, mode === 'twoPanel' ? 100 : 300)
      if (mode === 'twoPanel') setOverviewAnchor(visible)
      else setRenovationAnchor(visible)
    },
    []
  )
  const setOverview = React.useCallback(
    (node: HTMLButtonElement | null) =>
      setOverviewAnchor(makeVisible(node, overviewLeft)),
    [overviewLeft]
  )
  const setRenovation = React.useCallback(
    (node: HTMLButtonElement | null) =>
      setRenovationAnchor(makeVisible(node, renovationLeft)),
    [renovationLeft]
  )
  const setReplay = React.useCallback(
    (node: HTMLButtonElement | null) => setReplayAnchor(makeVisible(node, 500)),
    []
  )
  const tabs = React.useMemo<SidebarPanelExtensionTabMetadata[]>(
    () => [
      ...(hasOverview
        ? [
            {
              tabId: 'basic',
              tabName: 'Overview',
              tabAriaLabel: 'Overview',
              tabButtonId: 'basic-button',
              tabPanelId: 'basic-panel',
              tabButtonRef: setOverview,
            },
          ]
        : []),
      ...(hasRenovation
        ? [
            {
              tabId: 'renovation',
              tabName: 'Renovation',
              tabAriaLabel: 'Renovation',
              tabButtonId: 'renovation-button',
              tabPanelId: 'renovation-panel',
              tabButtonRef: setRenovation,
            },
          ]
        : []),
    ],
    [hasOverview, hasRenovation, setOverview, setRenovation]
  )

  return (
    <>
      {layout === 'replacing' ? null : collapsed ? (
        <BuildingInfoActionRail
          activeMode="twoPanel"
          availableModes={[
            ...(hasOverview ? (['twoPanel'] as const) : []),
            ...(hasRenovation ? (['threePanel'] as const) : []),
          ]}
          isCollapsed
          orientation={mobile ? 'row' : 'column'}
          ariaLabels={{ overview: 'Overview', renovation: 'Renovation' }}
          onModeChange={jest.fn()}
          onModeAnchorChange={setModeAnchor}
        />
      ) : (
        <SidebarPanelExtensionTabRail
          key={layout}
          tabs={tabs}
          activeTabId={tabs[0]?.tabId}
          placement={expandedMobile ? 'mobile' : 'desktop'}
          orientation={layout === 'expanded-fullscreen' ? 'row' : 'column'}
          onTabChange={jest.fn()}
        />
      )}
      <button
        ref={setReplay}
        onClick={() => setReplaySignal((current) => current + 1)}
      >
        Replay
      </button>
      <EnergyBuildingHelp
        selectionKey="building-a"
        overviewAnchor={overviewAnchor}
        renovationAnchor={renovationAnchor}
        hasOverview={hasOverview}
        hasRenovation={hasRenovation}
        autoEligible={autoEligible}
        onAutoStart={jest.fn()}
        replayAnchor={replayAnchor}
        replaySignal={replaySignal}
      />
      {withCompetingOwner && <CompetingOwner />}
    </>
  )
}

const CompetingOwner = () => {
  const owner = useEnergyHelpOwner('map')
  const [result, setResult] = React.useState('idle')
  return (
    <>
      <button
        onClick={() => setResult(owner.claim(false) ? 'claimed' : 'blocked')}
      >
        Claim competing help
      </button>
      <output aria-label="Competing claim result">{result}</output>
    </>
  )
}

const renderHarness = (props: React.ComponentProps<typeof Harness>) =>
  render(
    <AppThemeProvider disableCssBaseline>
      <Harness {...props} />
    </AppThemeProvider>
  )

const expectSelectedMark = async (position: number, total: number) => {
  const mark = await screen.findByRole('button', {
    name: `onboarding.tip_position.${position}.${total}`,
  })
  await waitFor(() => expect(mark).toHaveFocus())
  expect(mark).toHaveAttribute('aria-current', 'step')
}

const expectPanelAnchor = async (left: number) => {
  await waitFor(() =>
    expect(screen.getByRole('dialog').parentElement?.style.transform).toContain(
      `translate(${left + 56}px,`
    )
  )
}

const clipSelectedRenovationAnchor = async ({
  fully = false,
}: { fully?: boolean } = {}) => {
  const anchor = screen.getByLabelText('Renovation')
  const clippingParent = anchor.parentElement
  const positioner = screen.getByRole('dialog').parentElement
  expect(clippingParent).not.toBeNull()
  expect(positioner).not.toBeNull()
  clippingParent!.style.overflowX = 'hidden'
  clippingParent!.style.overflowY = 'hidden'
  const anchorLeft = anchor.getBoundingClientRect().left
  const unclippedBounds = {
    ...bounds(0),
    y: 0,
    width: 1280,
    height: 800,
    top: 0,
    right: 1280,
    bottom: 800,
  }
  let clipBounds = fully
    ? bounds(anchorLeft - 100)
    : unclippedBounds
  clippingParent!.getBoundingClientRect = jest.fn(() => clipBounds)
  await act(async () => {
    positioner!.setAttribute('data-anchor-hidden', '')
    await Promise.resolve()
  })
  expect(anchor.isConnected).toBe(true)
  return {
    anchor,
    fullyClip: () => {
      clipBounds = bounds(anchorLeft - 100)
    },
    restore: () => {
      clipBounds = unclippedBounds
      clippingParent!.style.overflowX = ''
      clippingParent!.style.overflowY = ''
    },
  }
}

const failNextRenovationPositioning = (onFailure: () => void) => {
  const currentPositioner = screen.getByRole('dialog').parentElement
  let failures = 0
  const observer = new MutationObserver(() => {
    const positioner = screen.queryByRole('dialog', {
      name: 'onboarding.building.renovation.label',
    })?.parentElement
    if (!positioner || positioner === currentPositioner || failures > 0) return
    failures += 1
    positioner.setAttribute('data-anchor-hidden', '')
    onFailure()
  })
  observer.observe(document.body, { childList: true, subtree: true })
  return {
    disconnect: () => observer.disconnect(),
    failures: () => failures,
  }
}

describe('EnergyBuildingHelp with real controls and OnboardingPanel', () => {
  beforeEach(() => {
    claimAttempts.length = 0
    rejectInitialAutomaticClaim = false
    mockActiveHelpOwner = null
    mockHelpOwnerListeners.clear()
    Object.defineProperty(document.documentElement, 'clientWidth', {
      configurable: true,
      value: 1280,
    })
    Object.defineProperty(document.documentElement, 'clientHeight', {
      configurable: true,
      value: 800,
    })
  })
  afterEach(() => jest.restoreAllMocks())

  it('keeps the selected tip and keyboard focus through desktop, mobile and fullscreen anchor replacement', async () => {
    const view = renderHarness({ layout: 'expanded-desktop' })
    await screen.findByRole('dialog', {
      name: 'onboarding.building.overview.label',
    })
    await expectPanelAnchor(100)
    await expectSelectedMark(1, 2)

    fireEvent.click(
      screen.getByRole('button', {
        name: 'onboarding.tip_position.2.2',
      })
    )
    await screen.findByRole('dialog', {
      name: 'onboarding.building.renovation.label',
    })
    await expectPanelAnchor(300)
    await expectSelectedMark(2, 2)

    view.rerender(
      <AppThemeProvider disableCssBaseline>
        <Harness layout="expanded-mobile" />
      </AppThemeProvider>
    )
    await screen.findByRole('dialog', {
      name: 'onboarding.building.renovation.label',
    })
    await expectPanelAnchor(380)
    await expectSelectedMark(2, 2)

    view.rerender(
      <AppThemeProvider disableCssBaseline>
        <Harness layout="expanded-desktop" />
      </AppThemeProvider>
    )
    await screen.findByRole('dialog', {
      name: 'onboarding.building.renovation.label',
    })
    await expectPanelAnchor(300)
    await expectSelectedMark(2, 2)

    for (const layout of [
      'collapsed-desktop',
      'collapsed-mobile',
      'expanded-fullscreen',
    ] as const) {
      view.rerender(
        <AppThemeProvider disableCssBaseline>
          <Harness layout={layout} />
        </AppThemeProvider>
      )
      await screen.findByRole('dialog', {
        name: 'onboarding.building.renovation.label',
      })
      await expectPanelAnchor(300)
      await expectSelectedMark(2, 2)
    }

    fireEvent.click(
      screen.getByRole('button', {
        name: 'onboarding.tip_position.1.2',
      })
    )
    await screen.findByRole('dialog', {
      name: 'onboarding.building.overview.label',
    })
    await expectSelectedMark(1, 2)

    for (const layout of [
      'expanded-fullscreen',
      'collapsed-mobile',
      'collapsed-desktop',
      'expanded-desktop',
    ] as const) {
      view.rerender(
        <AppThemeProvider disableCssBaseline>
          <Harness layout={layout} />
        </AppThemeProvider>
      )
      await screen.findByRole('dialog', {
        name: 'onboarding.building.overview.label',
      })
      await expectPanelAnchor(100)
      await expectSelectedMark(1, 2)
    }
  })

  it('keeps an explicitly opened tip after a rejected automatic claim and anchor replacement', async () => {
    rejectInitialAutomaticClaim = true
    const view = renderHarness({ layout: 'expanded-desktop' })

    await waitFor(() => expect(claimAttempts).toContain(false))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(claimAttempts.every((explicit) => !explicit)).toBe(true)

    fireEvent.click(screen.getByRole('button', { name: 'Replay' }))
    await screen.findByRole('dialog', {
      name: 'onboarding.building.overview.label',
    })
    await expectSelectedMark(1, 2)
    expect(claimAttempts.at(-1)).toBe(true)
    const claimsAfterReplay = [...claimAttempts]

    fireEvent.click(
      screen.getByRole('button', {
        name: 'onboarding.tip_position.2.2',
      })
    )
    await screen.findByRole('dialog', {
      name: 'onboarding.building.renovation.label',
    })
    await expectSelectedMark(2, 2)

    view.rerender(
      <AppThemeProvider disableCssBaseline>
        <Harness layout="collapsed-desktop" />
      </AppThemeProvider>
    )

    await screen.findByRole('dialog', {
      name: 'onboarding.building.renovation.label',
    })
    await expectPanelAnchor(300)
    await expectSelectedMark(2, 2)
    expect(claimAttempts).toEqual(claimsAfterReplay)
  })

  it('keeps the active run while collapsed controls are replaced by tabs', async () => {
    const view = renderHarness({ layout: 'collapsed-mobile' })
    await screen.findByRole('dialog', {
      name: 'onboarding.building.overview.label',
    })
    fireEvent.click(
      screen.getByRole('button', {
        name: 'onboarding.tip_position.2.2',
      })
    )
    await expectSelectedMark(2, 2)
    const claimsBeforeReplacement = [...claimAttempts]

    view.rerender(
      <AppThemeProvider disableCssBaseline>
        <Harness layout="replacing" />
      </AppThemeProvider>
    )
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    await new Promise<void>((resolve) =>
      window.requestAnimationFrame(() =>
        window.requestAnimationFrame(() => resolve())
      )
    )

    view.rerender(
      <AppThemeProvider disableCssBaseline>
        <Harness layout="expanded-mobile" />
      </AppThemeProvider>
    )
    await screen.findByRole('dialog', {
      name: 'onboarding.building.renovation.label',
    })
    await expectPanelAnchor(380)
    await expectSelectedMark(2, 2)
    expect(claimAttempts).toEqual(claimsBeforeReplacement)
  })

  it('reattaches a fully clipped renovation tip when the same button becomes reachable', async () => {
    renderHarness({
      layout: 'expanded-desktop',
      withCompetingOwner: true,
    })
    await screen.findByRole('dialog', {
      name: 'onboarding.building.overview.label',
    })
    fireEvent.click(
      screen.getByRole('button', {
        name: 'onboarding.tip_position.2.2',
      })
    )
    await expectSelectedMark(2, 2)
    const claimsBeforeLoss = [...claimAttempts]

    const clipped = await clipSelectedRenovationAnchor({ fully: true })
    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    )
    expect(mockActiveHelpOwner).toBe('building')
    fireEvent.click(
      screen.getByRole('button', { name: 'Claim competing help' })
    )
    expect(
      screen.getByRole('status', { name: 'Competing claim result' })
    ).toHaveTextContent('blocked')

    clipped.restore()

    await screen.findByRole('dialog', {
      name: 'onboarding.building.renovation.label',
    })
    expect(screen.getByLabelText('Renovation')).toBe(clipped.anchor)
    expect(screen.getByRole('dialog').parentElement).not.toHaveAttribute(
      'data-anchor-hidden'
    )
    await expectSelectedMark(2, 2)
    await new Promise((resolve) => window.setTimeout(resolve, 600))
    await expectSelectedMark(2, 2)
    expect(claimAttempts).toEqual(claimsBeforeLoss)
    expect(mockActiveHelpOwner).toBe('building')
    fireEvent.click(
      screen.getByRole('button', { name: 'Claim competing help' })
    )
    expect(
      screen.getByRole('status', { name: 'Competing claim result' })
    ).toHaveTextContent('blocked')
  })

  it('reattaches after a failed retry when the same button becomes visible', async () => {
    renderHarness({
      layout: 'expanded-desktop',
      withCompetingOwner: true,
    })
    await screen.findByRole('dialog', {
      name: 'onboarding.building.overview.label',
    })
    fireEvent.click(
      screen.getByRole('button', {
        name: 'onboarding.tip_position.2.2',
      })
    )
    await expectSelectedMark(2, 2)
    const claimsBeforeLoss = [...claimAttempts]

    let restore = () => {}
    const retryFailure = failNextRenovationPositioning(() => restore())
    try {
      const clipped = await clipSelectedRenovationAnchor()
      restore = clipped.restore
      await waitFor(() =>
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      )
      expect(mockActiveHelpOwner).toBe('building')
      fireEvent.click(
        screen.getByRole('button', { name: 'Claim competing help' })
      )
      expect(
        screen.getByRole('status', { name: 'Competing claim result' })
      ).toHaveTextContent('blocked')

      await waitFor(() => expect(retryFailure.failures()).toBe(1))
      await screen.findByRole('dialog', {
        name: 'onboarding.building.renovation.label',
      })
      expect(screen.getByLabelText('Renovation')).toBe(clipped.anchor)
      expect(screen.getByRole('dialog').parentElement).not.toHaveAttribute(
        'data-anchor-hidden'
      )
      await expectSelectedMark(2, 2)
      await new Promise((resolve) => window.setTimeout(resolve, 600))
      await expectSelectedMark(2, 2)
      expect(claimAttempts).toEqual(claimsBeforeLoss)
      expect(mockActiveHelpOwner).toBe('building')
      fireEvent.click(
        screen.getByRole('button', { name: 'Claim competing help' })
      )
      expect(
        screen.getByRole('status', { name: 'Competing claim result' })
      ).toHaveTextContent('blocked')
    } finally {
      retryFailure.disconnect()
    }
  })

  it('uses one deadline when its mounted renovation target stays clipped', async () => {
    const view = renderHarness({
      layout: 'expanded-desktop',
      withCompetingOwner: true,
    })
    await screen.findByRole('dialog', {
      name: 'onboarding.building.overview.label',
    })
    fireEvent.click(
      screen.getByRole('button', {
        name: 'onboarding.tip_position.2.2',
      })
    )
    await expectSelectedMark(2, 2)
    await screen.findByTestId('onboarding-panel-ready')

    let fullyClip = () => {}
    const retryFailure = failNextRenovationPositioning(() => fullyClip())
    jest.useFakeTimers()
    try {
      const clipped = await clipSelectedRenovationAnchor()
      fullyClip = clipped.fullyClip
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

      await act(async () => {
        await jest.advanceTimersByTimeAsync(100)
      })
      expect(retryFailure.failures()).toBe(1)
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

      await act(async () => {
        await jest.advanceTimersByTimeAsync(399)
      })
      fireEvent.click(
        screen.getByRole('button', { name: 'Claim competing help' })
      )
      expect(
        screen.getByRole('status', { name: 'Competing claim result' })
      ).toHaveTextContent('blocked')

      await act(async () => {
        await jest.advanceTimersByTimeAsync(1)
      })
      expect(mockActiveHelpOwner).toBeNull()
      fireEvent.click(
        screen.getByRole('button', { name: 'Claim competing help' })
      )
      expect(
        screen.getByRole('status', { name: 'Competing claim result' })
      ).toHaveTextContent('claimed')
    } finally {
      retryFailure.disconnect()
      view.unmount()
      jest.clearAllTimers()
      jest.useRealTimers()
    }
  })

  it('replays renovation-only help from the visible one-action control', async () => {
    renderHarness({
      layout: 'expanded-desktop',
      hasOverview: false,
      hasRenovation: true,
      autoEligible: false,
    })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Replay' }))

    await screen.findByRole('dialog', {
      name: 'onboarding.building.renovation.label',
    })
    expect(screen.queryByLabelText('Renovation')).not.toBeInTheDocument()
    await expectPanelAnchor(500)
    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: 'onboarding.close' })
      ).toHaveFocus()
    )
    expect(
      screen.queryByRole('button', {
        name: 'onboarding.tip_position.1.1',
      })
    ).not.toBeInTheDocument()
  })
})
