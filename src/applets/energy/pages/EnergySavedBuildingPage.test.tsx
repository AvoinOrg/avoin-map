import React from 'react'
import '@testing-library/jest-dom'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { Tolgee, TolgeeProvider } from '@tolgee/react'
import { FormatIcu } from '@tolgee/format-icu'
import { AppThemeProvider } from '#/common/style/theme'
import en from '@i18n/energiakartta/en.json'
import { useSavedBuilding } from 'applets/energy/common/savedBuildings/queries'
import { SavedBuildingError } from 'applets/energy/common/savedBuildings/errors'
import { sourceBackedSavedBuilding } from 'applets/energy/common/savedBuildings/__fixtures__/documents'
import { openLoginWindow } from '#/common/utils/auth'
import EnergySavedBuildingPage from './EnergySavedBuildingPage'

jest.mock('#/common/navigation/navigation', () => ({
  useAppParams: () => ({ locale: 'en' }),
}))
jest.mock('#/common/navigation/appRouteLinks', () => ({
  AppRouteLink: ({
    children,
    ...props
  }: React.PropsWithChildren<Record<string, unknown>>) => (
    <a aria-label={props['aria-label'] as string} href="/en/energy">
      {children}
    </a>
  ),
}))
jest.mock('#/components/Sidebar', () => ({
  SidebarBoundary: ({ children }: React.PropsWithChildren) => <>{children}</>,
  SidebarContentBox: ({ children }: React.PropsWithChildren) => <>{children}</>,
}))
jest.mock('#/common/auth/sessionContext', () => ({
  useAuthSession: () => ({
    status: 'unauthenticated',
    refetch: jest.fn(async () => {}),
  }),
}))
jest.mock('applets/energy/common/savedBuildings/queries', () => ({
  useSavedBuilding: jest.fn(),
}))
jest.mock(
  'applets/energy/components/savedBuildings/SavedBuildingJourney',
  () => ({
    SavedBuildingJourney: jest.requireActual(
      'applets/energy/components/SavedBuildingDetailView'
    ).default,
  })
)
jest.mock('#/common/utils/auth', () => ({ openLoginWindow: jest.fn() }))
const refresh = jest.fn(async () => {})
const read = (state: Partial<ReturnType<typeof useSavedBuilding>> = {}) =>
  jest.mocked(useSavedBuilding).mockReturnValue({
    status: 'authenticated',
    ownerIdentity: 'test-owner',
    configured: true,
    data: null,
    error: null,
    isLoading: false,
    isRefreshing: false,
    refresh,
    ...state,
  } as ReturnType<typeof useSavedBuilding>)
