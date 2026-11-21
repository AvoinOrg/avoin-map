import { useEffect, useRef } from 'react'
import { useTranslate } from '@tolgee/react'
import { Box } from '#/common/style/theme'
import { AppRouteLink } from '#/common/navigation/appRouteLinks'
import { APP_ROUTE_KEYS } from '#/common/routing/routeMetadata'
import { Button } from '#/components/common/Button'
import TText from '#/components/common/TText'
import SavedItemListItemLoading from '#/components/common/SavedItem/SavedItemListItemLoading'
import {
  SidebarBoundary,
  SidebarContentBox,
  IntoSidebarHeaderSlot,
  SidebarHeader,
} from '#/components/Sidebar'
import { useSavedBuildingsList } from 'applets/energy/common/savedBuildings/queries'
import { EnergyLoginControls } from 'applets/energy/components/savedBuildings/EnergyLoginControls'
import {
  SavedCopy,
  SavedCount,
  SavedBuildingsFeedback,
} from 'applets/energy/components/savedBuildings/SavedBuildingsFeedback'
import SavedBuildingSummaryItem from 'applets/energy/components/savedBuildings/SavedBuildingSummaryItem'
import { SavedBuildingError } from 'applets/energy/common/savedBuildings/errors'

const EnergySavedBuildingsPage = () => {
  const read = useSavedBuildingsList({ limit: 20 })
  const { t } = useTranslate('energiakartta')
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    heading.current?.focus()
  }, [])
  const invalidCursor =
    read.error instanceof SavedBuildingError &&
    read.error.kind === 'invalid-request'
  return (
    <SidebarBoundary
      id="energy-saved-buildings"
      mode="floating"
      config={{ width: 'compact' }}
    >
      <IntoSidebarHeaderSlot>
        <SidebarHeader
          title={<SavedCopy name="title" />}
          backgroundImage="/files/img/energiakartta/sidebar/main-hero-header-crop.jpg"
        />
      </IntoSidebarHeaderSlot>
      <SidebarContentBox
        sxInner={{
          pt: '1.875rem',
          pb: { mobile: '5rem', desktop: '1.875rem' },
        }}
      >
        <Box
          data-testid="energy-saved-buildings-page"
          sx={{
            minWidth: 0,
            fontSize: '0.625rem',
            lineHeight: '1.125rem',
            letterSpacing: '0.1em',
          }}
        >
          <AppRouteLink
            routeKey={APP_ROUTE_KEYS.ENERGY_HOME}
            sx={{ mb: '1.875rem', textDecoration: 'underline' }}
          >
            <TText ns="energiakartta" keyName="saved_building.back" />
          </AppRouteLink>
          <AppRouteLink routeKey={APP_ROUTE_KEYS.ENERGY_CREATE_BUILDING} sx={{ display: 'block', mb: 3, textDecoration: 'underline' }}>
            <TText ns="energiakartta" keyName="creation.add" />
          </AppRouteLink>
          <Box
            component="section"
            sx={{
              bgcolor: '#f4f4f4',
              width: '100%',
              maxWidth: '320px',
              boxSizing: 'border-box',
              mx: 'auto',
              borderRadius: '20px',
              py: '2rem',
              px: '1.25rem',
            }}
          >
            <Box
              component="h1"
              ref={heading}
              tabIndex={-1}
              sx={{
                m: 0,
                px: '1.4375rem',
                fontSize: 'inherit',
                lineHeight: 'inherit',
                textTransform: 'uppercase',
              }}
            >
              <SavedCopy name="title" />
            </Box>
            {read.status === 'loading' ? (
              <Box role="status">
                <TText
                  ns="energiakartta"
                  keyName="saved_building.session_loading"
                />
              </Box>
            ) : read.status === 'unauthenticated' ? (
              <>
                <Box component="p">
                  <TText
                    ns="energiakartta"
                    keyName={
                      read.retryOwnerSession
                        ? 'saved_building.error.unavailable'
                        : read.reauthenticationRequired
                          ? 'saved_building.error.unauthenticated'
                          : 'saved_building.login_required'
                    }
                  />
                </Box>
                <EnergyLoginControls />
              </>
            ) : (
              <>
                <Box component="p" sx={{ textAlign: 'right', my: '1.25rem' }}>
                  <SavedCopy name="order" />
                </Box>
                <SavedCount read={read} />
                <SavedBuildingsFeedback read={read} />
                {read.isLoading && <SavedItemListItemLoading />}
                {read.hasLoaded && (
                  <Box
                    component="ul"
                    aria-label={t('saved_buildings.title')}
                    sx={{
                      p: 0,
                      m: 0,
                      listStyle: 'none',
                      borderRadius: '12px',
                      boxShadow: 'inset -1px -1px 6px #dfdfdf',
                    }}
                  >
                    {read.items.map((item) => (
                      <Box
                        component="li"
                        key={item.saved_id}
                        sx={{ '& + &': { borderTop: '1px dotted #bdd6ce' } }}
                      >
                        <SavedBuildingSummaryItem item={item} />
                      </Box>
                    ))}
                  </Box>
                )}
                {read.configured && (
                  <Button
                    onClick={() => void read.refresh()}
                    disabled={read.isFetching}
                    aria-label={t('saved_buildings.refresh')}
                  >
                    <SavedCopy name="refresh" />
                  </Button>
                )}
                {read.hasNextPage && !invalidCursor && (
                  <Button
                    onClick={() => void read.fetchNextPage()}
                    disabled={read.isFetching}
                    aria-label={t('saved_buildings.load_more')}
                  >
                    <SavedCopy
                      name={
                        read.isFetchingNextPage ? 'loading_more' : 'load_more'
                      }
                    />
                  </Button>
                )}
                {read.isFetching && !read.isLoading && (
                  <Box role="status">
                    <TText
                      ns="energiakartta"
                      keyName="saved_building.refreshing"
                    />
                  </Box>
                )}
              </>
            )}
          </Box>
        </Box>
      </SidebarContentBox>
    </SidebarBoundary>
  )
}
export default EnergySavedBuildingsPage
