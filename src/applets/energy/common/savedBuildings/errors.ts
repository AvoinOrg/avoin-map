export type SavedBuildingErrorKind =
  | 'unauthenticated'
  | 'forbidden'
  | 'not-found'
  | 'invalid-request'
  | 'unavailable'
  | 'network'
  | 'contract'
  | 'configuration'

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
