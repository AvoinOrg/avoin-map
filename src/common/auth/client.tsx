import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { createAuthClient } from 'better-auth/react'
import { genericOAuthClient } from 'better-auth/client/plugins'

import {
  getCoreSessionIdentity,
  notifyAuthSignOutStarted,
} from './sessionIdentity'
import { AUTH_PROVIDER_ID, AUTH_REFRESH_ERROR } from './constants'
import {
  getAuthSessionStatus,
  normalizeAuthAccessTokenResult,
  normalizeAuthSessionData,
  type AuthAccessTokenApiResponse,
} from './normalize'
import {
  createMockAccessTokenResult,
  createMockAuthSession,
  isAuthenticatedMockAuthState,
  MOCK_AUTH_STATE_CHANGE_EVENT,
  MOCK_AUTH_STORAGE_KEY,
  resolveBrowserMockAuthState,
  resolveMockAuthConfig,
  setBrowserMockAuthState,
  shouldUseRealAuthForMockState,
  type MockAuthConfig,
  type MockAuthState,
} from './mock'
import type {
  AuthAccessTokenResult,
  AuthRefreshError,
  AuthSession,
  AuthSessionResult,
} from './types'
import { AuthSessionContext } from './sessionContext'

type AuthAccessTokenState =
  | {
      status: 'idle'
    }
  | {
      status: 'ready'
      accessTokenRequestKey: string
      result: AuthAccessTokenResult
    }

type SignInWithZitadelOptions = {
  callbackURL?: string
  disableRedirect?: boolean
  errorCallbackURL?: string
  newUserCallbackURL?: string
  scopes?: string[]
}

const IDLE_ACCESS_TOKEN_STATE: AuthAccessTokenState = { status: 'idle' }

export const authClient = createAuthClient({
  basePath: '/api/auth',
  plugins: [genericOAuthClient()],
})

const getSessionRequestKey = (session: AuthSession | null) => {
  if (!session) {
    return null
  }

  return [
    session.session.id,
    session.session.userId,
    session.session.expiresAt?.toISOString(),
    session.user.id,
  ].join(':')
}

const getTokenFields = (
  accessTokenState: AuthAccessTokenState,
  accessTokenRequestKey: string | null
):
  | {
      accessToken?: string
      accessTokenExpiresAt?: Date | null
      error?: AuthRefreshError
    }
  | undefined => {
  if (
    !accessTokenRequestKey ||
    accessTokenState.status !== 'ready' ||
    accessTokenState.accessTokenRequestKey !== accessTokenRequestKey
  ) {
    return undefined
  }

  if (accessTokenState.result.ok) {
    return {
      accessToken: accessTokenState.result.accessToken,
      accessTokenExpiresAt: accessTokenState.result.accessTokenExpiresAt,
    }
  }

  if (accessTokenState.result.error === AUTH_REFRESH_ERROR) {
    return {
      error: AUTH_REFRESH_ERROR,
    }
  }

  return undefined
}

const isAccessTokenReadyForRequest = (
  accessTokenState: AuthAccessTokenState,
  accessTokenRequestKey: string | null
) =>
  Boolean(accessTokenRequestKey) &&
  accessTokenState.status === 'ready' &&
  accessTokenState.accessTokenRequestKey === accessTokenRequestKey

export const notifyAuthSessionChanged = () => {
  authClient.$store.notify('$sessionSignal')
}

const toAbsoluteClientUrl = (value: string | undefined) => {
  if (!value || typeof window === 'undefined') {
    return value
  }

  return new URL(value, window.location.origin).toString()
}

const getBetterAuthAccessToken = async (): Promise<AuthAccessTokenResult> => {
  try {
    const result = await authClient.getAccessToken({
      providerId: AUTH_PROVIDER_ID,
    })

    return normalizeAuthAccessTokenResult(result as AuthAccessTokenApiResponse)
  } catch {
    return {
      ok: false,
      accessToken: null,
      accessTokenExpiresAt: null,
      scopes: [],
      error: AUTH_REFRESH_ERROR,
    }
  }
}

