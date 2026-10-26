import type { AuthSession } from './types'

// A frontend memory partition only. These IDs are never API ownership credentials.
// Rolling expiry and provider token rotation do not change the session incarnation.
export const getCoreSessionIdentity = (session: AuthSession | null) =>
  session?.session.id && session.session.userId && session.user.id
    ? JSON.stringify([
        session.session.id,
        session.session.userId,
        session.user.id,
      ])
    : null

const signOutListeners = new Set<() => void>()
export const subscribeAuthSignOut = (listener: () => void) => {
  signOutListeners.add(listener)
  return () => {
    signOutListeners.delete(listener)
  }
}
export const notifyAuthSignOutStarted = () => {
  signOutListeners.forEach((listener) => listener())
}
