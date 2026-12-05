import type { AppRouteHrefOptions } from '#/common/navigation/appRouteLinks'
import { APP_ROUTE_KEYS } from '#/common/routing/routeMetadata'
import {
  SECTION_IDS,
  type SectionId,
} from 'applets/energy/common/buildingCreation/fields'
import { isBuildingKey } from './contract'

type SavedBuildingDestination =
  | { view: 'report' }
  | { view?: undefined; section?: SectionId; focus?: 'residents' }

// Raw search value: TanStack serializes it. API path encoding happens separately.
export const savedBuildingRouteOptions = ({
  buildingKey,
  locale,
  ...destination
}: {
  buildingKey: string
  locale?: string
} & SavedBuildingDestination): AppRouteHrefOptions => ({
  routeKey: APP_ROUTE_KEYS.ENERGY_SAVED_BUILDING,
  locale,
  search: { building_key: buildingKey, ...destination },
})
export const validateSavedBuildingSearch = (
  search: Record<string, unknown>
): { building_key: string | null } & SavedBuildingDestination => {
  const building_key = isBuildingKey(search.building_key)
    ? search.building_key
    : null
  if (building_key === null) return { building_key }
  if (search.view === 'report') return { building_key, view: 'report' }
  const section = SECTION_IDS.find((id) => id === search.section)
  return {
    building_key,
    ...(section && { section }),
    ...(section === 'property' &&
      search.focus === 'residents' && { focus: 'residents' }),
  }
}
