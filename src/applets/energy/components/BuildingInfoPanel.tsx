import {
  ENERGY_CONSUMPTION_ANNUAL_HELP_KEY,
  EnergyConsumptionBasis,
  EnergyConsumptionSection,
  EnergyConsumptionQuantity,
  EnergyConsumptionValueTable,
  EnergyConsumptionValueRow,
} from 'applets/energy/components/EnergyConsumptionSection'
import RenovationTab, {
  type SavedReportWater,
} from 'applets/energy/components/renovation/RenovationTab'
import type { InputResolution } from 'applets/energy/common/renovation/types'
import type { RenovationController } from 'applets/energy/components/renovation/useRenovationController'
import type { RenovationReadState } from 'applets/energy/components/renovation/useEffectiveRenovationInput'
import { createWaterMissingItem } from 'applets/energy/common/buildingInfoMissingData'
import React from 'react'
import { Collapsible } from '@base-ui/react/collapsible'
import { useTranslate } from '@tolgee/react'

import { MAP_CONTROL_EDGE_GUTTER_PX } from '#/common/constants/map'
import { useLocaleFormatter } from '#/common/hooks/useLocaleFormatter'
import { useIsMobile } from '#/common/hooks/ui/useIsMobile'
import { BUILDING_INFO_MOBILE_PADDING_X } from 'applets/energy/common/layoutConstants'
import {
  Box,
  type AppSxProps,
  type AppTheme,
  toSxArray,
} from '#/common/style/theme'
import { Button, ButtonBase, IconButton } from '#/components/common/Button'
import AppTooltip from '#/components/common/AppTooltip'
import CustomAccordion from '#/components/common/CustomAccordion'
import CustomAccordionSummary from '#/components/common/CustomAccordionSummary'
import { NumberInputField } from '#/components/common/NumberInputField'
import SquishedSwitchWithLabel from '#/components/common/SquishedSwitchWithLabel'
import TText from '#/components/common/TText'
import InfoCircle from '#/components/icons/InfoCircle'
import QuestionCircleOutline from '#/components/icons/QuestionCircleOutline'
import { SidebarPanelExtensionPageContainer } from '#/components/Sidebar/SidebarPanelExtensionPageContainer'
import { SidebarPanelExtensionTabContainer } from '#/components/Sidebar/SidebarPanelExtensionTabContainer'
import {
  SidebarPanelExtensionTooltip as BuildingInfoTooltip,
  type SidebarPanelExtensionTooltipSide as BuildingInfoTooltipSide,
} from '#/components/Sidebar/SidebarPanelExtensionTooltip'
import { useNullableSidebarPanelExtensionTabsContext } from '#/components/Sidebar/SidebarPanelExtensionTabsContext'
import type {
  EnergymapBuildingInfoMissingData,
  EnergymapBuildingInfoConsumptionControls,
  EnergymapBuildingInfoEnergyBasis,
  EnergymapBuildingInfoEnergySelection,
  EnergymapBuildingInfoEnergySubmetricId,
  EnergymapEnergyMeasure,
  EnergymapBuildingInfoMetric,
  EnergymapBuildingInfoMetricValue,
  EnergymapBuildingInfoNote,
  EnergymapBuildingInfoPanel,
  EnergymapBuildingInfoPanelId,
  EnergymapBuildingInfoRow,
  EnergymapBuildingInfoScenario,
  EnergymapBuildingInfoSection,
  EnergymapBuildingInfoText,
  EnergymapBuildingInfoValue,
  EnergymapBuildingInfoValueStatus,
  EnergymapBuildingInfoPrimaryMetric,
  EnergymapBuildingInfoPrimaryMetricId,
} from '../common/buildingInfo'
import {
  getSelectedEnergyConsumption,
  normalizeEnergySubmetricSelection,
} from '../common/buildingInfo'
import {
  ENERGYMAP_BUILDING_INFO_PROVENANCE_CALCULATIONS,
  getEnergymapEffectiveWaterProjection,
  resolveEnergymapBuildingInfoProvenance,
  type EnergymapEffectiveWaterProjection,
} from '../common/buildingInfoProvenance'
import {
  getBuildingInfoModeForTabId,
  getBuildingInfoPanelIds,
  getBuildingInfoTabIdForMode,
  getBuildingInfoTabPanelIds,
  isBuildingInfoTabId,
  resolveEnergymapBuildingInfoTab,
} from '../common/buildingInfoPanelTopology'
import type {
  BuildingInfoDesktopMode,
  BuildingInfoTabId,
  EnergymapBuildingInfoDesktopPanelRow,
  EnergymapBuildingInfoPanelTopology,
  EnergymapBuildingInfoTabTopology,
} from '../common/buildingInfoPanelTopology'
import { deriveEnergymapBuildingInfoProvenanceSummary } from '../common/buildingInfoProvenanceSummary'
import { BuildingInfoProvenanceView } from './BuildingInfoProvenanceView'
import { BuildingInfoText } from './BuildingInfoText'
import {
  getValidManualResidentCount,
  normalizeResidentCountOnCommit,
} from '../common/waterResidentCount'

export type { BuildingInfoDesktopMode, BuildingInfoTabId }
export { BuildingInfoText } from './BuildingInfoText'
export {
  getBuildingInfoModeForTabId,
  getBuildingInfoPanelIds,
  getBuildingInfoTabIdForMode,
  getBuildingInfoTabPanelIds,
}

type BuildingInfoActionLabels = {
  close: string
  collapse: string
  overview: string
  renovation: string
}

type BuildingInfoTabPagesProps = {
  renovation?: {
    input: InputResolution
    readState: RenovationReadState
    controller: RenovationController
    identity: string
    savedWater?: SavedReportWater
    reportedUtilities?: React.ReactNode
  }
  reportIntro?: React.ReactNode
  reportBuildingDetails?: React.ReactNode
  additionalControls?: React.ReactNode
  missingData: EnergymapBuildingInfoMissingData | null
  locale: string
  topology: EnergymapBuildingInfoPanelTopology
  ariaLabels: BuildingInfoActionLabels
  activeTabId?: BuildingInfoTabId
  forceMobileLayout?: boolean
  isDesktopFullscreenLayout?: boolean
  onActiveTabChange?: (tabId: BuildingInfoTabId) => void
  onTabAnchorChange?: (
    tabId: BuildingInfoTabId,
    node: HTMLButtonElement | null
  ) => void
  onClose: () => void
  onCollapse: (tabId: BuildingInfoTabId) => void
}

type BuildingInfoEffectiveWaterProjectionChange = (
  projection?: EnergymapEffectiveWaterProjection
) => void

type BuildingInfoProvenanceDisclosureState =
  | 'closed'
  | 'pointerPending'
  | 'open'

type BuildingInfoEffectiveWaterProjectionContextValue = {
  onProjectionChange: BuildingInfoEffectiveWaterProjectionChange
  onEnergySelectionChange: (
    selection: EnergymapBuildingInfoEnergySelection
  ) => void
  provenanceDisclosureState: BuildingInfoProvenanceDisclosureState
  getProvenanceDisclosureState: () => BuildingInfoProvenanceDisclosureState
}

const BuildingInfoEffectiveWaterProjectionContext = React.createContext<
  BuildingInfoEffectiveWaterProjectionContextValue | undefined
>(undefined)

type BuildingInfoActionRailProps = {
  activeMode: BuildingInfoDesktopMode
  availableModes: readonly BuildingInfoDesktopMode[]
  isCollapsed: boolean
  orientation?: 'row' | 'column'
  ariaLabels: Pick<BuildingInfoActionLabels, 'overview' | 'renovation'>
  onModeChange: (mode: BuildingInfoDesktopMode) => void
  onModeAnchorChange?: (
    mode: BuildingInfoDesktopMode,
    node: HTMLButtonElement | null
  ) => void
}

type BuildingInfoInlineTooltipTriggerProps = Omit<
  React.HTMLAttributes<HTMLElement>,
  'color'
> & {
  ref?: React.Ref<HTMLElement>
}

type BuildingInfoTooltipClickEvent = React.MouseEvent<HTMLButtonElement> & {
  preventBaseUIHandler?: () => void
}

const STATUS_SX = {
  real: {
    color: '#111111',
  },
  estimate: {
    color: '#075cff',
  },
  missing: {
    color: '#767676',
    fontStyle: 'italic',
  },
  placeholder: {
    color: '#5f5f5f',
    fontStyle: 'italic',
    textDecorationLine: 'underline',
    textDecorationStyle: 'dotted',
    textDecorationColor: '#a347ff',
    textUnderlineOffset: '0.18em',
  },
} as const satisfies Record<EnergymapBuildingInfoValueStatus, object>

const PANEL_ACCENTS: Record<EnergymapBuildingInfoPanelId, string> = {
  energyConsumption: '#075cff',
  renovationRecommendations: '#a347ff',
  buildingDetails: '#075cff',
}

const PANEL_BACKGROUNDS: Record<EnergymapBuildingInfoPanelId, string> = {
  energyConsumption: '#fefdfd',
  renovationRecommendations: '#fafafa',
  buildingDetails: '#f4f4f4',
}

const RENOVATION_EFFECTIVENESS_BACKGROUND = '#f0f0f0'

const PANEL_CONTENT_WIDTHS: Record<EnergymapBuildingInfoPanelId, string> = {
  energyConsumption: '17.625rem',
  renovationRecommendations: '26.875rem',
  buildingDetails: '17.625rem',
}

const DESKTOP_HEADING_TOP = '7.375rem'
const DESKTOP_SECTION_BOTTOM_PADDING = '6.5rem'
const DESKTOP_HEADING_GRAPHIC_TOP = '3.125rem'
const DESKTOP_HEADING_DIVIDER_MARGIN_TOP = '0.75rem'
const SIDEBAR_ASSET_BASE = '/files/img/energiakartta/sidebar'

const BUILDING_INFO_ASSETS = {
  unavailableValue: `${SIDEBAR_ASSET_BASE}/building-info-unavailable-value.svg`,
  energyLightning: `${SIDEBAR_ASSET_BASE}/consumption-top-lightning.svg`,
  renovationIconCenter: `${SIDEBAR_ASSET_BASE}/building-info-renovation-icon-center.svg`,
  renovationIconArcLower: `${SIDEBAR_ASSET_BASE}/building-info-renovation-icon-arc-lower.svg`,
  renovationIconArcUpper: `${SIDEBAR_ASSET_BASE}/building-info-renovation-icon-arc-upper.svg`,
  renovationBuilding: `${SIDEBAR_ASSET_BASE}/building-info-renovation-building.svg`,
  renovationBuildingSmallA: `${SIDEBAR_ASSET_BASE}/building-info-renovation-building-small-a.svg`,
  renovationBuildingSmallB: `${SIDEBAR_ASSET_BASE}/building-info-renovation-building-small-b.svg`,
  warningBase: `${SIDEBAR_ASSET_BASE}/building-info-warning-base.svg`,
  warningLine: `${SIDEBAR_ASSET_BASE}/building-info-warning-line.svg`,
  warningDot: `${SIDEBAR_ASSET_BASE}/building-info-warning-dot.svg`,
} as const

const BUILDING_INFO_GRAPHIC_DIMENSIONS = {
  renovationBuilding: {
    width: 238.82421875,
    height: 300.0000305175781,
  },
  renovationBuildingSmallA: {
    width: 109.861328125,
    height: 138.0028076171875,
  },
  renovationBuildingSmallB: {
    width: 114.9908218383789,
    height: 138.00025939941406,
  },
} as const

type BuildingInfoGraphicDimensions =
  (typeof BUILDING_INFO_GRAPHIC_DIMENSIONS)[keyof typeof BUILDING_INFO_GRAPHIC_DIMENSIONS]

const RENOVATION_SCENARIO_GRAPHICS: Partial<
  Record<
    EnergymapEnergyMeasure,
    {
      src: string
      dimensions: BuildingInfoGraphicDimensions
      testId: string
    }
  >
> = {
  aahp: {
    src: BUILDING_INFO_ASSETS.renovationBuildingSmallA,
    dimensions: BUILDING_INFO_GRAPHIC_DIMENSIONS.renovationBuildingSmallA,
    testId: 'building-info-graphic-renovation-building-small-a',
  },
  solar: {
    src: BUILDING_INFO_ASSETS.renovationBuildingSmallB,
    dimensions: BUILDING_INFO_GRAPHIC_DIMENSIONS.renovationBuildingSmallB,
    testId: 'building-info-graphic-renovation-building-small-b',
  },
  windows: {
    src: BUILDING_INFO_ASSETS.renovationBuildingSmallA,
    dimensions: BUILDING_INFO_GRAPHIC_DIMENSIONS.renovationBuildingSmallA,
    testId: 'building-info-graphic-renovation-building-small-a',
  },
}

const BUILDING_INFO_ACTION_BUTTON_SIZE_PX = 45
const BUILDING_INFO_ACTION_BUTTON_GAP_PX = 10

const textSx = {
  fontSize: '0.625rem',
  fontWeight: 400,
  lineHeight: '1.125rem',
  letterSpacing: '0.1em',
} as const

const ENERGY_PRIMARY_METRIC_ORDER: readonly EnergymapBuildingInfoPrimaryMetricId[] =
  ['energy', 'water', 'cost', 'co2']

const ENERGY_ANNUAL_TOTAL_LABEL: EnergymapBuildingInfoText = {
  type: 'translation',
  keyName: 'sidebar.building_info.panels.energy.metric.annual_total',
}