const signInWithBetterAuth = (options: SignInWithZitadelOptions = {}) =>
  authClient.signIn.oauth2({
    providerId: AUTH_PROVIDER_ID,
    ...options,
    callbackURL: toAbsoluteClientUrl(options.callbackURL),
    errorCallbackURL: toAbsoluteClientUrl(options.errorCallbackURL),
    newUserCallbackURL: toAbsoluteClientUrl(options.newUserCallbackURL),
  })

const getOAuthAuthorizationUrl = (result: unknown) => {
  const data =
    result && typeof result === 'object' && 'data' in result
      ? (result as { data?: unknown }).data
      : result

  if (!data || typeof data !== 'object' || !('url' in data)) {
    return null
  }

  const url = (data as { url?: unknown }).url

  return typeof url === 'string' && url.length > 0 ? url : null
}

export const createZitadelAuthorizationUrl = async (
  options: SignInWithZitadelOptions = {}
) => {
  const result = await signInWithBetterAuth({
    ...options,
    disableRedirect: true,
  })
  const url = getOAuthAuthorizationUrl(result)

  if (!url) {
    throw new Error('Better Auth did not return a Zitadel authorization URL.')
  }

  return url
}

export const getAuthAccessToken = async (): Promise<AuthAccessTokenResult> => {
  const mockConfig = resolveMockAuthConfig()

  if (mockConfig.enabled) {
    const mockState = resolveBrowserMockAuthState(mockConfig)

    if (!shouldUseRealAuthForMockState(mockState)) {
      return createMockAccessTokenResult(mockState)
    }
  }

  return getBetterAuthAccessToken()
}

// Bind acquisition to the core account on BOTH sides of pending provider work.
// Never decode the provider token or infer its issuer/subject from frontend IDs.
export const getAuthAccessTokenForSession = async (
  expectedIdentity: string,
  options: { refresh?: boolean; assertCurrent?: () => void } = {}
): Promise<AuthAccessTokenResult> => {
  const noSession = (): Extract<AuthAccessTokenResult, { ok: false }> => ({
    ok: false,
    accessToken: null,
    accessTokenExpiresAt: null,
    scopes: [],
    error: 'NoSession',
  })
  const readIdentity = async () => {
    const config = resolveMockAuthConfig()
    if (config.enabled) {
      const state = resolveBrowserMockAuthState(config)
      if (!shouldUseRealAuthForMockState(state)) {
        return isAuthenticatedMockAuthState(state)
          ? getCoreSessionIdentity(createMockAuthSession(state))
          : null
      }
    }
    const result = await authClient.getSession({
      query: { disableCookieCache: true },
    })
    if (result.error) throw new Error('Core session unavailable')
    if (result.data === null) return null
    const session = normalizeAuthSessionData(result.data)
    const identity = getCoreSessionIdentity(session)
    const expiresAt = session?.session.expiresAt?.getTime()
    if (!identity || !expiresAt) throw new Error('Invalid core session')
    return expiresAt > Date.now() ? identity : null
  }
  try {
    const checkIdentity = async () => {
      const identity = await readIdentity()
      options.assertCurrent?.()
      return identity === expectedIdentity
    }
    if (!(await checkIdentity())) return noSession()
    if (options.refresh) {
      const config = resolveMockAuthConfig()
      const mockState = config.enabled
        ? resolveBrowserMockAuthState(config)
        : null
      if (!config.enabled || shouldUseRealAuthForMockState(mockState!)) {
        options.assertCurrent?.()
        const refresh = await authClient.refreshToken({
          providerId: AUTH_PROVIDER_ID,
        })
        if (refresh.error)
          return {
            ok: false,
            accessToken: null,
            accessTokenExpiresAt: null,
            scopes: [],
            error: AUTH_REFRESH_ERROR,
          }
      }
      if (!(await checkIdentity())) return noSession()
    }
    options.assertCurrent?.()
    const result = await getAuthAccessToken()
    if (!(await checkIdentity())) return noSession()
    return result
  } catch {
    options.assertCurrent?.()
    return { ...noSession(), error: AUTH_REFRESH_ERROR }
  }
}

