import { useCallback, useEffect, useRef, useState } from 'react'
import { useAppParams } from '#/common/navigation/navigation'
import { useAuthSession } from '#/common/auth/sessionContext'
import { getCoreSessionIdentity } from '#/common/auth/sessionIdentity'
import { openLoginWindow } from '#/common/utils/auth'

// Core owns the popup, same-window fallback and safe return intent. Each caller
// owns one abortable attempt; outgoing route/account callbacks cannot publish.
export const useEnergyLogin = ({ intentKey }: { intentKey?: string } = {}) => {
  const { locale } = useAppParams()
  const auth = useAuthSession()
  const identity = getCoreSessionIdentity(auth.data)
  const [login, setLogin] = useState<
    'idle' | 'pending' | 'cancelled' | 'failed'
  >('idle')
  const current = useRef<AbortController | null>(null)
  const stop = useCallback(() => {
    const attempt = current.current
    current.current = null
    attempt?.abort()
  }, [])
  useEffect(() => {
    stop()
    setLogin('idle')
    return stop
    // Anonymous session revalidation (including core's popup-close signal)
    // must not erase cancellation/failure feedback or abort the sign-in itself.
  }, [identity, locale, intentKey, stop])
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('auth_error') === '1')
      setLogin('failed')
  }, [])
  const start = async () => {
    if (current.current) return
    const attempt = new AbortController()
    current.current = attempt
    setLogin('pending')
    try {
      const popup = await openLoginWindow(
        typeof locale === 'string' ? locale : undefined,
        {
          returnTo:
            window.location.pathname +
            window.location.search +
            window.location.hash,
          signal: attempt.signal,
          onClose: () => {
            if (current.current !== attempt) return
            current.current = null
            setLogin('cancelled')
          },
        }
      )
      if (current.current !== attempt) return
      if (!popup) {
        current.current = null
        setLogin('idle')
      }
    } catch {
      if (current.current !== attempt) return
      current.current = null
      setLogin('failed')
    }
  }
  return {
    login,
    start,
    cancel: () => {
      stop()
      setLogin('cancelled')
    },
  }
}
