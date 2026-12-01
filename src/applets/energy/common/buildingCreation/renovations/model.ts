import {
  RENOVATIONS_PATH,
  RENOVATION_CATEGORIES,
  renovationControl,
  type RenovationCategory,
  type RenovationControl,
  type RenovationDetail,
  type Renovations,
} from 'applets/energy/common/savedBuildings/utilities'
import type { DraftEntry } from '../controller'
import { dirtyPaths } from '../controller'
import type { WritablePath } from '../fields'
import { parsePersonalNumber } from '../systems/model'

export {
  RENOVATIONS_PATH,
  RENOVATION_CATEGORIES,
  renovationControl,
  type RenovationCategory,
  type RenovationControl,
  type RenovationDetail,
  type Renovations,
}

export const renovationCompleted = (
  renovations: Renovations | null | undefined,
  category: RenovationCategory
): boolean | null | undefined =>
  renovations === null || renovations?.[category] === null
    ? null
    : renovations?.[category]?.completed

export const renovationDetail = (
  renovations: Renovations | null | undefined,
  detail: RenovationDetail
): number | null | undefined =>
  renovations === null || renovations?.top_floor_insulation === null
    ? null
    : renovations?.top_floor_insulation?.[detail]

export const changeRenovationCompleted = ({
  renovations,
  category,
  value,
}: {
  renovations: Renovations | null | undefined
  category: RenovationCategory
  value: boolean | null | undefined
}): Renovations => {
  const section: Renovations =
    renovations === null
      ? Object.fromEntries(RENOVATION_CATEGORIES.map((key) => [key, null]))
      : { ...renovations }
  if (value === undefined) delete section[category]
  else if (value === null) section[category] = null
  else if (category === 'top_floor_insulation')
    section.top_floor_insulation = value
      ? { ...section.top_floor_insulation, completed: true }
      : { completed: false }
  else section[category] = { ...section[category], completed: value }
  return section
}

export const changeRenovationDetail = ({
  renovations,
  detail,
  value,
}: {
  renovations: Renovations | null | undefined
  detail: RenovationDetail
  value: number | null
}): Renovations => ({
  ...(renovations && typeof renovations === 'object' ? renovations : {}),
  top_floor_insulation: {
    ...((renovations?.top_floor_insulation &&
      typeof renovations.top_floor_insulation === 'object' &&
      renovations.top_floor_insulation) || { completed: true }),
    completed: true,
    [detail]: value,
  },
})

export const parseRenovationInput = ({
  detail,
  raw,
  year = new Date().getUTCFullYear(),
}: {
  detail: RenovationDetail
  raw: string
  year?: number
}): number | null | undefined => {
  const token = raw.trim()
  if (!token) return null
  if (detail === 'execution_year') {
    if (!/^[0-9]+$/.test(token)) return undefined
    const value = Number(token)
    return Number.isInteger(value) &&
      value >= 1 &&
      value <= year &&
      value <= 9999
      ? value
      : undefined
  }
  if (/[.,]$/.test(token) || token.length > 1024) return undefined
  const result = parsePersonalNumber(token)
  return result.kind === 'value' && result.value >= 0 ? result.value : undefined
}

export const invalidRenovationControls = (
  renovations: Renovations | null | undefined,
  year = new Date().getUTCFullYear()
): RenovationControl[] => {
  const insulation = renovations?.top_floor_insulation
  if (!insulation || typeof insulation !== 'object') return []
  const controls: RenovationControl[] = []
  const thickness = insulation.added_insulation_thickness_mm
  const executionYear = insulation.execution_year
  if (
    thickness != null &&
    (!Number.isFinite(thickness) ||
      thickness < 0 ||
      insulation.completed !== true)
  )
    controls.push(renovationControl('added_insulation_thickness_mm'))
  if (
    executionYear != null &&
    (!Number.isInteger(executionYear) ||
      executionYear < 1 ||
      executionYear > year ||
      executionYear > 9999 ||
      insulation.completed !== true)
  )
    controls.push(renovationControl('execution_year'))
  return controls
}

export const hasExplicitRenovationAnswer = (
  renovations: Renovations | null | undefined
) =>
  renovations === null ||
  (!!renovations &&
    RENOVATION_CATEGORIES.some(
      (category) =>
        Object.hasOwn(renovations, category) &&
        (renovations[category] === null ||
          Object.hasOwn(renovations[category] ?? {}, 'completed'))
    ))

export const renovationsCompletion = (entry: DraftEntry) => {
  const renovations = entry.baseline?.document.scenario_inputs.renovations
  const complete =
    entry.baselineStatus === 'present' &&
    !!entry.baseline &&
    !dirtyPaths(entry, [RENOVATIONS_PATH]).length &&
    !['pending', 'failed', 'conflict', 'outcome-unknown'].includes(
      entry.mutation
    ) &&
    hasExplicitRenovationAnswer(renovations)
  return {
    completeness: complete ? ('complete' as const) : ('incomplete' as const),
    missing_paths: complete ? [] : [RENOVATIONS_PATH],
    unavailable_paths: [] as readonly string[],
  }
}

export const RENOVATIONS_PATHS = [
  RENOVATIONS_PATH,
] as const satisfies readonly WritablePath[]
