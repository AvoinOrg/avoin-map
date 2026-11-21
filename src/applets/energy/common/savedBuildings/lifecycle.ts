import type { AuthAccessTokenResult } from '#/common/auth/types'
import { AUTH_REFRESH_ERROR } from '#/common/auth/constants'
import { QueryClient } from '@tanstack/react-query'
import {
  getAuthAccessTokenForSession,
  verifyAuthProviderBinding,
} from '#/common/auth/client'
import { fetchSavedBuilding } from './client'
import { PERSONAL_SCHEMA_VERSION } from './representation'
import { buildingApiRowSpace } from './config'
import {
  ownerOperationKey,
  readOperation,
  type OperationFence,
} from './operations'
import {
  abortSavedRead,
  checkSavedReadSignal,
  SavedBuildingError,
} from './errors'

type OwnerResult = Awaited<ReturnType<typeof fetchSavedBuilding>> | 'absent'
export type OwnerObservation = {
  generation: number
  result: OwnerResult
  fence?: OperationFence
}
type OwnerRead = {
  generation: number
  observation?: OwnerObservation
  error?: SavedBuildingError
}
export type OwnerBinding = { issuer: string; subject: string }

const acquisitionFailure = (
  error: 'NoSession' | 'NoAccessToken' | typeof AUTH_REFRESH_ERROR
): AuthAccessTokenResult => ({
  ok: false,
  accessToken: null,
  accessTokenExpiresAt: null,
  scopes: [],
  error,
})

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
  private credential: (OwnerBinding & { token: string }) | null = null
  private principal: OwnerBinding | null = null
  private credentialGeneration = 0
  private acquisitionSuspended = false
  private acquireToken = async (
    refresh: boolean,
    guard: () => void
  ): Promise<AuthAccessTokenResult> => {
    guard()
    const pending = this.tokenRequest
    if (pending) {
      try {
        const result = await pending.promise
        guard()
        if (!refresh || pending.refresh) return result
      } catch (error) {
        guard()
        if (!(error instanceof DOMException && error.name === 'AbortError'))
          throw error
      }
      return this.acquireToken(refresh, guard)
    }
    const promise = (async () => {
      const token = await getAuthAccessTokenForSession(this.identity, {
        refresh,
        assertCurrent: guard,
      })
      guard()
      if (!token.ok) return token
      if (this.credential?.token === token.accessToken) return token
      const verified = await verifyAuthProviderBinding({
        identity: this.identity,
        accessToken: token.accessToken,
      }).catch(() => ({ status: 503 as const }))
      guard()
      if (verified.status === 401) return acquisitionFailure('NoSession')
      if (!('subject' in verified) || !verified.subject || !verified.issuer) {
        if (verified.status === 403 && !refresh)
          return acquisitionFailure('NoAccessToken')
        return acquisitionFailure(AUTH_REFRESH_ERROR)
      }
      const { issuer, subject } = verified
      if (
        this.principal &&
        (this.principal.issuer !== issuer || this.principal.subject !== subject)
      ) {
        this.clear()
        this.invalidateAuth()
        throw abortSavedRead()
      }
      this.principal = { issuer, subject }
      this.credential = { issuer, subject, token: token.accessToken }
      this.credentialGeneration++
      return token
    })()
    this.tokenRequest = { refresh, promise }
    try {
      return await promise
    } finally {
      if (this.tokenRequest?.promise === promise) this.tokenRequest = null
    }
  }
  getOwner = () => this.principal
  credentialVersion = (token: string) =>
    this.credential?.token === token ? this.credentialGeneration : undefined
  rejectCredential = (version: number) => {
    if (!this.isCurrent() || version !== this.credentialGeneration) return
    this.clear()
    this.invalidateAuth()
  }
  private requests = new Map<string, number>()
  readonly identity: string
  private isCurrent: () => boolean
  private invalidateAuth: () => void
  private suspendAuth: () => void
  constructor({
    identity,
    isCurrent,
    invalidateAuth,
    suspendAuth = () => {},
    client,
  }: {
    identity: string
    isCurrent: () => boolean
    invalidateAuth: () => void
    suspendAuth?: () => void
    client?: QueryClient
  }) {
    this.identity = identity
    this.isCurrent = isCurrent
    this.invalidateAuth = invalidateAuth
    this.suspendAuth = suspendAuth
    this.queryClient = client ?? createSavedBuildingsQueryClient()
  }

  private clearListeners = new Set<() => void>()
  onClear = (listener: () => void) => {
    this.clearListeners.add(listener)
    return () => {
      this.clearListeners.delete(listener)
    }
  }
  // A mutation lease shares core's incarnation fence without GET request sequencing.
  // Cancellation never implies that a dispatched write was rolled back.
  lease = () => {
    const generation = this.generation
    const assertCurrent = () => {
      if (
        !this.isCurrent() ||
        this.acquisitionSuspended ||
        generation !== this.generation
      )
        throw abortSavedRead()
    }
    assertCurrent()
    return {
      assertCurrent,
      getAccessToken: async (refresh = false, guard = assertCurrent) => {
        assertCurrent()
        const before = this.credentialGeneration
        const token = await this.acquireToken(refresh, guard)
        guard()
        assertCurrent()
        if (!token.ok && before === this.credentialGeneration) {
          if (token.error === 'NoSession') {
            this.clear()
            this.invalidateAuth()
            throw abortSavedRead()
          }
          if (token.error === AUTH_REFRESH_ERROR) {
            this.acquisitionSuspended = true
            this.suspend()
            this.suspendAuth()
            throw abortSavedRead()
          }
        }
        return token
      },
    }
  }

  clear = () => {
    this.suspend()
    this.acquisitionSuspended = false
    this.principal = null
    this.revisionFloors.clear()
    this.clearListeners.forEach((listener) => listener())
    const filters = {
      predicate: (query: { queryKey: readonly unknown[] }) =>
        query.queryKey[1] === this.identity,
    }
    this.queryClient.removeQueries(filters)
  }

  suspend = () => {
    this.generation++
    this.credential = null
    this.credentialGeneration++
    this.tokenRequest = null
    this.detailReads.clear()
    this.requests.clear()
    void this.queryClient.cancelQueries({
      predicate: (query) => query.queryKey[1] === this.identity,
    })
    this.emitDetail()
  }

  restoreAfterAcquisitionFailure = async () => {
    const generation = this.generation
    const check = () => {
      if (!this.isCurrent() || generation !== this.generation)
        throw abortSavedRead()
    }
    const token = await this.acquireToken(false, check)
    check()
    if (!token.ok && token.error === 'NoSession') {
      this.clear()
      this.invalidateAuth()
    }
    if (!token.ok) return false
    this.acquisitionSuspended = false
    return true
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
    let usedCredential = this.credentialGeneration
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
          if (refresh && usedCredential !== this.credentialGeneration)
            throw new SavedBuildingError('unavailable')
          const token = await this.lease().getAccessToken(
            refresh,
            assertCurrent
          )
          assertCurrent()
          usedCredential = token.ok
            ? (this.credentialVersion(token.accessToken) ?? -1)
            : this.credentialGeneration
          return token
        },
      })
      assertCurrent()
      return value
    } catch (error) {
      assertCurrent()
      if (
        error instanceof SavedBuildingError &&
        error.kind === 'unauthenticated' &&
        this.credentialGeneration === usedCredential
      )
        this.rejectCredential(usedCredential)
      throw error
    } finally {
      if (this.requests.get(id) === request) this.requests.delete(id)
    }
  }

  private detailReads = new Map<string, OwnerRead>()
  private revisionFloors = new Map<string, Map<string, number>>()
  private detailListeners = new Set<() => void>()
  subscribeDetail = (listener: () => void) => {
    this.detailListeners.add(listener)
    return () => {
      this.detailListeners.delete(listener)
    }
  }
  private emitDetail = () =>
    this.detailListeners.forEach((listener) => listener())
  detailKey = (origin: string, key: string | null) =>
    [
      'energy-owner-detail',
      this.identity,
      buildingApiRowSpace(origin),
      key,
      PERSONAL_SCHEMA_VERSION,
    ] as const
  detail = (origin: string, key: string) =>
    this.detailReads.get(JSON.stringify(this.detailKey(origin, key)))
  revisionFloor = (
    origin: string,
    key: string,
    result: Exclude<OwnerResult, 'absent'>
  ) => {
    const id = JSON.stringify(this.detailKey(origin, key))
    const floors = this.revisionFloors.get(id) ?? new Map<string, number>()
    const { saved_id, revision } = result.document
    const floor = floors.get(saved_id) ?? 0
    if (revision < floor) return false
    floors.set(saved_id, revision)
    this.revisionFloors.set(id, floors)
    return true
  }
  private publish = (
    origin: string,
    key: string,
    read: OwnerRead,
    result: OwnerResult,
    fence?: OperationFence
  ) => {
    if (!this.isCurrent() || this.detail(origin, key) !== read)
      throw abortSavedRead()
    if (result !== 'absent' && !this.revisionFloor(origin, key, result))
      throw new SavedBuildingError('unavailable')
    const observation = { generation: read.generation, result, fence }
    this.detailReads.set(JSON.stringify(this.detailKey(origin, key)), {
      ...read,
      observation,
    })
    this.queryClient.setQueryData(this.detailKey(origin, key), observation)
    this.emitDetail()
    return observation
  }
  publishSettledObservation = (
    origin: string,
    key: string,
    result: OwnerResult,
    fence: OperationFence
  ) => {
    const read = this.startDetail(origin, key)
    return this.publish(origin, key, read, result, fence)
  }
  private startDetail = (origin: string, key: string) => {
    this.lease().assertCurrent()
    const read: OwnerRead = { generation: ++this.sequence }
    this.detailReads.set(JSON.stringify(this.detailKey(origin, key)), read)
    this.emitDetail()
    return read
  }
  invalidateDetail = (origin: string, key: string) => {
    this.startDetail(origin, key)
  }
  observe = async ({
    origin,
    key,
    signal,
  }: {
    origin: string
    key: string
    signal?: AbortSignal
  }) => {
    const read = this.startDetail(origin, key)
    const lease = this.lease()
    const controller = new AbortController()
    const abort = () => controller.abort()
    if (signal?.aborted) abort()
    else signal?.addEventListener('abort', abort, { once: true })
    const timer = setTimeout(abort, 15_000)
    let stop!: () => void
    const canceled = new Promise<never>((_, reject) => {
      stop = () =>
        reject(
          signal?.aborted
            ? abortSavedRead()
            : new SavedBuildingError('unavailable')
        )
      if (controller.signal.aborted) stop()
      else controller.signal.addEventListener('abort', stop, { once: true })
    })
    const check = () => {
      lease.assertCurrent()
      if (controller.signal.aborted || this.detail(origin, key) !== read)
        throw abortSavedRead()
    }
    let usedCredential = this.credentialGeneration
    let fence: OperationFence | undefined
    try {
      let result: OwnerResult
      try {
        result = await Promise.race([
          fetchSavedBuilding({
            origin,
            buildingKey: key,
            personalSchemaVersion: PERSONAL_SCHEMA_VERSION,
            signal: controller.signal,
            assertCurrent: check,
            getAccessToken: async (refresh) => {
              if (refresh && usedCredential !== this.credentialGeneration)
                throw new SavedBuildingError('unavailable')
              const token = await lease.getAccessToken(refresh, check)
              usedCredential = token.ok
                ? (this.credentialVersion(token.accessToken) ?? -1)
                : this.credentialGeneration
              const principal = this.getOwner()
              if (token.ok && principal && !fence && navigator.locks) {
                try {
                  const operationKey = await ownerOperationKey({
                    ...principal,
                    origin,
                    key,
                  })
                  check()
                  fence = readOperation(operationKey)
                } catch {
                  check()
                  // An owner read remains usable for display without write coordination.
                }
              }
              return token
            },
          }),
          canceled,
        ])
      } catch (error) {
        check()
        if (error instanceof SavedBuildingError && error.kind === 'not-found')
          result = 'absent'
        else throw error
      }
      check()
      if (fence && readOperation(fence.key).stamp !== fence.stamp)
        throw new SavedBuildingError('unavailable')
      return this.publish(origin, key, read, result, fence)
    } catch (error) {
      lease.assertCurrent()
      if (signal?.aborted || this.detail(origin, key) !== read)
        throw abortSavedRead()
      const failure = controller.signal.aborted
        ? new SavedBuildingError('unavailable')
        : error
      if (
        failure instanceof SavedBuildingError &&
        failure.kind === 'unauthenticated' &&
        usedCredential === this.credentialGeneration
      ) {
        this.rejectCredential(usedCredential)
        throw failure
      }
      this.detailReads.set(JSON.stringify(this.detailKey(origin, key)), {
        ...read,
        error:
          failure instanceof SavedBuildingError
            ? failure
            : new SavedBuildingError('unavailable'),
      })
      this.emitDetail()
      throw failure
    } finally {
      clearTimeout(timer)
      signal?.removeEventListener('abort', abort)
      controller.signal.removeEventListener('abort', stop)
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