const actionButtonSx = ({ active }: { active: boolean }) => ({
  width: `${BUILDING_INFO_ACTION_BUTTON_SIZE_PX}px`,
  height: `${BUILDING_INFO_ACTION_BUTTON_SIZE_PX}px`,
  minWidth: `${BUILDING_INFO_ACTION_BUTTON_SIZE_PX}px`,
  borderRadius: '10px',
  backgroundColor: active ? '#e8d0ff' : '#f4f4f4',
  color: '#111111',
  boxShadow: active
    ? '0px 1px 2px rgba(0, 0, 0, 0.2)'
    : '0px 1px 2px rgba(0, 0, 0, 0.12)',
  '&:hover': {
    backgroundColor: active ? '#dec0fb' : '#ffffff',
  },
})

const getSourcePropertiesData = (sourceProperties?: string[]) =>
  sourceProperties == null || sourceProperties.length === 0
    ? undefined
    : sourceProperties.join(',')

const isUnavailableValueStatus = (status: EnergymapBuildingInfoValueStatus) =>
  status === 'missing' || status === 'placeholder'

const VISUALLY_HIDDEN_STYLE: React.CSSProperties = {
  position: 'absolute',
  width: 1,
  height: 1,
  padding: 0,
  margin: -1,
  overflow: 'hidden',
  clip: 'rect(0, 0, 0, 0)',
  whiteSpace: 'nowrap',
  border: 0,
}

const BuildingInfoInlineTooltip = ({
  title,
  side = 'top',
  children,
}: {
  title: React.ReactNode
  side?: BuildingInfoTooltipSide
  children: (props: BuildingInfoInlineTooltipTriggerProps) => React.ReactElement
}) => (
  <AppTooltip
    title={title}
    side={side}
    delay={0}
    closeDelay={0}
    popupSx={{ px: 1 }}
  >
    {(triggerProps) =>
      children(triggerProps as BuildingInfoInlineTooltipTriggerProps)
    }
  </AppTooltip>
)

const isPlainEnergyClassText = (text: EnergymapBuildingInfoText) =>
  text.type === 'plain' && /^[A-G]$/i.test(text.text.trim())

const BuildingInfoDecorativeImage = ({
  src,
  width,
  height,
  sx,
}: {
  src: string
  width: string
  height: string
  sx?: AppSxProps
}) => (
  <Box
    component="span"
    aria-hidden="true"
    sx={[
      {
        display: 'block',
        width,
        height,
        flexShrink: 0,
      },
      ...toSxArray(sx),
    ]}
  >
    <img
      src={src}
      alt=""
      aria-hidden="true"
      style={{
        display: 'block',
        width: '100%',
        height: '100%',
      }}
    />
  </Box>
)

const getFigmaDimensionData = (dimension: number) =>
  Number(dimension.toFixed(3)).toString()

const getFigmaDimensionCss = (dimension: number) =>
  `${getFigmaDimensionData(dimension)}px`

const BuildingInfoFigmaGraphic = ({
  src,
  dimensions,
  maxWidth = '100%',
  testId,
  sx,
}: {
  src: string
  dimensions: BuildingInfoGraphicDimensions
  maxWidth?: string
  testId: string
  sx?: AppSxProps
}) => (
  <Box
    aria-hidden="true"
    data-testid={testId}
    data-figma-width={getFigmaDimensionData(dimensions.width)}
    data-figma-height={getFigmaDimensionData(dimensions.height)}
    sx={[
      {
        position: 'relative',
        display: 'block',
        width: `min(${getFigmaDimensionCss(dimensions.width)}, ${maxWidth})`,
        aspectRatio: `${dimensions.width} / ${dimensions.height}`,
        flexShrink: 0,
      },
      ...toSxArray(sx),
    ]}
  >
    <img
      src={src}
      alt=""
      aria-hidden="true"
      style={{
        position: 'absolute',
        inset: 0,
        display: 'block',
        width: '100%',
        height: '100%',
      }}
    />
  </Box>
)

const RenovationIcon = ({
  width = '32px',
  height = '26px',
  sx,
}: {
  width?: string
  height?: string
  sx?: AppSxProps
}) => (
  <Box
    aria-hidden="true"
    sx={[
      {
        position: 'relative',
        width,
        height,
        flexShrink: 0,
      },
      ...toSxArray(sx),
    ]}
  >
    <BuildingInfoDecorativeImage
      src={BUILDING_INFO_ASSETS.renovationIconCenter}
      width="33.55%"
      height="61.23%"
      sx={{
        position: 'absolute',
        top: '19.4%',
        left: '34.84%',
      }}
    />
    <BuildingInfoDecorativeImage
      src={BUILDING_INFO_ASSETS.renovationIconArcLower}
      width="90.32%"
      height="44%"
      sx={{
        position: 'absolute',
        left: 0,
        bottom: 0,
      }}
    />
    <BuildingInfoDecorativeImage
      src={BUILDING_INFO_ASSETS.renovationIconArcUpper}
      width="90.32%"
      height="44%"
      sx={{
        position: 'absolute',
        top: 0,
        right: 0,
        transform: 'rotate(180deg)',
      }}
    />
  </Box>
)

const WarningIcon = () => (
  <Box
    aria-hidden="true"
    sx={{
      position: 'relative',
      width: '14.04px',
      height: '12.96px',
      flex: '0 0 auto',
      mt: '0.125rem',
    }}
  >
    <BuildingInfoDecorativeImage
      src={BUILDING_INFO_ASSETS.warningBase}
      width="100%"
      height="100%"
      sx={{ position: 'absolute', inset: 0 }}
    />
    <BuildingInfoDecorativeImage
      src={BUILDING_INFO_ASSETS.warningLine}
      width="1px"
      height="6px"
      sx={{
        position: 'absolute',
        top: '30.54%',
        left: '50%',
        transform: 'translateX(-50%)',
      }}
    />
    <BuildingInfoDecorativeImage
      src={BUILDING_INFO_ASSETS.warningDot}
      width="1px"
      height="1px"
      sx={{
        position: 'absolute',
        left: '50%',
        bottom: '11.57%',
        transform: 'translateX(-50%)',
      }}
    />
  </Box>
)

const UnavailableValueIcon = ({ sx }: { sx?: AppSxProps }) => (
  <Box
    component="span"
    data-testid="building-info-unavailable-value-icon"
    data-figma-width="12"
    data-figma-height="12"
    sx={[
      {
        position: 'relative',
        display: 'block',
        width: '12px',
        height: '12px',
        flexShrink: 0,
      },
      ...toSxArray(sx),
    ]}
  >
    <img
      src={BUILDING_INFO_ASSETS.unavailableValue}
      alt=""
      aria-hidden="true"
      width={13}
      height={13}
      style={{
        position: 'absolute',
        inset: '-0.5px',
        display: 'block',
        width: '13px',
        height: '13px',
        maxWidth: 'none',
      }}
    />
  </Box>
)

const getNormalizedPrimaryMetricId = (
  controls: EnergymapBuildingInfoConsumptionControls,
  current: EnergymapBuildingInfoPrimaryMetricId
) => {
  const validPrimaryMetricIds = new Set(
    controls.primaryMetrics.map((metric) => metric.id)
  )

  return validPrimaryMetricIds.has(current)
    ? current
    : controls.defaultPrimaryMetricId
}

const getConsumptionControlsStateKey = (
  controls: EnergymapBuildingInfoConsumptionControls
) =>
  [
    controls.defaultPrimaryMetricId,
    controls.primaryMetrics.map((metric) => metric.id).join(','),
    (controls.defaultEnergySubmetricIds ?? []).join(','),
    (controls.energySubmetrics ?? [])
      .map((submetric) => submetric.id)
      .join(','),
  ].join('|')

const BuildingInfoValueText = ({
  value,
  align = 'right',
  variant = 'default',
  unit,
}: {
  value: EnergymapBuildingInfoValue
  align?: 'left' | 'right'
  variant?: 'default' | 'energyClassBadge' | 'consumption'
  unit?: string
}) => {
  const isUnavailable = isUnavailableValueStatus(value.status)
  const unitLabel = value.unitKey != null && (
    <TText keyName={value.unitKey} ns="energiakartta" />
  )
  const shouldRenderEnergyClassBadge =
    variant === 'energyClassBadge' &&
    value.status === 'real' &&
    isPlainEnergyClassText(value.text)

  return (
    <Box
      component="span"
      data-status={value.status}
      data-source-properties={getSourcePropertiesData(value.sourceProperties)}
      lang={value.sourceLanguage}
      sx={{
        display: 'inline-flex',
        flexWrap: 'wrap',
        alignItems: shouldRenderEnergyClassBadge ? 'center' : 'baseline',
        justifyContent: align === 'right' ? 'flex-end' : 'flex-start',
        gap: '0.25rem',
        minWidth: 0,
        maxWidth: '100%',
        fontWeight: 700,
        textAlign: align,
        wordBreak: 'break-word',
        ...STATUS_SX[value.status],
        ...(variant === 'consumption' &&
          value.status === 'estimate' && { color: '#111111' }),
        ...(isUnavailable && {
          alignItems: 'center',
          color: '#5f5f5f',
          fontStyle: 'normal',
          textDecoration: 'none',
        }),
      }}
    >
      {isUnavailable ? (
        <BuildingInfoInlineTooltip
          side="top"
          title={
            <Box component="span">
              <BuildingInfoText text={value.text} />
            </Box>
          }
        >
          {(triggerProps) => (
            <Box
              {...triggerProps}
              component="span"
              tabIndex={0}
              sx={{
                position: 'relative',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                width: '1.25rem',
                height: '1.25rem',
                borderRadius: '50%',
                color: '#5f5f5f',
                cursor: 'help',
                outline: 'none',
                '&:focus-visible': {
                  outline: '2px solid #111111',
                  outlineOffset: '2px',
                },
              }}
            >
              <UnavailableValueIcon />
              <Box
                component="span"
                data-testid="building-info-unavailable-value-reason"
                style={VISUALLY_HIDDEN_STYLE}
              >
                <BuildingInfoText text={value.text} />
              </Box>
            </Box>
          )}
        </BuildingInfoInlineTooltip>
      ) : shouldRenderEnergyClassBadge ? (
        <Box
          component="span"
          sx={{
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            width: '1.625rem',
            height: '1.625rem',
            borderRadius: '50%',
            border: '1.2px solid #8bd600',
            backgroundColor: '#f4ffe6',
            color: '#111111',
            fontSize: '0.75rem',
            lineHeight: 1,
            letterSpacing: '0.1em',
          }}
        >
          <BuildingInfoText text={value.text} />
        </Box>
      ) : variant === 'consumption' ? (
        <EnergyConsumptionQuantity
          amount={<BuildingInfoText text={value.text} />}
          unit={unit ?? unitLabel}
        />
      ) : (
        <BuildingInfoText text={value.text} />
      )}
      {unitLabel && (isUnavailable || variant !== 'consumption') && (
        <Box
          component="span"
          sx={{
            fontSize: '0.625rem',
            fontWeight: 400,
            lineHeight: '1.125rem',
            ...(variant === 'consumption' && { letterSpacing: '0.1em' }),
          }}
        >
          {unitLabel}
        </Box>
      )}
    </Box>
  )
}

const BuildingInfoNoteText = ({
  note,
}: {
  note: Pick<
    EnergymapBuildingInfoNote,
    'text' | 'status' | 'sourceProperties' | 'provenance'
  > &
    Partial<Pick<EnergymapBuildingInfoNote, 'id'>>
}) => {
  const showWarningIcon = note.status === 'placeholder'

  return (
    <Box
      data-note-id={note.id}
      data-status={note.status}
      data-provenance-id={note.provenance?.id}
      data-provenance-input-ids={note.provenance?.inputIds?.join(' ')}
      data-source-properties={getSourcePropertiesData(note.sourceProperties)}
      sx={{
        mt: '0.5rem',
        display: showWarningIcon ? 'flex' : 'block',
        alignItems: 'flex-start',
        gap: '0.5625rem',
        maxWidth: '100%',
        ...STATUS_SX[note.status],
      }}
    >
      {showWarningIcon && <WarningIcon />}
      <Box
        sx={{
          ...textSx,
          maxWidth: '100%',
          ...STATUS_SX[note.status],
          ...(showWarningIcon && {
            color: '#111111',
            fontStyle: 'normal',
            textDecoration: 'none',
          }),
        }}
      >
        <BuildingInfoText text={note.text} />
      </Box>
    </Box>
  )
}

const BuildingInfoRow = ({ row }: { row: EnergymapBuildingInfoRow }) => (
  <Box
    data-row-id={row.id}
    sx={{
      display: 'grid',
      gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr)',
      columnGap: '1rem',
      borderTop: '0.3px solid #cfcfcf',
      py: '0.875rem',
    }}
  >
    <Box
      sx={{
        ...textSx,
        color: '#111111',
      }}
    >
      <BuildingInfoText text={row.label} />
    </Box>
    <Box
      component="div"
      sx={{
        ...textSx,
        minWidth: 0,
        textAlign: 'right',
      }}
    >
      <BuildingInfoValueText
        value={row}
        variant={row.id === 'energyClass' ? 'energyClassBadge' : 'default'}
      />
      {row.note != null && (
        <BuildingInfoNoteText
          note={{
            text: row.note,
            status: row.status,
            sourceProperties: row.sourceProperties,
          }}
        />
      )}
    </Box>
  </Box>
)

