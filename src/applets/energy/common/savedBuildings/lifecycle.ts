import type { AuthAccessTokenResult } from '#/common/auth/types'
import { QueryClient } from '@tanstack/react-query'
import { getAuthAccessTokenForSession } from '#/common/auth/client'
import {
  abortSavedRead,
  checkSavedReadSignal,
  SavedBuildingError,
} from './errors'

export class SavedBuildingsScope {
  // This client is exclusively mounted-client memory. Never supplied to SSR,
  // QueryClientProvider/devtools, persistence, dehydration or public map stores.
  readonly queryClient: QueryClient
  private generation = 0
  private sequence = 0
  private tokenRequest: {
    refresh: boolean
    promise: Promise<AuthAccessTokenResult>
  } | null = null
  private acquireToken = async (
    refresh: boolean
  ): Promise<AuthAccessTokenResult> => {
    const pending = this.tokenRequest
    if (pending && (!refresh || pending.refresh)) return pending.promise
    if (pending) await pending.promise
    // The preceding await may allow another request to start the refresh.
    if (this.tokenRequest?.refresh) return this.tokenRequest.promise
    const promise = getAuthAccessTokenForSession(this.identity, { refresh })
    this.tokenRequest = { refresh, promise }
    try {
      return await promise
    } finally {
      if (this.tokenRequest?.promise === promise) this.tokenRequest = null
    }
  }
  private requests = new Map<string, number>()
  readonly identity: string
  private isCurrent: () => boolean
  private invalidateAuth: () => void
  constructor({
    identity,
    isCurrent,
    invalidateAuth,
    client,
  }: {
    identity: string
    isCurrent: () => boolean
    invalidateAuth: () => void
    client?: QueryClient
  }) {
    this.identity = identity
    this.isCurrent = isCurrent
    this.invalidateAuth = invalidateAuth
    this.queryClient = client ?? createSavedBuildingsQueryClient()
  }

  private clearListeners = new Set<() => void>()
  onClear = (listener: () => void) => {
    this.clearListeners.add(listener)
    return () => { this.clearListeners.delete(listener) }
  }
  // A mutation lease shares core's incarnation fence without GET request sequencing.
  // Cancellation never implies that a dispatched write was rolled back.
  lease = () => {
    const generation = this.generation
    const assertCurrent = () => {
      if (!this.isCurrent() || generation !== this.generation) throw abortSavedRead()
    }
    assertCurrent()
    return {
      assertCurrent,
      getAccessToken: async (refresh = false) => {
        assertCurrent()
        const token = await this.acquireToken(refresh)
        assertCurrent()
        if (!token.ok && token.error === 'NoSession') {
          this.clear()
          this.invalidateAuth()
          throw abortSavedRead()
        }
        return token
      },
    }
  }

  clear = () => {
    this.generation++
    this.clearListeners.forEach(listener => listener())
    this.requests.clear()
    const filters = {
      predicate: (query: { queryKey: readonly unknown[] }) =>
        query.queryKey[1] === this.identity,
    }
    void this.queryClient.cancelQueries(filters)
    this.queryClient.removeQueries(filters)
  }

  read = async <T>({
    id,
    signal,
    run,
  }: {
    id: string
    signal: AbortSignal
    run: (options: {
      signal: AbortSignal
      assertCurrent: () => void
      getAccessToken: (refresh?: boolean) => Promise<AuthAccessTokenResult>
    }) => Promise<T>
  }): Promise<T> => {
    const generation = this.generation
    const request = ++this.sequence
    this.requests.set(id, request)
    const assertCurrent = () => {
      checkSavedReadSignal(signal)
      if (
        !this.isCurrent() ||
        generation !== this.generation ||
        this.requests.get(id) !== request
      )
        throw abortSavedRead()
    }
    try {
      assertCurrent()
      const value = await run({
        signal,
        assertCurrent,
        getAccessToken: async (refresh = false) => {
          assertCurrent()
          const token = await this.acquireToken(refresh)
          assertCurrent()
          return token
        },
      })
      assertCurrent()
      return value
    } catch (error) {
      assertCurrent()
      if (
        error instanceof SavedBuildingError &&
        error.kind === 'unauthenticated'
      )
        this.invalidateAuth()
      throw error
    } finally {
      if (this.requests.get(id) === request) this.requests.delete(id)
    }
  }
}

export const createSavedBuildingsQueryClient = () =>
  new QueryClient({
    defaultOptions: {
      queries: {
        retry: false,
        staleTime: 0,
        gcTime: 60_000,
        refetchOnWindowFocus: false,
        refetchOnReconnect: false,
      },
    },
  })
