import { useEffect } from 'react'
import { useMapStore } from '#/common/store/mapStore'
import { useMapInstanceStore } from '#/common/store/mapStore/mapInstanceStore'
import type { CanonicalBuildingV1 } from 'applets/energy/common/savedBuildings/schema'
import type { BuildingResult } from '#/common/search/unifiedSearch/types'
import {
  ENERGYMAP_BUILDING_POLYGONS_SOURCE_ID as source,
  ENERGYMAP_BUILDING_POLYGONS_SOURCE_LAYER as sourceLayer,
  ENERGYMAP_BUILDING_POLYGONS_LAYER_MIN_ZOOM,
  ENERGYMAP_BUILDING_POLYGONS_SOURCE_MAX_ZOOM,
} from 'applets/energy/layers/buildingSource'

export const selectionLocation = (
  canonical: CanonicalBuildingV1,
  candidate?: BuildingResult
) => {
  const location = canonical.location
  if (
    location &&
    Number.isFinite(location.longitude) &&
    Number.isFinite(location.latitude) &&
    Math.abs(location.longitude) <= 180 &&
    Math.abs(location.latitude) <= 90
  )
    return [location.longitude, location.latitude] as [number, number]
  if (
    candidate?.building_key !== canonical.building_key ||
    candidate.geometry_state !== 'validated_wgs84' ||
    !candidate.geometry
  )
    return null
  // Discovery geometry has passed the WGS84 wire contract. Its bounds centre
  // is only a camera target; canonical identity and map styling still use the key.
  const geometry = candidate.geometry
  const points =
    geometry.type === 'Point'
      ? [geometry.coordinates]
      : geometry.type === 'Polygon'
        ? geometry.coordinates.flat()
        : geometry.coordinates.flat(2)
  if (!points.length) return null
  let west = Infinity,
    east = -Infinity,
    south = Infinity,
    north = -Infinity
  for (const [longitude, latitude] of points) {
    if (
      !Number.isFinite(longitude) ||
      !Number.isFinite(latitude) ||
      Math.abs(longitude) > 180 ||
      Math.abs(latitude) > 90
    )
      return null
    west = Math.min(west, longitude)
    east = Math.max(east, longitude)
    south = Math.min(south, latitude)
    north = Math.max(north, latitude)
  }
  return [(west + east) / 2, (south + north) / 2] as [number, number]
}
// A promoted key is enough for styling. Never fabricate a rendered polygon.
export const useSelectionMap = ({
  canonical,
  candidate,
  revision,
}: {
  canonical: CanonicalBuildingV1 | null
  candidate?: BuildingResult
  revision: unknown
}) => {
  const map = useMapInstanceStore((state) => state._map)
  const key = canonical?.building_key
  useEffect(() => {
    if (!map || !key) return
    let active = true
    const target = { source, sourceLayer, id: key }
    const apply = () => {
      if (active && map.getStyle() && map.getSource(source))
        map.setFeatureState(target, { selected: true })
    }
    apply()
    map.on('sourcedata', apply)
    map.on('styledata', apply)
    return () => {
      active = false
      map.off('sourcedata', apply)
      map.off('styledata', apply)
      // Preserve an exact public selection on route exit; clear only our retired key.
      const publicSelected = useMapStore
        .getState()
        .selectedFeatures.some(
          (feature) =>
            feature.source === source &&
            feature.sourceLayer === sourceLayer &&
            feature.properties?.building_key === key
        )
      if (!publicSelected && map.getStyle() && map.getSource(source))
        map.setFeatureState(target, { selected: false })
    }
  }, [map, key, revision])
  useEffect(() => {
    if (!map || !canonical) return
    const point = selectionLocation(canonical, candidate)
    if (point)
      map.flyTo({
        center: point,
        zoom: Math.min(
          ENERGYMAP_BUILDING_POLYGONS_SOURCE_MAX_ZOOM,
          Math.max(15, ENERGYMAP_BUILDING_POLYGONS_LAYER_MIN_ZOOM, map.getZoom())
        ),
        essential: false,
      })
  }, [map, canonical, candidate])
}
