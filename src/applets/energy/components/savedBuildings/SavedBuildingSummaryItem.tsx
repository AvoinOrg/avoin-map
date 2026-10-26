import { useTranslate } from '@tolgee/react'
import { Box } from '#/common/style/theme'
import { AppRouteLink } from '#/common/navigation/appRouteLinks'
import TText from '#/components/common/TText'
import SavedItemListItem from '#/components/common/SavedItem/SavedItemListItem'
import { savedBuildingRouteOptions } from 'applets/energy/common/savedBuildings/navigation'
import type {
  BuildingSummaryV1,
  SavedBuildingSummaryV1,
} from 'applets/energy/common/savedBuildings/schema'

const PolymorphicBox = Box as React.ElementType

export const summaryAddress = (summary: BuildingSummaryV1 | null) =>
  [
    summary?.address_fin,
    [summary?.postal_code, summary?.postal_office_fin]
      .filter(Boolean)
      .join(' '),
  ]
    .filter(Boolean)
    .join(', ')

const SavedBuildingSummaryItem = ({
  item,
}: {
  item: SavedBuildingSummaryV1
}) => {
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
          {item.display_name && (
            <Box component="span" sx={{ display: 'block' }}>
              <TText
                ns="energiakartta"
                keyName="saved_buildings.personal_name"
              />
            </Box>
          )}
          <Box component="span" sx={{ display: 'block' }}>
            <TText
              ns="energiakartta"
              keyName={
                current
                  ? 'saved_buildings.current_address'
                  : 'saved_buildings.current_address_unavailable'
              }
              params={{ address: current }}
            />
          </Box>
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
              {historical && (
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
              <br />
              <TText
                ns="energiakartta"
                keyName="saved_buildings.captured_at"
                params={{ date: item.last_known_summary.captured_at }}
              />
            </Box>
          )}
          <Box component="span" sx={{ display: 'block' }}>
            <TText
              ns="energiakartta"
              keyName="saved_buildings.building_key"
              params={{ key: item.building_key }}
            />
          </Box>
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
        px: '1.25rem',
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
