import { Box } from '#/common/style/theme'
import {
  RENOVATION_CATEGORIES,
  renovationControl,
  type Renovations,
} from 'applets/energy/common/savedBuildings/utilities'
import {
  renovationCompleted,
  renovationDetail,
} from 'applets/energy/common/buildingCreation/renovations/model'
import { formatPersonalNumber } from 'applets/energy/common/savedBuildings/personalValue'
import { RenovationsCopy } from 'applets/energy/components/buildingCreation/RenovationsCopy'

export const SavedRenovationsInputs = ({
  renovations,
}: {
  renovations: Renovations | null | undefined
}) => (
  <Box
    component="section"
    sx={{ mt: 3 }}
    data-testid="energy-saved-renovations"
  >
    <Box component="h2" sx={{ fontSize: '1rem' }}>
      <RenovationsCopy name="title" />
    </Box>
    <Box component="p">
      <RenovationsCopy name="saved_notice" />
    </Box>
    <Box component="dl" sx={{ m: 0 }}>
      {RENOVATION_CATEGORIES.map((category) => {
        const completed = renovationCompleted(renovations, category)
        return (
          <Box key={category} sx={{ mb: 2 }}>
            <Box component="dt">
              <RenovationsCopy name={`category.${category}`} />
            </Box>
            <Box component="dd" sx={{ m: 0 }}>
              <RenovationsCopy
                name={`state.${
                  completed === undefined
                    ? 'unanswered'
                    : completed === null
                      ? 'unknown'
                      : completed
                        ? 'completed'
                        : 'no_work'
                }`}
              />
            </Box>
            {category === 'top_floor_insulation' && completed === true && (
              <Box component="dl" sx={{ m: 0, pl: 2 }}>
                {(
                  ['added_insulation_thickness_mm', 'execution_year'] as const
                ).map((detail) => {
                  const value = renovationDetail(renovations, detail)
                  return (
                    <Box key={renovationControl(detail)} sx={{ mt: 1 }}>
                      <Box component="dt">
                        <RenovationsCopy name={`field.${detail}`} />
                      </Box>
                      <Box component="dd" sx={{ m: 0 }}>
                        {value === undefined ? (
                          <RenovationsCopy name="state.unanswered" />
                        ) : value === null ? (
                          <RenovationsCopy name="state.unknown" />
                        ) : (
                          <>
                            {formatPersonalNumber(value)}{' '}
                            <RenovationsCopy
                              name={`unit.${
                                detail === 'execution_year' ? 'year' : 'mm'
                              }`}
                            />
                          </>
                        )}
                      </Box>
                    </Box>
                  )
                })}
              </Box>
            )}
          </Box>
        )
      })}
    </Box>
  </Box>
)
