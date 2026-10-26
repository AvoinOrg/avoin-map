export const ENERGY_JOURNEY_VERSION = 'energy-saved-buildings-v1'
type Status = 'started' | 'completed' | 'dismissed' | 'cancelled'
type Marker = { version: typeof ENERGY_JOURNEY_VERSION; status: Status }
const memory = new Map<string, Marker>()
const storageKey = (account: string) =>
  `${ENERGY_JOURNEY_VERSION}:${encodeURIComponent(account)}`

// UI metadata only. This stable core account partition is never API ownership.
export const energyJourneyAccount = (
  data: {
    user: { id?: string | null }
    session: { userId?: string | null }
  } | null
) =>
  data?.user.id && data.session.userId
    ? JSON.stringify([data.session.userId, data.user.id])
    : null

export const writeEnergyJourney = (account: string, status: Status) => {
  const value: Marker = { version: ENERGY_JOURNEY_VERSION, status }
  memory.set(account, value)
  try {
    localStorage.setItem(storageKey(account), JSON.stringify(value))
  } catch {
    /* memory lifetime when storage is blocked */
  }
}
export const readEnergyJourney = (account: string): Marker | null => {
  let value: unknown = memory.get(account)
  if (!value) {
    try {
      value = JSON.parse(localStorage.getItem(storageKey(account)) ?? 'null')
    } catch {
      /* unavailable or malformed */
    }
  }
  if (
    !value ||
    typeof value !== 'object' ||
    Object.keys(value).length !== 2 ||
    !('version' in value) ||
    value.version !== ENERGY_JOURNEY_VERSION ||
    !('status' in value) ||
    !['started', 'completed', 'dismissed', 'cancelled'].includes(
      String(value.status)
    )
  )
    return null
  const marker = value as Marker
  // A restored in-progress run was interrupted, not an invitation to replay.
  if (marker.status === 'started') {
    writeEnergyJourney(account, 'cancelled')
    return { ...marker, status: 'cancelled' }
  }
  memory.set(account, marker)
  return marker
}