export const verifyAuthProviderBinding = async ({
  identity,
  accessToken,
}: {
  identity: string
  accessToken: string
}) => {
  const response = await fetch('/api/auth/verify-provider-binding', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: '{}',
    credentials: 'same-origin',
    redirect: 'error',
    cache: 'no-store',
    signal: AbortSignal.timeout(12_000),
  })
  if (!response.ok) return { status: response.status } as const
  const binding: unknown = await response.json()
  if (
    !binding ||
    typeof binding !== 'object' ||
    !('issuer' in binding) ||
    typeof binding.issuer !== 'string' ||
    !binding.issuer ||
    !('subject' in binding) ||
    typeof binding.subject !== 'string' ||
    !binding.subject ||
    !('session' in binding) ||
    JSON.stringify(binding.session) !== identity
  )
    return { status: 409 } as const
  return {
    status: 200 as const,
    issuer: binding.issuer,
    subject: binding.subject,
  }
}

export const getAuthSession = async (): Promise<AuthSession | null> => {
  const mockConfig = resolveMockAuthConfig()

  if (mockConfig.enabled) {
    const mockState = resolveBrowserMockAuthState(mockConfig)

    if (!shouldUseRealAuthForMockState(mockState)) {
      return isAuthenticatedMockAuthState(mockState)
        ? createMockAuthSession(mockState)
        : null
    }
  }

  const result = await authClient.getSession()

  if (result.error || !result.data) {
    return null
  }

  const accessToken = await getBetterAuthAccessToken()

  return normalizeAuthSessionData(
    result.data,
    accessToken.ok
      ? {
          accessToken: accessToken.accessToken,
          accessTokenExpiresAt: accessToken.accessTokenExpiresAt,
        }
      : accessToken.error === AUTH_REFRESH_ERROR
        ? { error: AUTH_REFRESH_ERROR }
        : undefined
  )
}

export const signInWithZitadel = (options: SignInWithZitadelOptions = {}) => {
  const mockConfig = resolveMockAuthConfig()

  if (mockConfig.enabled) {
    const mockState = resolveBrowserMockAuthState(mockConfig)

    if (shouldUseRealAuthForMockState(mockState)) {
      return signInWithBetterAuth(options)
    }

    setBrowserMockAuthState('authenticated', { clearUrlState: true })

    const callbackURL = toAbsoluteClientUrl(options.callbackURL)

    if (callbackURL && typeof window !== 'undefined') {
      window.location.assign(callbackURL)
    }

    return Promise.resolve({ data: null, error: null })
  }

  return signInWithBetterAuth(options)
}

export const signOutAuth = async () => {
  notifyAuthSignOutStarted()
  const mockConfig = resolveMockAuthConfig()

  if (mockConfig.enabled) {
    const mockState = resolveBrowserMockAuthState(mockConfig)

    if (!shouldUseRealAuthForMockState(mockState)) {
      setBrowserMockAuthState('passthrough', { clearUrlState: true })
      return { success: true }
    }
  }

  try {
    return await authClient.signOut()
  } finally {
    notifyAuthSessionChanged()
  }
}

const useBrowserMockAuthState = (mockConfig: MockAuthConfig) => {
  const [state, setState] = useState(() =>
    resolveBrowserMockAuthState(mockConfig)
  )
  const refreshState = useCallback(() => {
    setState(resolveBrowserMockAuthState(mockConfig))
  }, [mockConfig])

  useEffect(() => {
    const handleStorage = (event: StorageEvent) => {
      if (event.key === null || event.key === MOCK_AUTH_STORAGE_KEY) {
        refreshState()
      }
    }

    window.addEventListener(MOCK_AUTH_STATE_CHANGE_EVENT, refreshState)
    window.addEventListener('storage', handleStorage)

    return () => {
      window.removeEventListener(MOCK_AUTH_STATE_CHANGE_EVENT, refreshState)
      window.removeEventListener('storage', handleStorage)
    }
  }, [refreshState])

  return { refreshState, state }
}

const getMockAuthSessionValue = (state: MockAuthState) => {
  const data = isAuthenticatedMockAuthState(state)
    ? createMockAuthSession(state)
    : null

  return {
    data,
    status: data ? 'authenticated' : 'unauthenticated',
    error: null,
    isLoading: false,
    isRefetching: false,
    isAccessTokenLoading: false,
  } satisfies Omit<AuthSessionResult, 'refetch'>
}

const useMockAuthSessionValue = (
  state: MockAuthState,
  refreshState: () => void
): AuthSessionResult => {
  const value = useMemo(() => getMockAuthSessionValue(state), [state])

  return {
    ...value,
    refetch: async () => {
      refreshState()
    },
  }
}

