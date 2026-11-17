import { useTranslate } from '@tolgee/react'
import { Box } from '#/common/style/theme'
import TText from '#/components/common/TText'
import {
  QUANTITY_KEYS,
  EQUIPMENT_KEYS,
  isKnownHvacChoice,
} from 'applets/energy/common/savedBuildings/hvac'
import type {
  SavedBuildingV3,
  SavedBuildingV5,
} from 'applets/energy/common/savedBuildings/schema'

// Personal-only preview for owner detail and reconciliation. No model/report mapping.
export const SavedSystemsInputs = ({
  document,
}: {
  document: SavedBuildingV3 | SavedBuildingV5
}) => {
  const { t } = useTranslate('energiakartta')
  const systems = document.scenario_inputs.systems
  const copy = (name: string) => (
    <TText ns="energiakartta" keyName={`systems.${name}`} />
  )
  const answer = (value: unknown) =>
    value === undefined
      ? copy('unanswered')
      : value === null
        ? copy('unknown')
        : typeof value === 'boolean'
          ? copy(value ? 'yes' : 'no')
          : String(value)
  const rows = QUANTITY_KEYS.map((key) => ({
    key,
    label: `quantity.${key}`,
    value:
      systems === null || systems?.heated_quantities === null
        ? null
        : systems?.heated_quantities?.[key],
  }))
  const choiceLabel = (
    group: 'heating' | 'cooling' | 'ventilation',
    code: string
  ) =>
    isKnownHvacChoice(group, code)
      ? t(`systems.option.${group}.${code.split(':').at(-1)}`)
      : t('systems.retained_choice', { code })
  const selection = (group: 'cooling' | 'ventilation') => {
    const value = systems?.[group]
    if (value?.kind === 'none') return copy('none')
    if (value == null) return answer(systems === null ? null : value)
    const codes =
      value.kind === 'selected' && 'code' in value ? [value.code] : value.codes
    return codes.map((code) => choiceLabel(group, code)).join(', ')
  }
  return (
    <Box component="section" sx={{ mt: 3 }}>
      <Box component="h2" sx={{ fontSize: '1rem' }}>
        {copy('heating')}
      </Box>
      <Box sx={{ mb: 2, color: '#555' }}>{copy('personal')}</Box>
      {systems?.heating?.sources.map((source) => (
        <Box key={source.source_id} sx={{ mb: 2 }}>
          {choiceLabel('heating', source.source_code)}
          {source.source_id === systems.heating?.primary_source_id && (
            <> · {copy('primary')}</>
          )}
          : {answer(source.share_percent)}
          {source.share_percent != null ? ' %' : ''}
        </Box>
      )) ?? answer(systems === null ? null : systems?.heating)}
      <Box component="dl" sx={{ m: 0 }}>
        {rows.map(({ key, label, value }) => (
          <Box key={key} sx={{ my: 1 }}>
            <Box component="dt">{copy(label)}</Box>
            <Box component="dd" sx={{ m: 0 }}>
              {answer(value)}
            </Box>
          </Box>
        ))}
        {(['cooling', 'ventilation'] as const).map((group) => (
          <Box key={group} sx={{ my: 1 }}>
            <Box component="dt">{copy(group)}</Box>
            <Box component="dd" sx={{ m: 0 }}>
              {selection(group)}
            </Box>
          </Box>
        ))}
        {EQUIPMENT_KEYS.map((key) => (
          <Box key={key} sx={{ my: 1 }}>
            <Box component="dt">{copy('equipment.' + key)}</Box>
            <Box component="dd" sx={{ m: 0 }}>
              {answer(
                systems === null || systems?.equipment === null
                  ? null
                  : systems?.equipment?.[key]
              )}
            </Box>
          </Box>
        ))}
      </Box>
      <Box sx={{ color: '#555', mt: 2 }}>{copy('disclaimer.equipment')}</Box>
    </Box>
  )
}
