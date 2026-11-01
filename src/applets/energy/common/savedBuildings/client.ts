import type { AuthAccessTokenResult } from '#/common/auth/types'
import {
  isBuildingKey,
  parseSavedBuilding,
  parseSavedBuildingPage,
  requireSavedBuildingETag,
} from './contract'
import { resolveBuildingApiOrigin } from './config'
import {
  checkSavedReadSignal,
  SavedBuildingError,
  personalServiceFailure,
} from './errors'

const PREFIX = '/energy-data/user/buildings'
type ReadOptions = {
  personalSchemaVersion?: 1 | 2 | 3
  origin: string
  signal: AbortSignal
  // The identity lifecycle supplies core's session-bound acquisition, never a stored token.
  getAccessToken: (refresh?: boolean) => Promise<AuthAccessTokenResult>
  assertCurrent: () => void
  fetch?: typeof globalThis.fetch
}

const read = async ({
  path,
  bridgeKey,
  ...options
}: ReadOptions & { path: string; bridgeKey?: string }) => {
  const origin = resolveBuildingApiOrigin(options.origin)
  const check = () => {
    checkSavedReadSignal(options.signal)
    options.assertCurrent()
  }
  check()
  for (let attempt = 0; attempt < 2; attempt++) {
    let token: AuthAccessTokenResult
    try {
      token = await options.getAccessToken(attempt === 1)
    } catch {
      check()
      throw new SavedBuildingError('unauthenticated', 401)
    }
    check()
    if (!token.ok) throw new SavedBuildingError('unauthenticated', 401)
    let response: Response
    try {
      response = await (options.fetch ?? globalThis.fetch)(
        bridgeKey
          ? '/api/energy/saved-building?' +
              new URLSearchParams({
                building_key: bridgeKey,
                ...(options.personalSchemaVersion
                  ? {
                      personal_schema_version: String(
                        options.personalSchemaVersion
                      ),
                    }
                  : {}),
              })
          : origin +
              PREFIX +
              path +
              (options.personalSchemaVersion
                ? (path.includes('?') ? '&' : '?') +
                  'personal_schema_version=' +
                  options.personalSchemaVersion
                : ''),
        {
          method: 'GET',
          headers: {
            Authorization: `Bearer ${token.accessToken}`,
            Accept: 'application/json',
          },
          credentials: 'omit',
          cache: 'no-store',
          redirect: 'error',
          referrerPolicy: 'no-referrer',
          signal: options.signal,
        }
      )
    } catch {
      check()
      throw new SavedBuildingError('network')
    }
    check()
    // Core's getAccessToken performs provider refresh. One guarded retry only.
    if (response.status === 401 && attempt === 0) continue
    if (response.status !== 200) {
      const kind = (
        {
          401: 'unauthenticated',
          403: 'forbidden',
          404: 'not-found',
          422: 'invalid-request',
          503: 'unavailable',
        } as const
      )[response.status as 401]
      const specific = await personalServiceFailure(response)
      check()
      throw new SavedBuildingError(
        specific ?? kind ?? 'unavailable',
        response.status
      )
    }
    let value: unknown
    try {
      value = await response.json()
    } catch {
      check()
      throw new SavedBuildingError('contract')
    }
    check()
    return { value, etag: response.headers.get('ETag') }
  }
  throw new SavedBuildingError('unauthenticated', 401)
}

export const fetchSavedBuilding = async ({
  buildingKey,
  ...options
}: ReadOptions & { buildingKey: string }) => {
  if (!isBuildingKey(buildingKey))
    throw new SavedBuildingError('invalid-request', 422)
  const result = await read({
    ...options,
    path: '/' + encodeURIComponent(buildingKey),
    ...(buildingKey === '.' || buildingKey === '..'
      ? { bridgeKey: buildingKey }
      : {}),
  })
  const document = parseSavedBuilding({ value: result.value, buildingKey })
  if (document.schema_version !== (options.personalSchemaVersion ?? 1))
    throw new SavedBuildingError('contract')
  options.assertCurrent()
  checkSavedReadSignal(options.signal)
  const etag = requireSavedBuildingETag(result.etag)
  if (
    document.schema_version !== 1 &&
    etag !== `"ub1:${document.saved_id}:${document.revision}"`
  )
    throw new SavedBuildingError('contract')
  return { document, etag }
}

export const fetchSavedBuildingsPage = async ({
  limit = 20,
  cursor,
  ...options
}: ReadOptions & { limit?: number; cursor?: string | null }) => {
  if (
    !Number.isInteger(limit) ||
    limit < 1 ||
    limit > 100 ||
    (cursor != null && typeof cursor !== 'string')
  )
    throw new SavedBuildingError('invalid-request', 422)
  const search = new URLSearchParams({ limit: String(limit) })
  if (cursor != null) search.set('cursor', cursor)
  const result = await read({ ...options, path: '?' + search.toString() })
  const page = parseSavedBuildingPage(result.value)
  if (page.schema_version !== (options.personalSchemaVersion ?? 1))
    throw new SavedBuildingError('contract')
  options.assertCurrent()
  checkSavedReadSignal(options.signal)
  return page
}