const BuildingInfoExpandableSourceTextRow = ({
  row,
}: {
  row: EnergymapBuildingInfoRow
}) => {
  const panelId = React.useId()

  return (
    <Box
      data-row-id={row.id}
      data-row-presentation={row.presentation}
      data-testid="building-info-expandable-source-text-row"
    >
      <CustomAccordion
        sx={{
          backgroundColor: 'transparent',
          '&[data-open]': {
            m: 0,
            backgroundColor: 'transparent',
          },
        }}
      >
        <CustomAccordionSummary
          aria-controls={panelId}
          data-testid={`building-info-expandable-source-text-trigger-${row.id}`}
          sx={{
            ...textSx,
            py: '0.875rem',
            borderTop: '0.3px solid #cfcfcf',
            color: '#111111',
            textAlign: 'left',
            '& .CustomAccordionSummary-expandIcon': {
              width: '1rem',
              height: '1rem',
              ml: '0.75rem',
              color: '#111111',
              '& svg': {
                width: '0.75rem',
                height: '0.75rem',
              },
            },
          }}
        >
          <BuildingInfoText text={row.label} />
        </CustomAccordionSummary>
        <Collapsible.Panel
          keepMounted
          render={(panelProps) => (
            <Box
              {...panelProps}
              id={panelId}
              data-testid={`building-info-expandable-source-text-panel-${row.id}`}
              sx={{
                height: 'var(--collapsible-panel-height)',
                overflow: 'hidden',
                transition: 'height 160ms ease',
                '&[data-starting-style], &[data-ending-style]': {
                  height: 0,
                },
              }}
            />
          )}
        >
          <Box
            data-testid={`building-info-expandable-source-text-content-${row.id}`}
            data-status={row.status}
            data-source-properties={getSourcePropertiesData(
              row.sourceProperties
            )}
            lang={row.sourceLanguage}
            sx={{
              ...textSx,
              minWidth: 0,
              maxWidth: '100%',
              pb: '0.875rem',
              fontWeight: 400,
              whiteSpace: 'pre-line',
              overflowWrap: 'anywhere',
              wordBreak: 'break-word',
              ...STATUS_SX[row.status],
            }}
          >
            <BuildingInfoText text={row.text} />
          </Box>
        </Collapsible.Panel>
      </CustomAccordion>
    </Box>
  )
}

const BuildingInfoSectionDivider = () => (
  <Box
    sx={{
      borderTop: '0.3px solid #cfcfcf',
    }}
  />
)

const BuildingInfoCalculationContextAccordion = ({
  section,
  accentColor,
}: {
  section: EnergymapBuildingInfoSection
  accentColor: string
}) => {
  const rows = section.rows ?? []
  const panelId = React.useId()

  if (section.title == null || rows.length === 0) {
    return null
  }

  return (
    <Box
      data-section-id={section.id}
      data-testid="building-info-calculation-context"
      sx={{ mt: '2.25rem' }}
    >
      <CustomAccordion
        sx={{
          backgroundColor: 'transparent',
          '&[data-open]': {
            m: 0,
            backgroundColor: 'transparent',
          },
        }}
      >
        <CustomAccordionSummary
          aria-controls={panelId}
          data-testid="building-info-calculation-context-trigger"
          sx={{
            ...textSx,
            py: '0.75rem',
            borderTop: '0.3px solid #cfcfcf',
            color: accentColor,
            textTransform: 'uppercase',
            textAlign: 'left',
            '& .CustomAccordionSummary-expandIcon': {
              width: '1rem',
              height: '1rem',
              ml: '0.75rem',
              color: accentColor,
              '& svg': {
                width: '0.75rem',
                height: '0.75rem',
              },
            },
          }}
        >
          <BuildingInfoText text={section.title} />
        </CustomAccordionSummary>
        <Collapsible.Panel
          keepMounted
          render={(panelProps) => (
            <Box
              {...panelProps}
              id={panelId}
              data-testid="building-info-calculation-context-panel"
              sx={{
                height: 'var(--collapsible-panel-height)',
                overflow: 'hidden',
                transition: 'height 160ms ease',
                '&[data-starting-style], &[data-ending-style]': {
                  height: 0,
                },
              }}
            />
          )}
        >
          <Box
            sx={{
              display: 'flex',
              flexDirection: 'column',
              gap: '1rem',
              pt: '0.5rem',
              pb: '0.875rem',
              borderTop: '0.3px solid #cfcfcf',
            }}
          >
            {rows.map((row) => (
              <Box
                key={row.id}
                data-calculation-context-row-id={row.id}
                sx={{ minWidth: 0 }}
              >
                <Box
                  sx={{
                    ...textSx,
                    color: '#111111',
                    fontWeight: 700,
                  }}
                >
                  <BuildingInfoText text={row.label} />
                </Box>
                <Box
                  data-status={row.status}
                  data-source-properties={getSourcePropertiesData(
                    row.sourceProperties
                  )}
                  sx={{
                    ...textSx,
                    mt: '0.25rem',
                    minWidth: 0,
                    whiteSpace: 'normal',
                    overflowWrap: 'anywhere',
                    ...STATUS_SX[row.status],
                  }}
                >
                  <BuildingInfoText text={row.text} />
                  {row.unitKey != null && (
                    <>
                      {' '}
                      <TText keyName={row.unitKey} ns="energiakartta" />
                    </>
                  )}
                </Box>
                {row.note != null && (
                  <BuildingInfoNoteText
                    note={{
                      text: row.note,
                      status: row.status,
                      sourceProperties: row.sourceProperties,
                    }}
                  />
                )}
              </Box>
            ))}
          </Box>
        </Collapsible.Panel>
      </CustomAccordion>
    </Box>
  )
}

const BuildingInfoStackedValue = ({
  row,
}: {
  row: EnergymapBuildingInfoRow
}) => (
  <Box
    data-building-subheader-row-id={row.id}
    sx={{
      mt: '1rem',
    }}
  >
    <Box
      sx={{
        fontSize: '0.75rem',
        fontWeight: 400,
        lineHeight: '1.125rem',
        letterSpacing: '0.1em',
        color: '#111111',
      }}
    >
      <BuildingInfoText text={row.label} />:
    </Box>
    <Box
      component="div"
      sx={{
        fontSize: '0.75rem',
        lineHeight: '1.125rem',
        letterSpacing: '0.1em',
        color: '#111111',
      }}
    >
      <BuildingInfoValueText value={row} align="left" />
    </Box>
  </Box>
)

const BuildingInfoSectionLine = ({
  row,
  valueVariant = 'default',
}: {
  row: EnergymapBuildingInfoRow
  valueVariant?: 'default' | 'energyClassBadge'
}) => (
  <Box
    data-section-row-id={row.id}
    sx={{
      display: 'grid',
      gridTemplateColumns: 'minmax(0, 1fr) minmax(0, auto)',
      columnGap: '1rem',
      alignItems: 'start',
      minWidth: 0,
    }}
  >
    <Box
      sx={{
        ...textSx,
        minWidth: 0,
        color: '#111111',
      }}
    >
      <BuildingInfoText text={row.label} />
      {row.modeledIndicator != null && (
        <>
          {' '}
          <BuildingInfoModeledEnergyClassIndicator
            indicator={row.modeledIndicator}
          />
        </>
      )}
    </Box>
    <Box
      component="div"
      sx={{
        ...textSx,
        minWidth: 0,
        textAlign: 'right',
      }}
    >
      {valueVariant === 'energyClassBadge' ? (
        <Box
          component="span"
          data-testid="building-info-energy-class-value-stack"
          sx={{
            display: 'inline-flex',
            flexDirection: 'column',
            alignItems: 'flex-start',
            maxWidth: '100%',
            textAlign: 'left',
            verticalAlign: 'top',
          }}
        >
          <BuildingInfoValueText
            value={row}
            align="left"
            variant={valueVariant}
          />
        </Box>
      ) : (
        <BuildingInfoValueText value={row} variant={valueVariant} />
      )}
    </Box>
  </Box>
)

const BuildingInfoModeledEnergyClassIndicator = ({
  indicator,
}: {
  indicator: NonNullable<EnergymapBuildingInfoRow['modeledIndicator']>
}) => {
  const [open, setOpen] = React.useState(false)
  const clickOpenRef = React.useRef(false)
  const tooltipId = React.useId()
  const { t } = useTranslate('energiakartta')

  return (
    <Box
      component="span"
      data-testid="building-info-modeled-energy-class-indicator"
      data-source-properties={getSourcePropertiesData(
        indicator.sourceProperties
      )}
      sx={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: '0.1875rem',
        maxWidth: '100%',
        verticalAlign: 'middle',
        whiteSpace: 'nowrap',
      }}
    >
      <Box component="span">
        (<BuildingInfoText text={indicator.label} />)
      </Box>
      <AppTooltip
        title={
          <Box component="span">
            <BuildingInfoText text={indicator.tooltip} />
          </Box>
        }
        side="bottom"
        align="end"
        collisionAvoidance={{ side: 'flip', align: 'shift' }}
        delay={0}
        closeDelay={0}
        open={open}
        popupId={tooltipId}
        onOpenChange={(nextOpen, eventDetails) => {
          if (eventDetails.reason === 'trigger-press') {
            eventDetails.cancel()
            return
          }

          if (
            !nextOpen &&
            eventDetails.reason === 'trigger-hover' &&
            clickOpenRef.current
          ) {
            return
          }

          if (!nextOpen) {
            clickOpenRef.current = false
          }

          setOpen(nextOpen)
        }}
        popupDataSlot="building-info-modeled-energy-class-tooltip"
        popupSx={{ maxWidth: 'min(24rem, calc(100vw - 2rem))' }}
      >
        {({ ref, ...triggerProps }) => (
          <IconButton
            {...triggerProps}
            ref={ref as React.Ref<HTMLButtonElement>}
            type="button"
            size="small"
            aria-label={t(indicator.ariaLabelKey)}
            aria-describedby={open ? tooltipId : undefined}
            onClick={(event: BuildingInfoTooltipClickEvent) => {
              event.preventDefault()
              event.stopPropagation()
              event.preventBaseUIHandler?.()
              const nextOpen = !clickOpenRef.current
              clickOpenRef.current = nextOpen
              setOpen(nextOpen)
            }}
            sx={{
              width: '1rem',
              minWidth: '1rem',
              height: '1rem',
              color: '#767676',
              border: 0,
              borderRadius: '50%',
              '&:hover': {
                backgroundColor: 'transparent',
                color: '#111111',
              },
              '&:focus-visible': {
                outline: '2px solid #111111',
                outlineOffset: '2px',
              },
            }}
          >
            <QuestionCircleOutline
              aria-hidden="true"
              sx={{ width: 12, height: 12 }}
            />
          </IconButton>
        )}
      </AppTooltip>
    </Box>
  )
}

const BuildingInfoBuildingSubheaderSection = ({
  section,
}: {
  section: EnergymapBuildingInfoSection
}) => {
  const addressRow = section.rows?.find((row) => row.id === 'address')

  if (addressRow == null) {
    return null
  }

  return (
    <Box
      data-section-id={section.id}
      sx={{
        mt: '1rem',
        mb: '1.75rem',
      }}
    >
      <BuildingInfoStackedValue row={addressRow} />
    </Box>
  )
}

const BuildingInfoEnergyCertificateSection = ({
  section,
}: {
  section: EnergymapBuildingInfoSection
}) => {
  const energyClassRow = section.rows?.find((row) => row.id === 'energyClass')
  const validityRow = section.rows?.find(
    (row) => row.id === 'energyCertificateValidity'
  )
  const rows = [energyClassRow, validityRow].filter(
    (row): row is EnergymapBuildingInfoRow => row != null
  )

  if (rows.length === 0) {
    return null
  }

  return (
    <Box
      data-section-id={section.id}
      sx={{
        mt: '1.75rem',
      }}
    >
      <BuildingInfoSectionDivider />
      <Box
        sx={{
          py: '0.875rem',
          display: 'flex',
          flexDirection: 'column',
          gap: '0.25rem',
        }}
      >
        {rows.map((row) => (
          <BuildingInfoSectionLine
            key={row.id}
            row={row}
            valueVariant={
              row.id === 'energyClass' ? 'energyClassBadge' : 'default'
            }
          />
        ))}
      </Box>
    </Box>
  )
}

const BuildingInfoPreviousEnergyClassSection = ({
  section,
}: {
  section: EnergymapBuildingInfoSection
}) => {
  const previousClassRow = section.rows?.find(
    (row) => row.id === 'previousEnergyClass'
  )
  const measuresRow = section.rows?.find(
    (row) => row.id === 'energyClassMeasures'
  )

  if (previousClassRow == null && measuresRow == null) {
    return null
  }

  return (
    <Box
      data-section-id={section.id}
      sx={{
        mt: '1.75rem',
      }}
    >
      <BuildingInfoSectionDivider />
      <Box sx={{ py: '0.875rem' }}>
        {previousClassRow != null && (
          <BuildingInfoSectionLine
            row={previousClassRow}
            valueVariant="energyClassBadge"
          />
        )}
        {measuresRow != null && (
          <Box
            data-section-row-id={measuresRow.id}
            sx={{
              mt: '1.375rem',
            }}
          >
            <Box
              sx={{
                ...textSx,
                color: '#111111',
              }}
            >
              <BuildingInfoText text={measuresRow.label} />
            </Box>
            <Box
              component="div"
              sx={{
                ...textSx,
                mt: '0.375rem',
                color: '#111111',
              }}
            >
              <BuildingInfoValueText value={measuresRow} align="left" />
            </Box>
          </Box>
        )}
      </Box>
    </Box>
  )
}

const BuildingInfoMeasureListSection = ({
  section,
}: {
  section: EnergymapBuildingInfoSection
}) => {
  const rows = section.rows ?? []

  if (rows.length === 0) {
    return null
  }

  return (
    <Box
      data-section-id={section.id}
      sx={{
        mt: '1.75rem',
      }}
    >
      <BuildingInfoSectionDivider />
      <Box sx={{ py: '0.875rem' }}>
        {rows.map((row) => (
          <Box key={row.id} data-section-row-id={row.id}>
            <Box
              sx={{
                ...textSx,
                color: '#111111',
              }}
            >
              <BuildingInfoText text={row.label} />
            </Box>
            <Box
              component="div"
              sx={{
                ...textSx,
                mt: '0.375rem',
                color: '#111111',
              }}
            >
              <BuildingInfoValueText value={row} align="left" />
            </Box>
          </Box>
        ))}
      </Box>
    </Box>
  )
}

