import {
  RENOVATIONS_PATH,
  UTILITIES_PATH,
  type RenovationControl,
  type UtilitiesControl,
} from '../../savedBuildings/utilities'
import {
  SYSTEMS_PATH,
  type Systems,
  type QUANTITY_KEYS,
} from '../../savedBuildings/hvac'
import type { WritablePath } from '../fields'
export type SystemsControl =
  | `${typeof SYSTEMS_PATH}:share:${string}`
  | `${typeof SYSTEMS_PATH}:source:${string}`
  | `${typeof SYSTEMS_PATH}:quantity:${(typeof QUANTITY_KEYS)[number]}`
  | `${typeof SYSTEMS_PATH}:primary`
  | `${typeof SYSTEMS_PATH}:cooling`
  | `${typeof SYSTEMS_PATH}:ventilation`
export type ControlKey =
  | WritablePath
  | SystemsControl
  | UtilitiesControl
  | RenovationControl
export const controlOwner = (key: ControlKey): WritablePath =>
  key.startsWith(UTILITIES_PATH + '.')
    ? UTILITIES_PATH
    : key.startsWith(RENOVATIONS_PATH + '.')
      ? RENOVATIONS_PATH
      : key.startsWith(SYSTEMS_PATH + ':')
        ? SYSTEMS_PATH
        : (key as WritablePath)
export const shareControl = (id: string): SystemsControl =>
  `${SYSTEMS_PATH}:share:${id}`
export const sourceControl = (id: string): SystemsControl =>
  `${SYSTEMS_PATH}:source:${id}`
export const submittedControl = ({
  location,
  systems,
}: {
  location: unknown[]
  systems?: Systems | null
}): SystemsControl | null => {
  const parts = location.slice(location.indexOf('systems') + 1)
  if (
    parts[0] === 'heating' &&
    parts[1] === 'sources' &&
    typeof parts[2] === 'number'
  ) {
    const source = systems?.heating?.sources[parts[2]]
    if (source)
      return parts[3] === 'share_percent'
        ? shareControl(source.source_id)
        : sourceControl(source.source_id)
  }
  if (
    parts[0] === 'heated_quantities' &&
    [
      'total_area_m2',
      'total_volume_m3',
      'residential_area_m2',
      'residential_volume_m3',
    ].includes(String(parts[1]))
  )
    return `${SYSTEMS_PATH}:quantity:${parts[1]}` as SystemsControl
  if (parts[0] === 'cooling' || parts[0] === 'ventilation')
    return `${SYSTEMS_PATH}:${parts[0]}`
  if (parts[0] === 'heating' && parts[1] === 'primary_source_id')
    return `${SYSTEMS_PATH}:primary`
  return null
}
