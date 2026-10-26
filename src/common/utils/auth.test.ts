import { jest } from '@jest/globals'

const mockCreateZitadelAuthorizationUrl = jest.fn()
const mockNotifyAuthSessionChanged = jest.fn()
const mockSignInWithZitadel = jest.fn()
const mockResolveBrowserMockAuthState = jest.fn()
const mockResolveMockAuthConfig = jest.fn()
const mockShouldUseRealAuthForMockState = jest.fn()

jest.mock('#/common/auth/client', () => ({
  createZitadelAuthorizationUrl: mockCreateZitadelAuthorizationUrl,
  notifyAuthSessionChanged: mockNotifyAuthSessionChanged,
  signInWithZitadel: mockSignInWithZitadel,
}))

jest.mock('#/common/auth/mock', () => ({
  resolveBrowserMockAuthState: mockResolveBrowserMockAuthState,
  resolveMockAuthConfig: mockResolveMockAuthConfig,
  shouldUseRealAuthForMockState: mockShouldUseRealAuthForMockState,
}))

jest.mock('#/common/store/uiStore', () => ({
  useUIStore: {
    getState: jest.fn(() => ({
      mapDims: {
        visible: undefined,
      },
    })),
  },
}))

const { openLoginWindow } = jest.requireActual<
  typeof import('#/common/utils/auth')
>('#/common/utils/auth')

const originalWindowOpen = window.open
// jsdom's AbortSignal predates the native browser method used by core auth.
const loginController = () => {
  const controller = new AbortController()
  Object.defineProperty(controller.signal, 'throwIfAborted', {
    value: () => {
      if (controller.signal.aborted)
        throw new DOMException('Aborted', 'AbortError')
    },
  })
  return controller
}

describe('auth window utilities', () => {
  beforeEach(() => {
    jest.useFakeTimers()
    mockResolveMockAuthConfig.mockReturnValue({
      enabled: true,
      initialState: 'unauthenticated',
    })
    mockResolveBrowserMockAuthState.mockReturnValue('unauthenticated')
    mockShouldUseRealAuthForMockState.mockReturnValue(false)
    mockSignInWithZitadel.mockResolvedValue({ data: null, error: null })
    window.open = jest.fn()
  })

  afterEach(() => {
    jest.clearAllTimers()
    jest.useRealTimers()
    window.open = originalWindowOpen
    jest.clearAllMocks()
  })

  it('uses the in-place mock sign-in transition without opening a popup', async () => {
    await openLoginWindow('en')

    expect(mockSignInWithZitadel).toHaveBeenCalledWith()
    expect(mockCreateZitadelAuthorizationUrl).not.toHaveBeenCalled()
    expect(mockNotifyAuthSessionChanged).not.toHaveBeenCalled()
    expect(window.open).not.toHaveBeenCalled()
    expect(jest.getTimerCount()).toBe(0)
  })

  it('refreshes the opener session once after a live login popup closes', async () => {
    const popup = {
      close: jest.fn(),
      closed: false,
      location: { href: 'about:blank' },
    }
    const authorizationUrl = 'https://auth.example.test/authorize'

    mockResolveMockAuthConfig.mockReturnValue({ enabled: false })
    mockCreateZitadelAuthorizationUrl.mockResolvedValue(authorizationUrl)
    window.open = jest.fn(() => popup as unknown as Window)

    await expect(openLoginWindow('fi')).resolves.toBe(popup)

    expect(window.open).toHaveBeenCalledWith(
      'about:blank',
      '_blank',
      expect.any(String)
    )
    expect(mockCreateZitadelAuthorizationUrl).toHaveBeenCalledWith({
      callbackURL: '/fi/adds/login/callback',
    })
    expect(popup.location.href).toBe(authorizationUrl)
    expect(jest.getTimerCount()).toBe(1)

    jest.advanceTimersByTime(500)
    expect(mockNotifyAuthSessionChanged).not.toHaveBeenCalled()

    popup.closed = true
    jest.advanceTimersByTime(500)

    expect(mockNotifyAuthSessionChanged).toHaveBeenCalledTimes(1)
    expect(jest.getTimerCount()).toBe(0)

    jest.advanceTimersByTime(1_000)
    expect(mockNotifyAuthSessionChanged).toHaveBeenCalledTimes(1)
  })

  it('closes and releases a pending popup on abort without a late authorization redirect', async () => {
    let resolveAuthorization!: (value: string) => void
    const popup = {
      close: jest.fn(),
      closed: false,
      location: { href: 'about:blank' },
    }
    const attempt = loginController()
    const onClose = jest.fn()
    mockResolveMockAuthConfig.mockReturnValue({ enabled: false })
    mockCreateZitadelAuthorizationUrl.mockReturnValue(
      new Promise<string>((resolve) => {
        resolveAuthorization = resolve
      })
    )
    window.open = jest.fn(() => popup as unknown as Window)
    const pending = openLoginWindow('en', { signal: attempt.signal, onClose })
    attempt.abort()
    expect(popup.close).toHaveBeenCalledTimes(1)
    expect(jest.getTimerCount()).toBe(0)
    resolveAuthorization('https://auth.example.test/authorize')
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' })
    expect(popup.location.href).toBe('about:blank')
    jest.advanceTimersByTime(1_000)
    expect(onClose).not.toHaveBeenCalled()
    expect(mockNotifyAuthSessionChanged).not.toHaveBeenCalled()
  })

  it('retains only the retry popup watcher after cancelling an earlier attempt', async () => {
    const first = { close: jest.fn(), closed: false, location: { href: '' } }
    const second = { close: jest.fn(), closed: false, location: { href: '' } }
    const attempt = loginController()
    const oldClose = jest.fn()
    const newClose = jest.fn()
    mockResolveMockAuthConfig.mockReturnValue({ enabled: false })
    mockCreateZitadelAuthorizationUrl.mockResolvedValue(
      'https://auth.example.test/authorize'
    )
    window.open = jest
      .fn()
      .mockReturnValueOnce(first as unknown as Window)
      .mockReturnValueOnce(second as unknown as Window)
    await openLoginWindow('en', { signal: attempt.signal, onClose: oldClose })
    attempt.abort()
    await openLoginWindow('en', { onClose: newClose })
    first.closed = true
    jest.advanceTimersByTime(500)
    expect(jest.getTimerCount()).toBe(1)
    expect(oldClose).not.toHaveBeenCalled()
    expect(newClose).not.toHaveBeenCalled()
    second.closed = true
    jest.advanceTimersByTime(500)
    expect(newClose).toHaveBeenCalledTimes(1)
    expect(mockNotifyAuthSessionChanged).toHaveBeenCalledTimes(1)
    expect(jest.getTimerCount()).toBe(0)
  })
})

