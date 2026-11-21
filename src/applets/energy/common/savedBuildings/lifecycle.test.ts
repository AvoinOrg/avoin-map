/** @jest-environment node */
import { SavedBuildingsScope } from './lifecycle'
import { SavedBuildingError } from './errors'
import {
  getAuthAccessTokenForSession,
  verifyAuthProviderBinding,
} from '#/common/auth/client'
import { acceptedUtilities, utilityDocument } from './__fixtures__/utilities'

jest.mock('#/common/auth/client', () => ({
  getAuthAccessTokenForSession: jest.fn(),
  verifyAuthProviderBinding: jest.fn(async () => ({
    status: 200,
    issuer: 'https://issuer.test',
    subject: 'owner',
  })),
}))
const token = {
  ok: true as const,
  accessToken: 'opaque',
  accessTokenExpiresAt: null,
  scopes: [],
}
const deferred = <T>() => {
  let resolve!: (value: T) => void
  let reject!: (error: unknown) => void
  const promise = new Promise<T>((a, b) => {
    resolve = a
    reject = b
  })
  return { resolve, reject, promise }
}

it.each(['success', 'error'])(
  'fences late %s even when transport ignores cancellation',
  async (kind) => {
    let verified = true
    const scope = new SavedBuildingsScope({
      identity: 'A',
      isCurrent: () => verified,
      invalidateAuth: jest.fn(),
    })
    const pending = deferred<string>()
    const result = scope.read({
      id: 'detail',
      signal: new AbortController().signal,
      run: () => pending.promise,
    })
    const rejection = expect(result).rejects.toMatchObject({
      name: 'AbortError',
    })
    verified = false
    scope.clear()
    if (kind === 'success') pending.resolve('private A')
    else pending.reject(new SavedBuildingError('unavailable'))
    await rejection
    expect(scope.queryClient.getQueryCache().getAll()).toHaveLength(0)
  }
)
it('suppresses an old token acquisition before fetch can start', async () => {
  const acquisition = deferred<typeof token>()
  jest.mocked(getAuthAccessTokenForSession).mockReturnValue(acquisition.promise)
  let verified = true
  const scope = new SavedBuildingsScope({
    identity: 'A',
    isCurrent: () => verified,
    invalidateAuth: jest.fn(),
  })
  const fetch = jest.fn()
  const pending = scope.read({
    id: 'detail',
    signal: new AbortController().signal,
    run: async ({ getAccessToken }) => {
      await getAccessToken()
      fetch()
      return 'detail'
    },
  })
  const rejection = expect(pending).rejects.toMatchObject({
    name: 'AbortError',
  })
  verified = false
  scope.clear()
  acquisition.resolve(token)
  await rejection
  expect(fetch).not.toHaveBeenCalled()
})
it('only the newest same-key read can publish, including A to B to A navigation', async () => {
  const scope = new SavedBuildingsScope({
    identity: 'owner',
    isCurrent: () => true,
    invalidateAuth: jest.fn(),
  })
  const old = deferred<string>()
  const newer = deferred<string>()
  const a = scope.read({
    id: 'A',
    signal: new AbortController().signal,
    run: () => old.promise,
  })
  const rejectA = expect(a).rejects.toMatchObject({ name: 'AbortError' })
  await scope.read({
    id: 'B',
    signal: new AbortController().signal,
    run: async () => 'B',
  })
  const next = scope.read({
    id: 'A',
    signal: new AbortController().signal,
    run: () => newer.promise,
  })
  newer.resolve('new')
  expect(await next).toBe('new')
  old.resolve('old')
  await rejectA
})
it('coordinates token acquisition and one core forced refresh across concurrent reads', async () => {
  const getToken = jest.mocked(getAuthAccessTokenForSession)
  getToken.mockReset()
  const pending = deferred<typeof token>()
  getToken.mockReturnValue(pending.promise)
  const scope = new SavedBuildingsScope({
    identity: 'owner',
    isCurrent: () => true,
    invalidateAuth: jest.fn(),
  })
  const run = ({
    getAccessToken,
  }: {
    getAccessToken: (refresh?: boolean) => Promise<unknown>
  }) => getAccessToken(true)
  const a = scope.read({ id: 'A', signal: new AbortController().signal, run })
  const b = scope.read({ id: 'B', signal: new AbortController().signal, run })
  expect(getToken).toHaveBeenCalledTimes(1)
  expect(getToken).toHaveBeenCalledWith('owner', {
    refresh: true,
    assertCurrent: expect.any(Function),
  })
  pending.resolve(token)
  await Promise.all([a, b])
  scope.clear()
})
it('terminal 401 invalidates authentication, whereas 403 and 503 preserve owner scope', async () => {
  const invalidate = jest.fn()
  const scope = new SavedBuildingsScope({
    identity: 'owner',
    isCurrent: () => true,
    invalidateAuth: invalidate,
  })
  for (const kind of ['forbidden', 'unavailable', 'unauthenticated'] as const) {
    await expect(
      scope.read({
        id: kind,
        signal: new AbortController().signal,
        run: async () => {
          throw new SavedBuildingError(kind)
        },
      })
    ).rejects.toMatchObject({ kind })
    expect(invalidate).toHaveBeenCalledTimes(kind === 'unauthenticated' ? 1 : 0)
  }
})