const show = (key: string | null = 'canonical/key') => {
  const tolgee = Tolgee()
    .use(FormatIcu())
    .init({
      language: 'en',
      defaultNs: 'energiakartta',
      staticData: { 'en:energiakartta': en },
    })
  return render(
    <TolgeeProvider tolgee={tolgee}>
      <AppThemeProvider disableCssBaseline>
        <EnergySavedBuildingPage buildingKey={key} />
      </AppThemeProvider>
    </TolgeeProvider>
  )
}
beforeEach(() => {
  read()
  jest.mocked(openLoginWindow).mockResolvedValue(null)
})
afterEach(() => jest.clearAllMocks())
it('uses existing core login, preserves destination, and provides retry after provider failure', async () => {
  read({ status: 'unauthenticated' })
  jest.mocked(openLoginWindow).mockRejectedValue(new Error('provider failure'))
  show()
  fireEvent.click(await screen.findByRole('button', { name: 'Sign in' }))
  await screen.findByText('Sign-in failed. Try again.')
  expect(openLoginWindow).toHaveBeenCalledWith('en', {
    returnTo:
      window.location.pathname + window.location.search + window.location.hash,
    signal: expect.any(AbortSignal),
    onClose: expect.any(Function),
  })
  expect(screen.getByRole('button', { name: 'Sign in' })).toBeEnabled()
})
it('offers a suspended owner a retry without starting a new login', async () => {
  const retryOwnerSession = jest.fn(async () => {})
  read({ status: 'unauthenticated', retryOwnerSession })
  show()
  fireEvent.click(await screen.findByRole('button', { name: 'Retry' }))
  expect(retryOwnerSession).toHaveBeenCalledTimes(1)
  expect(openLoginWindow).not.toHaveBeenCalled()
  expect(screen.queryByRole('button', { name: 'Sign in' })).toBeNull()
  expect(screen.queryByTestId('saved-building-detail')).toBeNull()
})
it.each([
  ['forbidden', 'required permission'],
  ['not-found', 'unavailable to this account'],
  ['invalid-request', 'rejected'],
  ['unavailable', 'temporarily unavailable'],
  ['network', 'Could not reach'],
  ['contract', 'could not be verified'],
] as const)(
  'renders %s with a usable retry and back link',
  async (kind, text) => {
    read({ error: new SavedBuildingError(kind) })
    show()
    expect(await screen.findByRole('alert')).toHaveTextContent(text)
    expect(screen.getByRole('heading', { level: 1 })).toHaveFocus()
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
    expect(refresh).toHaveBeenCalledTimes(1)
    expect(
      screen.getByRole('link', { name: /Back to Energy Map/ })
    ).toHaveAttribute('href', '/en/energy')
  }
)
it('retains usable detail with a stale notice during a recoverable refresh failure', async () => {
  read({
    data: { document: sourceBackedSavedBuilding(), etag: '"tag"' },
    error: new SavedBuildingError('unavailable', 503),
  })
  show()
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'last successful read'
  )
  expect(screen.getByTestId('saved-building-detail')).toBeVisible()
  expect(screen.queryByRole('textbox')).toBeNull()
})
it('renders invalid-link and initial-session-loading states with no premature detail', async () => {
  read({ status: 'unauthenticated' })
  const view = show(null)
  expect(await screen.findByRole('alert')).toHaveTextContent('link is invalid')
  expect(screen.queryByRole('button', { name: 'Sign in' })).toBeNull()
  view.unmount()
  read({ status: 'loading' })
  show()
  expect(await screen.findByRole('status')).toHaveTextContent(
    'Checking your session'
  )
  expect(screen.queryByTestId('saved-building-detail')).toBeNull()
})
it('keeps login pending cancellable', async () => {
  read({ status: 'unauthenticated' })
  // Authorization has not resolved yet. Core owns the popup and closes it
  // when this signal is aborted (covered by auth.test.ts).
  jest.mocked(openLoginWindow).mockReturnValue(new Promise(() => {}))
  show()
  fireEvent.click(await screen.findByRole('button', { name: 'Sign in' }))
  const { signal } = jest.mocked(openLoginWindow).mock.calls[0][1]!
  expect(signal?.aborted).toBe(false)
  fireEvent.click(await screen.findByRole('button', { name: 'Cancel sign-in' }))
  expect(signal?.aborted).toBe(true)
  await waitFor(() =>
    expect(screen.getByRole('button', { name: 'Sign in' })).toBeEnabled()
  )
})

it('ignores an old authorization failure and close callback after Cancel and retry', async () => {
  let rejectFirst!: (error: Error) => void
  read({ status: 'unauthenticated' })
  jest
    .mocked(openLoginWindow)
    .mockReturnValueOnce(
      new Promise((_resolve, reject) => {
        rejectFirst = reject
      })
    )
    .mockReturnValueOnce(new Promise(() => {}))
  show()
  fireEvent.click(await screen.findByRole('button', { name: 'Sign in' }))
  const first = jest.mocked(openLoginWindow).mock.calls[0][1]!
  fireEvent.click(screen.getByRole('button', { name: 'Cancel sign-in' }))
  fireEvent.click(screen.getByRole('button', { name: 'Sign in' }))
  const second = jest.mocked(openLoginWindow).mock.calls[1][1]!
  await act(async () => {
    first.onClose?.()
    rejectFirst(new Error('late provider failure'))
  })
  expect(first.signal?.aborted).toBe(true)
  expect(second.signal?.aborted).toBe(false)
  expect(screen.getByRole('button', { name: 'Sign in' })).toBeDisabled()
  expect(screen.queryByText('Sign-in failed. Try again.')).toBeNull()
  act(() => second.onClose?.())
  expect(screen.getByRole('button', { name: 'Sign in' })).toBeEnabled()
})

it('aborts a pending login when leaving the saved destination', async () => {
  read({ status: 'unauthenticated' })
  jest.mocked(openLoginWindow).mockReturnValue(new Promise(() => {}))
  const view = show()
  fireEvent.click(await screen.findByRole('button', { name: 'Sign in' }))
  const { signal } = jest.mocked(openLoginWindow).mock.calls[0][1]!
  view.unmount()
  expect(signal?.aborted).toBe(true)
})
