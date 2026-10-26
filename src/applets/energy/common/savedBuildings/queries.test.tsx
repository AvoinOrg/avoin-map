import React, { useLayoutEffect } from 'react'
import '@testing-library/jest-dom'
import { act, render, screen, waitFor } from '@testing-library/react'
import { AuthSessionContext } from '#/common/auth/sessionContext'
import type { AuthSessionResult } from '#/common/auth/types'
import { notifyAuthSignOutStarted } from '#/common/auth/sessionIdentity'
import { SavedBuildingError } from './errors'
import {
  SavedBuildingsProvider,
  useSavedBuildings,
} from './SavedBuildingsProvider'
import {
  useSavedBuilding,
  useSavedBuildingsList,
  flattenSavedBuildingPages,
} from './queries'
import { fetchSavedBuilding, fetchSavedBuildingsPage } from './client'
import { parseSavedBuilding, parseSavedBuildingPage } from './contract'
import examples from './__fixtures__/owner-contract.json'

const mockActions: Record<string, () => void> = {}
jest.mock('#/common/store/userStore', () => ({
  useUserStore: {
    getState: () => ({
      addSignOutAction: (key: string, action: () => void) => {
        mockActions[key] = action
      },
      removeSignOutAction: (key: string) => {
        delete mockActions[key]
      },
    }),
  },
}))
jest.mock('./client', () => ({
  fetchSavedBuilding: jest.fn(),
  fetchSavedBuildingsPage: jest.fn(),
}))
const base = parseSavedBuilding({
  value: examples.owner_saved,
  buildingKey: examples.owner_saved.building_key,
})
const page = parseSavedBuildingPage(examples.owner_list)
let detail: ReturnType<typeof useSavedBuilding>
let list: ReturnType<typeof useSavedBuildingsList>
let scope: ReturnType<
  typeof import('./SavedBuildingsProvider').useSavedBuildings
>['scope']
const Reader = ({
  buildingKey,
  limit,
}: {
  buildingKey: string | null
  limit: number
}) => {
  const nextDetail = useSavedBuilding(buildingKey)
  const nextList = useSavedBuildingsList({ limit })
  const nextScope = useSavedBuildings().scope
  useLayoutEffect(() => {
    detail = nextDetail
    list = nextList
    scope = nextScope
  }, [nextDetail, nextList, nextScope])
  return (
    <div data-testid="detail">
      {nextDetail.data?.document.display_name ?? 'none'}
    </div>
  )
}
const auth = (owner: string): AuthSessionResult => ({
  data: {
    session: {
      id: `session-${owner}`,
      userId: owner,
      expiresAt: new Date(Date.now() + 60_000),
    },
    user: { id: owner, name: null, email: null, image: null },
  },
  status: 'authenticated',
  error: null,
  isLoading: false,
  isRefetching: false,
  isAccessTokenLoading: false,
  refetch: async () => {},
})
const Harness = ({
  session,
  buildingKey = 'key',
  limit = 20,
}: {
  session: AuthSessionResult
  buildingKey?: string | null
  limit?: number
}) => (
  <AuthSessionContext.Provider value={session}>
    <SavedBuildingsProvider>
      <Reader buildingKey={buildingKey} limit={limit} />
    </SavedBuildingsProvider>
  </AuthSessionContext.Provider>
)
const empty = { ...page, items: [], next_cursor: null }
beforeEach(() => {
  process.env.PUBLIC_ENERGY_BUILDING_API_ORIGIN = 'https://private.example.test'
  jest
    .mocked(fetchSavedBuilding)
    .mockImplementation(async () => ({ document: base, etag: '"tag"' }))
  jest.mocked(fetchSavedBuildingsPage).mockImplementation(async () => empty)
})
afterEach(() => {
  delete process.env.PUBLIC_ENERGY_BUILDING_API_ORIGIN
  jest.clearAllMocks()
})
it('gates signed-out and loading reads, then hides and clears all old-owner memory before rendering B', async () => {
  const a = auth('A')
  const view = render(
    <Harness session={{ ...a, status: 'unauthenticated', data: null }} />
  )
  expect(fetchSavedBuilding).not.toHaveBeenCalled()
  expect(fetchSavedBuildingsPage).not.toHaveBeenCalled()
  view.rerender(<Harness session={a} />)
  await screen.findByText(base.display_name!)
  const old = scope!
  expect(old.queryClient.getQueryCache().getAll().length).toBeGreaterThan(0)
  jest
    .mocked(fetchSavedBuilding)
    .mockImplementation(() => new Promise(() => {}))
  view.rerender(<Harness session={auth('B')} />)
  expect(screen.getByTestId('detail')).toHaveTextContent('none')
  expect(
    old.queryClient
      .getQueryCache()
      .findAll({ predicate: (q) => q.queryKey[1] === old.identity })
  ).toHaveLength(0)
  view.rerender(<Harness session={{ ...a, status: 'loading', data: null }} />)
  expect(screen.getByTestId('detail')).toHaveTextContent('none')
})
it.each(['core', 'registered'])(
  'clears immediately on %s sign-out and cannot restore data if sign-out fails',
  async (method) => {
    const a = auth('A')
    const view = render(<Harness session={a} />)
    await screen.findByText(base.display_name!)
    const old = scope!
    act(() => {
      if (method === 'core') notifyAuthSignOutStarted()
      else Object.values(mockActions)[0]()
    })
    expect(screen.getByTestId('detail')).toHaveTextContent('none')
    expect(
      old.queryClient
        .getQueryCache()
        .findAll({ predicate: (q) => q.queryKey[1] === old.identity })
    ).toHaveLength(0)
    view.rerender(<Harness session={{ ...a }} />)
    expect(screen.getByTestId('detail')).toHaveTextContent('none')
  }
)
it('expires a known session on a clock without a new request and does not partition on token rotation', async () => {
  jest.useFakeTimers()
  const a = auth('A')
  a.data!.session.expiresAt = new Date(Date.now() + 10_000)
  const view = render(<Harness session={a} />)
  try {
    await act(async () => {
      await jest.advanceTimersByTimeAsync(1)
    })
    expect(screen.getByTestId('detail')).toHaveTextContent(base.display_name!)
    const old = scope!
    view.rerender(
      <Harness
        session={{ ...a, data: { ...a.data!, accessToken: 'rotated' } }}
      />
    )
    expect(scope).toBe(old)
    await act(async () => {
      await jest.advanceTimersByTimeAsync(10_001)
    })
    expect(screen.getByTestId('detail')).toHaveTextContent('none')
    expect(
      old.queryClient
        .getQueryCache()
        .findAll({ predicate: (q) => q.queryKey[1] === old.identity })
    ).toHaveLength(0)
  } finally {
    view.unmount()
    jest.useRealTimers()
  }
})
it('follows two opaque cursor pages, suppresses concurrent next, stops at null and resets first page on refresh', async () => {
  const first = { ...page, next_cursor: 'opaque%2F+cursor' }
  const second = {
    ...page,
    items: [{ ...page.items[0], display_name: 'latest' }],
    next_cursor: null,
  }
  jest
    .mocked(fetchSavedBuildingsPage)
    .mockResolvedValueOnce(first)
    .mockResolvedValueOnce(second)
    .mockResolvedValue(empty)
  render(<Harness session={auth('A')} />)
  await waitFor(() => expect(list.hasNextPage).toBe(true))
  await act(async () => {
    await Promise.all([list.fetchNextPage(), list.fetchNextPage()])
  })
  await waitFor(() => expect(list.hasNextPage).toBe(false))
  expect(fetchSavedBuildingsPage).toHaveBeenCalledTimes(2)
  expect(jest.mocked(fetchSavedBuildingsPage).mock.calls[1][0]).toMatchObject({
    cursor: 'opaque%2F+cursor',
    limit: 20,
  })
  expect(list.items).toHaveLength(1)
  expect(list.items[0].display_name).toBe('latest')
  await act(async () => {
    await list.refresh()
  })
  await waitFor(() => expect(list.items).toHaveLength(0))
  expect(
    jest.mocked(fetchSavedBuildingsPage).mock.calls[2][0].cursor
  ).toBeNull()
})
it('deduplicates by saved_id in server order and uses the most recently observed duplicate', () => {
  const second = {
    ...page,
    items: [{ ...page.items[0], display_name: 'latest' }],
  }
  expect(flattenSavedBuildingPages([page, second])).toEqual(second.items)
})