it('a late cross-key 401 cannot refresh or clear a newer verified owner credential', async () => {
  const getToken = jest.mocked(getAuthAccessTokenForSession)
  getToken
    .mockClear()
    .mockResolvedValueOnce(token)
    .mockResolvedValueOnce({ ...token, accessToken: 'newer' })
  const invalidateAuth = jest.fn()
  const scope = new SavedBuildingsScope({
    identity: 'owner',
    isCurrent: () => true,
    invalidateAuth,
  })
  const origin = 'http://owner.api.test'
  const previousKey = 'previous'
  const document = utilityDocument()
  const key = document.building_key
  const etag = `"ub1:${document.saved_id}:${document.revision}"`
  const old = deferred<Response>()
  const fetched = deferred<void>()
  const original = globalThis.fetch
  globalThis.fetch = jest.fn(async (url, init) => {
    const authorization = new Headers(init?.headers).get('Authorization')
    if (String(url).includes('/' + previousKey + '?')) {
      expect(authorization).toBe('Bearer ' + token.accessToken)
      fetched.resolve()
      return old.promise
    }
    expect(authorization).toBe('Bearer newer')
    return Response.json(document, {
      headers: { 'Cache-Control': 'no-store', ETag: etag },
    })
  })
  try {
    const pending = scope.observe({ origin, key: previousKey })
    const rejection = expect(pending).rejects.toMatchObject({
      kind: 'unavailable',
    })
    await fetched.promise
    const latest = await scope.observe({ origin, key })
    old.resolve(
      new Response(null, {
        status: 401,
        headers: { 'Cache-Control': 'no-store' },
      })
    )
    await rejection
    expect(getToken).toHaveBeenCalledTimes(2)
    expect(invalidateAuth).not.toHaveBeenCalled()
    expect(
      scope.queryClient.getQueryData(scope.detailKey(origin, key))
    ).toEqual(latest)
  } finally {
    globalThis.fetch = original
    scope.clear()
  }
})

it('does not send or publish an owner read with an outgoing token for the wrong linked account', async () => {
  const getToken = jest.mocked(getAuthAccessTokenForSession)
  getToken.mockResolvedValue(token)
  const verify = jest.mocked(verifyAuthProviderBinding)
  verify.mockResolvedValueOnce({ status: 409 })
  const suspendAuth = jest.fn()
  const scope = new SavedBuildingsScope({
    identity: 'linked-owner',
    isCurrent: () => true,
    invalidateAuth: jest.fn(),
    suspendAuth,
  })
  const utilities = { electricity: { grid_import_kwh: 44.5 } }
  const document = utilityDocument(utilities)
  const { building_key: key, saved_id: id, revision } = document
  const origin = 'http://owner.api.test'
  const fetch = jest.fn(async () =>
    Response.json(document, {
      headers: { 'Cache-Control': 'no-store', ETag: `"ub1:${id}:${revision}"` },
    })
  )
  const original = globalThis.fetch
  globalThis.fetch = fetch
  try {
    await expect(scope.observe({ origin, key })).rejects.toMatchObject({
      name: 'AbortError',
    })
    expect(verify).toHaveBeenLastCalledWith({
      identity: scope.identity,
      accessToken: token.accessToken,
    })
    expect(fetch).not.toHaveBeenCalled()
    expect(suspendAuth).toHaveBeenCalledTimes(1)
    expect(
      scope.queryClient.getQueryData(scope.detailKey(origin, key))
    ).toBeUndefined()
    await expect(scope.restoreAfterAcquisitionFailure()).resolves.toBe(true)
    await expect(scope.observe({ origin, key })).resolves.toMatchObject({
      result: acceptedUtilities(utilities),
    })
    expect(fetch).toHaveBeenCalledTimes(1)
  } finally {
    globalThis.fetch = original
    scope.clear()
  }
})

it('reacquires a canceled shared token request for a still-current waiter', async () => {
  const getToken = jest.mocked(getAuthAccessTokenForSession)
  const initial = deferred<typeof token>()
  getToken
    .mockReset()
    .mockReturnValueOnce(initial.promise)
    .mockResolvedValue(token)
  const scope = new SavedBuildingsScope({
    identity: 'linked-owner',
    isCurrent: () => true,
    invalidateAuth: jest.fn(),
  })
  const canceled = new AbortController()
  const run = ({
    getAccessToken,
  }: {
    getAccessToken: (refresh?: boolean) => Promise<unknown>
  }) => getAccessToken(true)
  const first = scope.read({ id: 'first', run, signal: canceled.signal })
  const check = expect(first).rejects.toMatchObject({ name: 'AbortError' })
  const surviving = scope.read({
    id: 'second',
    run,
    signal: new AbortController().signal,
  })
  canceled.abort()
  initial.resolve(token)
  await check
  await expect(surviving).resolves.toEqual(token)
  expect(getToken).toHaveBeenCalledTimes(2)
  scope.clear()
})

it('reports a still-current timed-out owner read as unavailable and withholds late publication', async () => {
  jest.useFakeTimers()
  const pending = deferred<typeof token>()
  jest.mocked(getAuthAccessTokenForSession).mockReturnValueOnce(pending.promise)
  const scope = new SavedBuildingsScope({
    identity: 'linked-owner',
    isCurrent: () => true,
    invalidateAuth: jest.fn(),
  })
  const origin = 'http://owner.api.test'
  const key = 'pending'
  const result = scope.observe({ origin, key })
  const check = expect(result).rejects.toMatchObject({ kind: 'unavailable' })
  try {
    await jest.advanceTimersByTimeAsync(15_000)
    await check
    pending.resolve(token)
    await jest.advanceTimersByTimeAsync(0)
    expect(scope.detail(origin, key)?.error?.kind).toBe('unavailable')
    expect(
      scope.queryClient.getQueryData(scope.detailKey(origin, key))
    ).toBeUndefined()
  } finally {
    pending.resolve(token)
    scope.clear()
    jest.useRealTimers()
  }
})
