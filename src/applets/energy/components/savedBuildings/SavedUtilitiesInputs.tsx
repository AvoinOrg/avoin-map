import { Box } from '#/common/style/theme'
import {
  UTILITIES_PATH,
  UTILITY_FIELDS,
  utilityValue,
  type Utilities,
} from 'applets/energy/common/savedBuildings/utilities'
import { formatPersonalNumber } from 'applets/energy/common/savedBuildings/personalValue'
import { UtilitiesCopy } from 'applets/energy/components/buildingCreation/UtilitiesCopy'

export const SavedUtilitiesInputs = ({
  utilities,
}: {
  utilities: Utilities | null | undefined
}) => (
  <Box component="section" sx={{ mt: 3 }} data-testid="energy-saved-utilities">
    <Box component="h2" sx={{ fontSize: '1rem' }}>
      <UtilitiesCopy name="title" />
    </Box>
    <Box component="p">
      <UtilitiesCopy name="personal_notice" />
    </Box>
    <Box component="dl" sx={{ m: 0 }}>
      {UTILITY_FIELDS.map((field) => {
        const value = utilityValue(utilities, field)
        return (
          <Box key={UTILITIES_PATH + field.name} sx={{ mb: 2 }}>
            <Box component="dt">
              <UtilitiesCopy name={`field.${field.name}`} />
            </Box>
            <Box component="dd" sx={{ m: 0 }}>
              {value === undefined ? (
                <UtilitiesCopy name="status.missing" />
              ) : value === null ? (
                <UtilitiesCopy name="status.unknown" />
              ) : (
                `${formatPersonalNumber(value)}${field.unit ? ' ' + field.unit : ''}`
              )}
            </Box>
          </Box>
        )
      })}
    </Box>
  </Box>
)
