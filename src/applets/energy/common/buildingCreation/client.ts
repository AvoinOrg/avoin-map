import type { ControlKey } from './systems/controls'
import { isBuildingKey, parseSavedBuilding } from '../savedBuildings/contract'
import {
  CanonicalBuildingV1Schema,
  type SavedBuilding,
} from '../savedBuildings/schema'
import { resolveBuildingApiOrigin } from '../savedBuildings/config'
import { type WritablePath } from './fields'

export type CreationFailure =
  | 'invalid'
  | 'missing'
  | 'ambiguous'
  | 'unavailable'
  | 'network'
  | 'contract'
  | 'unauthenticated'
  | 'forbidden'
  | 'conflict'
  | 'precondition'
  | 'too-large'
  | 'outcome-unknown'
  | 'personal-document-version-conflict'
  | 'personal-schema-upgrade-required'
  | 'purpose-catalog-unavailable'
export class CreationError extends Error {
  constructor(
    readonly kind: CreationFailure,
    readonly status?: number,
    readonly fields: readonly WritablePath[] = [],
    readonly controls: readonly ControlKey[] = []
  ) {
    super(`Energy creation: ${kind}`)
  }
}
export const buildingUrl = ({
  origin,
  buildingKey,
  canonical = false,
  personalSchemaVersion = 2,
}: {
  origin: string
  buildingKey: string
  canonical?: boolean
  personalSchemaVersion?: 2 | 3
}) => {
  if (!isBuildingKey(buildingKey)) throw new CreationError('invalid')
  const resolved = resolveBuildingApiOrigin(origin)
  if (buildingKey === '.' || buildingKey === '..')
    return (
      '/api/energy/saved-building?' +
      new URLSearchParams({
        building_key: buildingKey,
        ...(canonical
          ? { kind: 'canonical' }
          : { personal_schema_version: String(personalSchemaVersion) }),
      })
    )
  return (
    resolved +
    '/energy-data/' +
    (canonical ? 'buildings/' : 'user/buildings/') +
    encodeURIComponent(buildingKey) +
    (canonical ? '' : '?personal_schema_version=' + personalSchemaVersion)
  )
}
export const statusKind = (status: number): CreationFailure =>
  (
    ({
      400: 'invalid',
      401: 'unauthenticated',
      403: 'forbidden',
      404: 'missing',
      409: 'ambiguous',
      412: 'conflict',
      413: 'too-large',
      422: 'invalid',
      428: 'precondition',
    }) as const
  )[status] ?? 'unavailable'
export const fetchCanonicalBuilding = async ({
  origin,
  buildingKey,
  signal,
}: {
  origin: string
  buildingKey: string
  signal: AbortSignal
}) => {
  let response: Response
  try {
    response = await fetch(
      buildingUrl({ origin, buildingKey, canonical: true }),
      {
        signal,
        credentials: 'omit',
        cache: 'no-cache',
        redirect: 'error',
        referrerPolicy: 'no-referrer',
        headers: { Accept: 'application/json' },
      }
    )
  } catch {
    throw new CreationError('network')
  }
  if (response.status !== 200)
    throw new CreationError(statusKind(response.status), response.status)
  try {
    const result = CanonicalBuildingV1Schema.parse(await response.json())
    if (result.building_key !== buildingKey) throw new Error()
    return result
  } catch {
    throw new CreationError('contract')
  }
}
export const validateMutationResult = ({
  value,
  etag,
  buildingKey,
}: {
  value: unknown
  etag: string | null
  buildingKey: string
}) => {
  const document = parseSavedBuilding({ value, buildingKey })
  if (![2, 3].includes(document.schema_version)) throw new CreationError('contract')
  if (etag !== `"ub1:${document.saved_id}:${document.revision}"`)
    throw new CreationError('contract')
  return { document, etag }
}
export type AcceptedBuilding = { document: SavedBuilding; etag: string }
export type MutationRequest = {
  method: 'PUT' | 'PATCH'
  body: unknown
  etag: string | null
}
