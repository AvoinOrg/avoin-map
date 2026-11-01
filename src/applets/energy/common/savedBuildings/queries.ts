import { useEffect, useMemo, useSyncExternalStore } from 'react'
import { personalRepresentation } from './representation'
import { useInfiniteQuery, useQuery } from '@tanstack/react-query'
import { fetchSavedBuilding, fetchSavedBuildingsPage } from './client'
import { useSavedBuildings } from './SavedBuildingsProvider'
import { SavedBuildingError } from './errors'
import type { SavedBuildingPage, SavedBuildingSummary } from './schema'

const noop = () => () => {}
const zero = () => 0
const usePersonalVersion = (
  scope: ReturnType<typeof useSavedBuildings>['scope'],
  origin: string | null
) => {
  const policy = scope && origin ? personalRepresentation(scope, origin) : null
  useSyncExternalStore(
    policy?.subscribe ?? noop,
    policy?.getVersion ?? zero,
    zero
  )
  useEffect(() => {
    if (policy) void policy.resolve().catch(() => {})
  }, [policy])
  return policy
}

export const flattenSavedBuildingPages = (pages: SavedBuildingPage[]) => {
  const positions = new Map<string, number>()
  const items: SavedBuildingSummary[] = []
  for (const page of pages)
    for (const item of page.items) {
      const index = positions.get(item.saved_id)
      if (index === undefined) {
        positions.set(item.saved_id, items.length)
        items.push(item)
      } else items[index] = item // newest observation, original server order; no timestamp sorting
    }
  return items
}

// The installed Query observer binds its client at mount. Always use this
// provider's stable private client; ownership is a separately fenced scope.
export const useSavedBuilding = (buildingKey: string | null) => {
  const { scope, origin, client, ...context } = useSavedBuildings()
  const policy = usePersonalVersion(scope, origin)
  const version = policy?.version
  const queryKey = useMemo(
    () =>
      [
        'energy-owner-detail',
        scope?.identity,
        origin,
        buildingKey,
        version,
      ] as const,
    [scope?.identity, origin, buildingKey, version]
  )
  const query = useQuery(
    {
      queryKey,
      enabled:
        !!scope &&
        !!origin &&
        version != null &&
        !policy?.blocked &&
        buildingKey !== null &&
        typeof window !== 'undefined',
      gcTime: 0,
      retry: false,
      staleTime: 0,
      queryFn: async ({
        signal,
      }): Promise<Awaited<ReturnType<typeof fetchSavedBuilding>> | null> => {
        try {
          return await scope!.read({
            id: JSON.stringify(queryKey),
            signal,
            run: (options) =>
              fetchSavedBuilding({
                ...options,
                origin: origin!,
                personalSchemaVersion: version!,
                buildingKey: buildingKey!,
              }),
          })
        } catch (error) {
          if (
            error instanceof SavedBuildingError &&
            !['network', 'unavailable', 'unauthenticated'].includes(error.kind)
          ) {
            // Remove the obsolete document and its ETag before publishing a
            // definitive failure. The error is still delivered by this request.
            client.setQueryData(queryKey, null)
          }
          throw error
        }
      },
    },
    client
  )
  useEffect(
    () => () => {
      void client.cancelQueries({ queryKey, exact: true })
    },
    [client, queryKey]
  )
  const error =
    policy?.status === 'unavailable' && (version !== 3 || policy.blocked)
      ? new SavedBuildingError('unavailable')
      : query.error instanceof SavedBuildingError
        ? query.error
        : null
  const retain =
    !error || error.kind === 'network' || error.kind === 'unavailable'
  return {
    ...context,
    error,
    data: scope && retain ? query.data : undefined,
    isLoading:
      !!scope &&
      !!origin &&
      query.isPending &&
      policy?.status !== 'unavailable',
    isRefreshing: query.isFetching,
    configured: !!origin,
    refresh: async () => {
      if (!scope || !origin || !policy) return
      const wasBlocked = policy.blocked
      try {
        // New or unblocked representations enable their own query. Never
        // refetch this closure's unresolved/older version after discovery.
        if ((await policy.resolve(true)) !== version || wasBlocked) return
      } catch {
        // The policy publishes unavailable/blocked state and retains owner data.
        // Refresh is also used by fire-and-forget UI events.
        return
      }
      await client.cancelQueries({ queryKey, exact: true })
      if (policy.version !== version || policy.blocked) return
      return query.refetch()
    },
  }
}

export const useSavedBuildingsList = ({
  limit = 20,
}: { limit?: number } = {}) => {
  const { scope, origin, client, ...context } = useSavedBuildings()
  const policy = usePersonalVersion(scope, origin)
  const version = policy?.version
  const queryKey = [
    'energy-owner-list',
    scope?.identity,
    origin,
    limit,
    version,
  ] as const
  const query = useInfiniteQuery(
    {
      queryKey,
      enabled:
        !!scope &&
        !!origin &&
        version != null &&
        !policy?.blocked &&
        typeof window !== 'undefined',
      initialPageParam: null as string | null,
      queryFn: ({ signal, pageParam }) =>
        scope!.read({
          id: JSON.stringify([...queryKey, pageParam]),
          signal,
          run: (options) =>
            fetchSavedBuildingsPage({
              ...options,
              origin: origin!,
              personalSchemaVersion: version!,
              limit,
              cursor: pageParam,
            }),
        }),
      getNextPageParam: (lastPage) => lastPage.next_cursor ?? undefined,
      retry: false,
      gcTime: 60_000,
      staleTime: 0,
    },
    client
  )
  const pages = scope ? (query.data?.pages ?? []) : []
  return {
    ...context,
    configured: !!origin,
    hasLoaded: pages.length > 0,
    isFetchingNextPage: !!scope && query.isFetchingNextPage,
    isFetchNextPageError:
      !!scope &&
      !!query.error &&
      client.getQueryState(queryKey)?.fetchMeta?.fetchMore?.direction ===
        'forward',
    items: flattenSavedBuildingPages(pages),
    error:
      policy?.status === 'unavailable' && (version !== 3 || policy.blocked)
        ? new SavedBuildingError('unavailable')
        : query.error,
    isLoading:
      !!scope &&
      !!origin &&
      query.isPending &&
      policy?.status !== 'unavailable',
    isFetching: query.isFetching,
    next_cursor: pages.at(-1)?.next_cursor ?? null,
    hasNextPage: !!scope && query.hasNextPage,
    fetchNextPage: () =>
      scope && query.hasNextPage && !query.isFetching
        ? query.fetchNextPage({ cancelRefetch: false })
        : Promise.resolve(),
    refresh: async () => {
      if (!scope || !origin || !policy) return
      const wasBlocked = policy.blocked
      try {
        if ((await policy.resolve(true)) !== version || wasBlocked) return
      } catch {
        // Discovery failures are rendered by the policy, not rejected into UI events.
        return
      }
      await client.cancelQueries({ queryKey, exact: true })
      if (policy.version !== version || policy.blocked) return
      client.removeQueries({ queryKey, exact: true })
      return query.refetch()
    },
  }
}
