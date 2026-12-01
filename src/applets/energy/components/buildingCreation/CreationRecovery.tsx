import { UtilitiesCopy } from './UtilitiesCopy'
import { RenovationsCopy } from './RenovationsCopy'
import {
  RENOVATIONS_PATH,
  UTILITIES_PATH,
} from 'applets/energy/common/savedBuildings/utilities'
import { Box } from '#/common/style/theme'
import { Button } from '#/components/common/Button'
import { useCreationDraft } from 'applets/energy/common/buildingCreation/CreationProvider'
import { dirtyPaths } from 'applets/energy/common/buildingCreation/controller'
import SavedBuildingDetailView from 'applets/energy/components/SavedBuildingDetailView'
import { SavedRenovationsInputs } from 'applets/energy/components/savedBuildings/SavedRenovationsInputs'
import { CreationCopy as Copy } from './CreationSections'

export const CreationRecovery = ({ buildingKey }: { buildingKey: string }) => {
  const { controller, draft } = useCreationDraft(buildingKey)
  if (
    !controller ||
    !draft ||
    !['conflict', 'outcome-unknown'].includes(draft.mutation)
  )
    return null
  const canReconcile = controller.canReconcile(buildingKey)
  const affected = draft.recoverySection
    ? controller.registration(draft.recoverySection)?.paths
    : undefined
  const keepEdits = affected ?? dirtyPaths(draft)
  return (
    <Box component="section" sx={{ mt: 3 }}>
      <Box role="alert">
        <Copy name={`error.${draft.error?.kind ?? draft.mutation}`} />
      </Box>
      <Button
        disabled={draft.ownerReadPending}
        onClick={() => void controller.reloadForReconciliation(buildingKey)}
      >
        <Copy name="read_current" />
      </Button>
      {draft.reconciliation && (
        <>
          {draft.reconciliation === 'absent' ? (
            <Box component="p">
              <Copy name="current_absent" />
            </Box>
          ) : (
            <Box component="details">
              <Box component="summary">
                <Copy name="current_saved" />
              </Box>
              <SavedBuildingDetailView
                document={draft.reconciliation.document}
              />
              <SavedRenovationsInputs
                renovations={
                  draft.reconciliation.document.scenario_inputs.renovations
                }
              />
            </Box>
          )}
          {draft.mutation === 'conflict' ? (
            <>
              <Box component="p">
                <Copy name="reconcile_notice" />
                {dirtyPaths(draft).includes(UTILITIES_PATH) && (
                  <UtilitiesCopy name="reconcile_notice" />
                )}
                {dirtyPaths(draft).includes(RENOVATIONS_PATH) && (
                  <RenovationsCopy name="reconcile_notice" />
                )}
              </Box>
              <Button
                disabled={!canReconcile}
                onClick={() =>
                  void controller
                    .reconcile({
                      key: buildingKey,
                      keepEdits,
                    })
                    .catch(() => {})
                }
              >
                <Copy name="keep_edits" />
              </Button>
              <Button
                disabled={!canReconcile}
                onClick={() =>
                  void controller
                    .reconcile({ key: buildingKey, keepEdits: [] })
                    .catch(() => {})
                }
              >
                <Copy name="use_current" />
              </Button>
            </>
          ) : (
            <Box component="p">
              <Copy name="unknown_remains" />
            </Box>
          )}
        </>
      )}
    </Box>
  )
}
