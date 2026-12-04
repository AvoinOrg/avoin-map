import React from 'react'
import { useTranslate } from '@tolgee/react'

import { Box } from '#/common/style/theme'
import type { DropDownValueChangeEvent } from '#/components/common/DropDownSelect'
import DropDownSelectInset from '#/components/common/DropDownSelectInset'
import DropDownSelectWithLabel from '#/components/common/DropDownSelectWithLabel'
import SwitchWithLabel from '#/components/common/SwitchWithLabel'
import { IconButton } from '#/components/common/Button'
import { OnboardingPanel } from '#/components/common/Onboarding/OnboardingPanel'
import TText from '#/components/common/TText'
import { InfoCircle } from '#/components/icons'
import type { SelectOption } from '#/common/types/general'
import { useMapControlHelpEnabled } from '#/components/Map/MapControlAnchorContext'
import {
  ENERGYMAP_BUILDING_TYPE_CODES,
  ENERGYMAP_BUILDING_TYPE_FILTER_ALL,
  ENERGYMAP_CONSTRUCTION_DECADE_OPTIONS,
  ENERGYMAP_CONSTRUCTION_YEAR_FILTER_ANY,
} from '../layers/buildingPolygonsLayerConf'
import type { EnergymapBuildingTypeFilter } from '../layers/buildingPolygonsLayerConf'
import { useAppletStore } from '../state/appletStore'
import { useEnergyStandaloneHelp } from './help/EnergyHomeHelp'

const CONTROL_TEXT_SX = {
  minWidth: 0,
  color: '#111111',
  fontSize: '0.5625rem',
  fontWeight: 400,
  lineHeight: '0.875rem',
  letterSpacing: '0.1em',
  whiteSpace: 'normal',
  overflowWrap: 'break-word',
}

const DROPDOWN_LABEL_SX = {
  color: '#111111',
  fontSize: '0.625rem',
  fontWeight: 700,
  lineHeight: '1.125rem',
  letterSpacing: '0.1em',
}

const SWITCH_SX = {
  width: '100%',
}

const HELP_SWITCH_SX = {
  ...SWITCH_SX,
  minWidth: 0,
  flex: '1 1 auto',
}

const SWITCH_CONTROL_SX = {
  '& .MuiSwitch-switchBase.Mui-checked + .MuiSwitch-track': {
    backgroundColor: '#075CFF',
  },
}

const SWITCH_LABEL_SX = {
  ...CONTROL_TEXT_SX,
  ml: '0.625rem',
}

const DecadeHelp = ({
  mode,
  decade,
  anchor,
}: {
  mode: 'from' | 'only'
  decade: number
  anchor: HTMLInputElement | null
}) => {
  const { t } = useTranslate('energiakartta')
  const [trigger, setTrigger] = React.useState<HTMLButtonElement | null>(null)
  const help = useEnergyStandaloneHelp(`decade-${mode}`)
  const range = `${decade} -${decade + 9}`

  return (
    <>
      <IconButton
        ref={setTrigger}
        type="button"
        size="small"
        aria-label={t(`onboarding.decade.${mode}.replay_label`)}
        onClick={help.start}
        sx={{ width: 30, minWidth: 30, height: 30, color: '#111111' }}
      >
        <InfoCircle sx={{ width: 18, height: 18 }} />
      </IconButton>
      <OnboardingPanel
        open={help.open}
        anchor={anchor}
        returnFocus={trigger}
        helpOwner={`decade-${mode}`}
        label={t(`onboarding.decade.${mode}.label`)}
        side="left"
        align="start"
        onDismiss={help.dismiss}
        onTargetLost={help.dismiss}
      >
        <TText
          ns="energiakartta"
          keyName={`onboarding.decade.${mode}.body`}
          params={{ decade: range }}
        />
      </OnboardingPanel>
    </>
  )
}