const BuildingInfoMetricValueRow = ({
  value,
}: {
  value: EnergymapBuildingInfoMetricValue
}) => (
  <Box
    data-metric-value-id={value.id}
    data-provenance-id={value.provenance?.id}
    data-provenance-input-ids={value.provenance?.inputIds?.join(' ')}
    data-source-properties={value.sourceProperties?.join(' ')}
    sx={{
      display: 'grid',
      gridTemplateColumns: 'minmax(0, 1fr) minmax(0, auto)',
      columnGap: '0.75rem',
      alignItems: 'baseline',
      borderTop: '0.3px solid #d7d7d7',
      py: '0.625rem',
    }}
  >
    <Box sx={{ ...textSx, color: '#111111' }}>
      <BuildingInfoText text={value.label} />
    </Box>
    <Box component="div" sx={{ ...textSx, textAlign: 'right' }}>
      <BuildingInfoValueText value={value} />
    </Box>
  </Box>
)

const consumptionUnitSymbols = new Map([
  ['sidebar.building_info.units.kwh_per_year', 'kWh'],
  ['sidebar.building_info.units.kwh_per_square_meter_year', 'kWh'],
  ['sidebar.building_info.units.eur_per_year', '€'],
  ['sidebar.building_info.units.kg_co2_per_year', 'kg CO₂'],
])

const BuildingInfoAnnualConsumptionHelp = ({
  value,
  metric,
}: {
  value: EnergymapBuildingInfoMetricValue
  metric: Exclude<EnergymapBuildingInfoPrimaryMetricId, 'water'>
}) => {
  if (metric !== 'energy') {
    const calculation =
      ENERGYMAP_BUILDING_INFO_PROVENANCE_CALCULATIONS[
        metric === 'cost' ? 'currentReferenceCost' : 'currentReferenceCo2'
      ]
    return <TText ns="energiakartta" keyName={calculation.key} />
  }

  const provenance = resolveEnergymapBuildingInfoProvenance({
    provenance: value.provenance,
    sourceProperties: value.sourceProperties,
    sourceLanguage: value.sourceLanguage,
  })
  if (provenance.status === 'resolved') {
    if (provenance.valueCalculations.length > 0) {
      return provenance.valueCalculations.map(({ id, key }) => (
        <Box key={id}>
          <TText ns="energiakartta" keyName={key} />
        </Box>
      ))
    }
    if (provenance.definition.certificateEvidence) {
      return (
        <TText
          ns="energiakartta"
          keyName="sidebar.building_info.panels.energy.certificate.note.standardized_calculation"
        />
      )
    }
  }
  return <BuildingInfoText text={value.note ?? value.label} />
}

const getBuildingInfoConsumptionRowProps = ({
  value,
  metric = 'energy',
  annualHelpLabel,
}: {
  value: EnergymapBuildingInfoMetricValue
  metric?: EnergymapBuildingInfoPrimaryMetricId
  annualHelpLabel: string
}) => {
  const annual = value.id === 'annualTotal'
  const unit =
    metric !== 'water' &&
    (annual || value.id === 'perSquareMeter') &&
    !isUnavailableValueStatus(value.status) &&
    value.unitKey != null
      ? consumptionUnitSymbols.get(value.unitKey)
      : undefined
  return {
    'data-metric-value-id': value.id,
    'data-provenance-id': value.provenance?.id,
    'data-provenance-input-ids': value.provenance?.inputIds?.join(' '),
    'data-source-properties': value.sourceProperties?.join(' '),
    metric,
    value: (
      <BuildingInfoValueText
        value={value}
        align="left"
        variant="consumption"
        unit={unit}
      />
    ),
    basis: unit ? (
      <EnergyConsumptionBasis annual={annual} unit={unit} />
    ) : (
      <BuildingInfoText text={value.label} />
    ),
    help: annual ? (
      metric === 'water' ? (
        <BuildingInfoText text={value.note ?? value.label} />
      ) : (
        unit && (
          <BuildingInfoAnnualConsumptionHelp metric={metric} value={value} />
        )
      )
    ) : undefined,
    helpLabel: unit ? annualHelpLabel : undefined,
  }
}

const BuildingInfoConsumptionValueRow = (
  props: Omit<
    Parameters<typeof getBuildingInfoConsumptionRowProps>[0],
    'annualHelpLabel'
  >
) => {
  const { t } = useTranslate('energiakartta')
  return (
    <EnergyConsumptionValueRow
      {...getBuildingInfoConsumptionRowProps({
        ...props,
        annualHelpLabel: t(ENERGY_CONSUMPTION_ANNUAL_HELP_KEY),
      })}
      variant={props.metric === 'water' ? undefined : 'current'}
    />
  )
}

const getAnnualPrimaryMetricValue = (
  value: EnergymapBuildingInfoValue
): EnergymapBuildingInfoMetricValue => ({
  id: 'annualTotal',
  label: ENERGY_ANNUAL_TOTAL_LABEL,
  ...value,
})

const BuildingInfoWaterResidentControl = ({
  metric,
}: {
  metric: EnergymapBuildingInfoPrimaryMetric
}) => {
  const control = metric.residentCountControl
  const { formatNumber } = useLocaleFormatter()
  const [isOverrideEnabled, setIsOverrideEnabled] = React.useState(false)
  const [manualResidentCountRawValue, setManualResidentCountRawValue] =
    React.useState(String(control?.defaultValue ?? ''))
  const residentLabelId = React.useId()
  const effectiveWaterProjectionContext = React.useContext(
    BuildingInfoEffectiveWaterProjectionContext
  )
  const pendingInvalidCommitRawValueRef = React.useRef<string | null>(null)
  const onEffectiveWaterProjectionChange =
    effectiveWaterProjectionContext?.onProjectionChange
  const provenanceDisclosureState =
    effectiveWaterProjectionContext?.provenanceDisclosureState ?? 'closed'
  const getProvenanceDisclosureState =
    effectiveWaterProjectionContext?.getProvenanceDisclosureState
  const manualResidentCount =
    control == null
      ? null
      : getValidManualResidentCount({
          rawValue: manualResidentCountRawValue,
          minValue: control.minValue,
          maxValue: control.maxValue,
        })
  const projection = React.useMemo(
    () =>
      control == null
        ? undefined
        : getEnergymapEffectiveWaterProjection({
            value: metric.value,
            residentCountControl: control,
            isOverrideEnabled,
            manualResidentCount,
            manualResidentCountRawValue,
          }),
    [
      control,
      isOverrideEnabled,
      manualResidentCount,
      manualResidentCountRawValue,
      metric.value,
    ]
  )

  React.useEffect(() => {
    onEffectiveWaterProjectionChange?.(projection)
  }, [onEffectiveWaterProjectionChange, projection])

  React.useEffect(
    () => () => {
      onEffectiveWaterProjectionChange?.(undefined)
    },
    [onEffectiveWaterProjectionChange]
  )

  React.useEffect(() => {
    const pendingRawValue = pendingInvalidCommitRawValueRef.current
    if (pendingRawValue == null || projection == null) {
      return
    }

    if (provenanceDisclosureState === 'open') {
      pendingInvalidCommitRawValueRef.current = null
      return
    }

    if (provenanceDisclosureState !== 'closed') {
      return
    }

    const pendingControl = projection.residentCountControl
    pendingInvalidCommitRawValueRef.current = null
    setManualResidentCountRawValue(
      String(
        normalizeResidentCountOnCommit({
          rawValue: pendingRawValue,
          defaultValue: pendingControl.defaultValue,
          minValue: pendingControl.minValue,
          maxValue: pendingControl.maxValue,
        }) ?? ''
      )
    )
  }, [projection, provenanceDisclosureState])

  if (control == null || projection == null) {
    return null
  }

  const effectiveControl = projection.residentCountControl
  const value =
    projection.calculationResult.status === 'complete'
      ? {
          ...projection.value,
          text: {
            type: 'plain' as const,
            text: formatNumber(
              projection.calculationResult.cubicMetersPerYear,
              {
                maximumFractionDigits: 1,
              }
            ),
          },
        }
      : projection.value

  const resetOverride = () => {
    setIsOverrideEnabled(false)
    setManualResidentCountRawValue(String(control.defaultValue ?? ''))
  }

  return (
    <Box
      data-testid="building-info-primary-metric-value"
      data-primary-metric-id={metric.id}
      data-primary-metric-supported="true"
      sx={{ mt: '1.5rem' }}
    >
      {(metric.value != null ||
        projection.calculationResult.status === 'complete') && (
        <BuildingInfoConsumptionValueRow
          metric={metric.id}
          value={getAnnualPrimaryMetricValue(value)}
        />
      )}
      <Box
        data-testid="building-info-water-resident-control"
        data-provenance-id={effectiveControl.provenance?.id}
        data-provenance-input-ids={effectiveControl.provenance?.inputIds?.join(
          ' '
        )}
        data-source-properties={effectiveControl.sourceProperties?.join(' ')}
        sx={{
          mt: '0.75rem',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'stretch',
          gap: '0.625rem',
        }}
      >
        {effectiveControl.defaultValue != null && (
          <Box
            data-testid="building-info-water-description"
            data-status="estimate"
            sx={{ ...textSx, color: STATUS_SX.estimate.color }}
          >
            <BuildingInfoText text={effectiveControl.description} />
          </Box>
        )}
        {(isOverrideEnabled || effectiveControl.defaultValue != null) && (
          <Box
            data-testid="building-info-water-resident-row"
            sx={{
              display: 'grid',
              gridTemplateColumns: 'minmax(0, 1fr) 4.75rem',
              columnGap: isOverrideEnabled ? '1.75rem' : '0.75rem',
              alignItems: 'center',
              width: '100%',
              minHeight: '1.5rem',
            }}
          >
            <Box id={residentLabelId} sx={{ ...textSx, color: '#111111' }}>
              <BuildingInfoText text={effectiveControl.label} />
            </Box>
            <Box
              data-testid="building-info-water-resident-value-slot"
              data-override-enabled={isOverrideEnabled ? 'true' : 'false'}
              sx={{
                width: '4.75rem',
                minWidth: '4.75rem',
                display: 'flex',
                justifyContent: 'flex-end',
                alignItems: 'center',
              }}
            >
              {isOverrideEnabled ? (
                <NumberInputField
                  applyNegativeMargins
                  size="small"
                  value={manualResidentCount ?? effectiveControl.defaultValue}
                  minValue={effectiveControl.minValue}
                  maxValue={effectiveControl.maxValue}
                  incrementStepValue={1}
                  format={{ maximumFractionDigits: 0 }}
                  rawValue={manualResidentCountRawValue}
                  containerSx={{ width: '4.75rem' }}
                  formControlSx={{ width: '100%' }}
                  inputSx={{
                    '& [data-slot="number-input-input"]': {
                      px: '0.5rem',
                    },
                  }}
                  inputSlotProps={{
                    inputMode: 'numeric',
                    'aria-labelledby': residentLabelId,
                  }}
                  onRawValueChange={(rawValue) => {
                    setManualResidentCountRawValue(rawValue)
                  }}
                  onRawValueCommitted={(rawValue) => {
                    const isInvalidActiveInput =
                      getValidManualResidentCount({
                        rawValue,
                        minValue: effectiveControl.minValue,
                        maxValue: effectiveControl.maxValue,
                      }) == null

                    const currentProvenanceDisclosureState =
                      getProvenanceDisclosureState?.() ??
                      provenanceDisclosureState

                    if (
                      isInvalidActiveInput &&
                      currentProvenanceDisclosureState !== 'closed'
                    ) {
                      // Preserve invalid active input whether blur happens before
                      // the activating click or when opening focus reaches the
                      // heading. A canceled pointer gesture is normalized by the
                      // disclosure-state effect above.
                      pendingInvalidCommitRawValueRef.current =
                        currentProvenanceDisclosureState === 'pointerPending'
                          ? rawValue
                          : null
                      return
                    }

                    pendingInvalidCommitRawValueRef.current = null
                    setManualResidentCountRawValue(
                      String(
                        normalizeResidentCountOnCommit({
                          rawValue,
                          defaultValue: effectiveControl.defaultValue,
                          minValue: effectiveControl.minValue,
                          maxValue: effectiveControl.maxValue,
                        }) ?? ''
                      )
                    )
                  }}
                  onValueChange={(nextValue) => {
                    setManualResidentCountRawValue(
                      nextValue == null ? '' : String(nextValue)
                    )
                  }}
                />
              ) : (
                <Box
                  data-testid="building-info-water-resident-default"
                  sx={{
                    ...textSx,
                    width: '100%',
                    fontWeight: 700,
                    textAlign: 'right',
                  }}
                >
                  {formatNumber(effectiveControl.defaultValue!, {
                    maximumFractionDigits: 0,
                  })}
                </Box>
              )}
            </Box>
          </Box>
        )}
        <SquishedSwitchWithLabel
          checked={isOverrideEnabled}
          sx={{ width: 'fit-content', maxWidth: '100%' }}
          labelSx={{
            ...textSx,
            ml: '0.625rem',
            color: '#111111',
          }}
          onChange={(_event, checked) => {
            if (!checked) {
              resetOverride()
              return
            }

            setManualResidentCountRawValue(String(control.defaultValue ?? ''))
            setIsOverrideEnabled(true)
          }}
        >
          <BuildingInfoText text={effectiveControl.toggleLabel} />
        </SquishedSwitchWithLabel>
      </Box>
    </Box>
  )
}

