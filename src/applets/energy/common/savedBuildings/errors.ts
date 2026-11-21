export type SavedBuildingErrorKind =
  | 'unauthenticated'
  | 'forbidden'
  | 'not-found'
  | 'invalid-request'
  | 'unavailable'
  | 'network'
  | 'contract'
  | 'configuration'
  | 'personal-document-version-conflict'
  | 'personal-schema-upgrade-required'
  | 'purpose-catalog-unavailable'

// Deliberately excludes upstream bodies, credentials, keys and provider exceptions.
export class SavedBuildingError extends Error {
  constructor(
    public readonly kind: SavedBuildingErrorKind,
    public readonly status?: number
  ) {
    super(`Saved building read: ${kind}`)
    this.name = 'SavedBuildingError'
  }
}

export const abortSavedRead = () =>
  new DOMException('Read cancelled', 'AbortError')
export const checkSavedReadSignal = (signal: AbortSignal) => {
  if (signal.aborted) throw abortSavedRead()
}

export const hasUpstreamNoStore = (headers: Headers) =>
  headers
    .get('Cache-Control')
    ?.split(',')
    .some((directive) => directive.trim().toLowerCase() === 'no-store') === true

export const ownerErrorCode = async (response: Response) => {
  try {
    const value = await response.clone().json()
    return typeof value?.detail?.code === 'string' ? value.detail.code : null
  } catch {
    return null
  }
}

// Inspect documented machine codes only. Never retain/reflect backend prose.
export const personalServiceFailure = async (response: Response) => {
  if (![409, 503].includes(response.status)) return null
  try {
    const body = await response.clone().json()
    const code = body?.detail?.code
    if (
      response.status === 409 &&
      code === 'personal_document_version_conflict'
    )
      return 'personal-document-version-conflict' as const
    if (response.status === 503 && code === 'personal_schema_upgrade_required')
      return 'personal-schema-upgrade-required' as const
    if (response.status === 503 && code === 'purpose_catalog_unavailable')
      return 'purpose-catalog-unavailable' as const
  } catch {
    /* fall back to sanitized status */
  }
  return null
}
