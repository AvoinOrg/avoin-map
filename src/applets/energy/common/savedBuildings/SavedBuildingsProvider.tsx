import React, {
  createContext,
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
  const current = useRef({ identity: null as string | null, verified: false })
  const scopeRef = useRef<SavedBuildingsScope | null>(null)
  const identity = getCoreSessionIdentity(auth.data)
  const expiresAt = auth.data?.session.expiresAt?.getTime()
  // Security render fence: reject an expired session before effect cleanup or
  // any query result can render, including after a suspended/background tab.
  // eslint-disable-next-line react-hooks/purity
  const clockNow = Date.now()
  const valid =
    auth.status === 'authenticated' &&
    !!identity &&
    !auth.data?.error &&
    !auth.error &&
    !!expiresAt &&
    expiresAt > Math.max(now, clockNow) &&
    blocked.current !== identity
  current.current = {
    identity,
    verified: valid && typeof window !== 'undefined',
  }

  const invalidate = () => {
    blocked.current =
      current.current.identity ?? scopeRef.current?.identity ?? null
    current.current.verified = false
    scopeRef.current?.clear()
    rerender((n) => n + 1)
  }
  // The reference changes before descendants render. Results from the prior
  // scope cannot pass the request fence, even before effect cleanup runs.
  const prior = scopeRef.current
  if (valid && prior?.identity !== identity) {
    const scope: SavedBuildingsScope = new SavedBuildingsScope({
      identity: identity!,
      isCurrent: () =>
        scopeRef.current === scope &&
        current.current.verified &&
        current.current.identity === scope.identity,
      invalidateAuth: invalidate,
      client,
    })
    scopeRef.current = scope
  }
  const scope = scopeRef.current
  useClientLayoutEffect(() => {
    if (prior && prior !== scope) prior.clear()
    if (auth.status !== 'loading' && !valid) scope?.clear()
    if (auth.status === 'loading') void scope?.queryClient.cancelQueries()
  }, [scope, prior, auth.status, valid])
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
        reauthenticationRequired:
          auth.status !== 'loading' &&
          !valid &&
          (blocked.current !== null ||
            !!auth.data?.error ||
            !!auth.error ||
            (!!expiresAt && expiresAt <= clockNow)),
        scope: valid && current.current.verified ? scope : null,
        origin,
        status:
          auth.status === 'loading'
            ? 'loading'
            : valid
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
