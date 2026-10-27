import { createServerFileRoute } from '@tanstack/react-start/server'
import { handleDotKeySavedBuildingRead } from 'applets/energy/server/savedBuildingRead'

export const ServerRoute = createServerFileRoute(
  '/api/energy/saved-building'
).methods({
  GET: handleDotKeySavedBuildingRead,
  PUT: handleDotKeySavedBuildingRead,
  PATCH: handleDotKeySavedBuildingRead,
})