it('retains a clearly stale last success on 503, then discards document and ETag on authoritative 404', async () => {
  render(<Harness session={auth('A')} />)
  await screen.findByText(base.display_name!)
  jest
    .mocked(fetchSavedBuilding)
    .mockRejectedValueOnce(new SavedBuildingError('unavailable', 503))
  await act(async () => {
    await detail.refresh()
  })
  await waitFor(() => expect(detail.error?.kind).toBe('unavailable'))
  expect(detail.data?.etag).toBe('"tag"')
  jest
    .mocked(fetchSavedBuilding)
    .mockRejectedValueOnce(new SavedBuildingError('not-found', 404))
  await act(async () => {
    await detail.refresh()
  })
  await waitFor(() => expect(detail.error?.kind).toBe('not-found'))
  expect(detail.data).toBeUndefined()
  expect(
    scope!.queryClient
      .getQueryCache()
      .getAll()
      .filter((q) => q.queryKey[0] === 'energy-owner-detail')
      .map((q) => q.state.data)
  ).toEqual([null])
})

it('terminal unauthorized removes document/pages/ETag and requires core reauthentication', async () => {
  jest
    .mocked(fetchSavedBuilding)
    .mockRejectedValue(new SavedBuildingError('unauthenticated', 401))
  render(<Harness session={auth('A')} />)
  await waitFor(() => expect(detail.status).toBe('unauthenticated'))
  expect(detail.reauthenticationRequired).toBe(true)
  expect(detail.data).toBeUndefined()
  expect(list.items).toEqual([])
  expect(screen.getByTestId('detail')).toHaveTextContent('none')
})

it('shares one list request across simultaneous card/collection observers alongside full detail', async () => {
  const Twin = () => {
    const a = useSavedBuildingsList({ limit: 20 })
    const b = useSavedBuildingsList({ limit: 20 })
    const detail = useSavedBuilding(base.building_key)
    return (
      <output>
        {a.items.length}:{b.items.length}:{detail.data?.etag}
      </output>
    )
  }
  jest.mocked(fetchSavedBuildingsPage).mockResolvedValue(page)
  render(
    <AuthSessionContext.Provider value={auth('simultaneous')}>
      <SavedBuildingsProvider>
        <Twin />
      </SavedBuildingsProvider>
    </AuthSessionContext.Provider>
  )
  await screen.findByText(`${page.items.length}:${page.items.length}:"tag"`)
  expect(fetchSavedBuildingsPage).toHaveBeenCalledTimes(1)
  expect(fetchSavedBuilding).toHaveBeenCalledTimes(1)
})