it('accepts only same-origin internal login return destinations and preserves the opaque search', () => {
  const { safeLoginReturnTo } = jest.requireActual<
    typeof import('#/common/utils/auth')
  >('#/common/utils/auth')
  const path = '/fi/energy/saved-building?building_key=a%252Fb%2Fshare#detail'
  expect(safeLoginReturnTo(path)).toBe(path)
  for (const value of [
    'https://evil.example/',
    '//evil.example/',
    '/\\evil.example/',
    '/\n/evil',
    null,
  ])
    expect(safeLoginReturnTo(value)).toBeNull()
})

it('returns blocked-popup/same-window login to the exact saved destination and preserves default popup close behavior', () => {
  const { resolveLoginCallbackAction } = jest.requireActual<
    typeof import('#/common/utils/auth')
  >('#/common/utils/auth')
  const destination = '/en/energy/saved-building?building_key=a%252Fb%2Fshare'
  const search = '?' + new URLSearchParams({ return_to: destination })
  expect(
    resolveLoginCallbackAction({
      search,
      status: 'authenticated',
      hasOpener: false,
    })
  ).toEqual({ type: 'return', destination })
  expect(
    resolveLoginCallbackAction({
      search,
      status: 'authenticated',
      hasOpener: true,
    })
  ).toEqual({ type: 'close' })
  expect(
    resolveLoginCallbackAction({
      search: '',
      status: 'authenticated',
      hasOpener: false,
    })
  ).toEqual({ type: 'close' })
  expect(
    resolveLoginCallbackAction({ search, status: 'loading', hasOpener: false })
  ).toEqual({ type: 'wait' })
  expect(
    resolveLoginCallbackAction({
      search: search + '&login_error=1',
      status: 'unauthenticated',
      hasOpener: false,
    })
  ).toEqual({ type: 'return', destination: destination + '&auth_error=1' })
  expect(
    resolveLoginCallbackAction({
      search: '?return_to=https%3A%2F%2Fevil.example',
      status: 'authenticated',
      hasOpener: false,
    })
  ).toEqual({ type: 'close' })
})
