import { createFileRoute } from '@tanstack/react-router'
import {
  APP_ROUTE_KEYS,
  defineAppRouteStaticData,
  routeTextKey,
} from '#/common/routing/routeMetadata'
import EnergySavedBuildingsPage from 'applets/energy/pages/EnergySavedBuildingsPage'

export const Route = createFileRoute(
  '/$locale/_map/(applets)/energy/saved-buildings'
)({
  staticData: defineAppRouteStaticData({
    key: APP_ROUTE_KEYS.ENERGY_SAVED_BUILDINGS,
    appletNamespace: 'energy',
    variant: 'canonical',
    title: routeTextKey('energiakartta', 'saved_buildings.title'),
    breadcrumb: routeTextKey('energiakartta', 'saved_buildings.title'),
  }),
  component: EnergySavedBuildingsPage,
})
