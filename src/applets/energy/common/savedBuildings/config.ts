import { SavedBuildingError } from './errors'

export const resolveBuildingApiOrigin = (origin?: string) => {
  const value = origin?.trim()
  try {
    if (
      !value ||
      /[\\\s?#]/.test(value) ||
      !/^https?:\/\/[^/]+\/?$/i.test(value)
    )
      throw new Error()
    const url = new URL(value)
    if (url.username || url.password || url.pathname !== '/') throw new Error()
    return url.origin
  } catch {
    throw new SavedBuildingError('configuration')
  }
}

export const getBuildingApiOrigin = () => {
  let origin: string | undefined
  try {
    origin = process.env.PUBLIC_ENERGY_BUILDING_API_ORIGIN
  } catch {
    /* optional browser define */
  }
  return resolveBuildingApiOrigin(origin)
}
