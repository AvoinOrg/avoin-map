import React from 'react'
import '@testing-library/jest-dom'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { AppThemeProvider } from '#/common/style/theme'
import { useUserStore } from '#/common/store/userStore'
import { UserAuthState, UserDataState } from '#/common/types/state'
import { MapLoginButton } from '#/components/Map/MapLoginButton'
import {
  AccountAnchorProvider,
  useAccountAnchorRef,
} from '#/components/Map/AccountAnchorContext'
import {
  EnergyJourneyProvider,
  useEnergyHelpOwner,
  useEnergySavedCardRef,
} from './EnergyJourneyProvider'
import {
  ENERGY_JOURNEY_VERSION,
  readEnergyJourney,
  writeEnergyJourney,
} from './lifetime'

let mockAccount = 'journey-A'
let mockScope: string | null = 'session-A'
let mockRoute = '/en/energy'
let mockEnd: (() => void) | null = null
jest.mock('@tanstack/react-router', () => ({ useRouterState: () => mockRoute }))
jest.mock('#/common/navigation/navigation', () => ({
  useAppParams: () => ({ locale: 'en' }),
}))
jest.mock('@tolgee/react', () => ({
  useTranslate: () => ({ t: (key: string) => key }),
  T: ({ keyName }: { keyName: string }) => <span>{keyName}</span>,
}))
jest.mock('#/common/auth/sessionContext', () => ({
  useAuthSession: () => ({
    data: { user: { id: mockAccount }, session: { userId: mockAccount } },
  }),
}))
jest.mock(
  'applets/energy/common/savedBuildings/SavedBuildingsProvider',
  () => ({
    useSavedBuildings: () => ({
      status: mockScope ? 'authenticated' : 'unauthenticated',
      scope: mockScope ? { identity: mockScope } : null,
    }),
  })
)
jest.mock('#/components/common/Onboarding/OnboardingPanel', () => ({
  isOnboardingTargetAvailable: (anchor: HTMLElement | null) =>
    anchor?.isConnected && !anchor.hidden,
  OnboardingPanel: ({
    label,
    tipNavigation,
    onDismiss,
  }: {
    label: string
    tipNavigation: {
      tipIndex: number
      tipCount: number
      onSelectTip: (tipIndex: number) => void
    }
    onDismiss: () => void
  }) => {
    mockEnd = onDismiss
    return (
      <div role="dialog" aria-label={label}>
        {Array.from({ length: tipNavigation.tipCount }, (_, tipIndex) => (
          <button
            key={tipIndex}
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
    )
  },
}))
const Targets = ({
  card = true,
  account = true,
}: {
  card?: boolean
  account?: boolean
}) => {
  const cardRef = useEnergySavedCardRef()
  const accountRef = useAccountAnchorRef()
  return (
    <>
      {card && (
        <a href="#collection" ref={cardRef}>
          Saved card
        </a>
      )}
      {account && (
        <span>
          <button ref={accountRef}>Account</button>
        </span>
      )}
    </>
  )
}
const MapHelpClaim = () => {
  const map = useEnergyHelpOwner('map')
  return (
    <>
      <button onClick={() => map.claim(true)}>Claim map help</button>
      <button onClick={() => map.claim(false)}>Claim automatic map help</button>
      {map.active && <span>Map help owns the panel</span>}
    </>
  )
}
const Harness = ({
  card = true,
  account = true,
}: {
  card?: boolean
  account?: boolean
}) => (
  <AccountAnchorProvider>
    <EnergyJourneyProvider>
      <Targets card={card} account={account} />
      <MapHelpClaim />
    </EnergyJourneyProvider>
  </AccountAnchorProvider>
)
let geometry: jest.SpyInstance
beforeAll(() => {
  geometry = jest
    .spyOn(HTMLElement.prototype, 'getBoundingClientRect')
    .mockReturnValue({
      x: 0,
      y: 0,
      top: 0,
      left: 0,
      bottom: 30,
      right: 100,
      width: 100,
      height: 30,
      toJSON: () => {},
    })
})
afterAll(() => geometry.mockRestore())
beforeEach(() => {
  mockAccount = 'account-' + Math.random()
  mockScope = 'session-' + mockAccount
  mockRoute = '/en/energy'
  mockEnd = null
})
it('waits for both targets, then selects and revisits ordered tips without consuming the run', async () => {
  const view = render(<Harness account={false} />)
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(
    readEnergyJourney(JSON.stringify([mockAccount, mockAccount]))
  ).toBeNull()
  view.rerender(<Harness />)
  await screen.findByRole('dialog', {
    name: 'saved_buildings.tip.saved-buildings.label',
  })
  expect(screen.getAllByRole('dialog')).toHaveLength(1)
  fireEvent.click(screen.getByText('Tip 2'))
  await screen.findByRole('dialog', {
    name: 'saved_buildings.tip.account.label',
  })
  fireEvent.click(screen.getByText('Tip 1'))
  await screen.findByRole('dialog', {
    name: 'saved_buildings.tip.saved-buildings.label',
  })
  fireEvent.click(screen.getByText('Tip 2'))
  await screen.findByRole('dialog', {
    name: 'saved_buildings.tip.account.label',
  })
  fireEvent.click(screen.getByText('Close'))
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  expect(
    readEnergyJourney(JSON.stringify([mockAccount, mockAccount]))?.status
  ).toBe('dismissed')
  view.unmount()
  render(<Harness />)
  expect(screen.queryByRole('dialog')).toBeNull()
})
it('keeps an existing completion marker terminal', () => {
  const account = JSON.stringify([mockAccount, mockAccount])
  writeEnergyJourney(account, 'completed')
  render(<Harness />)
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(readEnergyJourney(account)?.status).toBe('completed')
})
it('lets explicit map help replace a started account run and records cancellation', async () => {
  render(<Harness />)
  await screen.findByRole('dialog')
  fireEvent.click(screen.getByRole('button', { name: 'Claim map help' }))
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  expect(screen.getByText('Map help owns the panel')).toBeInTheDocument()
  expect(
    readEnergyJourney(JSON.stringify([mockAccount, mockAccount]))?.status
  ).toBe('cancelled')
})
it('does not create an account marker when explicit map help wins before the run starts', () => {
  render(<Harness account={false} />)
  fireEvent.click(screen.getByRole('button', { name: 'Claim map help' }))
  expect(screen.getByText('Map help owns the panel')).toBeInTheDocument()
  expect(
    readEnergyJourney(JSON.stringify([mockAccount, mockAccount]))
  ).toBeNull()
})
it('gives first-login priority over an automatic signed-out map offer', async () => {
  mockScope = null
  const view = render(<Harness />)
  fireEvent.click(
    screen.getByRole('button', { name: 'Claim automatic map help' })
  )
  expect(screen.getByText('Map help owns the panel')).toBeInTheDocument()

  mockScope = 'signed-in-session'
  view.rerender(<Harness />)

  await screen.findByRole('dialog', {
    name: 'saved_buildings.tip.saved-buildings.label',
  })
  expect(screen.queryByText('Map help owns the panel')).toBeNull()
  expect(
    localStorage.getItem(
      ENERGY_JOURNEY_VERSION +
        ':' +
        encodeURIComponent(JSON.stringify([mockAccount, mockAccount]))
    )
  ).toContain('"status":"started"')
})
it.each(['route', 'target', 'identity', 'sign-out'] as const)(
  'cancels on %s loss and preserves a different account lifetime',
  async (reason) => {
    const first = mockAccount
    const view = render(<Harness />)
    await screen.findByRole('dialog')
    const lateA = mockEnd!
    if (reason === 'route') mockRoute = '/en/energy/saved-buildings'
    if (reason === 'identity') {
      mockAccount += '-B'
      mockScope = 'session-B'
    }
    if (reason === 'sign-out') mockScope = null
    view.rerender(<Harness card={reason !== 'target' && reason !== 'route'} />)
    await waitFor(() =>
      expect(readEnergyJourney(JSON.stringify([first, first]))?.status).toBe(
        'cancelled'
      )
    )
    if (reason === 'identity') {
      await screen.findByRole('dialog')
      act(() => lateA())
      // Inspect storage directly: reading a started marker denotes restoration.
      const key =
        ENERGY_JOURNEY_VERSION +
        ':' +
        encodeURIComponent(JSON.stringify([mockAccount, mockAccount]))
      expect(JSON.parse(localStorage.getItem(key)!).status).toBe('started')
      fireEvent.click(screen.getByText('Close'))
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
      expect(
        readEnergyJourney(JSON.stringify([mockAccount, mockAccount]))?.status
      ).toBe('dismissed')
    } else {
      expect(screen.queryByRole('dialog')).toBeNull()
      if (reason === 'sign-out') {
        fireEvent.click(
          screen.getByRole('button', { name: 'Claim automatic map help' })
        )
        expect(screen.getByText('Map help owns the panel')).toBeInTheDocument()
      }
    }
  }
)
it('does not replay on same-session rerender and persists dismissal across another login', async () => {
  const view = render(<Harness />)
  await screen.findByRole('dialog')
  fireEvent.click(screen.getByText('Tip 2'))
  view.rerender(<Harness />)
  expect(screen.getByRole('dialog')).toHaveAccessibleName(
    'saved_buildings.tip.account.label'
  )
  fireEvent.click(screen.getByText('Close'))
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  mockScope = 'new-session-same-account'
  view.rerender(<Harness />)
  expect(screen.queryByRole('dialog')).toBeNull()
})

// Core session replacement reaches the private scope before the user-info
// effect replaces the common account menu with its loading button.
const AccountInfoRefresh = ({ account }: { account: string }) => {
  React.useEffect(() => {
    if (useUserStore.getState().userData?.id !== account)
      useUserStore.setState({
        userData: null,
        userDataState: UserDataState.Fetching,
      })
  }, [account])
  return null
}
const ActualAccountHarness = ({ account }: { account: string }) => (
  <AppThemeProvider disableCssBaseline>
    <AccountAnchorProvider>
      <AccountInfoRefresh account={account} />
      <MapLoginButton isVertical />
      <EnergyJourneyProvider>
        <Targets account={false} />
      </EnergyJourneyProvider>
    </AccountAnchorProvider>
  </AppThemeProvider>
)
it.each(['dismissed', 'cancelled'] as const)(
  'waits for the incoming actual account menu, then retains its %s lifetime',
  async (terminal) => {
    const first = mockAccount
    const markerKey = (account: string) =>
      ENERGY_JOURNEY_VERSION +
      ':' +
      encodeURIComponent(JSON.stringify([account, account]))
    useUserStore.setState({
      userAuthState: UserAuthState.Authenticated,
      userDataState: UserDataState.Fetched,
      userData: { id: first, name: 'Account A', email: 'a@example.test' },
    })
    const view = render(<ActualAccountHarness account={first} />)
    await screen.findByRole('dialog', {
      name: 'saved_buildings.tip.saved-buildings.label',
    })
    const outgoing = screen.getByRole('button', {
      name: 'navbar.profile.settings',
    })
    mockAccount += '-B'
    mockScope = 'session-B'
    view.rerender(<ActualAccountHarness account={mockAccount} />)

    // This is the real MapLoginButton loading branch, not a stable target mock.
    expect(outgoing).not.toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'navbar.profile.settings' })
    ).toBeDisabled()
    expect(localStorage.getItem(markerKey(first))).toContain('cancelled')
    expect(localStorage.getItem(markerKey(mockAccount))).toBeNull()
    expect(screen.queryByRole('dialog')).toBeNull()

    act(() =>
      useUserStore.setState({
        userDataState: UserDataState.Fetched,
        userData: {
          id: mockAccount,
          name: 'Account B',
          email: 'b@example.test',
        },
      })
    )
    const replacement = screen.getByRole('button', {
      name: 'navbar.profile.settings',
    })
    expect(replacement).not.toBe(outgoing)
    expect(replacement).toHaveAttribute('aria-haspopup', 'menu')
    await screen.findByRole('dialog', {
      name: 'saved_buildings.tip.saved-buildings.label',
    })
    expect(localStorage.getItem(markerKey(mockAccount))).toContain('started')
    expect(screen.getAllByRole('dialog')).toHaveLength(1)
    if (terminal === 'cancelled') {
      act(() =>
        useUserStore.setState({ userDataState: UserDataState.Fetching })
      )
    } else {
      fireEvent.click(screen.getByText('Close'))
    }
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(localStorage.getItem(markerKey(mockAccount))).toContain(terminal)
    view.unmount()
    useUserStore.setState({ userDataState: UserDataState.Fetched })
    render(<ActualAccountHarness account={mockAccount} />)
    expect(screen.queryByRole('dialog')).toBeNull()
  }
)

