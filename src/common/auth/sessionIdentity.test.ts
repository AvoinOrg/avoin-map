import { authClient, getAuthAccessTokenForSession } from './client'
import { getCoreSessionIdentity } from './sessionIdentity'

const a = {
  session: { id: 'A', userId: 'user-A', expiresAt: new Date('2030-01-01') },
  user: { id: 'user-A', name: null, email: null, image: null },
}
const identity = getCoreSessionIdentity(a)!
const originalMockAuthEnabled = process.env.PUBLIC_MOCK_AUTH_ENABLED
const token = {
  data: {
    accessToken: 'opaque-provider-token',
    accessTokenExpiresAt: '2029-01-01',
    scopes: [],
  },
  error: null,
}
beforeEach(() => {
  // These tests exercise real core provider acquisition independently of the
  // shared app container's runtime-only synthetic-owner configuration.
  process.env.PUBLIC_MOCK_AUTH_ENABLED = '0'
  jest
    .spyOn(authClient, 'getSession')
    .mockResolvedValue({ data: a, error: null } as never)
  jest.spyOn(authClient, 'getAccessToken').mockResolvedValue(token as never)
  Object.assign(authClient, {
    refreshToken: jest.fn(async () => ({ data: {}, error: null })),
  })
})
afterEach(() => {
  jest.restoreAllMocks()
  if (originalMockAuthEnabled === undefined)
    delete process.env.PUBLIC_MOCK_AUTH_ENABLED
  else process.env.PUBLIC_MOCK_AUTH_ENABLED = originalMockAuthEnabled
})
it('binds an opaque provider token to fresh core snapshots, without using rolling expiry or token bytes as identity', async () => {
  expect(await getAuthAccessTokenForSession(identity)).toMatchObject({
    ok: true,
    accessToken: 'opaque-provider-token',
  })
  expect(authClient.getSession).toHaveBeenCalledTimes(2)
  expect(authClient.getSession).toHaveBeenCalledWith({
    query: { disableCookieCache: true },
  })
  expect(
    getCoreSessionIdentity({
      ...a,
      accessToken: 'rotation',
      session: { ...a.session, expiresAt: new Date('2031-01-01') },
    })
  ).toBe(identity)
})
it('rejects account replacement while provider acquisition is unresolved', async () => {
  let resolve!: (value: typeof token) => void
  jest.mocked(authClient.getAccessToken).mockReturnValue(
    new Promise((r) => {
      resolve = r
    }) as never
  )
  const pending = getAuthAccessTokenForSession(identity)
  await Promise.resolve()
  await Promise.resolve()
  jest.mocked(authClient.getSession).mockResolvedValue({
    data: { ...a, session: { ...a.session, id: 'B' } },
    error: null,
  } as never)
  resolve(token)
  expect(await pending).toMatchObject({ ok: false, error: 'NoSession' })
})
it('uses core forced provider refresh only when requested and rejects refresh failure', async () => {
  expect(
    await getAuthAccessTokenForSession(identity, { refresh: true })
  ).toMatchObject({ ok: true })
  expect(authClient.refreshToken).toHaveBeenCalledWith({
    providerId: 'zitadel',
  })
  jest.mocked(authClient.refreshToken).mockResolvedValue({
    data: null,
    error: { message: 'private provider exception' },
  } as never)
  expect(
    await getAuthAccessTokenForSession(identity, { refresh: true })
  ).toMatchObject({ ok: false, error: 'RefreshAccessTokenError' })
})

it('distinguishes a core read fault from confirmed session loss', async () => {
  jest
    .mocked(authClient.getSession)
    .mockResolvedValueOnce({
      data: null,
      error: { message: 'transient transport fault' },
    } as never)
    .mockResolvedValueOnce({ data: null, error: null } as never)
  expect(await getAuthAccessTokenForSession(identity)).toMatchObject({
    ok: false,
    error: 'RefreshAccessTokenError',
  })
  expect(await getAuthAccessTokenForSession(identity)).toMatchObject({
    ok: false,
    error: 'NoSession',
  })
  expect(authClient.getAccessToken).not.toHaveBeenCalled()
})

it('checks the read guard again before starting provider refresh', async () => {
  let current = true
  jest.mocked(authClient.getSession).mockImplementationOnce(async () => {
    current = false
    return { data: a, error: null } as never
  })
  await expect(
    getAuthAccessTokenForSession(identity, {
      refresh: true,
      assertCurrent: () => {
        if (!current) throw new DOMException('Superseded', 'AbortError')
      },
    })
  ).rejects.toMatchObject({ name: 'AbortError' })
  expect(authClient.refreshToken).not.toHaveBeenCalled()
})