const BuildingInfoPrimaryMetricValuePanel = ({
  metric,
}: {
  metric: EnergymapBuildingInfoPrimaryMetric
}) => {
  if (metric.id === 'water' && metric.residentCountControl != null) {
    return <BuildingInfoWaterResidentControl metric={metric} />
  }

  if (metric.value == null && metric.unavailableNote == null) {
    return null
  }

  return (
    <Box
      data-testid="building-info-primary-metric-value"
      data-primary-metric-id={metric.id}
      data-primary-metric-supported={metric.supported ? 'true' : 'false'}
      sx={{ mt: '1.5rem' }}
    >
      {metric.value != null && (
        <BuildingInfoConsumptionValueRow
          metric={metric.id}
          value={getAnnualPrimaryMetricValue(metric.value)}
        />
      )}
      {metric.unavailableNote != null && (
        <BuildingInfoNoteText note={metric.unavailableNote} />
      )}
    </Box>
  )
}

const BuildingInfoEnergyConsumptionSection = ({
  section,
  accentColor,
}: {
  section: EnergymapBuildingInfoSection
  accentColor: string
}) => {
  const controls = section.consumptionControls

  if (controls == null) {
    return null
  }

  return (
    <BuildingInfoEnergyConsumptionSectionContent
      key={getConsumptionControlsStateKey(controls)}
      section={section}
      controls={controls}
      accentColor={accentColor}
    />
  )
}

const BuildingInfoEnergyConsumptionSectionContent = ({
  section,
  controls,
  accentColor,
}: {
  section: EnergymapBuildingInfoSection
  controls: EnergymapBuildingInfoConsumptionControls
  accentColor: string
}) => {
  const { t } = useTranslate('energiakartta')
  const [requestedPrimaryMetricId, setRequestedPrimaryMetricId] =
    React.useState<EnergymapBuildingInfoPrimaryMetricId>(
      controls?.defaultPrimaryMetricId ?? 'energy'
    )
  const [requestedEnergySubmetricIds, setRequestedEnergySubmetricIds] =
    React.useState<EnergymapBuildingInfoEnergySubmetricId[]>(
      controls?.defaultEnergySubmetricIds ?? []
    )

  const [basisId, setBasisId] =
    React.useState<EnergymapBuildingInfoEnergyBasis['id']>()
  const onEnergySelectionChange = React.useContext(
    BuildingInfoEffectiveWaterProjectionContext
  )?.onEnergySelectionChange
  const activePrimaryMetricId = getNormalizedPrimaryMetricId(
    controls,
    requestedPrimaryMetricId
  )
  const selectedEnergySubmetricIds = normalizeEnergySubmetricSelection({
    controls,
    selectedSubmetricIds: requestedEnergySubmetricIds,
  })

  const primaryMetricById = new Map(
    controls.primaryMetrics.map((metric) => [metric.id, metric])
  )
  const sortedPrimaryMetrics = ENERGY_PRIMARY_METRIC_ORDER.map((metricId) =>
    primaryMetricById.get(metricId)
  ).filter(
    (metric): metric is EnergymapBuildingInfoPrimaryMetric => metric != null
  )
  const sortedEnergySubmetrics = controls.energySubmetrics ?? []
  const activePrimaryMetric =
    primaryMetricById.get(activePrimaryMetricId) ??
    primaryMetricById.get(controls.defaultPrimaryMetricId)
  const selectedEnergyConsumption = getSelectedEnergyConsumption({
    controls,
    selectedSubmetricIds: selectedEnergySubmetricIds,
    basisId,
  })
  const selectionKey = JSON.stringify({
    primaryMetricId: activePrimaryMetricId,
    selectedSubmetricIds: selectedEnergySubmetricIds,
    basisId: selectedEnergyConsumption.basisId,
  })
  React.useEffect(() => {
    onEnergySelectionChange?.(
      JSON.parse(selectionKey) as EnergymapBuildingInfoEnergySelection
    )
  }, [onEnergySelectionChange, selectionKey])
  const selectedSubmetricIds = new Set(selectedEnergySubmetricIds)
  const unavailableNotes = [
    ...selectedEnergyConsumption.notes,
    ...(section.notes ?? []),
  ]

  const toggleEnergySubmetric = (
    submetricId: EnergymapBuildingInfoEnergySubmetricId
  ) => {
    setBasisId(undefined)
    setRequestedEnergySubmetricIds((current) => {
      const normalized = normalizeEnergySubmetricSelection({
        controls,
        selectedSubmetricIds: current,
      })

      return normalized.includes(submetricId)
        ? controls.combinedEnergyMetric == null && normalized.length === 1
          ? normalized
          : normalized.filter((id) => id !== submetricId)
        : normalizeEnergySubmetricSelection({
            controls,
            selectedSubmetricIds: [submetricId, ...normalized],
          })
    })
  }

  return (
    <Box
      data-section-id={section.id}
      data-testid="building-info-energy-consumption-section"
      sx={{
        mt: '2.25rem',
      }}
    >
      {section.title != null && (
        <Box
          sx={{
            ...textSx,
            mb: '1rem',
            color: accentColor,
            textTransform: 'uppercase',
          }}
        >
          <BuildingInfoText text={section.title} />
        </Box>
      )}
      <EnergyConsumptionSection
        accentColor={accentColor}
        primaryControls={sortedPrimaryMetrics.map((metric) => ({
          id: metric.id,
          icon: metric.id,
          label: <BuildingInfoText text={metric.label} />,
          ariaLabel: t(metric.ariaLabelKey),
          selected: metric.id === activePrimaryMetricId,
          onClick: () => setRequestedPrimaryMetricId(metric.id),
        }))}
        componentControls={
          activePrimaryMetric?.id === 'energy'
            ? sortedEnergySubmetrics.map((submetric) => ({
                id: submetric.id,
                icon:
                  submetric.id === 'heating' ||
                  submetric.id === 'waterHeating' ||
                  submetric.id === 'electricity'
                    ? submetric.id
                    : 'energy',
                label: <BuildingInfoText text={submetric.label} />,
                ariaLabel:
                  submetric.ariaLabel ??
                  (submetric.ariaLabelKey == null
                    ? undefined
                    : t(submetric.ariaLabelKey)),
                selected: selectedSubmetricIds.has(submetric.id),
                onClick: () => toggleEnergySubmetric(submetric.id),
              }))
            : []
        }
      >
        {activePrimaryMetric?.id === 'energy' ? (
          <>
            {selectedEnergyConsumption.metric?.bases != null && (
              <Box
                data-testid="building-info-energy-basis"
                sx={{
                  mt: '1rem',
                  display: 'flex',
                  flexWrap: 'wrap',
                  gap: '0.5rem',
                }}
              >
                {selectedEnergyConsumption.metric.bases.map((basis) => (
                  <Button
                    key={basis.id}
                    size="small"
                    variant="text"
                    aria-pressed={
                      selectedEnergyConsumption.basisId === basis.id
                    }
                    data-energy-basis-id={basis.id}
                    onClick={() => setBasisId(basis.id)}
                  >
                    <BuildingInfoText text={basis.label} />
                  </Button>
                ))}
              </Box>
            )}
            {selectedEnergyConsumption.values.length > 0 && (
              <EnergyConsumptionValueTable
                data-testid="building-info-energy-consumption-values"
                variant="current"
                sx={{ mt: 'var(--energy-consumption-results-gap)' }}
                rows={selectedEnergyConsumption.values.map((value) => ({
                  id: value.id,
                  ...getBuildingInfoConsumptionRowProps({
                    value,
                    annualHelpLabel: t(ENERGY_CONSUMPTION_ANNUAL_HELP_KEY),
                  }),
                }))}
              />
            )}
            {unavailableNotes.map((note) => (
              <BuildingInfoNoteText key={note.id} note={note} />
            ))}
          </>
        ) : activePrimaryMetric != null ? (
          <BuildingInfoPrimaryMetricValuePanel metric={activePrimaryMetric} />
        ) : null}
      </EnergyConsumptionSection>
    </Box>
  )
}

const BuildingInfoMetricBlock = ({
  metric,
  accentColor,
}: {
  metric: EnergymapBuildingInfoMetric
  accentColor: string
}) => {
  if (metric.values.length === 0) {
    return null
  }

  return (
    <Box
      data-metric-id={metric.id}
      sx={{
        mt: '1.5rem',
      }}
    >
      <Box
        sx={{
          display: 'inline-flex',
          alignItems: 'center',
          maxWidth: '100%',
          minHeight: '1.5rem',
          px: '0.75rem',
          border: `0.5px solid ${accentColor}`,
          borderRadius: '15px',
          backgroundColor: metric.id === 'total' ? accentColor : 'transparent',
        }}
      >
        <Box
          sx={{
            fontSize: '0.5625rem',
            fontWeight: 400,
            lineHeight: '0.875rem',
            letterSpacing: '0.18em',
            color: metric.id === 'total' ? '#ffffff' : '#111111',
          }}
        >
          <BuildingInfoText text={metric.label} />
        </Box>
      </Box>
      <Box sx={{ mt: '0.75rem' }}>
        {metric.values.map((value) => (
          <BuildingInfoMetricValueRow key={value.id} value={value} />
        ))}
      </Box>
    </Box>
  )
}

const BuildingInfoScenarioBlock = ({
  scenario,
}: {
  scenario: EnergymapBuildingInfoScenario
}) => {
  const savingsValue = scenario.values.find(
    (value) => value.id === 'savingsPercent'
  )
  const remainingValues = scenario.values.filter(
    (value) => value.id !== 'savingsPercent'
  )
  const graphic = RENOVATION_SCENARIO_GRAPHICS[scenario.id]

  if (scenario.values.length === 0) {
    return null
  }

  return (
    <Box
      data-scenario-id={scenario.id}
      sx={{
        mt: '2rem',
        pt: '1.25rem',
        borderTop: '0.3px solid #cfcfcf',
      }}
    >
      <Box
        sx={{
          display: 'flex',
          alignItems: 'flex-start',
          justifyContent: 'space-between',
          gap: '1rem',
        }}
      >
        <Box sx={{ minWidth: 0 }}>
          <Box
            sx={{
              ...textSx,
              color: '#111111',
              fontWeight: 400,
            }}
          >
            <BuildingInfoText text={scenario.label} />
          </Box>
        </Box>
        {savingsValue != null && (
          <Box
            sx={{
              px: '0.75rem',
              py: '0.125rem',
              borderRadius: '12px',
              backgroundColor: 'rgba(163, 71, 255, 0.1)',
              whiteSpace: 'nowrap',
            }}
          >
            <Box sx={{ ...textSx, color: '#a347ff' }}>
              <BuildingInfoValueText value={savingsValue} />
            </Box>
          </Box>
        )}
      </Box>
      <Box
        sx={{
          mt: '1rem',
          display: 'flex',
          flexDirection: { mobile: 'column', desktop: 'row' },
          alignItems: { mobile: 'stretch', desktop: 'flex-start' },
          gap: { mobile: '1rem', desktop: '1.25rem' },
        }}
      >
        <Box sx={{ flex: '1 1 auto', minWidth: 0 }}>
          {remainingValues.map((value) => (
            <BuildingInfoMetricValueRow key={value.id} value={value} />
          ))}
        </Box>
        {graphic != null && (
          <BuildingInfoFigmaGraphic
            src={graphic.src}
            dimensions={graphic.dimensions}
            maxWidth="38vw"
            testId={graphic.testId}
            sx={{
              alignSelf: { mobile: 'center', desktop: 'flex-start' },
              mt: { mobile: '0.25rem', desktop: '-2.5rem' },
            }}
          />
        )}
      </Box>
    </Box>
  )
}

const BuildingInfoSectionBlock = ({
  section,
  accentColor,
}: {
  section: EnergymapBuildingInfoSection
  accentColor: string
}) => {
  const showComparisonIcon = section.id === 'scenarioComparison'
  const rows = section.rows ?? []
  const hasOnlyRowContent =
    rows.length > 0 &&
    section.title == null &&
    section.description == null &&
    (section.metrics?.length ?? 0) === 0 &&
    section.consumptionControls == null &&
    (section.scenarios?.length ?? 0) === 0 &&
    (section.notes?.length ?? 0) === 0
  const hasOnlyKnownRowContent = (knownRowIds: readonly string[]) =>
    hasOnlyRowContent && rows.every((row) => knownRowIds.includes(row.id))

  if (
    section.variant === 'buildingSubheader' &&
    hasOnlyKnownRowContent(['address'])
  ) {
    return <BuildingInfoBuildingSubheaderSection section={section} />
  }

  if (
    section.variant === 'energyCertificate' &&
    hasOnlyKnownRowContent(['energyClass', 'energyCertificateValidity'])
  ) {
    return <BuildingInfoEnergyCertificateSection section={section} />
  }

  if (
    section.variant === 'previousEnergyClass' &&
    hasOnlyKnownRowContent(['previousEnergyClass', 'energyClassMeasures'])
  ) {
    return <BuildingInfoPreviousEnergyClassSection section={section} />
  }

  if (section.variant === 'measureList' && hasOnlyRowContent) {
    return <BuildingInfoMeasureListSection section={section} />
  }

  if (section.consumptionControls != null) {
    return (
      <BuildingInfoEnergyConsumptionSection
        section={section}
        accentColor={accentColor}
      />
    )
  }

  if (
    section.id === 'calculationContext' &&
    section.title != null &&
    rows.length > 0 &&
    section.description == null &&
    (section.metrics?.length ?? 0) === 0 &&
    section.consumptionControls == null &&
    (section.scenarios?.length ?? 0) === 0 &&
    (section.notes?.length ?? 0) === 0
  ) {
    return (
      <BuildingInfoCalculationContextAccordion
        section={section}
        accentColor={accentColor}
      />
    )
  }

  return (
    <Box
      data-section-id={section.id}
      sx={{
        mt: '2.25rem',
      }}
    >
      {showComparisonIcon && (
        <RenovationIcon
          width="31px"
          height="25px"
          sx={{
            mb: '2.125rem',
          }}
        />
      )}
      {section.title != null && (
        <Box
          sx={{
            ...textSx,
            mb: '1rem',
            color: accentColor,
            textTransform: 'uppercase',
          }}
        >
          <BuildingInfoText text={section.title} />
        </Box>
      )}
      {section.description != null && (
        <Box
          sx={{
            ...textSx,
            mb: '1.25rem',
            color: '#111111',
          }}
        >
          <BuildingInfoText text={section.description} />
        </Box>
      )}
      {section.rows?.map((row) =>
        row.presentation === 'expandableSourceText' ? (
          <BuildingInfoExpandableSourceTextRow key={row.id} row={row} />
        ) : (
          <BuildingInfoRow key={row.id} row={row} />
        )
      )}
      {section.metrics?.map((metric) => (
        <BuildingInfoMetricBlock
          key={metric.id}
          metric={metric}
          accentColor={accentColor}
        />
      ))}
      {section.scenarios?.map((scenario) => (
        <BuildingInfoScenarioBlock key={scenario.id} scenario={scenario} />
      ))}
      {section.notes?.map((note) => (
        <BuildingInfoNoteText key={note.id} note={note} />
      ))}
    </Box>
  )
}

