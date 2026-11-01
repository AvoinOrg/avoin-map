// Existing cases default to the frozen older-service representation; capability
// recovery cases below exercise discovery failures and verified v3 adoption.
jest.mock('applets/energy/common/savedBuildings/hvacCatalog', () => ({
  ...jest.requireActual('applets/energy/common/savedBuildings/hvacCatalog'),
  fetchHvacCatalog: jest.fn(async () => null),
}))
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
import v3 from './__fixtures__/personal-v3.json'
import {
  fetchHvacCatalog,
  HvacCatalogContractError,
  HvacCatalogSchema,
} from './hvacCatalog'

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
  jest.mocked(fetchHvacCatalog).mockReset().mockResolvedValue(null)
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

it('rejects an expired background snapshot before its overdue timer executes', async () => {
  jest.useFakeTimers()
  const a = auth('background-owner')
  const view = render(<Harness session={a} />)
  try {
    await act(async () => {
      await jest.advanceTimersByTimeAsync(1)
    })
    expect(detail.data?.etag).toBe('"tag"')
    const outgoing = scope!
    // Suspended tabs can return with a newer wall clock before queued timers.
    jest.setSystemTime(a.data!.session.expiresAt!.getTime() + 1)
    view.rerender(<Harness session={{ ...a }} />)
    expect(detail.data).toBeUndefined()
    expect(detail.reauthenticationRequired).toBe(true)
    expect(list.items).toEqual([])
    expect(
      outgoing.queryClient.getQueryCache().findAll({
        predicate: (query) => query.queryKey[1] === outgoing.identity,
      })
    ).toHaveLength(0)
  } finally {
    view.unmount()
    jest.useRealTimers()
  }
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

it('removes an already displayed detail, ETag, pages and cursor on terminal401 refresh', async () => {
  jest
    .mocked(fetchSavedBuildingsPage)
    .mockResolvedValue({ ...page, next_cursor: 'private-cursor' })
  render(<Harness session={auth('terminal-after-success')} />)
  await screen.findByText(base.display_name!)
  await waitFor(() => expect(list.hasNextPage).toBe(true))
  const outgoing = scope!
  expect(detail.data?.etag).toBe('"tag"')
  jest
    .mocked(fetchSavedBuilding)
    .mockRejectedValueOnce(new SavedBuildingError('unauthenticated', 401))
  await act(async () => {
    await detail.refresh()
  })
  expect(detail.reauthenticationRequired).toBe(true)
  expect(detail.data).toBeUndefined()
  expect(list.items).toEqual([])
  expect(list.next_cursor).toBeNull()
  expect(
    outgoing.queryClient
      .getQueryCache()
      .findAll({
        predicate: (query) => query.queryKey[1] === outgoing.identity,
      })
  ).toHaveLength(0)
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

// Isolated provider/query integration with synthetic auth and an actual clock.
// This supplements real-provider browser credential expiry; it is not that test.
it('expires a mounted private scope through real clock passage and fences a pending completion on focus', async () => {
  const a = auth('bounded-lifetime')
  a.data!.session.expiresAt = new Date(Date.now() + 1200)
  const view = render(<Harness session={a} />)
  await screen.findByText(base.display_name!)
  const outgoing = scope!
  let complete!: (value: { document: typeof base; etag: string }) => void
  jest.mocked(fetchSavedBuilding).mockReturnValueOnce(
    new Promise((resolve) => {
      complete = resolve
    })
  )
  let pending!: Promise<unknown>
  act(() => {
    pending = detail.refresh()
  })
  await waitFor(() => expect(complete).toBeDefined())
  await waitFor(() => expect(detail.reauthenticationRequired).toBe(true), {
    timeout: 4000,
  })
  expect(detail.data).toBeUndefined()
  expect(list.items).toEqual([])
  act(() => window.dispatchEvent(new Event('focus')))
  await act(async () => {
    complete({ document: base, etag: '"outgoing"' })
    await pending
  })
  expect(
    outgoing.queryClient
      .getQueryCache()
      .getAll()
      .filter((query) => query.queryKey[1] === outgoing.identity)
  ).toHaveLength(0)
  expect(screen.getByTestId('detail')).toHaveTextContent('none')
  // Same owner after real reauthentication has a different private incarnation.
  const next = auth('bounded-lifetime')
  next.data!.session.id = 'new-session'
  view.rerender(<Harness session={next} />)
  await screen.findByText(base.display_name!)
  expect(scope).not.toBe(outgoing)
})

it.each(['first', 'next', 'detail'] as const)(
  'fences uncancellable late %s successes and terminal errors while B remains mounted',
  async (operation) => {
    for (const failure of [false, true]) {
      jest
        .mocked(fetchSavedBuildingsPage)
        .mockResolvedValue({ ...page, next_cursor: 'opaque-next' })
      const view = render(<Harness session={auth(`A-${operation}`)} />)
      await screen.findByText(base.display_name!)
      let resolve!: (value: unknown) => void
      let reject!: (error: unknown) => void
      const held = new Promise((yes, no) => {
        resolve = yes
        reject = no
      })
      const calls =
        operation === 'detail'
          ? jest.mocked(fetchSavedBuilding)
          : jest.mocked(fetchSavedBuildingsPage)
      const beforeCalls = calls.mock.calls.length
      if (operation === 'detail')
        jest
          .mocked(fetchSavedBuilding)
          .mockReturnValueOnce(held as ReturnType<typeof fetchSavedBuilding>)
      else
        jest
          .mocked(fetchSavedBuildingsPage)
          .mockReturnValueOnce(
            held as ReturnType<typeof fetchSavedBuildingsPage>
          )
      let pending!: Promise<unknown>
      act(() => {
        pending =
          operation === 'detail'
            ? detail.refresh()
            : operation === 'next'
              ? list.fetchNextPage()
              : list.refresh()
      })
      await waitFor(() => expect(calls.mock.calls.length).toBe(beforeCalls + 1))
      const oldScope = scope!
      jest.mocked(fetchSavedBuildingsPage).mockResolvedValue(empty)
      jest.mocked(fetchSavedBuilding).mockResolvedValue({
        document: { ...base, display_name: 'B private view' },
        etag: '"B"',
      })
      view.rerender(<Harness session={auth(`B-${operation}`)} />)
      await screen.findByText('B private view')
      const bScope = scope
      await act(async () => {
        if (failure) reject(new SavedBuildingError('unauthenticated', 401))
        else
          resolve(
            operation === 'detail' ? { document: base, etag: '"A"' } : page
          )
        await pending
      })
      expect(scope).toBe(bScope)
      expect(detail.reauthenticationRequired).toBe(false)
      expect(detail.data?.etag).toBe('"B"')
      expect(list.items).toEqual([])
      expect(
        oldScope.queryClient
          .getQueryCache()
          .getAll()
          .filter((query) => query.queryKey[1] === oldScope.identity)
      ).toHaveLength(0)
      view.unmount()
      jest
        .mocked(fetchSavedBuilding)
        .mockResolvedValue({ document: base, etag: '"tag"' })
    }
  }
)

it('shares verified v3 representation between owner detail/list and versioned query identities', async () => {
  mockV3Responses()
  render(<Harness session={auth('v3-owner')} />)
  await waitFor(() => expect(detail.data?.etag).toBe('"v3"'))
  expectOwnerVersions(3)
  expect(
    scope!.queryClient
      .getQueryCache()
      .getAll()
      .filter((query) => query.queryKey[0] === 'energy-owner-detail')
      .some((query) => query.queryKey.at(-1) === 3)
  ).toBe(true)
})

const mockV3Responses = () => {
  jest
    .mocked(fetchHvacCatalog)
    .mockResolvedValue(HvacCatalogSchema.parse(v3.catalog))
  jest.mocked(fetchSavedBuilding).mockResolvedValue({
    document: parseSavedBuilding({
      value: v3.owner_read,
      buildingKey: v3.owner_read.building_key,
    }),
    etag: '"v3"',
  })
  jest
    .mocked(fetchSavedBuildingsPage)
    .mockResolvedValue(parseSavedBuildingPage(v3.owner_page))
}
const expectOwnerVersions = (version: 2 | 3) => {
  expect(fetchSavedBuilding).toHaveBeenCalled()
  expect(fetchSavedBuildingsPage).toHaveBeenCalled()
  for (const [input] of [
    ...jest.mocked(fetchSavedBuilding).mock.calls,
    ...jest.mocked(fetchSavedBuildingsPage).mock.calls,
  ])
    expect(input.personalSchemaVersion).toBe(version)
}
const clearOwnerCalls = () => {
  jest.mocked(fetchSavedBuilding).mockClear()
  jest.mocked(fetchSavedBuildingsPage).mockClear()
}
const expectNoOwnerReads = () => {
  expect(fetchSavedBuilding).not.toHaveBeenCalled()
  expect(fetchSavedBuildingsPage).not.toHaveBeenCalled()
}

describe.each(['list', 'detail'] as const)('%s capability refresh', (reader) => {
  const refresh = () => (reader === 'list' ? list : detail).refresh()

  it.each([2, 3] as const)(
    'handles initially unavailable discovery and recovers using schema %i without reading an unresolved version',
    async (version) => {
      jest
        .mocked(fetchHvacCatalog)
        .mockRejectedValue(new Error('discovery unavailable'))
      render(<Harness session={auth('initial-discovery')} />)
      await waitFor(() => expect(detail.error?.kind).toBe('unavailable'))
      expect(list.error).toMatchObject({ kind: 'unavailable' })
      expectNoOwnerReads()

      // These handlers are also called without a catch from Retry buttons.
      await act(async () => {
        await expect(refresh()).resolves.toBeUndefined()
      })
      expect(detail.error?.kind).toBe('unavailable')
      expect(list.error).toMatchObject({ kind: 'unavailable' })
      expectNoOwnerReads()

      if (version === 3) mockV3Responses()
      else jest.mocked(fetchHvacCatalog).mockResolvedValue(null)
      await act(async () => {
        await refresh()
      })
      await waitFor(() =>
        expect(detail.data?.etag).toBe(version === 3 ? '"v3"' : '"tag"')
      )
      expect(detail.error).toBeNull()
      expect(list.error).toBeNull()
      expectOwnerVersions(version)
    }
  )

  it.each(['transient', 'incompatible'] as const)(
    'retains known v2 owner data and surfaces %s discovery failure, then recovers',
    async (failure) => {
      jest.mocked(fetchSavedBuildingsPage).mockResolvedValue(page)
      render(<Harness session={auth('known-legacy')} />)
      await waitFor(() => expect(detail.data?.etag).toBe('"tag"'))
      await waitFor(() => expect(list.items).toEqual(page.items))
      clearOwnerCalls()
      jest.mocked(fetchHvacCatalog).mockRejectedValue(
        failure === 'transient'
          ? new Error('discovery unavailable')
          : new HvacCatalogContractError('incompatible capability')
      )
      await act(async () => {
        await expect(refresh()).resolves.toBeUndefined()
      })
      expect(detail.error?.kind).toBe('unavailable')
      expect(list.error).toMatchObject({ kind: 'unavailable' })
      expect(detail.data?.etag).toBe('"tag"')
      expect(list.items).toEqual(page.items)
      expectNoOwnerReads()

      jest.mocked(fetchHvacCatalog).mockResolvedValue(null)
      await act(async () => {
        await refresh()
      })
      await waitFor(() =>
        expect((reader === 'list' ? list : detail).error).toBeNull()
      )
      const calls =
        reader === 'list'
          ? jest.mocked(fetchSavedBuildingsPage).mock.calls
          : jest.mocked(fetchSavedBuilding).mock.calls
      expect(calls).toHaveLength(1)
      expect(calls[0][0].personalSchemaVersion).toBe(2)
    }
  )

  it('promotes known v2 to v3 without refetching the old representation', async () => {
    render(<Harness session={auth('promoted-owner')} />)
    await waitFor(() => expect(detail.data?.etag).toBe('"tag"'))
    await waitFor(() => expect(list.hasLoaded).toBe(true))
    clearOwnerCalls()
    mockV3Responses()
    await act(async () => {
      await refresh()
    })
    await waitFor(() => expect(detail.data?.etag).toBe('"v3"'))
    await waitFor(() =>
      expect(list.items).toEqual(parseSavedBuildingPage(v3.owner_page).items)
    )
    expectOwnerVersions(3)
  })

  it('keeps v3 reads during a transient catalog outage, blocks an incompatible response, and recovers without downgrade', async () => {
    mockV3Responses()
    render(<Harness session={auth('known-v3')} />)
    await waitFor(() => expect(detail.data?.etag).toBe('"v3"'))
    await waitFor(() => expect(list.hasLoaded).toBe(true))
    clearOwnerCalls()
    jest
      .mocked(fetchHvacCatalog)
      .mockRejectedValue(new Error('discovery unavailable'))
    await act(async () => {
      await refresh()
    })
    expect((reader === 'list' ? list : detail).error).toBeNull()
    const calls =
      reader === 'list'
        ? jest.mocked(fetchSavedBuildingsPage).mock.calls
        : jest.mocked(fetchSavedBuilding).mock.calls
    expect(calls).toHaveLength(1)
    expect(calls[0][0].personalSchemaVersion).toBe(3)

    clearOwnerCalls()
    // A legacy endpoint response after observing v3 is incompatible, never a downgrade.
    jest.mocked(fetchHvacCatalog).mockResolvedValue(null)
    await act(async () => {
      await expect(refresh()).resolves.toBeUndefined()
    })
    expect(detail.error?.kind).toBe('unavailable')
    expect(list.error).toMatchObject({ kind: 'unavailable' })
    expect(detail.data?.etag).toBe('"v3"')
    expect(list.items).toEqual(parseSavedBuildingPage(v3.owner_page).items)
    expectNoOwnerReads()

    mockV3Responses()
    await act(async () => {
      await refresh()
    })
    await waitFor(() => expect(detail.error).toBeNull())
    expect(list.error).toBeNull()
    expectOwnerVersions(3)
  })
})
