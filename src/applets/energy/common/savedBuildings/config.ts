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

export const buildingApiRowSpace = (origin: string) => {
  const resolved = resolveBuildingApiOrigin(origin)
  return [
    'http://localhost:6903',
    'http://127.0.0.1:6903',
    'http://172.17.0.1:6903',
  ].includes(resolved)
    ? 'http://localhost:6903'
    : resolved
}
