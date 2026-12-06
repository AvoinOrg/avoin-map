import React from 'react'
import '@testing-library/jest-dom'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { Tolgee, TolgeeProvider } from '@tolgee/react'
import { FormatIcu } from '@tolgee/format-icu'
import en from '@i18n/energiakartta/en.json'
import { AppThemeProvider } from '#/common/style/theme'
import { AuthSessionContext } from '#/common/auth/sessionContext'
import type { AuthSessionResult } from '#/common/auth/types'
import { SavedBuildingsProvider } from 'applets/energy/common/savedBuildings/SavedBuildingsProvider'
import { fetchSavedBuildingsPage } from 'applets/energy/common/savedBuildings/client'
import { parseSavedBuildingPage } from 'applets/energy/common/savedBuildings/contract'
import examples from 'applets/energy/common/savedBuildings/__fixtures__/owner-contract.json'
import { SavedBuildingError } from 'applets/energy/common/savedBuildings/errors'
import EnergySavedBuildingsPage from './EnergySavedBuildingsPage'
import EnergySavedBuildingsCard from 'applets/energy/components/savedBuildings/EnergySavedBuildingsCard'
import EnergySavedBuildingsFooter from 'applets/energy/components/savedBuildings/EnergySavedBuildingsFooter'
import { openLoginWindow } from '#/common/utils/auth'

jest.mock('applets/energy/components/help/EnergyHomeHelp', () => ({
  useEnergyFooterHelpAnchor: () => undefined,
  EnergyFooterHelpButton: () => <button>Map help</button>,
}))
jest.mock('#/common/navigation/navigation', () => ({
  useAppParams: () => ({ locale: 'en' }),
}))
jest.mock('#/common/navigation/appRouteLinks', () => ({
  AppRouteLink: React.forwardRef<
    HTMLAnchorElement,
    React.PropsWithChildren<Record<string, unknown>>
  >(({ children, routeKey, search, ...props }, ref) => (
    <a
      ref={ref}
      aria-label={props['aria-label'] as string}
      href={
        String(routeKey) +
        (search
          ? '?' + new URLSearchParams(search as Record<string, string>)
          : '')
      }
    >
      {children}
    </a>
  )),
}))
jest.mock('#/components/Sidebar', () => ({
  SidebarBoundary: ({ children }: React.PropsWithChildren) => <>{children}</>,
  SidebarContentBox: ({ children }: React.PropsWithChildren) => <>{children}</>,
  IntoSidebarHeaderSlot: () => null,
  SidebarHeader: () => null,
}))
jest.mock('applets/energy/common/savedBuildings/client', () => ({
  fetchSavedBuildingsPage: jest.fn(),
}))
jest.mock('#/common/utils/auth', () => ({ openLoginWindow: jest.fn() }))
const page = parseSavedBuildingPage(examples.owner_list)
const item = page.items[0]
const owner = (name: string): AuthSessionResult => ({
  data: {
    session: {
      id: 'session-' + name,
      userId: name,
      expiresAt: new Date(Date.now() + 60_000),
    },
    user: { id: name, name: null, email: null, image: null },
  },
  status: 'authenticated',
  error: null,
  isLoading: false,
  isRefetching: false,
  isAccessTokenLoading: false,
  refetch: async () => {},
})
const empty = { ...page, items: [], next_cursor: null }
const anonymous = {
  ...owner('A'),
  status: 'unauthenticated' as const,
  data: null,
}
const tolgee = Tolgee()
  .use(FormatIcu())
  .init({
    language: 'en',
    defaultNs: 'energiakartta',
    staticData: { 'en:energiakartta': en },
  })