it('waits when a sidebar covers the map account control, then selects a reachable replacement', async () => {
  const hitTest = jest.fn(() => document.body as Element)
  Object.defineProperty(document, 'elementFromPoint', {
    configurable: true,
    value: hitTest,
  })
  try {
    render(<Harness />)
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(
      readEnergyJourney(JSON.stringify([mockAccount, mockAccount]))
    ).toBeNull()
    hitTest.mockImplementation(() =>
      screen.getByRole('button', { name: 'Account' })
    )
    fireEvent(window, new Event('resize'))
    await screen.findByRole('dialog', {
      name: 'saved_buildings.tip.saved-buildings.label',
    })
    fireEvent.click(screen.getByText('Tip 2'))
    await screen.findByRole('dialog', {
      name: 'saved_buildings.tip.account.label',
    })
  } finally {
    Reflect.deleteProperty(document, 'elementFromPoint')
  }
})

it('rechecks first-login targets when the sign-in popup returns focus', async () => {
  let targetReachable = false
  Object.defineProperty(document, 'elementFromPoint', {
    configurable: true,
    value: () =>
      targetReachable
        ? screen.queryByRole('button', { name: 'Account' })
        : null,
  })
  try {
    render(<Harness />)
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(
      readEnergyJourney(JSON.stringify([mockAccount, mockAccount]))
    ).toBeNull()

    const account = screen.getByRole('button', { name: 'Account' })
    const clippingParent = account.parentElement
    expect(clippingParent).not.toBeNull()
    clippingParent!.style.overflow = 'hidden'
    account.getBoundingClientRect = () => ({
      x: 0,
      y: 0,
      top: 0,
      left: 0,
      bottom: 30,
      right: 100,
      width: 100,
      height: 30,
      toJSON: () => {},
    })
    clippingParent!.getBoundingClientRect = () => ({
      x: 0,
      y: 100,
      top: 100,
      left: 0,
      bottom: 200,
      right: 100,
      width: 100,
      height: 100,
      toJSON: () => {},
    })
    targetReachable = true
    fireEvent(window, new Event('focus'))

    await screen.findByRole('dialog', {
      name: 'saved_buildings.tip.saved-buildings.label',
    })
    expect(
      localStorage.getItem(
        ENERGY_JOURNEY_VERSION +
          ':' +
          encodeURIComponent(JSON.stringify([mockAccount, mockAccount]))
      )
    ).toContain('"status":"started"')
  } finally {
    Reflect.deleteProperty(document, 'elementFromPoint')
  }
})
