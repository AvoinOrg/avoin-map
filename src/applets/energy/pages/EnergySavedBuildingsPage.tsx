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
} from '#/components/Sidebar'
import { useSavedBuildingsList } from 'applets/energy/common/savedBuildings/queries'
import { EnergyLoginControls } from 'applets/energy/components/savedBuildings/EnergyLoginControls'
import {
  SavedCopy,
  SavedCount,
  SavedBuildingsFeedback,
} from 'applets/energy/components/savedBuildings/SavedBuildingsFeedback'
import SavedBuildingSummaryItem from 'applets/energy/components/savedBuildings/SavedBuildingSummaryItem'
import SavedBuildingsBackLink from 'applets/energy/components/savedBuildings/SavedBuildingsBackLink'
import { SavedBuildingError } from 'applets/energy/common/savedBuildings/errors'

const EnergySavedBuildingsPage = () => {
  const read = useSavedBuildingsList({ limit: 20 })
  const { t } = useTranslate('energiakartta')
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    heading.current?.focus({ preventScroll: true })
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
        <SavedBuildingsBackLink />
      </IntoSidebarHeaderSlot>
      <SidebarContentBox
        sxOuter={{ bgcolor: '#fefdfd' }}
        sxInner={{
          pt: 0,
          pb: { mobile: '5rem', desktop: '1.875rem' },
        }}
      >
        <Box
          data-testid="energy-saved-buildings-page"
          sx={{
            width: '100%',
            maxWidth: '320px',
            mx: 'auto',
            fontSize: '0.625rem',
            lineHeight: '1.125rem',
            letterSpacing: '0.1em',
          }}
        >
          <Box
            sx={{
              mb: { mobile: '2.9375rem', desktop: '1.875rem' },
              borderRadius: '20px',
              overflow: 'hidden',
              bgcolor: '#e4f6d5',
            }}
          >
            <Box
              sx={{
                height: '90px',
                background:
                  'url(/files/img/energiakartta/sidebar/saved-buildings-collection.png) center bottom / 100% 100% no-repeat',
              }}
            />
            <Box sx={{ px: '2.6875rem', py: '2.1875rem' }}>
              <Box
                component="p"
                sx={{ m: 0, fontWeight: 700, textTransform: 'uppercase' }}
              >
                <SavedCopy name="add_title" />
              </Box>
              <AppRouteLink
                routeKey={APP_ROUTE_KEYS.ENERGY_CREATE_BUILDING}
                sx={{
                  display: 'flex',
                  alignItems: 'center',
                  width: 'fit-content',
                  minHeight: '2.75rem',
                  mt: '1.375rem',
                  gap: 2,
                  fontWeight: 700,
                }}
              >
                <Box
                  component="span"
                  aria-hidden="true"
                  sx={{
                    width: 14,
                    height: 14,
                    background:
                      'url(/files/img/energiakartta/sidebar/saved-buildings-add.svg) center no-repeat',
                    flexShrink: 0,
                    textAlign: 'center',
                    lineHeight: '13px',
                    fontSize: '13px',
                    fontWeight: 400,
                    letterSpacing: 0,
                    color: '#fff',
                  }}
                >
                  +
                </Box>
                <TText ns="energiakartta" keyName="creation.add" />
              </AppRouteLink>
            </Box>
          </Box>
          <Box
            component="section"
            sx={{
              bgcolor: '#f4f4f4',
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
                {read.items.length > 0 && (
                  <Box
                    sx={{ display: 'flex', justifyContent: 'flex-end', my: 2 }}
                  >
                    <Box
                      component="p"
                      sx={{
                        m: 0,
                        mr: 2,
                        px: 1.25,
                        bgcolor: '#ddd',
                        borderRadius: '12px',
                        fontWeight: 700,
                      }}
                    >
                      <SavedCopy name="order" />
                    </Box>
                  </Box>
                )}
                <SavedCount read={read} />
                <SavedBuildingsFeedback read={read} />
                {read.isLoading && <SavedItemListItemLoading />}
                {read.items.length > 0 && (
                  <Box
                    component="ul"
                    aria-label={t('saved_buildings.title')}
                    sx={{
                      px: 1,
                      py: 0.5,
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
                        sx={{
                          '& + &': {
                            '&::before': {
                              content: '""',
                              display: 'block',
                              mx: '0.75rem',
                              borderTop: '1px dotted #bdd6ce',
                            },
                          },
                        }}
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
