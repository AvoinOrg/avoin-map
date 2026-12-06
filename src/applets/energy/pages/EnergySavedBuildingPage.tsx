import { useEnergyLogin } from 'applets/energy/common/savedBuildings/useEnergyLogin'
import React, { useEffect, useRef } from 'react'
import { useTranslate } from '@tolgee/react'
import { Box } from '#/common/style/theme'
import { SIDEBAR_CONTENT_BOX_PADDING_X } from '#/common/style/theme/constants'
import { Button } from '#/components/common/Button'
import TText from '#/components/common/TText'
import { SidebarBoundary, SidebarContentBox } from '#/components/Sidebar'
import { useSavedBuilding } from 'applets/energy/common/savedBuildings/queries'
import { SavedBuildingJourney } from 'applets/energy/components/savedBuildings/SavedBuildingJourney'
import { useCreationDraft } from 'applets/energy/common/buildingCreation/CreationProvider'
import { draftNeedsGuard } from 'applets/energy/common/buildingCreation/controller'
import type { SectionId } from 'applets/energy/common/buildingCreation/fields'
import SavedBuildingsBackLink from 'applets/energy/components/savedBuildings/SavedBuildingsBackLink'

const ns = 'energiakartta'
const Copy = ({ name }: { name: string }) => (
  <TText ns={ns} keyName={`saved_building.${name}`} />
)

const EnergySavedBuildingPage = ({
  buildingKey,
  view,
  section,
  focus,
}: {
  buildingKey: string | null
  view?: 'report'
  section?: SectionId
  focus?: 'residents'
}) => {
  const { t } = useTranslate(ns)
  const read = useSavedBuilding(buildingKey, { keepWhileRefreshing: true })
  const { draft } = useCreationDraft(buildingKey)
  const {
    login,
    start: startLogin,
    cancel: cancelLogin,
  } = useEnergyLogin({
    intentKey:
      buildingKey === null
        ? undefined
        : JSON.stringify([buildingKey, view, section, focus]),
  })
  const heading = useRef<HTMLHeadingElement>(null)
  const previousView = useRef(view)
  useEffect(() => {
    heading.current?.focus({ preventScroll: true })
  }, [buildingKey, view])
  useEffect(() => {
    const enteredReport = view === 'report' && previousView.current !== view
    previousView.current = view
    if (enteredReport && read.status === 'authenticated') void read.refresh()
  }, [read, view])
  const result = read.data
  const identity = JSON.stringify([read.ownerIdentity, buildingKey])
  const recoverable = draft && draftNeedsGuard(draft)
  return (
    <SidebarBoundary
      id="energy-saved-building"
      mode="floating"
      config={{ width: 'wide', chrome: 'hidden' }}
    >
      <SidebarContentBox
        sxOuter={{ bgcolor: '#fefdfd' }}
        sxInner={{ px: 0, pb: { mobile: '5rem', desktop: 3 } }}
      >
        <SavedBuildingsBackLink />
        <Box
          data-testid="energy-saved-building-page"
          sx={{ minWidth: 0, px: SIDEBAR_CONTENT_BOX_PADDING_X, pt: 2 }}
        >
          <Box
            component="h1"
            ref={heading}
            tabIndex={-1}
            sx={{
              m: 0,
              mb: 1.5,
              fontSize: '0.75rem',
              width: 'fit-content',
              letterSpacing: '0.1em',
              textTransform: 'uppercase',
            }}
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
          ) : read.retryOwnerSession ? (
            <>
              <Box component="p">
                <Copy name="error.unavailable" />
              </Box>
              <Button
                variant="contained"
                onClick={() => void read.retryOwnerSession?.()}
                disabled={read.retryingOwnerSession}
              >
                <Copy name="retry" />
              </Button>
            </>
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
                  onClick={cancelLogin}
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
                sx={{ mb: 1.5 }}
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
              {read.ownerIdentity && (result || recoverable) && (
                <SavedBuildingJourney
                  key={identity}
                  identity={identity}
                  buildingKey={buildingKey}
                  document={result?.document}
                  observation={read.observation}
                  report={view === 'report'}
                  section={section}
                  focusResidents={focus === 'residents'}
                  stale={!!read.error}
                  refreshing={read.isLoading || read.isRefreshing}
                  onRefresh={() => void read.refresh()}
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
