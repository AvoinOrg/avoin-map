import { PERSONAL_SCHEMA_VERSION } from 'applets/energy/common/savedBuildings/representation'
import type { CreationController, DraftEntry } from './controller'
import { renovationsCompletion } from './renovations/model'

export const isCreationReportReady = (
  draft: DraftEntry | undefined,
  controller: CreationController | null
) => {
  const observation = draft?.observation
  const baseline = draft?.baseline
  if (
    !controller ||
    !draft ||
    !baseline ||
    draft.baselineStatus !== 'present' ||
    draft.ownerReadPending ||
    draft.error ||
    !['idle', 'accepted'].includes(draft.mutation) ||
    !observation?.fence ||
    observation.fence.operation ||
    observation.result !== baseline ||
    controller.scope.detail(controller.origin, draft.buildingKey)
      ?.observation !== observation
  )
    return false
  try {
    controller.scope.lease()
  } catch {
    return false
  }

  const {
    building_key,
    schema_version,
    document_schema_version,
    input_status,
  } = baseline.document
  // The owner-read parser has already validated the strong ETag carried by baseline.
  return (
    building_key === draft.buildingKey &&
    schema_version === PERSONAL_SCHEMA_VERSION &&
    document_schema_version === PERSONAL_SCHEMA_VERSION &&
    input_status.property.completeness === 'complete' &&
    input_status.systems.completeness === 'complete' &&
    renovationsCompletion(draft).completeness === 'complete'
  )
}
