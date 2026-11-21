// Owner/session regressions retain their frozen DTO fixtures. Private requests use v5.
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
import {
  getAuthAccessTokenForSession,
  verifyAuthProviderBinding,
} from '#/common/auth/client'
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
import v5 from './__fixtures__/personal-v5.json'
import { fetchHvacCatalog } from './hvacCatalog'
import { installOwnerTestRuntime } from './__fixtures__/ownerRuntime'
import { sectionStatus } from 'applets/energy/common/buildingCreation/controller'
import {
  CreationProvider,
  useCreationDraft,
} from 'applets/energy/common/buildingCreation/CreationProvider'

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
  ...jest.requireActual('./client'),
  fetchSavedBuilding: jest.fn(),
  fetchSavedBuildingsPage: jest.fn(),
}))
jest.mock('#/common/auth/client', () => ({
  getAuthAccessTokenForSession: jest.fn(),
  verifyAuthProviderBinding: jest.fn(),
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
  ).toEqual([detail.observation])
  expect(detail.observation).toMatchObject({
    generation: expect.any(Number),
    result: 'absent',
  })
})

it.each([
  'provider result',
  'session data',
  'Save acquisition',
  'verifier network failure',
  'verifier 503',
  'verifier 401',
] as const)(
  'protects the editor draft and private detail after a fault in %s',
  async (fault) => {
    const restore = installOwnerTestRuntime()
    const originalFetch = globalThis.fetch
    const token = {
      ok: true as const,
      accessToken: 'test-token',
      accessTokenExpiresAt: null,
      scopes: [],
    }
    jest.mocked(getAuthAccessTokenForSession).mockResolvedValue(token)
    jest.mocked(verifyAuthProviderBinding).mockResolvedValue({
      status: 200,
      issuer: 'https://oidc.example.test',
      subject: 'same-owner',
    })
    jest
      .mocked(fetchSavedBuilding)
      .mockImplementation(async ({ getAccessToken }) => {
        await getAccessToken()
        return {
          document: base,
          etag: `"ub1:${base.saved_id}:${base.revision}"`,
        }
      })
    const key = base.building_key
    const DraftReader = () => {
      const { controller, draft } = useCreationDraft(key)
      const { retryOwnerSession, retryingOwnerSession } = useSavedBuildings()
      useLayoutEffect(() => {
        if (!controller) return
        const unregister = controller.registerSection({
          id: 'property',
          paths: ['display_name'],
          available: true,
          validate: () => [],
          render: () => null,
        })
        if (!controller.get(key)) controller.confirm(base.base!)
        return unregister
      }, [controller])
      return retryOwnerSession ? (
        <button
          disabled={retryingOwnerSession}
          onClick={() => void retryOwnerSession()}
        >
          Retry owner session
        </button>
      ) : (
        draft && (
          <>
            <div data-testid="draft-name">{draft.values.display_name}</div>
            <button
              onClick={() =>
                controller?.editSection({
                  key,
                  section: 'property',
                  intent: { set: { display_name: 'private unsaved name' } },
                })
              }
            >
              Edit draft
            </button>
            <button
              disabled={
                !sectionStatus(draft, controller?.registration('property'))
                  .canSave
              }
              onClick={() =>
                void controller?.saveSection({ key, section: 'property' })
              }
            >
              Save draft
            </button>
          </>
        )
      )
    }
    const renderTree = (session: AuthSessionResult) => (
      <AuthSessionContext.Provider value={session}>
        <SavedBuildingsProvider>
          <CreationProvider>
            <Reader buildingKey={key} limit={20} />
            <DraftReader />
          </CreationProvider>
        </SavedBuildingsProvider>
      </AuthSessionContext.Provider>
    )
    const session = { ...auth('same-owner'), refetch: jest.fn(async () => {}) }
    const view = render(renderTree(session))
    try {
      await waitFor(() => expect(detail.data?.document).toEqual(base))
      const retainedScope = scope
      act(() => screen.getByRole('button', { name: 'Edit draft' }).click())
      expect(screen.getByTestId('draft-name')).toHaveTextContent(
        'private unsaved name'
      )
      const verifier = jest.mocked(verifyAuthProviderBinding)
      const save = fault !== 'provider result' && fault !== 'session data'
      const upstream = jest.fn()
      if (save) {
        global.fetch = upstream
        await waitFor(() =>
          expect(
            screen.getByRole('button', { name: 'Save draft' })
          ).toBeEnabled()
        )
        const acquire = jest.mocked(getAuthAccessTokenForSession)
        if (fault === 'Save acquisition') {
          acquire.mockResolvedValueOnce({
            ok: false,
            accessToken: null,
            accessTokenExpiresAt: null,
            scopes: [],
            error: 'RefreshAccessTokenError',
          })
        } else {
          acquire.mockResolvedValue({ ...token, accessToken: 'new-bearer' })
          if (fault === 'verifier network failure')
            verifier.mockRejectedValueOnce(new TypeError('network failure'))
          else
            verifier.mockResolvedValueOnce({
              status: fault === 'verifier 401' ? 401 : 503,
            })
        }
        await act(async () =>
          screen.getByRole('button', { name: 'Save draft' }).click()
        )
        if (fault !== 'Save acquisition')
          expect(verifier).toHaveBeenLastCalledWith({
            identity: retainedScope!.identity,
            accessToken: 'new-bearer',
          })
        expect(session.refetch).toHaveBeenCalledTimes(
          fault === 'verifier 401' ? 0 : 1
        )
        expect(upstream).not.toHaveBeenCalled()
      } else {
        view.rerender(
          renderTree(
            fault === 'provider result'
              ? {
                  ...session,
                  status: 'unauthenticated',
                  data: null,
                  error: Error('temporary'),
                }
              : {
                  ...session,
                  data: { ...session.data!, error: 'RefreshAccessTokenError' },
                }
          )
        )
      }
      const expectPrivateStateHidden = () => {
        expect(screen.queryByTestId('draft-name')).toBeNull()
        expect(screen.queryByRole('button', { name: 'Save draft' })).toBeNull()
        expect(detail.data).toBeUndefined()
        expect(scope).toBeNull()
      }
      expectPrivateStateHidden()
      if (fault === 'verifier 401') {
        expect(
          retainedScope!.queryClient.getQueryCache().findAll({
            predicate: (query) => query.queryKey[1] === retainedScope!.identity,
          })
        ).toHaveLength(0)
        view.rerender(renderTree({ ...session, data: { ...session.data! } }))
        expect(scope).toBeNull()
        expect(screen.queryByTestId('draft-name')).toBeNull()
        expect(detail.data).toBeUndefined()
        return
      }
      const previousVerifications = verifier.mock.calls.length
      const retryAfterVerificationFailure =
        fault === 'verifier 503' || fault === 'verifier network failure'
      if (retryAfterVerificationFailure) {
        const retry = screen.getByRole('button', {
          name: 'Retry owner session',
        })
        verifier.mockResolvedValueOnce({ status: 503 })
        await act(async () => retry.click())
        expect(verifier).toHaveBeenCalledTimes(previousVerifications + 1)
        expectPrivateStateHidden()
        expect(retry).toBeEnabled()
        expect(upstream).not.toHaveBeenCalled()
        await act(async () => retry.click())
      } else {
        view.rerender(renderTree({ ...session, data: { ...session.data! } }))
      }
      await waitFor(() => expect(detail.data?.document).toEqual(base))
      expect(verifier.mock.calls.length).toBeGreaterThan(previousVerifications)
      expect(scope).toBe(retainedScope)
      expect(screen.getByTestId('draft-name')).toHaveTextContent(
        'private unsaved name'
      )
      if (save)
        expect(screen.getByRole('button', { name: 'Save draft' })).toBeEnabled()
      if (save) expect(upstream).not.toHaveBeenCalled()
      if (retryAfterVerificationFailure) {
        expect(verifier).toHaveBeenCalledTimes(previousVerifications + 2)
        view.rerender(
          renderTree({ ...session, status: 'unauthenticated', data: null })
        )
        expectPrivateStateHidden()
        expect(
          screen.queryByRole('button', { name: 'Retry owner session' })
        ).toBeNull()
        expect(
          retainedScope!.queryClient.getQueryCache().findAll({
            predicate: (query) => query.queryKey[1] === retainedScope!.identity,
          })
        ).toHaveLength(0)
        expect(upstream).not.toHaveBeenCalled()
      }
    } finally {
      view.unmount()
      globalThis.fetch = originalFetch
      restore()
    }
  }
)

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
    outgoing.queryClient.getQueryCache().findAll({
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

it('uses v5 consistently for owner detail, collection and cache identity', async () => {
  mockV5Responses()
  render(<Harness session={auth('v5-owner')} />)
  await waitFor(() => expect(detail.data?.etag).toBe('"v5"'))
  expectOwnerVersions()
  expect(
    scope!.queryClient
      .getQueryCache()
      .getAll()
      .filter((query) => query.queryKey[0] === 'energy-owner-detail')
      .every((query) => query.queryKey.at(-1) === 5)
  ).toBe(true)
})
const mockV5Responses = () => {
  jest.mocked(fetchSavedBuilding).mockResolvedValue({
    document: parseSavedBuilding({
      value: v5.owner_read,
      buildingKey: v5.owner_read.building_key,
    }),
    etag: '"v5"',
  })
  jest
    .mocked(fetchSavedBuildingsPage)
    .mockResolvedValue(parseSavedBuildingPage(v5.summary_page))
}
const expectOwnerVersions = () => {
  expect(fetchSavedBuilding).toHaveBeenCalled()
  expect(fetchSavedBuildingsPage).toHaveBeenCalled()
  for (const [input] of [
    ...jest.mocked(fetchSavedBuilding).mock.calls,
    ...jest.mocked(fetchSavedBuildingsPage).mock.calls,
  ])
    expect(input.personalSchemaVersion).toBe(5)
}
it.each(['list', 'detail'] as const)(
  '%s refresh remains usable during HVAC catalog failure',
  async (reader) => {
    jest
      .mocked(fetchHvacCatalog)
      .mockRejectedValue(new Error('Catalog unavailable'))
    mockV5Responses()
    render(<Harness session={auth('catalog-independent')} />)
    await waitFor(() => expect(detail.data?.etag).toBe('"v5"'))
    await waitFor(() => expect(list.hasLoaded).toBe(true))
    await act(async () => {
      await (reader === 'list' ? list : detail).refresh()
    })
    expect(detail.error).toBeNull()
    expect(list.error).toBeNull()
    expectOwnerVersions()
    expect(fetchHvacCatalog).not.toHaveBeenCalled()
  }
)