const useLiveAuthSessionValue = (): AuthSessionResult => {
  const sessionQuery = authClient.useSession()
  const session = useMemo(
    () => normalizeAuthSessionData(sessionQuery.data),
    [sessionQuery.data]
  )
  const sessionRequestKey = getSessionRequestKey(session)
  const [tokenRefreshNonce, setTokenRefreshNonce] = useState(0)
  const [accessTokenState, setAccessTokenState] =
    useState<AuthAccessTokenState>(IDLE_ACCESS_TOKEN_STATE)
  const requestIdRef = useRef(0)
  const accessTokenRequestKey = sessionRequestKey
    ? `${sessionRequestKey}:${tokenRefreshNonce}`
    : null

  useEffect(() => {
    requestIdRef.current += 1
    const requestId = requestIdRef.current
    let isActive = true

    if (sessionQuery.isPending || !accessTokenRequestKey) {
      return
    }

    void getAuthAccessToken().then((result) => {
      if (!isActive || requestIdRef.current !== requestId) {
        return
      }

      setAccessTokenState({ status: 'ready', accessTokenRequestKey, result })
    })

    return () => {
      isActive = false
    }
  }, [accessTokenRequestKey, sessionQuery.isPending])

  const isCurrentAccessTokenReady = isAccessTokenReadyForRequest(
    accessTokenState,
    accessTokenRequestKey
  )
  const isCurrentAccessTokenLoading =
    Boolean(sessionRequestKey) &&
    !sessionQuery.isPending &&
    !isCurrentAccessTokenReady
  const tokenFields = getTokenFields(accessTokenState, accessTokenRequestKey)
  const data = useMemo(
    () =>
      sessionRequestKey && isCurrentAccessTokenReady
        ? normalizeAuthSessionData(sessionQuery.data, tokenFields)
        : null,
    [isCurrentAccessTokenReady, sessionQuery.data, sessionRequestKey, tokenFields]
  )
  const status = getAuthSessionStatus({
    hasSession: Boolean(session),
    isSessionPending: sessionQuery.isPending,
    isAccessTokenLoading: isCurrentAccessTokenLoading,
  })
  const refetch = async () => {
    await sessionQuery.refetch()
    setTokenRefreshNonce((nonce) => nonce + 1)
  }

  return {
    data,
    status,
    error: sessionQuery.error,
    isLoading: status === 'loading',
    isRefetching: sessionQuery.isRefetching,
    isAccessTokenLoading: isCurrentAccessTokenLoading,
    refetch,
  }
}

const LiveAuthSessionProvider = ({ children }: { children: ReactNode }) => {
  const value = useLiveAuthSessionValue()

  return (
    <AuthSessionContext.Provider value={value}>
      {children}
    </AuthSessionContext.Provider>
  )
}

const MockAuthSessionProvider = ({
  children,
  refreshState,
  state,
}: {
  children: ReactNode
  refreshState: () => void
  state: MockAuthState
}) => {
  const value = useMockAuthSessionValue(state, refreshState)

  return (
    <AuthSessionContext.Provider value={value}>
      {children}
    </AuthSessionContext.Provider>
  )
}

const MockAwareAuthSessionProvider = ({
  children,
  mockConfig,
}: {
  children: ReactNode
  mockConfig: MockAuthConfig
}) => {
  const { refreshState, state } = useBrowserMockAuthState(mockConfig)

  if (shouldUseRealAuthForMockState(state)) {
    return <LiveAuthSessionProvider>{children}</LiveAuthSessionProvider>
  }

  return (
    <MockAuthSessionProvider refreshState={refreshState} state={state}>
      {children}
    </MockAuthSessionProvider>
  )
}

export const AuthSessionProvider = ({
  children,
}: {
  children: ReactNode
}) => {
  const mockConfig = useMemo(() => resolveMockAuthConfig(), [])

  if (mockConfig.enabled) {
    return (
      <MockAwareAuthSessionProvider mockConfig={mockConfig}>
        {children}
      </MockAwareAuthSessionProvider>
    )
  }

  return <LiveAuthSessionProvider>{children}</LiveAuthSessionProvider>
}
