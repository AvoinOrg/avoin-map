import type { AppRouteHrefOptions } from '#/common/navigation/appRouteLinks'
import { APP_ROUTE_KEYS } from '#/common/routing/routeMetadata'
import { isBuildingKey } from './contract'

// Raw search value: TanStack serializes it. API path encoding happens separately.
export const savedBuildingRouteOptions = ({
  buildingKey,
  locale,
}: {
  buildingKey: string
  locale?: string
}): AppRouteHrefOptions => ({
  routeKey: APP_ROUTE_KEYS.ENERGY_SAVED_BUILDING,
  locale,
  search: { building_key: buildingKey },
})
export const validateSavedBuildingSearch = (
  search: Record<string, unknown>
) => ({
  building_key: isBuildingKey(search.building_key) ? search.building_key : null,
})
