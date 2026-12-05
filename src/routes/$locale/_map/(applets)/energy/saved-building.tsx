import { createFileRoute } from '@tanstack/react-router'
import {
  APP_ROUTE_KEYS,
  defineAppRouteStaticData,
  routeTextKey,
} from '#/common/routing/routeMetadata'
import { validateSavedBuildingSearch } from 'applets/energy/common/savedBuildings/navigation'
import EnergySavedBuildingPage from 'applets/energy/pages/EnergySavedBuildingPage'

const EnergySavedBuildingRoute = () => {
  const { building_key, ...destination } = Route.useSearch()
  return <EnergySavedBuildingPage buildingKey={building_key} {...destination} />
}

export const Route = createFileRoute(
  '/$locale/_map/(applets)/energy/saved-building'
)({
  validateSearch: validateSavedBuildingSearch,
  staticData: defineAppRouteStaticData({
    key: APP_ROUTE_KEYS.ENERGY_SAVED_BUILDING,
    appletNamespace: 'energy',
    variant: 'canonical',
    title: routeTextKey('energiakartta', 'saved_building.title'),
    breadcrumb: routeTextKey('energiakartta', 'saved_building.title'),
  }),
  component: EnergySavedBuildingRoute,
})