const Harness = ({
  auth,
  home = false,
}: {
  auth: AuthSessionResult
  home?: boolean
}) => (
  <TolgeeProvider tolgee={tolgee}>
    <AppThemeProvider disableCssBaseline>
      <AuthSessionContext.Provider value={auth}>
        <SavedBuildingsProvider>
          {home ? (
            <>
              <EnergySavedBuildingsCard />
              <EnergySavedBuildingsFooter mobileActionCount={0} />
            </>
          ) : (
            <EnergySavedBuildingsPage />
          )}
        </SavedBuildingsProvider>
      </AuthSessionContext.Provider>
    </AppThemeProvider>
  </TolgeeProvider>
)
beforeEach(() => {
  process.env.PUBLIC_ENERGY_BUILDING_API_ORIGIN = 'https://owner.test'
  jest.mocked(fetchSavedBuildingsPage).mockResolvedValue(empty)
  jest.mocked(openLoginWindow).mockResolvedValue(null)
})
afterEach(() => {
  delete process.env.PUBLIC_ENERGY_BUILDING_API_ORIGIN
  jest.clearAllMocks()
})
it('announces an empty collection only after a successful owner read', async () => {
  const view = render(<Harness auth={anonymous} />)
  expect(fetchSavedBuildingsPage).not.toHaveBeenCalled()
  expect(await screen.findByRole('button', { name: 'Sign in' })).toBeEnabled()
  view.rerender(<Harness auth={{ ...anonymous, status: 'loading' }} />)
  expect(fetchSavedBuildingsPage).not.toHaveBeenCalled()
  let rejectRead!: (error: SavedBuildingError) => void
  jest.mocked(fetchSavedBuildingsPage).mockImplementationOnce(
    () =>
      new Promise((_, reject) => {
        rejectRead = reject
      })
  )
  view.rerender(<Harness auth={owner('A')} />)
  await waitFor(() => expect(rejectRead).toBeDefined())
  const status = screen.getByRole('status')
  expect(status).not.toHaveTextContent(/No saved buildings/)
  await act(async () => rejectRead(new SavedBuildingError('unavailable', 503)))
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'temporarily unavailable'
  )
  expect(screen.queryByText(/No saved buildings/)).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
  await waitFor(() => expect(status).toHaveTextContent(/No saved buildings/))
  expect(screen.getAllByRole('status')).toEqual([status])
  expect(status).toBeVisible()
})
it.each(['empty', 'populated'] as const)(
  'uses the compact card with a %s owner and shows the results in the collection',
  async (state) => {
    const auth = owner('A')
    if (state === 'populated') {
      jest.mocked(fetchSavedBuildingsPage).mockResolvedValue({
        ...page,
        items: [{ ...item, display_name: 'A real saved building' }],
        next_cursor: null,
      })
    }
    const view = render(<Harness auth={auth} home />)
    const card = await screen.findByRole('link', {
      name: /^Saved buildings Save more detailed energy/,
    })
    expect(card).toHaveAttribute('href', 'energy.saved-buildings')
    expect(
      screen.queryByText(/No saved buildings|A real saved building/)
    ).toBeNull()
    await waitFor(() =>
      expect(fetchSavedBuildingsPage).toHaveBeenCalledWith(
        expect.objectContaining({ limit: 20, cursor: null })
      )
    )

    view.rerender(<Harness auth={auth} />)
    expect(
      await screen.findByRole('heading', { name: 'Saved buildings' })
    ).toHaveFocus()
    expect(screen.getByRole('link', { name: 'Add building' })).toHaveAttribute(
      'href',
      'energy.create-building'
    )
    if (state === 'empty') {
      expect(await screen.findByText(/No saved buildings/)).toBeVisible()
    } else {
      expect(await screen.findByText('A real saved building')).toBeVisible()
      expect(screen.queryByText(/No saved buildings/)).toBeNull()
    }
  }
)
it('loads exactly one next page per action, preserves server order, deduplicates and retains rows on a later-page error', async () => {
  const first = {
    ...item,
    saved_id: '00000000-0000-0000-0000-000000000001',
    display_name: 'First',
    building_key: 'a/b',
  }
  const second = {
    ...item,
    saved_id: '00000000-0000-0000-0000-000000000002',
    display_name: 'Second',
    building_key: '%2F/share',
  }
  jest
    .mocked(fetchSavedBuildingsPage)
    .mockResolvedValueOnce({
      ...page,
      items: [first],
      next_cursor: 'opaque-cursor_2',
    })
    .mockRejectedValueOnce(new SavedBuildingError('unavailable', 503))
    .mockResolvedValueOnce({
      ...page,
      items: [first, second],
      next_cursor: null,
    })
  render(<Harness auth={owner('A')} />)
  await screen.findByText('First')
  expect(screen.getByText(/total unknown/)).toBeVisible()
  fireEvent.click(screen.getByRole('button', { name: 'Load more buildings' }))
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'previously loaded'
  )
  expect(screen.getByText('First')).toBeVisible()
  expect(fetchSavedBuildingsPage).toHaveBeenLastCalledWith(
    expect.objectContaining({ cursor: 'opaque-cursor_2', limit: 20 })
  )
  fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
  await screen.findByText('Second')
  const links = screen.getAllByRole('link', { name: /Open saved building/ })
  expect(links.map((node) => node.textContent)).toEqual([
    expect.stringContaining('First'),
    expect.stringContaining('Second'),
  ])
  expect(links[1]).toHaveAttribute(
    'href',
    'energy.saved-building?building_key=%252F%2Fshare'
  )
  expect(
    screen.queryByRole('button', { name: 'Load more buildings' })
  ).toBeNull()
  expect(fetchSavedBuildingsPage).toHaveBeenCalledTimes(3)
})
it('requires a first-page restart for an invalid cursor', async () => {
  jest
    .mocked(fetchSavedBuildingsPage)
    .mockResolvedValueOnce({ ...page, next_cursor: 'cursor' })
    .mockRejectedValueOnce(new SavedBuildingError('invalid-request', 422))
    .mockResolvedValueOnce(empty)
  render(<Harness auth={owner('A')} />)
  await screen.findByRole('button', { name: 'Load more buildings' })
  fireEvent.click(screen.getByRole('button', { name: 'Load more buildings' }))
  await screen.findByText(/Pagination could not continue/)
  expect(
    screen.queryByRole('button', { name: 'Load more buildings' })
  ).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
  await screen.findByText(/No saved buildings/)
  expect(fetchSavedBuildingsPage).toHaveBeenLastCalledWith(
    expect.objectContaining({ cursor: null })
  )
})
it('shows named current and historical records truthfully without inventing a permanent ID or completion state', async () => {
  const historical = {
    ...item,
    building_key: 'historic',
    display_name: '<script>Personal</script>',
    current_summary: null,
    base_status: 'unavailable' as const,
    base_unavailable_reason: 'source_unavailable' as const,
    last_known_summary: {
      ...item.last_known_summary,
      address_fin: 'Old street 1',
      postal_code: '00100',
    },
  }
  jest
    .mocked(fetchSavedBuildingsPage)
    .mockResolvedValue({ ...page, items: [historical], next_cursor: null })
  render(<Harness auth={owner('A')} />)
  expect(await screen.findByText('<script>Personal</script>')).toBeVisible()
  expect(
    screen.getByText(/Last-known address \(historical\)/)
  ).toHaveTextContent('00100')
  expect(screen.getByText('Current address unavailable')).toBeVisible()
  expect(screen.getByText('Building key: historic')).toBeVisible()
  expect(
    screen.getByRole('link', { name: /Open saved building/ })
  ).toBeEnabled()
  expect(document.querySelector('script')).toBeNull()
})
it('hides A immediately on B/loading/sign-out and rejects late page work', async () => {
  let resolve!: (value: typeof page) => void
  jest
    .mocked(fetchSavedBuildingsPage)
    .mockResolvedValueOnce({
      ...page,
      items: [{ ...item, display_name: 'Owner A private' }],
      next_cursor: 'A-cursor',
    })
    .mockImplementationOnce(
      () =>
        new Promise((done) => {
          resolve = done
        })
    )
    .mockResolvedValue(empty)
  const view = render(<Harness auth={owner('A')} />)
  await screen.findByText('Owner A private')
  fireEvent.click(screen.getByRole('button', { name: 'Load more buildings' }))
  await waitFor(() => expect(resolve).toBeDefined())
  view.rerender(<Harness auth={owner('B')} />)
  expect(screen.queryByText('Owner A private')).toBeNull()
  await screen.findByText(/No saved buildings/)
  await act(async () =>
    resolve({
      ...page,
      items: [{ ...item, display_name: 'Late A private' }],
      next_cursor: 'late-A',
    })
  )
  expect(screen.queryByText('Late A private')).toBeNull()
  view.rerender(<Harness auth={{ ...anonymous, status: 'loading' }} />)
  expect(screen.queryByText(/No saved buildings/)).toBeNull()
  view.rerender(<Harness auth={anonymous} />)
  expect(screen.queryByRole('list')).toBeNull()
})
it('keeps the native footer label stable and permits retry after popup close or failure', async () => {
  jest
    .mocked(openLoginWindow)
    .mockImplementationOnce(() => new Promise(() => {}))
    .mockRejectedValueOnce(new Error('provider failure'))
    .mockImplementationOnce(() => new Promise(() => {}))
  render(<Harness auth={anonymous} home />)
  const footer = screen.getByRole('button', { name: 'Edit building details.' })
  expect(screen.getByRole('button', { name: 'Map help' })).toBeVisible()
  expect(footer.tagName).toBe('BUTTON')
  fireEvent.click(footer)
  fireEvent.click(footer)
  expect(openLoginWindow).toHaveBeenCalledTimes(1)
  const options = jest.mocked(openLoginWindow).mock.calls[0][1]!
  expect(options.returnTo).toBe(
    window.location.pathname + window.location.search + window.location.hash
  )
  expect(footer).toHaveAccessibleName('Edit building details.')
  expect(footer).toBeDisabled()
  expect(screen.queryByRole('button', { name: 'Map help' })).toBeNull()
  expect(screen.queryByRole('button', { name: 'Cancel sign-in' })).toBeNull()
  expect(screen.queryByRole('status')).toBeNull()

  act(() => options.onClose?.())
  expect(screen.getByRole('button', { name: 'Map help' })).toBeVisible()
  expect(footer).toBeEnabled()
  fireEvent.click(footer)
  expect(openLoginWindow).toHaveBeenCalledTimes(2)
  await waitFor(() => expect(footer).toBeEnabled())
  expect(screen.queryByRole('alert')).toBeNull()
  expect(screen.queryByRole('status')).toBeNull()

  fireEvent.click(footer)
  expect(openLoginWindow).toHaveBeenCalledTimes(3)
  expect(footer).toBeDisabled()
  expect(fetchSavedBuildingsPage).not.toHaveBeenCalled()
})

it.each([
  ['missing', 'Current source building is missing'],
  ['ambiguous', 'Current source building is ambiguous'],
  ['source_unavailable', 'Current source is unavailable'],
] as const)(
  'keeps %s records selectable with an accurately labelled key',
  async (reason, message) => {
    const record = {
      ...item,
      display_name: null,
      current_summary: null,
      base_status: 'unavailable' as const,
      base_unavailable_reason: reason,
      building_key: 'exact/opaque%key',
      last_known_summary: {
        ...item.last_known_summary,
        address_fin: null,
        postal_code: null,
        postal_office_fin: null,
        location: null,
      },
    }
    jest
      .mocked(fetchSavedBuildingsPage)
      .mockResolvedValue({ ...page, items: [record], next_cursor: null })
    render(<Harness auth={owner('A')} />)
    expect(await screen.findByText(message)).toBeVisible()
    const link = screen.getByRole('link', {
      name: 'Open saved building: Building key: exact/opaque%key',
    })
    expect(link).toHaveAttribute(
      'href',
      'energy.saved-building?building_key=exact%2Fopaque%25key'
    )
    expect(screen.queryByText(/incomplete|permanent.*ID/i)).toBeNull()
  }
)
