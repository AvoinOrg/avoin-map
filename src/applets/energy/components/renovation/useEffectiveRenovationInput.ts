import { useEffect } from 'react'
import { useCreationDraft } from 'applets/energy/common/buildingCreation/CreationProvider'
import {
  createPreview,
  type DraftEntry,
} from 'applets/energy/common/buildingCreation/controller'
import { useSavedBuilding } from 'applets/energy/common/savedBuildings/queries'
import { useSavedBuildings } from 'applets/energy/common/savedBuildings/SavedBuildingsProvider'
import type { SavedBuilding } from 'applets/energy/common/savedBuildings/schema'
import type { EnergymapSelectedBuilding } from 'applets/energy/common/types'
import {
  effectiveContextFromSavedBuilding,
  heatingSignalFromSavedBuilding,
  resolveRenovationInputs,
} from 'applets/energy/common/renovation/input'
import type { InputResolution } from 'applets/energy/common/renovation/types'

export type RenovationReadState =
  | 'public'
  | 'saved'
  | 'draft'
  | 'retained'
  | 'pending'
  | 'failed'
const inputFields = [
  'main_purpose',
  'construction_year',
  'heating_energy_source',
  'heating_method',
  'floor_area',
]

// Query ownership is fenced by the existing provider. This seam never merges
// private values into a tile and never treats an unresolved read as absence.
export const resolveEffectiveRenovationInput = ({
  selectedBuilding,
  status,
  document,
  errorKind,
  draft,
  configured = true,
}: {
  selectedBuilding: EnergymapSelectedBuilding | null
  status: 'loading' | 'authenticated' | 'unauthenticated'
  document?: SavedBuilding | null
  errorKind?: string
  draft?: DraftEntry
  configured?: boolean
}): { input: InputResolution; readState: RenovationReadState } => {
  const unavailable = (
    readState: 'pending' | 'failed'
  ): ReturnType<typeof resolveEffectiveRenovationInput> => ({
    input: { status: 'unavailable', reasons: [{ code: 'missing-input' }] },
    readState,
  })
  if (status === 'loading') return unavailable('pending')
  if (status === 'unauthenticated')
    return {
      input: resolveRenovationInputs({ selectedBuilding }),
      readState: 'public',
    }
  if (errorKind && !['network', 'unavailable', 'not-found'].includes(errorKind))
    return unavailable('failed')
  const key = selectedBuilding?.buildingKey
  if (document && document.building_key !== key)
    return {
      input: {
        status: 'unavailable',
        reasons: [{ code: 'identity-mismatch' }],
      },
      readState: 'failed',
    }
  if (draft && draft.buildingKey !== key)
    return {
      input: {
        status: 'unavailable',
        reasons: [{ code: 'identity-mismatch' }],
      },
      readState: 'failed',
    }
  if (draft) {
    // A retained editor entry is not a substitute for a current owner read.
    // The hook rebases it through the controller; hide old outputs until then.
    if (!document && errorKind !== 'not-found' && document !== null)
      return unavailable(errorKind ? 'failed' : 'pending')
    if (['pending', 'outcome-unknown', 'conflict'].includes(draft.mutation))
      return unavailable(draft.mutation === 'pending' ? 'pending' : 'failed')
    if (errorKind === 'not-found' || document === null) {
      if (draft.baselineStatus !== 'absent') return unavailable('pending')
      if (!createPreview(draft).unsaved)
        return {
          input: resolveRenovationInputs({ selectedBuilding }),
          readState: 'public',
        }
    } else if (
      document &&
      draft.baseline?.document !== document &&
      !(
        draft.baseline?.document.saved_id === document.saved_id &&
        draft.baseline.document.revision > document.revision
      )
    )
      return unavailable('pending')
    if (!['present', 'absent'].includes(draft.baselineStatus))
      return unavailable(
        draft.baselineStatus === 'loading' ? 'pending' : 'failed'
      )
    const invalidFields = inputFields.filter(
      (field) =>
        draft.buffers?.[
          `overrides.${field}` as keyof NonNullable<DraftEntry['buffers']>
        ]?.invalid
    )
    if (invalidFields.length)
      return {
        input: {
          status: 'unavailable',
          reasons: invalidFields.map((field) => ({
            code: 'invalid-input',
            field,
          })),
        },
        readState: 'draft',
      }
    const preview = createPreview(draft)
    const heating = draft.baseline
      ? heatingSignalFromSavedBuilding(draft.baseline.document)
      : undefined
    const currentHeating =
      heating &&
      (['heating_energy_source', 'heating_method'] as const).every(
        (field) =>
          heating.snapshot[field as keyof typeof heating.snapshot] ===
          preview.details[field]
      )
        ? heating
        : undefined
    return {
      readState: preview.unsaved
        ? 'draft'
        : draft.baselineStatus === 'present'
          ? errorKind
            ? 'retained'
            : 'saved'
          : 'public',
      input: resolveRenovationInputs({
        selectedBuilding,
        effectiveContext: {
          buildingKey: draft.buildingKey,
          details: preview.details,
          fieldProvenance: preview.provenance,
          sourceAvailability:
            draft.canonical?.source_availability ??
            draft.baseline?.document.source_availability ??
            {},
        },
        // An edited raw dependency invalidates the hint; never rebind it.
        currentHeating,
      }),
    }
  }
  if (document)
    return {
      readState: errorKind ? 'retained' : 'saved',
      input: resolveRenovationInputs({
        selectedBuilding,
        effectiveContext: effectiveContextFromSavedBuilding(document),
        currentHeating: heatingSignalFromSavedBuilding(document),
      }),
    }
  if (errorKind === 'not-found' || (document === null && !errorKind))
    return {
      input: resolveRenovationInputs({ selectedBuilding }),
      readState: 'public',
    }
  return unavailable(errorKind || !configured ? 'failed' : 'pending')
}

export const useEffectiveRenovationInput = (
  selectedBuilding: EnergymapSelectedBuilding | null
) => {
  const { scope, origin, status } = useSavedBuildings()
  const key = selectedBuilding?.buildingKey ?? null
  const saved = useSavedBuilding(key)
  const { controller, draft } = useCreationDraft(key)
  const observation =
    saved.error?.kind === 'not-found'
      ? 'absent'
      : !saved.error || ['network', 'unavailable'].includes(saved.error.kind)
        ? saved.data
        : undefined
  useEffect(() => {
    if (controller && key && draft && observation)
      controller.rebaseBaseline({ key, result: observation })
  }, [controller, key, draft, observation])
  return {
    ...resolveEffectiveRenovationInput({
      selectedBuilding,
      status,
      document: scope && origin ? saved.data?.document : undefined,
      errorKind: saved.error?.kind,
      draft: scope && origin ? draft : undefined,
      configured: saved.configured,
    }),
    identity: JSON.stringify([key, scope?.identity ?? status, origin]),
  }
}
