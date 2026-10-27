import { fetchCanonicalBuilding, CreationError } from './client'
import type { MapGeoJSONFeature } from 'maplibre-gl'
import { isEnergymapBuildingFeature } from '../utils'
import { isBuildingKey } from '../savedBuildings/contract'

// Public browsing's permissive ID fallback remains unchanged. Creation requires
// an exact property value and then a successful canonical read of that same key.
export const creationCandidate = (features: MapGeoJSONFeature[]) => {
  const buildings = features.filter(isEnergymapBuildingFeature)
  if (!buildings.length) return { kind: 'empty' } as const
  if (
    buildings.some(
      (feature) => !isBuildingKey(feature.properties?.building_key)
    )
  )
    return { kind: 'invalid' } as const
  const keys = new Set(
    buildings.map((feature) => feature.properties.building_key as string)
  )
  return keys.size === 1
    ? { kind: 'candidate' as const, key: [...keys][0] }
    : { kind: 'ambiguous' as const }
}

// One public confirmation lane for map now and lookup later. Pending selection
// stays separate from any active private draft or navigation decision.
export class CanonicalSelectionLane {
  private generation = 0
  private request: AbortController | null = null
  clear = () => {
    this.generation++
    this.request?.abort()
    this.request = null
  }
  select = async ({
    origin,
    buildingKey,
  }: {
    origin: string
    buildingKey: string
  }) => {
    this.clear()
    const generation = this.generation
    const request = new AbortController()
    this.request = request
    const timeout = setTimeout(() => request.abort(), 15_000)
    try {
      const canonical = await fetchCanonicalBuilding({
        origin,
        buildingKey,
        signal: request.signal,
      })
      if (generation !== this.generation) return { status: 'stale' as const }
      return { status: 'confirmed' as const, canonical }
    } catch (error) {
      if (generation !== this.generation) return { status: 'stale' as const }
      return {
        status: 'error' as const,
        error:
          error instanceof CreationError
            ? error
            : new CreationError('unavailable'),
      }
    } finally { clearTimeout(timeout) }
  }
}
