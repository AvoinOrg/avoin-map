import { useTranslate } from '@tolgee/react'
import { Box } from '#/common/style/theme'
import { AppRouteLink } from '#/common/navigation/appRouteLinks'
import TText from '#/components/common/TText'
import SavedItemListItem from '#/components/common/SavedItem/SavedItemListItem'
import { savedBuildingRouteOptions } from 'applets/energy/common/savedBuildings/navigation'
import { summaryAddress } from 'applets/energy/common/savedBuildings/presentation'
import type { SavedBuildingSummary } from 'applets/energy/common/savedBuildings/schema'

const PolymorphicBox = Box as React.ElementType

const SavedBuildingSummaryItem = ({ item }: { item: SavedBuildingSummary }) => {
  const { t } = useTranslate('energiakartta')
  const current = summaryAddress(item.current_summary)
  const historical = summaryAddress(item.last_known_summary)
  const location = item.current_summary?.location
  const historicalLocation = item.last_known_summary.location
  const title =
    item.display_name ||
    current ||
    (historical
      ? t('saved_buildings.historical_address', { address: historical })
      : t('saved_buildings.building_key', { key: item.building_key }))
  return (
    <SavedItemListItem
      title={title}
      leadingIcon={
        <PolymorphicBox
          component="img"
          src="/files/img/common/saved-items/building.svg"
          alt=""
          sx={{ width: '0.625rem', height: '0.75rem' }}
        />
      }
      secondaryContent={
        <>
          {item.display_name && current && (
            <Box component="span" sx={{ display: 'block' }}>
              {current}
            </Box>
          )}
          {!current && (
            <Box component="span" sx={{ display: 'block' }}>
              <TText
                ns="energiakartta"
                keyName="saved_buildings.current_address_unavailable"
              />
            </Box>
          )}
          {!current && location && (
            <Box component="span" sx={{ display: 'block' }}>
              <TText
                ns="energiakartta"
                keyName="saved_buildings.current_location"
                params={{
                  longitude: location.longitude,
                  latitude: location.latitude,
                }}
              />
            </Box>
          )}
          {!current && (historical || historicalLocation) && (
            <Box component="span" sx={{ display: 'block' }}>
              {historical && item.display_name && (
                <TText
                  ns="energiakartta"
                  keyName="saved_buildings.historical_address"
                  params={{ address: historical }}
                />
              )}
              {historicalLocation && (
                <Box component="span" sx={{ display: 'block' }}>
                  <TText
                    ns="energiakartta"
                    keyName="saved_buildings.historical_location"
                    params={{
                      longitude: historicalLocation.longitude,
                      latitude: historicalLocation.latitude,
                    }}
                  />
                </Box>
              )}
              <Box component="span" sx={{ display: 'block' }}>
                <TText
                  ns="energiakartta"
                  keyName="saved_buildings.captured_at"
                  params={{ date: item.last_known_summary.captured_at }}
                />
              </Box>
            </Box>
          )}
          {(item.display_name || current || historical) && (
            <Box component="span" sx={{ display: 'block' }}>
              <TText
                ns="energiakartta"
                keyName="saved_buildings.building_key"
                params={{ key: item.building_key }}
              />
            </Box>
          )}
          {item.base_status === 'unavailable' && (
            <Box component="span" sx={{ display: 'block' }}>
              <TText
                ns="energiakartta"
                keyName={`saved_buildings.source.${item.base_unavailable_reason ?? 'source_unavailable'}`}
              />
            </Box>
          )}
        </>
      }
      sx={{
        px: '0.75rem',
        py: '1.375rem',
        gap: '0.5rem',
        '& [data-slot="saved-item-arrow"]': { color: '#0d6044' },
        '& [data-slot="saved-item-arrow"] svg': { width: 12, height: 12 },
        '&:hover, &:focus-visible': {
          bgcolor: '#daeccb',
          borderRadius: '12px',
        },
        '& [data-slot="saved-item-title"]': {
          whiteSpace: 'normal',
          overflowWrap: 'anywhere',
        },
      }}
      renderRoot={({ children, sx }) => (
        <AppRouteLink
          {...savedBuildingRouteOptions({ buildingKey: item.building_key })}
          prefetch={false}
          aria-label={t('saved_buildings.open', { name: title })}
          sx={sx}
        >
          {children}
        </AppRouteLink>
      )}
    />
  )
}
export default SavedBuildingSummaryItem
