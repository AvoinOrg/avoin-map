import {
  createZitadelAuthorizationUrl,
  notifyAuthSessionChanged,
  signInWithZitadel,
} from '#/common/auth/client'
import {
  resolveBrowserMockAuthState,
  resolveMockAuthConfig,
  shouldUseRealAuthForMockState,
} from '#/common/auth/mock'
import { useUIStore } from '#/common/store/uiStore'
import {
  formatAuthPopupFeatures,
  getAuthPopupGeometryFromWindow,
} from '#/common/utils/authPopup'

const LOGIN_POPUP_CLOSE_POLL_INTERVAL_MS = 500

export const getLoginUrl = (locale?: string | null) => {
  const normalizedLocale = locale?.trim() || 'en'
  return `/${normalizedLocale}/adds/login`
}

export const getLoginCallbackUrl = (locale?: string | null) => {
  const normalizedLocale = locale?.trim() || 'en'
  return `/${normalizedLocale}/adds/login/callback`
}

const shouldUseMockLogin = () => {
  const mockConfig = resolveMockAuthConfig()

  if (!mockConfig.enabled) {
    return false
  }

  return !shouldUseRealAuthForMockState(resolveBrowserMockAuthState(mockConfig))
}

const assignPopupLocation = (popup: Window, url: string) => {
  popup.location.href = url
}

export const safeLoginReturnTo = (value: unknown) => {
  if (
    typeof value !== 'string' ||
    !value.startsWith('/') ||
    value.startsWith('//') ||
    /[\\\p{Cc}]/u.test(value)
  )
    return null
  try {
    const origin =
      typeof window === 'undefined'
        ? 'https://internal.example.invalid'
        : window.location.origin
    const url = new URL(value, origin)
    return url.origin === origin ? url.pathname + url.search + url.hash : null
  } catch {
    return null
  }
}

export const openLoginWindow = async (
  locale?: string | null,
  options?: { returnTo?: string; signal?: AbortSignal; onClose?: () => void }
) => {
  const signal = options?.signal
  signal?.throwIfAborted()
  const returnTo = safeLoginReturnTo(options?.returnTo)
  const callbackURL =
    getLoginCallbackUrl(locale) +
    (returnTo ? '?' + new URLSearchParams({ return_to: returnTo }) : '')

  if (shouldUseMockLogin()) {
    await signInWithZitadel()
    signal?.throwIfAborted()
    return null
  }

  if (typeof window === 'undefined') {
    return null
  }

  const visibleMap = useUIStore.getState().mapDims.visible
  const features = formatAuthPopupFeatures(
    getAuthPopupGeometryFromWindow(window, visibleMap)
  )
  const popup = window.open('about:blank', '_blank', features)
  let finished = false
  let intervalId: number | undefined
  const cleanup = () => {
    finished = true
    window.clearInterval(intervalId)
    signal?.removeEventListener('abort', cancel)
  }
  const cancel = () => {
    cleanup()
    if (popup && !popup.closed) popup.close()
  }
  signal?.addEventListener('abort', cancel, { once: true })
  // Core owns the only close watcher, including while authorization is pending.
  // Closing/cancelling that popup must never become a same-window redirect.
  if (popup) {
    intervalId = window.setInterval(() => {
      if (!popup.closed) return
      cleanup()
      notifyAuthSessionChanged()
      options?.onClose?.()
    }, LOGIN_POPUP_CLOSE_POLL_INTERVAL_MS)
  }

  try {
    const url = await createZitadelAuthorizationUrl({
      callbackURL,
      ...(returnTo ? { errorCallbackURL: callbackURL + '&login_error=1' } : {}),
    })
    signal?.throwIfAborted()
    if (finished) return null

    if (popup) {
      if (!popup.closed) assignPopupLocation(popup, url)
      return popup
    }

    cleanup()
    window.location.assign(url)
    return null
  } catch (error) {
    cancel()
    throw error
  }
}

export const resolveLoginCallbackAction = ({
  search,
  status,
  hasOpener,
}: {
  search: string
  status: string
  hasOpener: boolean
}): { type: 'wait' | 'close' } | { type: 'return'; destination: string } => {
  const params = new URLSearchParams(search)
  const failed = params.get('login_error') === '1'
  if (status !== 'authenticated' && !failed) return { type: 'wait' }
  const returnTo = safeLoginReturnTo(params.get('return_to'))
  if (!returnTo || hasOpener) return { type: 'close' }
  const url = new URL(returnTo, window.location.origin)
  if (failed) url.searchParams.set('auth_error', '1')
  return { type: 'return', destination: url.pathname + url.search + url.hash }
}