const BuildingInfoPanelHeadingGraphic = ({
  panelId,
}: {
  panelId: EnergymapBuildingInfoPanelId
}) => {
  if (panelId === 'energyConsumption') {
    return (
      <BuildingInfoDecorativeImage
        src={BUILDING_INFO_ASSETS.energyLightning}
        width="18.4123px"
        height="26.0304px"
        sx={{
          position: 'absolute',
          top: 'var(--building-info-heading-graphic-top, 3.125rem)',
          left: 0,
        }}
      />
    )
  }

  if (panelId === 'renovationRecommendations') {
    return (
      <RenovationIcon
        sx={{
          position: 'absolute',
          top: 'var(--building-info-heading-graphic-top, 3.25rem)',
          left: 0,
        }}
      />
    )
  }

  return null
}

const BuildingInfoPanelHeroGraphic = ({
  panelId,
}: {
  panelId: EnergymapBuildingInfoPanelId
}) => {
  if (panelId !== 'renovationRecommendations') {
    return null
  }

  return (
    <BuildingInfoFigmaGraphic
      src={BUILDING_INFO_ASSETS.renovationBuilding}
      dimensions={BUILDING_INFO_GRAPHIC_DIMENSIONS.renovationBuilding}
      testId="building-info-graphic-renovation-building"
      sx={{
        mt: '2.75rem',
        mb: '2.75rem',
        mx: 'auto',
      }}
    />
  )
}

const BuildingInfoPanelBody = ({
  detailsFooter,
  panel,
  titleId,
  accentColor,
  sections = panel.sections,
  showDescription = true,
  showHeroGraphic = true,
  sx,
}: {
  detailsFooter?: React.ReactNode
  panel: EnergymapBuildingInfoPanel
  titleId: string
  accentColor: string
  sections?: EnergymapBuildingInfoSection[]
  showDescription?: boolean
  showHeroGraphic?: boolean
  sx?: AppSxProps
}) => {
  if (sections.length === 0) {
    return null
  }

  return (
    <Box
      sx={[
        {
          boxSizing: 'border-box',
          position: 'relative',
        },
        ...toSxArray(sx),
      ]}
    >
      <BuildingInfoPanelHeadingGraphic panelId={panel.id} />
      <Box
        id={titleId}
        sx={{
          fontSize: '0.75rem',
          fontWeight: 400,
          lineHeight: '1.125rem',
          letterSpacing: '0.1em',
          color: accentColor,
          textTransform: 'uppercase',
          whiteSpace: 'normal',
        }}
      >
        <BuildingInfoText text={panel.title} />
      </Box>
      <Box
        sx={{
          mt: 'var(--building-info-heading-divider-mt, 1.375rem)',
          borderTop: '0.3px solid #cfcfcf',
        }}
      />
      {showHeroGraphic && <BuildingInfoPanelHeroGraphic panelId={panel.id} />}
      {showDescription && panel.description != null && (
        <Box
          sx={{
            ...textSx,
            mt: panel.id === 'renovationRecommendations' ? 0 : '1.875rem',
            color: '#111111',
          }}
        >
          <BuildingInfoText text={panel.description} />
        </Box>
      )}
      {sections.map((section) => (
        <BuildingInfoSectionBlock
          key={section.id}
          section={section}
          accentColor={accentColor}
        />
      ))}
      {panel.id === 'buildingDetails' && detailsFooter}
    </Box>
  )
}

const getTabPagePanelAccentColor = ({
  tabId,
  panelId,
}: {
  tabId: BuildingInfoTabId
  panelId: EnergymapBuildingInfoPanelId
}) =>
  tabId === 'renovation' && panelId === 'buildingDetails'
    ? '#111111'
    : PANEL_ACCENTS[panelId]

const getStackedTabPagePanelContentSx = ({
  index,
  panelCount,
}: {
  index: number
  panelCount: number
}): AppSxProps => ({
  '--building-info-consumption-results-gap': '1.5rem',
  // Stacked pages also serve forced mobile layouts on desktop. Their parent
  // owns no gutter, so apply the Energy content inset once, relative to the panel.
  width: `calc(100% - 2 * ${BUILDING_INFO_MOBILE_PADDING_X})`,
  maxWidth: '100%',
  mx: 'auto',
  pt: {
    mobile: index === 0 ? '7.5rem' : '6.25rem',
    desktop: index === 0 ? '6.25rem' : '5rem',
  },
  pb: {
    mobile: index === panelCount - 1 ? '8rem' : '5rem',
    desktop: index === panelCount - 1 ? '6.5rem' : '5rem',
  },
})

const getDesktopGridPanelContentSx = ({
  panelId,
}: {
  panelId: EnergymapBuildingInfoPanelId
}): AppSxProps => ({
  width: `min(${PANEL_CONTENT_WIDTHS[panelId]}, calc(100% - 3rem))`,
  maxWidth: '100%',
  pt: DESKTOP_HEADING_TOP,
  pb: DESKTOP_SECTION_BOTTOM_PADDING,
  mx: 'auto',
  '--building-info-heading-graphic-top': DESKTOP_HEADING_GRAPHIC_TOP,
  '--building-info-heading-divider-mt': DESKTOP_HEADING_DIVIDER_MARGIN_TOP,
})

const BuildingInfoPanelSection = ({
  detailsFooter,
  panel,
  tabId,
  bodySx,
  sections,
  showDescription,
  showHeroGraphic,
  sx,
}: {
  detailsFooter?: React.ReactNode
  panel: EnergymapBuildingInfoPanel
  tabId: BuildingInfoTabId
  bodySx?: AppSxProps
  sections?: EnergymapBuildingInfoSection[]
  showDescription?: boolean
  showHeroGraphic?: boolean
  sx?: AppSxProps
}) => {
  const titleId = React.useId()
  const presentedSections = sections ?? panel.sections
  const accentColor = getTabPagePanelAccentColor({
    tabId,
    panelId: panel.id,
  })

  if (presentedSections.length === 0) {
    return null
  }

  return (
    <Box
      component="section"
      aria-labelledby={titleId}
      data-testid={`building-info-panel-${panel.id}`}
      data-panel-id={panel.id}
      sx={[
        {
          width: '100%',
          minWidth: 0,
          minHeight: 0,
          backgroundColor: 'inherit',
          flexShrink: 0,
        },
        ...toSxArray(sx),
      ]}
    >
      <BuildingInfoPanelBody
        detailsFooter={detailsFooter}
        panel={panel}
        titleId={titleId}
        accentColor={accentColor}
        sections={presentedSections}
        showDescription={showDescription}
        showHeroGraphic={showHeroGraphic}
        sx={bodySx}
      />
    </Box>
  )
}

const BuildingInfoStackedTabPageSection = ({
  detailsFooter,
  panel,
  tabId,
  index,
  panelCount,
}: {
  detailsFooter?: React.ReactNode
  panel: EnergymapBuildingInfoPanel
  tabId: BuildingInfoTabId
  index: number
  panelCount: number
}) => {
  return (
    <Box
      sx={{
        width: '100%',
        minWidth: 0,
        backgroundColor: PANEL_BACKGROUNDS[panel.id],
        flexShrink: 0,
      }}
    >
      <BuildingInfoPanelSection
        detailsFooter={detailsFooter}
        panel={panel}
        tabId={tabId}
        bodySx={getStackedTabPagePanelContentSx({
          index,
          panelCount,
        })}
      />
    </Box>
  )
}

const BuildingInfoDesktopGrid = ({
  tab,
  children,
}: {
  tab: EnergymapBuildingInfoTabTopology
  children: React.ReactNode
}) => (
  <Box
    data-testid="building-info-grid"
    data-building-info-grid-layout={tab.id}
    data-building-info-content-width={tab.desktopContentWidthPx}
    sx={{
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'center',
      width: `min(${tab.desktopContentWidthPx}px, 100%)`,
      maxWidth: '100%',
      mx: 'auto',
      flexGrow: tab.id === 'basic' ? 1 : undefined,
      backgroundColor: '#f9f9f9',
    }}
  >
    {children}
  </Box>
)

const getDesktopPanelRegionSlot = ({
  row,
  panelId,
}: {
  row: EnergymapBuildingInfoDesktopPanelRow
  panelId: EnergymapBuildingInfoPanelId
}) => {
  if (row.id === 'basic') {
    return panelId === 'energyConsumption'
      ? 'basic-energy'
      : 'basic-building-details'
  }

  if (panelId === 'energyConsumption') {
    return 'top-energy'
  }

  return panelId === 'renovationRecommendations'
    ? 'top-renovation'
    : 'top-building-details'
}

const BuildingInfoDesktopPanelRow = ({
  detailsFooter,
  tabId,
  row,
}: {
  detailsFooter?: React.ReactNode
  tabId: BuildingInfoTabId
  row: EnergymapBuildingInfoDesktopPanelRow
}) => (
  <Box
    data-testid={`building-info-grid-row-${row.id}`}
    data-grid-row={row.id}
    data-grid-region-count={row.regions.length}
    data-grid-content-width={row.contentWidthPx}
    sx={{
      display: 'grid',
      gridTemplateColumns: row.regions
        .map(({ targetWidthPx }) => `minmax(0, ${targetWidthPx}fr)`)
        .join(' '),
      width: `min(${row.contentWidthPx}px, 100%)`,
      maxWidth: '100%',
      flexGrow: row.id === 'basic' ? 1 : undefined,
    }}
  >
    {row.regions.map((region) => {
      const slot = getDesktopPanelRegionSlot({
        row,
        panelId: region.panel.id,
      })

      return (
        <Box
          key={region.id}
          data-testid={`building-info-grid-section-${slot}`}
          data-grid-row={row.id}
          data-grid-slot={slot}
          data-panel-id={region.panel.id}
          sx={{
            minWidth: 0,
            minHeight: '100%',
            backgroundColor: PANEL_BACKGROUNDS[region.panel.id],
          }}
        >
          <BuildingInfoPanelSection
            detailsFooter={detailsFooter}
            panel={region.panel}
            tabId={tabId}
            sections={region.sections}
            sx={{ minHeight: '100%', height: '100%' }}
            bodySx={getDesktopGridPanelContentSx({
              panelId: region.panel.id,
            })}
          />
        </Box>
      )
    })}
  </Box>
)

const BuildingInfoRenovationComparisonWide = ({
  panel,
  section,
}: {
  panel: EnergymapBuildingInfoPanel
  section: EnergymapBuildingInfoSection
}) => {
  const titleId = React.useId()

  return (
    <Box
      component="section"
      aria-labelledby={section.title == null ? undefined : titleId}
      data-testid="building-info-renovation-comparison-wide"
      data-panel-id={panel.id}
      sx={{
        display: 'grid',
        gridTemplateColumns: '440fr 560fr',
        minHeight: '100%',
      }}
    >
      <Box
        sx={{
          width: 'min(22.5rem, calc(100% - 5rem))',
          maxWidth: '100%',
          ml: '5rem',
          pt: '7.5rem',
          pb: DESKTOP_SECTION_BOTTOM_PADDING,
          boxSizing: 'border-box',
        }}
      >
        <RenovationIcon width="31px" height="25px" />
        {section.title != null && (
          <Box
            id={titleId}
            sx={{
              mt: '2rem',
              fontSize: '0.75rem',
              fontWeight: 400,
              lineHeight: '1.125rem',
              letterSpacing: '0.1em',
              color: PANEL_ACCENTS.renovationRecommendations,
              textTransform: 'uppercase',
            }}
          >
            <BuildingInfoText text={section.title} />
          </Box>
        )}
        <Box
          sx={{
            mt: '1.875rem',
            borderTop: '0.3px solid #cfcfcf',
          }}
        />
        {section.description != null && (
          <Box
            sx={{
              ...textSx,
              mt: '1.875rem',
              maxWidth: '20.375rem',
              color: '#111111',
            }}
          >
            <BuildingInfoText text={section.description} />
          </Box>
        )}
      </Box>
      <Box
        sx={{
          width: `min(${PANEL_CONTENT_WIDTHS.renovationRecommendations}, calc(100% - 4rem))`,
          maxWidth: '100%',
          ml: '3.75rem',
          pt: '16.875rem',
          pb: DESKTOP_SECTION_BOTTOM_PADDING,
          boxSizing: 'border-box',
        }}
      >
        {section.rows?.map((row) =>
          row.presentation === 'expandableSourceText' ? (
            <BuildingInfoExpandableSourceTextRow key={row.id} row={row} />
          ) : (
            <BuildingInfoRow key={row.id} row={row} />
          )
        )}
        {section.metrics?.map((metric) => (
          <BuildingInfoMetricBlock
            key={metric.id}
            metric={metric}
            accentColor={PANEL_ACCENTS.renovationRecommendations}
          />
        ))}
        {section.consumptionControls != null && (
          <BuildingInfoEnergyConsumptionSection
            section={section}
            accentColor={PANEL_ACCENTS.renovationRecommendations}
          />
        )}
        {section.scenarios?.map((scenario) => (
          <BuildingInfoScenarioBlock key={scenario.id} scenario={scenario} />
        ))}
        {section.notes?.map((note) => (
          <BuildingInfoNoteText key={note.id} note={note} />
        ))}
      </Box>
    </Box>
  )
}

