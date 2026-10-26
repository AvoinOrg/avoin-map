import React, { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslate } from '@tolgee/react'
import { useAppParams } from '#/common/navigation/navigation'
import { AppRouteLink } from '#/common/navigation/appRouteLinks'
import { APP_ROUTE_KEYS } from '#/common/routing/routeMetadata'
import { Box } from '#/common/style/theme'
import { openLoginWindow } from '#/common/utils/auth'
import { useAuthSession } from '#/common/auth/sessionContext'
import { Button } from '#/components/common/Button'
import TText from '#/components/common/TText'
import {
  SidebarBoundary,
  SidebarContentBox,
  IntoSidebarHeaderSlot,
  SidebarHeader,
} from '#/components/Sidebar'
import { useSavedBuilding } from 'applets/energy/common/savedBuildings/queries'
import SavedBuildingDetailView from 'applets/energy/components/SavedBuildingDetailView'

const ns = 'energiakartta'
const Copy = ({ name }: { name: string }) => (
  <TText ns={ns} keyName={`saved_building.${name}`} />
)

const EnergySavedBuildingPage = ({
  buildingKey,
}: {
  buildingKey: string | null
}) => {
  const { locale } = useAppParams()
  const { t } = useTranslate(ns)
  const auth = useAuthSession()
  const read = useSavedBuilding(buildingKey)
  const [login, setLogin] = useState<
    'idle' | 'pending' | 'cancelled' | 'failed'
  >('idle')
  const heading = useRef<HTMLHeadingElement>(null)
  const loginAttempt = useRef<AbortController | null>(null)
  const stopLogin = useCallback(() => {
    const attempt = loginAttempt.current
    loginAttempt.current = null
    attempt?.abort()
  }, [])
  useEffect(() => {
    heading.current?.focus()
  }, [buildingKey])
  useEffect(() => {
    if (auth.status === 'authenticated') {
      stopLogin()
      setLogin('idle')
    }
  }, [auth.status, stopLogin])
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('auth_error') === '1')
      setLogin('failed')
    return stopLogin
  }, [stopLogin])
  const startLogin = async () => {
    stopLogin()
    const attempt = new AbortController()
    loginAttempt.current = attempt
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
            if (loginAttempt.current !== attempt) return
            loginAttempt.current = null
            setLogin('cancelled')
          },
        }
      )
      if (loginAttempt.current !== attempt) return
      if (!popup) {
        loginAttempt.current = null
        setLogin('idle')
      }
    } catch {
      if (loginAttempt.current !== attempt) return
      loginAttempt.current = null
      setLogin('failed')
    }
  }
  return (
    <SidebarBoundary
      id="energy-saved-building"
      mode="floating"
      config={{ width: 'wide' }}
    >
      <IntoSidebarHeaderSlot>
        <SidebarHeader title={<Copy name="title" />} />
      </IntoSidebarHeaderSlot>
      <SidebarContentBox sxInner={{ pt: 2, pb: { mobile: 4, desktop: 3 } }}>
        <Box data-testid="energy-saved-building-page" sx={{ minWidth: 0 }}>
          <AppRouteLink
            routeKey={APP_ROUTE_KEYS.ENERGY_HOME}
            aria-label={t('saved_building.back')}
            sx={{ mb: 2, textDecoration: 'underline' }}
          >
            <Copy name="back" />
          </AppRouteLink>
          <Box
            component="h1"
            ref={heading}
            tabIndex={-1}
            sx={{ fontSize: '1.25rem', mt: 0 }}
          >
            <Copy name="title" />
          </Box>
          {buildingKey === null ? (
            <Box role="alert">
              <Copy name="invalid_link" />
            </Box>
          ) : read.status === 'loading' ? (
            <Box role="status">
              <Copy name="session_loading" />
            </Box>
          ) : read.status === 'unauthenticated' ? (
            <>
              <Box component="p">
                <Copy
                  name={
                    read.reauthenticationRequired
                      ? 'error.unauthenticated'
                      : 'login_required'
                  }
                />
              </Box>
              <Button
                variant="contained"
                onClick={() => void startLogin()}
                disabled={login === 'pending'}
                aria-label={t('saved_building.login')}
              >
                <Copy name="login" />
              </Button>
              {login !== 'idle' && (
                <Box role="status">
                  <Copy name={`login_${login}`} />
                </Box>
              )}
              {login === 'pending' && (
                <Button
                  onClick={() => {
                    stopLogin()
                    setLogin('cancelled')
                  }}
                  aria-label={t('saved_building.cancel_login')}
                >
                  <Copy name="cancel_login" />
                </Button>
              )}
            </>
          ) : !read.configured ? (
            <Box role="alert">
              <Copy name="error.configuration" />
            </Box>
          ) : (
            <>
              <Button
                onClick={() => void read.refresh()}
                disabled={read.isRefreshing}
                aria-label={t('saved_building.refresh')}
              >
                <Copy name="refresh" />
              </Button>
              {(read.isLoading || read.isRefreshing) && (
                <Box role="status">
                  <Copy name={read.isLoading ? 'loading' : 'refreshing'} />
                </Box>
              )}
              {read.error && (
                <Box role="alert" sx={{ my: 2 }}>
                  <Copy name={`error.${read.error.kind}`} />
                  {read.data && (
                    <Box component="p">
                      <Copy name="stale_detail" />
                    </Box>
                  )}
                  <Button
                    onClick={() => void read.refresh()}
                    aria-label={t('saved_building.retry')}
                  >
                    <Copy name="retry" />
                  </Button>
                </Box>
              )}
              {read.data && (
                <SavedBuildingDetailView
                  key={read.data.document.saved_id}
                  document={read.data.document}
                />
              )}
            </>
          )}
        </Box>
      </SidebarContentBox>
    </SidebarBoundary>
  )
}
export default EnergySavedBuildingPage
