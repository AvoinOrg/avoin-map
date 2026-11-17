import { UtilitiesCopy } from './UtilitiesCopy'
import { UTILITIES_PATH } from 'applets/energy/common/savedBuildings/utilities'
import { Box } from '#/common/style/theme'
import { Button } from '#/components/common/Button'
import { useCreationDraft } from 'applets/energy/common/buildingCreation/CreationProvider'
import { dirtyPaths } from 'applets/energy/common/buildingCreation/controller'
import SavedBuildingDetailView from 'applets/energy/components/SavedBuildingDetailView'
import { CreationCopy as Copy } from './CreationSections'

export const CreationRecovery = ({ buildingKey }: { buildingKey: string }) => {
  const { controller, draft } = useCreationDraft(buildingKey)
  if (
    !controller ||
    !draft ||
    !['conflict', 'outcome-unknown'].includes(draft.mutation)
  )
    return null
  const readback = controller.reconciliationStatus(buildingKey)
  return (
    <Box component="section" sx={{ mt: 3 }}>
      <Box role="alert">
        <Copy name={`error.${draft.mutation}`} />
      </Box>
      <Button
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
            </Box>
          )}
          {draft.mutation === 'conflict' || readback === 'different' ? (
            <>
              <Box component="p">
                <Copy name="reconcile_notice" />
                {dirtyPaths(draft).includes(UTILITIES_PATH) && (
                  <UtilitiesCopy name="reconcile_notice" />
                )}
              </Box>
              <Button
                onClick={() =>
                  controller.reconcile({
                    key: buildingKey,
                    keepEdits: dirtyPaths(draft),
                  })
                }
              >
                <Copy name="keep_edits" />
              </Button>
              <Button
                onClick={() =>
                  controller.reconcile({ key: buildingKey, keepEdits: [] })
                }
              >
                <Copy name="use_current" />
              </Button>
            </>
          ) : (
            <>
              <Box component="p">
                <Copy
                  name={
                    readback === 'matching'
                      ? 'matching_outcome'
                      : 'unknown_remains'
                  }
                />
              </Box>
              <Button
                disabled={readback !== 'matching'}
                onClick={() =>
                  controller.reconcile({ key: buildingKey, keepEdits: [] })
                }
              >
                <Copy name="adopt_outcome" />
              </Button>
            </>
          )}
        </>
      )}
    </Box>
  )
}
