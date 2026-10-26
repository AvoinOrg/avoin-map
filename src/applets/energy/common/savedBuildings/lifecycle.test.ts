import { SavedBuildingsScope } from './lifecycle'
import { SavedBuildingError } from './errors'
import { getAuthAccessTokenForSession } from '#/common/auth/client'

jest.mock('#/common/auth/client', () => ({
  getAuthAccessTokenForSession: jest.fn(),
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
  expect(getToken).toHaveBeenCalledWith('owner', { refresh: true })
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
