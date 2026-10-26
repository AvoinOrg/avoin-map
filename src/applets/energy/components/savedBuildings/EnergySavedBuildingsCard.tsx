import { Box } from '#/common/style/theme'
import { AppRouteLink } from '#/common/navigation/appRouteLinks'
import { APP_ROUTE_KEYS } from '#/common/routing/routeMetadata'
import TText from '#/components/common/TText'
import { useSavedBuildingsList } from 'applets/energy/common/savedBuildings/queries'
import { useEnergySavedCardRef } from 'applets/energy/common/savedBuildings/journey/EnergyJourneyProvider'
import {
  SavedCopy,
  SavedCount,
  SavedBuildingsFeedback,
} from './SavedBuildingsFeedback'

const PolymorphicBox = Box as React.ElementType

const EnergySavedBuildingsCard = () => {
  const read = useSavedBuildingsList({ limit: 20 })
  const anchorRef = useEnergySavedCardRef()
  if (read.status === 'unauthenticated') return null
  if (read.status === 'loading')
    return (
      <Box role="status" sx={{ mt: '3rem' }}>
        <TText ns="energiakartta" keyName="saved_building.session_loading" />
      </Box>
    )
  return (
    <Box
      component="section"
      data-testid="energy-saved-buildings-card"
      sx={{
        mt: '4rem',
        mx: 'auto',
        width: '100%',
        maxWidth: '320px',
        borderRadius: '20px',
        overflow: 'hidden',
        bgcolor: '#e4f6d5',
        fontSize: '0.625rem',
        lineHeight: '1.125rem',
        letterSpacing: '0.1em',
      }}
    >
      <AppRouteLink
        ref={anchorRef}
        routeKey={APP_ROUTE_KEYS.ENERGY_SAVED_BUILDINGS}
        prefetch={false}
        sx={{
          display: 'flex',
          flexDirection: 'column',
          width: '100%',
          '&:focus-visible': {
            outline: '2px solid #0d6044',
            outlineOffset: '-3px',
          },
        }}
      >
        <PolymorphicBox
          component="img"
          src="/files/img/energiakartta/sidebar/saved-buildings.png"
          alt=""
          sx={{
            display: 'block',
            width: '100%',
            height: '70px',
            objectFit: 'fill',
            objectPosition: 'bottom',
          }}
        />
        <Box
          sx={{
            px: '2.6875rem',
            pt: '2.1875rem',
            pb: '1.5rem',
            width: '100%',
            boxSizing: 'border-box',
          }}
        >
          <Box
            component="h2"
            sx={{
              font: 'inherit',
              fontWeight: 700,
              m: 0,
              textTransform: 'uppercase',
            }}
          >
            <SavedCopy name="title" />
          </Box>
          <Box component="p" sx={{ mt: '1.5rem', mb: 0 }}>
            <SavedCopy name="intro" />
          </Box>
          <SavedCount read={read} />
          <Box
            sx={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 1,
              mt: '0.5rem',
              mr: '-1rem',
            }}
          >
            <SavedCopy name="view" />
            <PolymorphicBox
              component="img"
              src="/files/img/energiakartta/sidebar/saved-buildings-arrow.svg"
              alt=""
              width="8.89623"
              height="15"
              sx={{ flexShrink: 0, transform: 'rotate(180deg)' }}
            />
          </Box>
        </Box>
      </AppRouteLink>
      <Box sx={{ px: '2.6875rem', pb: '1rem', '&:empty': { display: 'none' } }}>
        <SavedBuildingsFeedback read={read} />
      </Box>
    </Box>
  )
}
export default EnergySavedBuildingsCard