const BuildingInfoRenovationEffectivenessContent = () => (
  <Box
    data-testid="building-info-renovation-effectiveness-content"
    sx={{
      width: `min(${PANEL_CONTENT_WIDTHS.buildingDetails}, calc(100% - 4rem))`,
      maxWidth: '100%',
      ml: '4.375rem',
      pt: '11.75rem',
      pb: DESKTOP_SECTION_BOTTOM_PADDING,
    }}
  >
    <Box
      sx={{
        fontSize: '0.75rem',
        fontWeight: 400,
        lineHeight: '1.125rem',
        letterSpacing: '0.1em',
        color: '#111111',
        textTransform: 'uppercase',
      }}
    >
      <TText
        keyName="sidebar.building_info.panels.renovation.effectiveness.title"
        ns="energiakartta"
      />
    </Box>
    <Box
      sx={{
        mt: '0.75rem',
        borderTop: '0.3px solid #cfcfcf',
      }}
    />
    <Box
      sx={{
        ...textSx,
        mt: '2.5rem',
        color: '#111111',
        whiteSpace: 'normal',
        '& b': {
          fontWeight: 700,
        },
      }}
    >
      <TText
        keyName="sidebar.building_info.panels.renovation.effectiveness.body"
        ns="energiakartta"
      />
    </Box>
    <Box
      aria-hidden="true"
      data-testid="building-info-renovation-effectiveness-indicator"
      sx={{
        mt: '3rem',
        display: 'flex',
        justifyContent: 'center',
        alignItems: 'center',
        gap: '0.625rem',
      }}
    >
      <Box
        sx={{
          width: '25px',
          height: '10px',
          borderRadius: '5px',
          backgroundColor: '#111111',
        }}
      />
      <Box
        sx={{
          width: '10px',
          height: '10px',
          borderRadius: '50%',
          backgroundColor: '#a0a0a0',
        }}
      />
    </Box>
  </Box>
)

const BuildingInfoDesktopTabPageContent = ({
  detailsFooter,
  tab,
}: {
  detailsFooter?: React.ReactNode
  tab: EnergymapBuildingInfoTabTopology
}) => (
  <BuildingInfoDesktopGrid tab={tab}>
    {tab.desktopRows.map((row) =>
      row.kind === 'panels' ? (
        <BuildingInfoDesktopPanelRow
          key={row.id}
          tabId={tab.id}
          row={row}
          detailsFooter={detailsFooter}
        />
      ) : (
        <Box
          key={row.id}
          data-testid="building-info-grid-row-renovationComparison"
          data-grid-row={row.id}
          data-grid-region-count="2"
          sx={{
            display: 'grid',
            gridTemplateColumns: 'minmax(0, 1000fr) minmax(0, 440fr)',
            width: `min(${row.contentWidthPx}px, 100%)`,
            maxWidth: '100%',
          }}
        >
          <Box
            data-testid="building-info-grid-section-bottom-wide"
            data-grid-row={row.id}
            data-grid-slot="bottom-wide"
            data-panel-id={row.panel.id}
            sx={{
              minWidth: 0,
              minHeight: '100%',
              backgroundColor: PANEL_BACKGROUNDS.energyConsumption,
            }}
          >
            <BuildingInfoRenovationComparisonWide
              panel={row.panel}
              section={row.section}
            />
          </Box>
          <Box
            data-testid="building-info-grid-section-bottom-right"
            data-grid-row={row.id}
            data-grid-slot="bottom-right"
            data-panel-id={row.panel.id}
            sx={{
              minWidth: 0,
              minHeight: '100%',
              backgroundColor: RENOVATION_EFFECTIVENESS_BACKGROUND,
            }}
          >
            <BuildingInfoRenovationEffectivenessContent />
          </Box>
        </Box>
      )
    )}
  </BuildingInfoDesktopGrid>
)

const BuildingInfoStackedTabPageContent = ({
  detailsFooter,
  tabId,
  panels,
}: {
  detailsFooter?: React.ReactNode
  tabId: BuildingInfoTabId
  panels: EnergymapBuildingInfoPanel[]
}) => (
  <>
    {panels.map((panel, index) => (
      <BuildingInfoStackedTabPageSection
        detailsFooter={detailsFooter}
        key={panel.id}
        panel={panel}
        tabId={tabId}
        index={index}
        panelCount={panels.length}
      />
    ))}
  </>
)

const BuildingInfoTabPageContent = ({
  detailsFooter,
  tab,
  forceMobileLayout = false,
}: {
  detailsFooter?: React.ReactNode
  tab: EnergymapBuildingInfoTabTopology
  forceMobileLayout?: boolean
}) => {
  const isMobile = useIsMobile()
  const useMobileLayout = isMobile || forceMobileLayout
  const isDesktopBasicLayout = !useMobileLayout && tab.id === 'basic'

  return (
    <Box
      data-testid={`building-info-tab-page-${tab.id}`}
      data-building-info-tab-id={tab.id}
      sx={{
        display: 'flex',
        flexDirection: 'column',
        minHeight: '100%',
        flexGrow: isDesktopBasicLayout ? 1 : undefined,
        backgroundColor: '#f9f9f9',
      }}
    >
      {useMobileLayout ? (
        <BuildingInfoStackedTabPageContent
          tabId={tab.id}
          panels={tab.panels}
          detailsFooter={detailsFooter}
        />
      ) : (
        <BuildingInfoDesktopTabPageContent
          tab={tab}
          detailsFooter={detailsFooter}
        />
      )}
      {!tab.panels.some((panel) => panel.id === 'buildingDetails') && (
        <Box
          data-testid="building-info-page-footer"
          sx={{
            px: useMobileLayout ? BUILDING_INFO_MOBILE_PADDING_X : '1.5rem',
            pb: { mobile: '8rem', desktop: '2rem' },
          }}
        >
          {detailsFooter}
        </Box>
      )}
    </Box>
  )
}

const BuildingInfoActiveTabSync = ({
  activeTabId,
  topology,
  onActiveTabChange,
}: {
  activeTabId?: BuildingInfoTabId
  topology: EnergymapBuildingInfoPanelTopology
  onActiveTabChange?: (tabId: BuildingInfoTabId) => void
}) => {
  const tabsContext = useNullableSidebarPanelExtensionTabsContext()
  const setActiveTabId = tabsContext?.setActiveTabId
  const lastAppliedActiveTabId = React.useRef<BuildingInfoTabId | undefined>(
    undefined
  )
  const lastNotifiedActiveTabId = React.useRef<BuildingInfoTabId | undefined>(
    undefined
  )
  const requestedTabId =
    activeTabId == null
      ? undefined
      : resolveEnergymapBuildingInfoTab({
          topology,
          requestedTabId: activeTabId,
        })?.id
  const hasRequestedTab =
    requestedTabId != null &&
    tabsContext?.tabs.some((tab) => tab.tabId === requestedTabId) === true
  const resolvedActiveTabId = tabsContext?.resolvedActiveTabId

  React.useEffect(() => {
    lastAppliedActiveTabId.current = undefined
    lastNotifiedActiveTabId.current = undefined
  }, [topology.signature])

  React.useEffect(() => {
    if (
      requestedTabId == null ||
      !hasRequestedTab ||
      lastAppliedActiveTabId.current === requestedTabId
    ) {
      return
    }

    const timeoutId = window.setTimeout(() => {
      setActiveTabId?.(requestedTabId)
      lastAppliedActiveTabId.current = requestedTabId
    }, 0)

    return () => {
      window.clearTimeout(timeoutId)
    }
  }, [hasRequestedTab, requestedTabId, setActiveTabId, topology.signature])

  React.useEffect(() => {
    if (
      !isBuildingInfoTabId(resolvedActiveTabId) ||
      !topology.availableTabs.some((tab) => tab.id === resolvedActiveTabId) ||
      lastNotifiedActiveTabId.current === resolvedActiveTabId
    ) {
      return
    }

    if (
      requestedTabId != null &&
      resolvedActiveTabId !== requestedTabId &&
      lastAppliedActiveTabId.current !== requestedTabId
    ) {
      return
    }

    lastNotifiedActiveTabId.current = resolvedActiveTabId
    onActiveTabChange?.(resolvedActiveTabId)
  }, [onActiveTabChange, requestedTabId, resolvedActiveTabId, topology])

  return null
}

const TwoPanelIcon = () => (
  <img
    src="/files/img/energiakartta/sidebar/building-info-two-panel.svg"
    alt=""
    aria-hidden="true"
    style={{
      display: 'block',
      width: '26.8px',
      height: '21.8px',
    }}
  />
)

const ThreePanelIcon = () => (
  <Box
    sx={{
      position: 'relative',
      width: '18.75px',
      height: '19.5px',
      overflow: 'visible',
    }}
  >
    <img
      src="/files/img/energiakartta/sidebar/building-info-three-panel-left.svg"
      alt=""
      aria-hidden="true"
      style={{
        position: 'absolute',
        top: '8px',
        left: 0,
        display: 'block',
        width: '11.75px',
        height: '14.65px',
      }}
    />
    <img
      src="/files/img/energiakartta/sidebar/building-info-three-panel-right.svg"
      alt=""
      aria-hidden="true"
      style={{
        position: 'absolute',
        top: '1px',
        right: 0,
        display: 'block',
        width: '11.75px',
        height: '14.65px',
      }}
    />
  </Box>
)

const getBuildingInfoPageControlsSx = ({
  forceMobileLayout = false,
  isDesktopFullscreenLayout = false,
}: {
  forceMobileLayout?: boolean
  isDesktopFullscreenLayout?: boolean
}): AppSxProps | undefined => {
  if (forceMobileLayout || !isDesktopFullscreenLayout) {
    return undefined
  }

  return {
    position: 'fixed',
    top: `${MAP_CONTROL_EDGE_GUTTER_PX}px`,
    right: `${MAP_CONTROL_EDGE_GUTTER_PX}px`,
    left: 'auto',
    gap: '4px',
    px: 0,
    py: 0,
    backgroundColor: 'transparent',
    borderBottom: 0,
    zIndex: (theme: AppTheme) => theme.zIndex.drawer + 14,
  }
}

const BuildingInfoProvenanceTrigger = ({
  label,
  expanded,
  regionId,
  triggerRef,
  onPointerActivationStart,
  onPointerActivationRelease,
  onPointerActivationCancel,
  onOpen,
}: {
  label: string
  expanded: boolean
  regionId: string
  triggerRef: React.MutableRefObject<HTMLButtonElement | null>
  onPointerActivationStart: () => void
  onPointerActivationRelease: () => void
  onPointerActivationCancel: () => void
  onOpen: () => void
}) => (
  <ButtonBase
    ref={triggerRef}
    type="button"
    aria-label={label}
    aria-expanded={expanded}
    aria-controls={regionId}
    data-testid="building-info-provenance-trigger"
    onPointerDown={onPointerActivationStart}
    onPointerUp={onPointerActivationRelease}
    onPointerCancel={onPointerActivationCancel}
    onPointerLeave={(event) => {
      if (event.buttons !== 0) onPointerActivationCancel()
    }}
    onClick={onOpen}
    sx={{
      mt: '1.5rem',
      width: 32,
      height: 32,
      minWidth: 0,
      display: 'inline-flex',
      alignItems: 'center',
      justifyContent: 'flex-start',
      borderRadius: 0,
      boxShadow: 'none',
      lineHeight: 0,
    }}
  >
    <InfoCircle
      aria-hidden="true"
      sx={{
        width: 18,
        height: 18,
        // Align the painted ring, inset 1 unit in its 16-unit viewBox,
        // with the detail labels while keeping the transparent hit area.
        transform: 'translateX(-1.125px)',
      }}
    />
  </ButtonBase>
)

