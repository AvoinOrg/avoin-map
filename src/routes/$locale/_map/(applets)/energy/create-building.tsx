import { createFileRoute } from '@tanstack/react-router'
import {
  APP_ROUTE_KEYS,
  defineAppRouteStaticData,
  routeTextKey,
} from '#/common/routing/routeMetadata'
import EnergyBuildingCreationPage from 'applets/energy/pages/EnergyBuildingCreationPage'

export const Route = createFileRoute(
  '/$locale/_map/(applets)/energy/create-building'
)({
  staticData: defineAppRouteStaticData({
    key: APP_ROUTE_KEYS.ENERGY_CREATE_BUILDING,
    appletNamespace: 'energy',
    variant: 'canonical',
    title: routeTextKey('energiakartta', 'creation.title'),
    breadcrumb: routeTextKey('energiakartta', 'creation.title'),
  }),
  component: EnergyBuildingCreationPage,
})
