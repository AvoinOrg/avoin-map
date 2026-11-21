import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from 'react'
import { useAuthSession } from '#/common/auth/sessionContext'
import {
  getCoreSessionIdentity,
  subscribeAuthSignOut,
} from '#/common/auth/sessionIdentity'
import { useUserStore } from '#/common/store/userStore'
import {
  createSavedBuildingsQueryClient,
  SavedBuildingsScope,
} from './lifecycle'
import { getBuildingApiOrigin } from './config'

const Context = createContext<{
  client: ReturnType<typeof createSavedBuildingsQueryClient>
  scope: SavedBuildingsScope | null
  origin: string | null
  status: 'loading' | 'authenticated' | 'unauthenticated'
  reauthenticationRequired: boolean
  retryOwnerSession: (() => Promise<void>) | null
  retryingOwnerSession: boolean
} | null>(null)
const useClientLayoutEffect =
  typeof window === 'undefined' ? useEffect : useLayoutEffect

export const SavedBuildingsProvider = ({
  children,
}: {
  children: React.ReactNode
}) => {
  const auth = useAuthSession()
  const [client] = useState(createSavedBuildingsQueryClient)
  const [now, setNow] = useState(() => Date.now())
  const [, rerender] = useState(0)
  const blocked = useRef<string | null>(null)
  const acquisitionFailure = useRef<{
    scope: SavedBuildingsScope
    session: typeof auth.data
    retrying: boolean
  } | null>(null)
  const latestAuth = useRef(auth)
  latestAuth.current = auth
  const current = useRef({
    identity: null as string | null,
    verified: false,
    expiresAt: 0,
  })
  const scopeRef = useRef<SavedBuildingsScope | null>(null)
  const identity = getCoreSessionIdentity(auth.data)
  const expiresAt = auth.data?.session.expiresAt?.getTime()
  // Security render fence: reject an expired session before effect cleanup or
  // any query result can render, including after a suspended/background tab.
  // eslint-disable-next-line react-hooks/purity
  const clockNow = Date.now()
  const expired = !!expiresAt && expiresAt <= Math.max(now, clockNow)
  const valid =
    auth.status === 'authenticated' &&
    !!identity &&
    !auth.data?.error &&
    !auth.error &&
    !!expiresAt &&
    !expired &&
    blocked.current !== identity
  current.current = {
    identity,
    verified: valid && typeof window !== 'undefined',
    expiresAt: expiresAt ?? 0,
  }

  const invalidate = () => {
    blocked.current =
      current.current.identity ?? scopeRef.current?.identity ?? null
    current.current.verified = false
    acquisitionFailure.current = null
    scopeRef.current?.clear()
    rerender((n) => n + 1)
  }
  // The reference changes before descendants render. Results from the prior
  // scope cannot pass the request fence, even before effect cleanup runs.
  const prior = scopeRef.current
  if (valid && prior?.identity !== identity) {
    acquisitionFailure.current = null
    const scope: SavedBuildingsScope = new SavedBuildingsScope({
      identity: identity!,
      isCurrent: () =>
        scopeRef.current === scope &&
        current.current.verified &&
        current.current.identity === scope.identity &&
        Date.now() < current.current.expiresAt,
      invalidateAuth: invalidate,
      suspendAuth: () => {
        acquisitionFailure.current = {
          scope,
          session: latestAuth.current.data,
          retrying: false,
        }
        rerender((n) => n + 1)
        void latestAuth.current.refetch().catch(() => {})
      },
      client,
    })
    scopeRef.current = scope
  }
  const scope = scopeRef.current
  const failure = acquisitionFailure.current
  const suspended = !!failure && failure.scope === scope
  const retryOwnerSession = useCallback(async () => {
    const failure = acquisitionFailure.current
    if (!valid || !scope || failure?.scope !== scope || failure.retrying) return
    failure.retrying = true
    rerender((n) => n + 1)
    try {
      const restored = await scope.restoreAfterAcquisitionFailure()
      if (restored && acquisitionFailure.current === failure)
        acquisitionFailure.current = null
    } catch {
      // A session change can cancel verification while it is in flight.
    } finally {
      failure.retrying = false
      if (scopeRef.current === scope) rerender((n) => n + 1)
    }
  }, [valid, scope])
  useEffect(() => {
    if (suspended && auth.data !== failure.session) void retryOwnerSession()
  }, [suspended, auth.data, failure, retryOwnerSession])
  useClientLayoutEffect(() => {
    if (prior && prior !== scope) prior.clear()
    if (valid) return
    if (
      (!!identity && scope?.identity !== identity) ||
      expired ||
      (auth.status === 'unauthenticated' && !auth.error && !auth.data?.error)
    )
      scope?.clear()
    else if (auth.error || auth.data?.error) scope?.suspend()
    else void scope?.queryClient.cancelQueries()
  }, [
    scope,
    prior,
    auth.status,
    auth.error,
    auth.data?.error,
    expired,
    identity,
    valid,
  ])
  useEffect(
    () => () => {
      scope?.clear()
    },
    [scope]
  )
  const id = useId()
  useEffect(() => {
    const key = `energy-saved-buildings-${id}`
    const action = () => invalidate()
    useUserStore.getState().addSignOutAction(key, action)
    const unsubscribe = subscribeAuthSignOut(action)
    return () => {
      useUserStore.getState().removeSignOutAction(key)
      unsubscribe()
    }
  }, [id])
  useEffect(() => {
    if (!expiresAt || expiresAt <= Date.now()) return
    const update = () => setNow(Date.now())
    const timer = window.setTimeout(
      update,
      Math.min(Math.max(0, expiresAt - Date.now() + 1), 2_147_483_647)
    )
    window.addEventListener('focus', update)
    return () => {
      clearTimeout(timer)
      window.removeEventListener('focus', update)
    }
  }, [expiresAt, now])
  let origin: string | null = null
  try {
    origin = getBuildingApiOrigin()
  } catch {
    /* usable configuration state */
  }
  return (
    <Context.Provider
      value={{
        client,
        retryOwnerSession: valid && suspended ? retryOwnerSession : null,
        retryingOwnerSession: valid && suspended && failure.retrying,
        reauthenticationRequired:
          auth.status !== 'loading' &&
          (!valid || suspended) &&
          (blocked.current !== null ||
            suspended ||
            !!auth.data?.error ||
            !!auth.error ||
            expired),
        scope: valid && !suspended && current.current.verified ? scope : null,
        origin,
        status:
          auth.status === 'loading'
            ? 'loading'
            : valid && !suspended
              ? 'authenticated'
              : 'unauthenticated',
      }}
    >
      {children}
    </Context.Provider>
  )
}

export const useSavedBuildings = () => {
  const value = useContext(Context)
  if (!value) throw new Error('Saved buildings require the Energy provider')
  return value
}