const BackgroundBuildingFiltersAccordionContent = () => {
  const helpEnabled = useMapControlHelpEnabled()
  const disabled = useAppletStore(
    (state) => state.effectiveGeography !== 'buildings'
  )
  const { t } = useTranslate('energiakartta')
  const buildingTypeFilter = useAppletStore((state) => state.buildingTypeFilter)
  const selectedConstructionDecade = useAppletStore(
    (state) => state.selectedConstructionDecade
  )
  const showBuildingsFromSelectedDecade = useAppletStore(
    (state) => state.showBuildingsFromSelectedDecade
  )
  const showOnlySelectedDecade = useAppletStore(
    (state) => state.showOnlySelectedDecade
  )
  const setBuildingTypeFilter = useAppletStore(
    (state) => state.setBuildingTypeFilter
  )
  const setSelectedConstructionDecade = useAppletStore(
    (state) => state.setSelectedConstructionDecade
  )
  const setShowBuildingsFromSelectedDecade = useAppletStore(
    (state) => state.setShowBuildingsFromSelectedDecade
  )
  const setShowOnlySelectedDecade = useAppletStore(
    (state) => state.setShowOnlySelectedDecade
  )
  const [fromSwitch, setFromSwitch] = React.useState<HTMLInputElement | null>(
    null
  )
  const [onlySwitch, setOnlySwitch] = React.useState<HTMLInputElement | null>(
    null
  )

  const buildingTypeOptions = React.useMemo<SelectOption[]>(
    () => [
      {
        value: ENERGYMAP_BUILDING_TYPE_FILTER_ALL,
        label: t('sidebar.background_filters.building_types.all'),
      },
      ...ENERGYMAP_BUILDING_TYPE_CODES.map((code) => ({
        value: code,
        label: t(`sidebar.background_filters.building_types.${code}`),
      })),
    ],
    [t]
  )

  const decadeOptions = React.useMemo<SelectOption[]>(
    () => [
      {
        value: ENERGYMAP_CONSTRUCTION_YEAR_FILTER_ANY,
        label: t('sidebar.background_filters.construction_year.any'),
      },
      ...ENERGYMAP_CONSTRUCTION_DECADE_OPTIONS.map((option) => ({
        value: option.value,
        label: option.label,
      })),
    ],
    [t]
  )
  const constructionDecadeSelectValue =
    selectedConstructionDecade == null
      ? ENERGYMAP_CONSTRUCTION_YEAR_FILTER_ANY
      : String(selectedConstructionDecade)
  const hasSelectedConstructionDecade = selectedConstructionDecade != null

  const handleBuildingTypeChange = (event: DropDownValueChangeEvent) => {
    setBuildingTypeFilter(event.target.value as EnergymapBuildingTypeFilter)
  }

  const handleConstructionDecadeChange = (event: DropDownValueChangeEvent) => {
    const selectedValue = event.target.value

    if (selectedValue === ENERGYMAP_CONSTRUCTION_YEAR_FILTER_ANY) {
      setSelectedConstructionDecade(null)
      return
    }

    const selectedDecade = Number(selectedValue)

    if (Number.isNaN(selectedDecade)) {
      return
    }

    setSelectedConstructionDecade(selectedDecade)
  }

  const fromSwitchControl = (
    <SwitchWithLabel
      inputRef={helpEnabled ? setFromSwitch : undefined}
      checked={showBuildingsFromSelectedDecade}
      ariaLabel={t(
        'sidebar.background_filters.construction_year.show_from_decade'
      )}
      inputProps={{ role: 'switch' }}
      onChange={(event) =>
        setShowBuildingsFromSelectedDecade(event.target.checked)
      }
      disabled={disabled || !hasSelectedConstructionDecade}
      sx={helpEnabled ? HELP_SWITCH_SX : SWITCH_SX}
      controlSx={SWITCH_CONTROL_SX}
      labelSx={SWITCH_LABEL_SX}
    >
      {t('sidebar.background_filters.construction_year.show_from_decade')}
    </SwitchWithLabel>
  )
  const onlySwitchControl = (
    <SwitchWithLabel
      inputRef={helpEnabled ? setOnlySwitch : undefined}
      checked={showOnlySelectedDecade}
      ariaLabel={t(
        'sidebar.background_filters.construction_year.show_only_decade'
      )}
      inputProps={{ role: 'switch' }}
      onChange={(event) => setShowOnlySelectedDecade(event.target.checked)}
      disabled={disabled || !hasSelectedConstructionDecade}
      sx={helpEnabled ? HELP_SWITCH_SX : SWITCH_SX}
      controlSx={SWITCH_CONTROL_SX}
      labelSx={SWITCH_LABEL_SX}
    >
      {t('sidebar.background_filters.construction_year.show_only_decade')}
    </SwitchWithLabel>
  )

  return (
    <Box
      sx={{
        pt: '2.375rem',
        pb: '2.875rem',
        px: '0.25rem',
        display: 'flex',
        flexDirection: 'column',
        gap: '1.625rem',
      }}
    >
      <DropDownSelectWithLabel
        disabled={disabled}
        applyNegativeMargins
        value={buildingTypeFilter}
        options={buildingTypeOptions}
        onChange={handleBuildingTypeChange}
        label={t('sidebar.background_filters.building_types.label')}
        ariaLabel={t('sidebar.background_filters.building_types.aria_label')}
        headerSx={{
          px: '1rem',
          minHeight: '1.125rem',
          mb: '0.25rem',
        }}
        labelSx={DROPDOWN_LABEL_SX}
        selectSx={{
          '&.MuiOutlinedInput-root': {
            height: '1.25rem',
            backgroundColor: 'common.white',
            boxShadow: 'inset 0px 1px 2px 0px rgba(214, 214, 214, 0.3)',
          },
          '.MuiSelect-select': {
            minHeight: '1.125rem',
            py: '0 !important',
            fontSize: '0.625rem',
            letterSpacing: '0.1em',
          },
        }}
        typographySx={{
          whiteSpace: 'normal',
          overflowWrap: 'anywhere',
        }}
      />

      <DropDownSelectInset
        disabled={disabled}
        applyNegativeMargins
        value={constructionDecadeSelectValue}
        options={decadeOptions}
        onChange={handleConstructionDecadeChange}
        label={t('sidebar.background_filters.construction_year.label')}
        ariaLabel={t('sidebar.background_filters.construction_year.aria_label')}
        sx={{ gap: '1.875rem' }}
      />

      <Box
        sx={{
          display: 'flex',
          flexDirection: 'column',
          gap: '1.5rem',
          px: '0.25rem',
        }}
      >
        {helpEnabled ? (
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
            {fromSwitchControl}
            {!disabled &&
              hasSelectedConstructionDecade &&
              showBuildingsFromSelectedDecade && (
                <DecadeHelp
                  mode="from"
                  decade={selectedConstructionDecade}
                  anchor={fromSwitch}
                />
              )}
          </Box>
        ) : (
          fromSwitchControl
        )}
        {helpEnabled ? (
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
            {onlySwitchControl}
            {!disabled &&
              hasSelectedConstructionDecade &&
              showOnlySelectedDecade && (
                <DecadeHelp
                  mode="only"
                  decade={selectedConstructionDecade}
                  anchor={onlySwitch}
                />
              )}
          </Box>
        ) : (
          onlySwitchControl
        )}
      </Box>
    </Box>
  )
}

export default BackgroundBuildingFiltersAccordionContent
