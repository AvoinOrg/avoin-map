import { resolveBuildingApiOrigin } from 'applets/energy/common/savedBuildings/config'

export const getCreationCanonicalOrigin = () => {
  try {
    return resolveBuildingApiOrigin(
      process.env.PUBLIC_ENERGY_CANONICAL_API_ORIGIN
    )
  } catch {
    return null
  }
}