export const BuildingInfoTabPages = ({
  renovation,
  reportIntro,
  reportBuildingDetails,
  additionalControls,
  missingData,
  locale,
  topology,
  ariaLabels,
  activeTabId,
  forceMobileLayout = false,
  isDesktopFullscreenLayout = false,
  onActiveTabChange,
  onTabAnchorChange,
  onClose,
  onCollapse,
}: BuildingInfoTabPagesProps) => {
  const { t } = useTranslate('energiakartta')
  const [provenanceDisclosureState, setProvenanceDisclosureState] =
    React.useState<BuildingInfoProvenanceDisclosureState>('closed')
  const provenanceDisclosureStateRef =
    React.useRef<BuildingInfoProvenanceDisclosureState>('closed')
  const isProvenanceOpen = provenanceDisclosureState === 'open'
  const [effectiveWaterProjection, setEffectiveWaterProjection] =
    React.useState<EnergymapEffectiveWaterProjection>()
  const [energySelection, setEnergySelection] =
    React.useState<EnergymapBuildingInfoEnergySelection>()
  const handleEnergySelectionChange = React.useCallback(
    (selection: EnergymapBuildingInfoEnergySelection) => {
      setEnergySelection((current) =>
        JSON.stringify(current) === JSON.stringify(selection)
          ? current
          : selection
      )
    },
    []
  )
  const energyPanel = topology.availableTabs
    .flatMap((tab) => tab.panels)
    .find((panel) => panel.id === 'energyConsumption')
  const energySection = energyPanel?.sections.find(
    (section) => section.id === 'estimatedConsumption'
  )
  const energyControls = energySection?.consumptionControls
  const waterMetric = energyControls?.primaryMetrics.find(
    (metric) => metric.id === 'water'
  )
  const waterMissingReason = missingData?.items.find(
    (item) => item.id === 'energyConsumption.water'
  )?.evidence
  const effectiveEnergySelection =
    energySelection ??
    (energyControls == null
      ? undefined
      : {
          primaryMetricId: energyControls.defaultPrimaryMetricId,
          selectedSubmetricIds: energyControls.defaultEnergySubmetricIds ?? [],
        })
  const selectedEnergy =
    energyControls != null &&
    effectiveEnergySelection?.primaryMetricId === 'energy'
      ? getSelectedEnergyConsumption({
          controls: energyControls,
          ...effectiveEnergySelection,
        })
      : undefined
  const energyProvenance =
    selectedEnergy == null || energyPanel == null || energySection == null
      ? null
      : deriveEnergymapBuildingInfoProvenanceSummary({
          panels: [
            {
              ...energyPanel,
              sections: [{ ...energySection, notes: undefined }],
            },
          ],
          locale,
          energySelection: effectiveEnergySelection,
        })
  const provenanceTriggerRef = React.useRef<HTMLButtonElement | null>(null)
  const provenanceHeadingRef = React.useRef<HTMLHeadingElement | null>(null)
  const returnFocusFrameRef = React.useRef<number | null>(null)
  const pointerReleaseFrameRef = React.useRef<number | null>(null)
  const generatedProvenanceId = React.useId().replace(/:/g, '')
  const provenanceRegionId = `building-info-provenance-region-${generatedProvenanceId}`
  const provenanceHeadingId = `building-info-provenance-heading-${generatedProvenanceId}`
  const provenanceOpenLabel = t('sidebar.building_info.provenance.view.open', {
    language: locale,
  })
  const effectiveMissingData = React.useMemo(() => {
    if (missingData == null) return null

    let items = missingData.items
    if (effectiveWaterProjection != null) {
      items = items.filter((item) => item.id !== 'energyConsumption.water')
      if (effectiveWaterProjection.missingReason != null) {
        const nextOutputIndex = items.findIndex(
          (item) =>
            item.id === 'energyConsumption.cost' ||
            item.id === 'energyConsumption.co2' ||
            item.panelId === 'renovationRecommendations'
        )
        items.splice(
          nextOutputIndex < 0 ? items.length : nextOutputIndex,
          0,
          createWaterMissingItem(effectiveWaterProjection.missingReason)
        )
      }
    }

    if (activeTabId === 'renovation')
      items = items.map((item) =>
        item.id === 'energyConsumption.water'
          ? {
              ...item,
              label: {
                type: 'translation',
                keyName:
                  'sidebar.building_info.provenance.view.overview_water',
              },
            }
          : item
      )

    return { ...missingData, items }
  }, [activeTabId, effectiveWaterProjection, missingData])
  const handleEffectiveWaterProjectionChange = React.useCallback(
    (projection?: EnergymapEffectiveWaterProjection) => {
      setEffectiveWaterProjection(projection)
    },
    []
  )
  const updateProvenanceDisclosureState = React.useCallback(
    (nextState: BuildingInfoProvenanceDisclosureState) => {
      provenanceDisclosureStateRef.current = nextState
      setProvenanceDisclosureState(nextState)
    },
    []
  )
  const getProvenanceDisclosureState = React.useCallback(
    () => provenanceDisclosureStateRef.current,
    []
  )
  const effectiveWaterProjectionContextValue = React.useMemo(
    () => ({
      onProjectionChange: handleEffectiveWaterProjectionChange,
      onEnergySelectionChange: handleEnergySelectionChange,
      provenanceDisclosureState,
      getProvenanceDisclosureState,
    }),
    [
      getProvenanceDisclosureState,
      handleEffectiveWaterProjectionChange,
      handleEnergySelectionChange,
      provenanceDisclosureState,
    ]
  )
  const cancelPendingPointerRelease = React.useCallback(() => {
    if (pointerReleaseFrameRef.current == null) {
      return
    }

    window.cancelAnimationFrame(pointerReleaseFrameRef.current)
    pointerReleaseFrameRef.current = null
  }, [])
  const handleProvenancePointerActivationStart = React.useCallback(() => {
    if (provenanceDisclosureStateRef.current !== 'closed') {
      return
    }

    cancelPendingPointerRelease()
    updateProvenanceDisclosureState('pointerPending')
  }, [cancelPendingPointerRelease, updateProvenanceDisclosureState])
  const handleProvenancePointerActivationRelease = React.useCallback(() => {
    if (provenanceDisclosureStateRef.current !== 'pointerPending') {
      return
    }

    cancelPendingPointerRelease()
    pointerReleaseFrameRef.current = window.requestAnimationFrame(() => {
      pointerReleaseFrameRef.current = null
      if (provenanceDisclosureStateRef.current === 'pointerPending') {
        updateProvenanceDisclosureState('closed')
      }
    })
  }, [cancelPendingPointerRelease, updateProvenanceDisclosureState])
  const handleProvenancePointerActivationCancel = React.useCallback(() => {
    if (provenanceDisclosureStateRef.current !== 'pointerPending') {
      return
    }

    cancelPendingPointerRelease()
    updateProvenanceDisclosureState('closed')
  }, [cancelPendingPointerRelease, updateProvenanceDisclosureState])
  const handleOpenProvenance = React.useCallback(() => {
    cancelPendingPointerRelease()
    if (returnFocusFrameRef.current != null) {
      window.cancelAnimationFrame(returnFocusFrameRef.current)
      returnFocusFrameRef.current = null
    }
    updateProvenanceDisclosureState('open')
  }, [cancelPendingPointerRelease, updateProvenanceDisclosureState])
  const handleCloseProvenance = React.useCallback(() => {
    cancelPendingPointerRelease()
    updateProvenanceDisclosureState('closed')

    if (returnFocusFrameRef.current != null) {
      window.cancelAnimationFrame(returnFocusFrameRef.current)
    }
    returnFocusFrameRef.current = window.requestAnimationFrame(() => {
      returnFocusFrameRef.current = null
      if (provenanceTriggerRef.current?.isConnected) {
        provenanceTriggerRef.current.focus()
      }
    })
  }, [cancelPendingPointerRelease, updateProvenanceDisclosureState])

  React.useEffect(() => {
    if (!isProvenanceOpen) {
      return undefined
    }

    const frameId = window.requestAnimationFrame(() => {
      provenanceHeadingRef.current?.focus()
    })

    return () => {
      window.cancelAnimationFrame(frameId)
    }
  }, [isProvenanceOpen])

  React.useEffect(() => {
    if (!isProvenanceOpen) {
      return undefined
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') {
        return
      }

      event.preventDefault()
      handleCloseProvenance()
    }

    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [handleCloseProvenance, isProvenanceOpen])

  React.useEffect(
    () => () => {
      if (returnFocusFrameRef.current != null) {
        window.cancelAnimationFrame(returnFocusFrameRef.current)
      }
      if (pointerReleaseFrameRef.current != null) {
        window.cancelAnimationFrame(pointerReleaseFrameRef.current)
      }
    },
    []
  )

  if (topology.availableTabs.length === 0) {
    return null
  }

  const detailsFooter = (
    <BuildingInfoProvenanceTrigger
      label={provenanceOpenLabel}
      expanded={isProvenanceOpen}
      regionId={provenanceRegionId}
      triggerRef={provenanceTriggerRef}
      onPointerActivationStart={handleProvenancePointerActivationStart}
      onPointerActivationRelease={handleProvenancePointerActivationRelease}
      onPointerActivationCancel={handleProvenancePointerActivationCancel}
      onOpen={handleOpenProvenance}
    />
  )

  return (
    <BuildingInfoEffectiveWaterProjectionContext.Provider
      value={effectiveWaterProjectionContextValue}
    >
      <BuildingInfoActiveTabSync
        activeTabId={activeTabId}
        topology={topology}
        onActiveTabChange={onActiveTabChange}
      />
      {topology.availableTabs.map((tab) => {
        const buildingPanel = tab.panels.find(
          (panel) => panel.id === 'buildingDetails'
        )
        const isBasicTab = tab.id === 'basic'
        const tabLabel = isBasicTab
          ? ariaLabels.overview
          : ariaLabels.renovation

        return (
          <SidebarPanelExtensionTabContainer
            key={tab.id}
            tabId={tab.id}
            tabName={tabLabel}
            tabAriaLabel={tabLabel}
            tabIcon={isBasicTab ? <TwoPanelIcon /> : <ThreePanelIcon />}
            tabButtonRef={(node) => onTabAnchorChange?.(tab.id, node)}
          >
            <SidebarPanelExtensionPageContainer
              additionalControls={additionalControls}
              closeAriaLabel={ariaLabels.close}
              collapseAriaLabel={ariaLabels.collapse}
              onClose={onClose}
              onCollapse={() => onCollapse(tab.id)}
              contentSx={{
                backgroundColor: '#f9f9f9',
              }}
              controlsSx={getBuildingInfoPageControlsSx({
                forceMobileLayout,
                isDesktopFullscreenLayout,
              })}
            >
              <Box
                hidden={isProvenanceOpen}
                sx={{ display: isProvenanceOpen ? 'none' : 'contents' }}
              >
                {tab.id === 'renovation' && renovation ? (
                  <Box data-testid="building-info-tab-page-renovation">
                    {reportIntro}
                    <RenovationTab
                      {...renovation}
                      key={renovation.identity}
                      detailsFooter={
                        reportBuildingDetails ? undefined : detailsFooter
                      }
                      locale={locale}
                      forceMobileLayout={forceMobileLayout}
                      waterMetric={waterMetric}
                      waterMissingReason={waterMissingReason}
                      buildingInformation={
                        reportBuildingDetails ??
                        (buildingPanel && (
                          <BuildingInfoPanelSection
                            panel={buildingPanel}
                            tabId="renovation"
                            bodySx={{ width: '100%', m: 0, p: 0 }}
                          />
                        ))
                      }
                    />
                  </Box>
                ) : (
                  <BuildingInfoTabPageContent
                    detailsFooter={detailsFooter}
                    tab={tab}
                    forceMobileLayout={forceMobileLayout}
                  />
                )}
              </Box>
              <Box
                hidden={!isProvenanceOpen}
                sx={{ display: isProvenanceOpen ? 'contents' : 'none' }}
              >
                <BuildingInfoProvenanceView
                  missingData={effectiveMissingData}
                  energyProvenance={energyProvenance}
                  selectedEnergy={selectedEnergy}
                  locale={locale}
                  regionId={provenanceRegionId}
                  headingId={provenanceHeadingId}
                  headingRef={provenanceHeadingRef}
                  forceMobileLayout={forceMobileLayout}
                  onClose={handleCloseProvenance}
                />
              </Box>
            </SidebarPanelExtensionPageContainer>
          </SidebarPanelExtensionTabContainer>
        )
      })}
    </BuildingInfoEffectiveWaterProjectionContext.Provider>
  )
}

export const BuildingInfoActionRail = ({
  activeMode,
  availableModes,
  isCollapsed,
  orientation = 'column',
  ariaLabels,
  onModeChange,
  onModeAnchorChange,
}: BuildingInfoActionRailProps) => {
  const tooltipSide: BuildingInfoTooltipSide =
    orientation === 'row' ? 'top' : 'right'

  if (availableModes.length === 0) {
    return null
  }

  const actions: Record<
    BuildingInfoDesktopMode,
    { label: string; icon: React.ReactNode }
  > = {
    twoPanel: {
      label: ariaLabels.overview,
      icon: <TwoPanelIcon />,
    },
    threePanel: {
      label: ariaLabels.renovation,
      icon: <ThreePanelIcon />,
    },
  }

  return (
    <Box
      data-testid="building-info-action-rail"
      data-orientation={orientation}
      sx={{
        display: 'flex',
        flexDirection: orientation,
        gap: `${BUILDING_INFO_ACTION_BUTTON_GAP_PX}px`,
        pointerEvents: 'auto',
      }}
    >
      {availableModes.map((mode) => {
        const action = actions[mode]
        const active = activeMode === mode && !isCollapsed

        return (
          <BuildingInfoTooltip
            key={mode}
            title={action.label}
            side={tooltipSide}
          >
            {(triggerProps) => (
              <IconButton
                {...triggerProps}
                ref={(node) => {
                  onModeAnchorChange?.(mode, node)
                  const triggerRef = triggerProps.ref
                  if (typeof triggerRef === 'function') triggerRef(node)
                  else if (triggerRef) {
                    ;(
                      triggerRef as React.MutableRefObject<HTMLButtonElement | null>
                    ).current = node
                  }
                }}
                type="button"
                aria-label={action.label}
                aria-pressed={active}
                data-building-info-mode={mode}
                onClick={() => onModeChange(mode)}
                size="small"
                sx={actionButtonSx({ active })}
              >
                {action.icon}
              </IconButton>
            )}
          </BuildingInfoTooltip>
        )
      })}
    </Box>
  )
}
