import { useIsMobile } from '#/common/hooks/ui/useIsMobile'
import { BUILDING_INFO_MOBILE_PADDING_X } from 'applets/energy/common/layoutConstants'
import { ButtonBase } from '#/components/common/Button'
import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import { useTranslate } from '@tolgee/react'
import { Box } from '#/common/style/theme'
import TText from '#/components/common/TText'
import DropDownMultiSelect from '#/components/common/DropDownMultiSelect'
import { NumberInputField } from '#/components/common/NumberInputField'
import SquishedSwitchWithLabel from '#/components/common/SquishedSwitchWithLabel'
import type { EnergymapBuildingInfoPrimaryMetric } from 'applets/energy/common/buildingInfo'
import {
  getEnergymapEffectiveWaterProjection,
  type EnergymapEffectiveWaterProjection,
} from 'applets/energy/common/buildingInfoProvenance'
import {
  projectBuildingInfoMissingReason,
  type BuildingInfoMissingReason,
} from 'applets/energy/common/buildingInfoMissingData'
import {
  getValidManualResidentCount,
  normalizeResidentCountOnCommit,
} from 'applets/energy/common/waterResidentCount'
import {
  compareRenovations,
  evaluateScenario,
  onNativeAreaBasis,
  recommendOverallRenovation,
} from 'applets/energy/common/renovation/model'
import {
  MEASURE_KEYS,
  RENOVATION_MEASURES,
  renovationKey as key,
} from 'applets/energy/common/renovation/presentation'
import type {
  InputResolution,
  OverallRecommendation,
  SelectionToken,
} from 'applets/energy/common/renovation/types'
import type { RenovationController } from './useRenovationController'
import type { RenovationReadState } from './useEffectiveRenovationInput'
import RenovationMetricControls from './RenovationMetricControls'
import RenovationBuildingWireframe from './RenovationBuildingWireframe'
import {
  RenovationBasis,
  RenovationComparisonOutput,
  RenovationConsumptionResult,
  RenovationLimitations,
  RenovationReasons,
  RenovationWaterConsumptionResult,
  type RenovationWaterResult,
} from './RenovationResults'
import { BuildingInfoText } from '../BuildingInfoText'

const textSx = {
  fontSize: '0.6875rem',
  lineHeight: '1.125rem',
  letterSpacing: '0.04em',
}
const Heading = ({ id, color = '#111' }: { id: string; color?: string }) => (
  <Box
    component="h2"
    sx={{
      m: 0,
      position: 'relative',
      pb: '0.875rem',
      borderBottom: '0.3px solid #cfcfcf',
      color,
      fontSize: '0.75rem',
      lineHeight: '1.125rem',
      fontWeight: 400,
      letterSpacing: '0.1em',
      textTransform: 'uppercase',
    }}
  >
    {id !== 'building.title' && id !== 'information.title' && (
      <Box
        aria-hidden="true"
        sx={{
          position: 'absolute',
          top: '-4.25rem',
          left: 0,
          width: 32,
          height: 26,
        }}
      >
        {id === 'current.title' ? (
          <img
            src="/files/img/energiakartta/sidebar/consumption-top-lightning.svg"
            alt=""
            width="18.4123"
            height="26.0304"
          />
        ) : (
          <>
            <img
              src="/files/img/energiakartta/sidebar/building-info-renovation-icon-center.svg"
              alt=""
              style={{
                position: 'absolute',
                width: '33.55%',
                height: '61.23%',
                top: '19.4%',
                left: '34.84%',
              }}
            />
            <img
              src="/files/img/energiakartta/sidebar/building-info-renovation-icon-arc-lower.svg"
              alt=""
              style={{
                position: 'absolute',
                width: '90.32%',
                height: '44%',
                left: 0,
                bottom: 0,
              }}
            />
            <img
              src="/files/img/energiakartta/sidebar/building-info-renovation-icon-arc-upper.svg"
              alt=""
              style={{
                position: 'absolute',
                width: '90.32%',
                height: '44%',
                right: 0,
                top: 0,
                transform: 'rotate(180deg)',
              }}
            />
          </>
        )}
      </Box>
    )}
    <TText ns="energiakartta" keyName={key(id)} />
  </Box>
)
const RecommendationMeasures = ({
  group,
  measures,
}: {
  group: 'renovation' | 'energy'
  measures: readonly string[]
}) => (
  <Box
    sx={{
      display: 'grid',
      gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
      gap: '1rem',
      mt: '2rem',
      pt: '1rem',
      borderTop: '0.3px solid #cfcfcf',
      overflowWrap: 'anywhere',
    }}
  >
    <Box component="h3" sx={{ ...textSx, m: 0, fontWeight: 400 }}>
      <TText ns="energiakartta" keyName={key(`measures.${group}`)} />
    </Box>
    {measures.length > 0 ? (
      <Box
        component="ul"
        sx={{
          listStyle: 'none',
          p: 0,
          m: 0,
          textAlign: 'right',
          fontWeight: 700,
        }}
      >
        {measures.map((measure) => (
          <li key={measure}>
            <TText
              ns="energiakartta"
              keyName={MEASURE_KEYS[measure as SelectionToken]}
            />
          </li>
        ))}
      </Box>
    ) : (
      <Box sx={{ textAlign: 'right' }}>
        <TText ns="energiakartta" keyName={key('measures.empty')} />
      </Box>
    )}
  </Box>
)

const RenovationWaterResidentControl = ({
  projection,
  isOverrideEnabled,
  manualResidentCount,
  manualResidentCountRawValue,
  onOverrideEnabledChange,
  onManualResidentCountRawValueChange,
}: {
  projection: EnergymapEffectiveWaterProjection
  isOverrideEnabled: boolean
  manualResidentCount: number | null
  manualResidentCountRawValue: string
  onOverrideEnabledChange: (enabled: boolean) => void
  onManualResidentCountRawValueChange: (rawValue: string) => void
}) => {
  const control = projection.residentCountControl
  const residentLabelId = `renovation-water-resident-${useId()}`

  return (
    <Box
      data-testid="renovation-water-resident-control"
      data-provenance-id={control.provenance?.id}
      data-provenance-input-ids={control.provenance?.inputIds?.join(' ')}
      data-source-properties={control.sourceProperties?.join(' ')}
      sx={{
        mt: '1.5rem',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'stretch',
        gap: '0.625rem',
      }}
    >
      {(isOverrideEnabled || control.defaultValue != null) && (
        <Box
          sx={{
            display: 'grid',
            gridTemplateColumns: 'minmax(0, 1fr) 4.75rem',
            columnGap: isOverrideEnabled ? '1.75rem' : '0.75rem',
            alignItems: 'center',
            width: '100%',
            minHeight: '1.5rem',
          }}
        >
          <Box id={residentLabelId} sx={{ ...textSx, color: '#111' }}>
            <BuildingInfoText text={control.label} />
          </Box>
          <Box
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
                value={manualResidentCount ?? control.defaultValue}
                minValue={control.minValue}
                maxValue={control.maxValue}
                incrementStepValue={1}
                format={{ maximumFractionDigits: 0 }}
                rawValue={manualResidentCountRawValue}
                containerSx={{ width: '4.75rem' }}
                formControlSx={{ width: '100%' }}
                inputSx={{
                  '& [data-slot="number-input-input"]': { px: '0.5rem' },
                }}
                inputSlotProps={{
                  inputMode: 'numeric',
                  'aria-labelledby': residentLabelId,
                }}
                onRawValueChange={onManualResidentCountRawValueChange}
                onRawValueCommitted={(rawValue) =>
                  onManualResidentCountRawValueChange(
                    String(
                      normalizeResidentCountOnCommit({
                        rawValue,
                        defaultValue: control.defaultValue,
                        minValue: control.minValue,
                        maxValue: control.maxValue,
                      }) ?? ''
                    )
                  )
                }
                onValueChange={(value) =>
                  onManualResidentCountRawValueChange(
                    value == null ? '' : String(value)
                  )
                }
              />
            ) : (
              <Box sx={{ ...textSx, fontWeight: 700, textAlign: 'right' }}>
                {control.defaultValue}
              </Box>
            )}
          </Box>
        </Box>
      )}
      <SquishedSwitchWithLabel
        checked={isOverrideEnabled}
        sx={{ width: 'fit-content', maxWidth: '100%' }}
        labelSx={{ ...textSx, ml: '0.625rem', color: '#111' }}
        onChange={(_event, checked) => onOverrideEnabledChange(checked)}
      >
        <BuildingInfoText text={control.toggleLabel} />
      </SquishedSwitchWithLabel>
      <Box
        component="ul"
        data-testid="renovation-water-basis"
        sx={{ ...textSx, my: 0, pl: '1rem', color: '#555' }}
      >
        <li>
          <TText
            ns="energiakartta"
            keyName={`sidebar.building_info.provenance.sources.${
              isOverrideEnabled
                ? 'user_resident_count'
                : 'current_reference_occupancy'
            }`}
          />
        </li>
        <li>
          <TText
            ns="energiakartta"
            keyName="sidebar.building_info.provenance.sources.current_reference_water"
          />
        </li>
        <li>
          <TText
            ns="energiakartta"
            keyName="sidebar.building_info.provenance.calculations.annual_water"
          />
        </li>
      </Box>
    </Box>
  )
}

const RankingDisclosure = ({
  evidence,
}: {
  evidence: OverallRecommendation['evidence']
}) => {
  const { t } = useTranslate('energiakartta')
  return (
    <>
      <p>
        <TText ns="energiakartta" keyName={key('ranking.method')} />
      </p>
      {evidence.length > 0 && (
        <Box component="ul" sx={{ pl: '1rem' }}>
          {evidence.map((category) => (
            <li key={category.metric}>
              <TText
                ns="energiakartta"
                keyName={key(`ranking.${category.status}`)}
                params={{
                  metric: t(
                    key(
                      category.metric === 'energy'
                        ? 'component.total'
                        : `metric.${category.metric}`
                    )
                  ),
                }}
              />
              {category.status === 'excluded' &&
                (category.reasons[0]?.code === 'nonpositive-denominator' ? (
                  <>
                    {' '}
                    <TText
                      ns="energiakartta"
                      keyName={key('ranking.positive_baseline')}
                    />
                  </>
                ) : (
                  <RenovationReasons reasons={category.reasons} />
                ))}
            </li>
          ))}
        </Box>
      )}
    </>
  )
}

export type SavedReportWater = {
  result: RenovationWaterResult
  residentDetails: ReactNode
  personal: boolean
}

const RenovationTab = ({
  input,
  readState,
  controller,
  identity,
  locale,
  forceMobileLayout,
  waterMetric,
  waterMissingReason,
  savedWater,
  reportedUtilities,
  buildingInformation,
  detailsFooter,
}: {
  input: InputResolution
  readState: RenovationReadState
  controller: RenovationController
  identity: string
  locale: string
  forceMobileLayout: boolean
  waterMetric?: EnergymapBuildingInfoPrimaryMetric
  waterMissingReason?: BuildingInfoMissingReason
  savedWater?: SavedReportWater
  reportedUtilities?: ReactNode
  buildingInformation?: ReactNode
  detailsFooter?: ReactNode
}) => {
  const { t } = useTranslate('energiakartta')
  const { selections, change } = controller
  const recommendation = recommendOverallRenovation({ input })
  const basis = input.status === 'available' ? input.inputs.basis : undefined
  const context = {
    input: onNativeAreaBasis(input),
    metric: selections.topMetric,
  }
  const current = evaluateScenario({ context, selection: [] })
  const measures = recommendation.winner?.selection.measures ?? []
  const recommended = recommendation.winner
    ? evaluateScenario({ context, selection: measures })
    : null
  const annual = (selection: readonly string[]) =>
    basis?.kind === 'annual'
      ? evaluateScenario({ context: { ...context, input }, selection }).result
      : undefined
  const comparison = compareRenovations({
    context: { input, metric: selections.bottomMetric },
    a: selections.a,
    b: selections.b,
  })
  const waterControl = waterMetric?.residentCountControl
  const createWaterEditorState = useCallback(
    () => ({
      identity,
      isOverrideEnabled: false,
      manualResidentCountRawValue: String(waterControl?.defaultValue ?? ''),
    }),
    [identity, waterControl?.defaultValue]
  )
  const [storedWaterEditorState, setWaterEditorState] = useState(
    createWaterEditorState
  )
  const waterEditorState =
    storedWaterEditorState.identity === identity
      ? storedWaterEditorState
      : createWaterEditorState()
  useEffect(() => {
    if (storedWaterEditorState.identity !== identity) {
      setWaterEditorState(createWaterEditorState())
    }
  }, [createWaterEditorState, identity, storedWaterEditorState.identity])
  const manualResidentCount =
    waterControl == null
      ? null
      : getValidManualResidentCount({
          rawValue: waterEditorState.manualResidentCountRawValue,
          minValue: waterControl.minValue,
          maxValue: waterControl.maxValue,
        })
  const waterProjection = useMemo(
    () =>
      waterControl == null
        ? undefined
        : getEnergymapEffectiveWaterProjection({
            value: waterMetric?.value,
            residentCountControl: waterControl,
            isOverrideEnabled: waterEditorState.isOverrideEnabled,
            manualResidentCount,
            manualResidentCountRawValue:
              waterEditorState.manualResidentCountRawValue,
          }),
    [
      manualResidentCount,
      waterControl,
      waterEditorState.isOverrideEnabled,
      waterEditorState.manualResidentCountRawValue,
      waterMetric?.value,
    ]
  )
  const waterResult: RenovationWaterResult = useMemo(() => {
    if (savedWater) return savedWater.result
    if (waterProjection?.calculationResult.status === 'complete') {
      return {
        status: 'available',
        amount: waterProjection.calculationResult.cubicMetersPerYear,
        value: waterProjection.value,
      }
    }

    const reason = waterProjection?.missingReason ?? waterMissingReason
    return {
      status: 'unavailable',
      reason:
        reason == null
          ? (waterMetric?.unavailableNote?.text ?? {
              type: 'translation',
              keyName: 'sidebar.building_info.panels.energy.unsupported.water',
            })
          : projectBuildingInfoMissingReason(reason),
    }
  }, [
    savedWater,
    waterMetric?.unavailableNote?.text,
    waterMissingReason,
    waterProjection,
  ])
  const topShowsWater = selections.topMetric.metric === 'water'
  const bottomShowsWater = selections.bottomMetric.metric === 'water'
  const waterResidentSourceKey =
    (savedWater?.personal ?? waterEditorState.isOverrideEnabled)
      ? 'user_resident_count'
      : 'current_reference_occupancy'
  const waterExplanation = (
    <>
      <TText
        ns="energiakartta"
        keyName={`sidebar.building_info.provenance.sources.${waterResidentSourceKey}`}
      />{' '}
      <TText
        ns="energiakartta"
        keyName="sidebar.building_info.provenance.calculations.annual_water"
      />{' '}
      <TText ns="energiakartta" keyName={key('reason.unsupported-water')} />
    </>
  )
  const waterResidentControl =
    savedWater?.residentDetails ??
    (waterProjection && (
      <RenovationWaterResidentControl
        projection={waterProjection}
        isOverrideEnabled={waterEditorState.isOverrideEnabled}
        manualResidentCount={manualResidentCount}
        manualResidentCountRawValue={
          waterEditorState.manualResidentCountRawValue
        }
        onOverrideEnabledChange={(isOverrideEnabled) =>
          setWaterEditorState({
            identity,
            isOverrideEnabled,
            manualResidentCountRawValue: String(
              isOverrideEnabled ? (waterControl?.defaultValue ?? '') : ''
            ),
          })
        }
        onManualResidentCountRawValueChange={(manualResidentCountRawValue) =>
          setWaterEditorState((current) => ({
            ...(current.identity === identity
              ? current
              : createWaterEditorState()),
            manualResidentCountRawValue,
          }))
        }
      />
    ))
  const isMobile = useIsMobile()
  const stacked = forceMobileLayout || isMobile
  const panelSx = {
    minWidth: 0,
    px: stacked ? BUILDING_INFO_MOBILE_PADDING_X : '3.75rem',
    pt: reportedUtilities ? '4.75rem' : '7.5rem',
    pb: '5rem',
  }
  // Share the two basis rows while keeping each panel together in the DOM.
  const upperPanelSx = stacked
    ? {}
    : {
        display: 'grid',
        gridTemplateColumns: 'minmax(0, 1fr)',
        gridTemplateRows: 'subgrid',
        gridRow: '1 / span 4',
        minHeight: 1300,
        '& > [data-renovation-result-details]': { gridRow: 4 },
      }
  const tableSx = stacked
    ? undefined
    : {
        mt: 0,
        display: 'grid',
        gridRow: '2 / span 2',
        gridTemplateColumns: 'minmax(0, 1fr)',
        gridTemplateRows: 'subgrid',
        '& > [data-metric-value-id="annualTotal"]': { gridRow: 1 },
        '& > [data-metric-value-id="perSquareMeter"]': { gridRow: 2 },
      }
  const upperHeaderSx = {
    gridRow: stacked ? undefined : 1,
    pb: stacked ? 0 : reportedUtilities ? '2rem' : '5rem',
  }
  const upperPadding = 'calc((100% - 13rem) / 2)'
  const options = RENOVATION_MEASURES.map((value) => ({
    value,
    label: t(MEASURE_KEYS[value]),
    ariaLabel: t(MEASURE_KEYS[value]),
  }))
  const readStateDetails = (
    <Box sx={{ ...textSx, mt: '2rem' }} data-testid="renovation-read-state">
      <TText ns="energiakartta" keyName={key(`read.${readState}`)} />
    </Box>
  )
  const recommendationDetails = (
    <>
      {recommendation.status !== 'recommended' && (
        <Box component="p" sx={textSx}>
          <TText
            ns="energiakartta"
            keyName={key(
              recommendation.status === 'unavailable'
                ? 'no_winner'
                : 'ranking.no_positive'
            )}
          />
        </Box>
      )}
      {recommendation.reasons.length > 0 && (
        <RenovationReasons reasons={recommendation.reasons} />
      )}
      <RecommendationMeasures
        group="renovation"
        measures={measures.filter((measure) => measure === 'windows')}
      />
      <RecommendationMeasures
        group="energy"
        measures={measures.filter((measure) => measure !== 'windows')}
      />
      <RenovationLimitations provenance={current.provenance} locale={locale}>
        <RankingDisclosure evidence={recommendation.evidence} />
      </RenovationLimitations>
    </>
  )
  return (
    <Box
      data-testid="renovation-tab"
      sx={{
        width: '100%',
        minWidth: 0,
        color: '#111',
        ...textSx,
        display: 'grid',
        gridTemplateColumns: stacked
          ? 'minmax(0, 1fr)'
          : 'minmax(0, 440fr) minmax(0, 560fr) minmax(0, 440fr)',
        gridTemplateRows: stacked ? undefined : 'auto auto auto minmax(0, 1fr)',
        alignItems: 'stretch',
      }}
    >
      <Box
        component="section"
        data-testid="renovation-top-controls"
        aria-label={t(key('current.title'))}
        sx={{
          ...panelSx,
          ...upperPanelSx,
          gridColumn: stacked ? undefined : 1,
          px: stacked ? panelSx.px : `clamp(1rem, ${upperPadding}, 4.875rem)`,
          bgcolor: '#fdfdfd',
        }}
      >
        <Box
          sx={{
            ...upperHeaderSx,
            '& > [data-renovation-controls]': {
              mt: reportedUtilities ? '2rem' : stacked ? '4rem' : '7.5rem',
            },
          }}
        >
          <Heading id="current.title" color="#075cff" />
          <Box component="p" sx={{ ...textSx, mt: '2rem' }}>
            {topShowsWater ? (
              waterExplanation
            ) : (
              <TText ns="energiakartta" keyName={key('current.description')} />
            )}
          </Box>
          {reportedUtilities}
          <RenovationMetricControls
            group="top"
            metric={selections.topMetric}
            onChange={(value) => change('topMetric', value)}
          />
          {topShowsWater && waterResidentControl}
        </Box>
        {topShowsWater ? (
          <RenovationWaterConsumptionResult
            result={waterResult}
            tableSx={tableSx}
          >
            {readStateDetails}
          </RenovationWaterConsumptionResult>
        ) : (
          <RenovationConsumptionResult
            normalized={current.result}
            annual={annual([])}
            basis={basis}
            locale={locale}
            tableSx={tableSx}
          >
            {readStateDetails}
          </RenovationConsumptionResult>
        )}
      </Box>
      <Box
        component="section"
        data-testid="renovation-recommendation"
        aria-label={t(key('recommendation.title'))}
        sx={{
          ...panelSx,
          ...upperPanelSx,
          gridColumn: stacked ? undefined : 2,
          pl: stacked ? panelSx.px : `clamp(1rem, ${upperPadding}, 3.75rem)`,
          pr: stacked ? panelSx.px : `clamp(1rem, ${upperPadding}, 4.375rem)`,
          bgcolor: '#fafafa',
        }}
      >
        <Box sx={upperHeaderSx}>
          <Heading id="recommendation.title" color="#a347ff" />
          <Box
            sx={{
              display: 'flex',
              justifyContent: stacked ? 'center' : 'flex-start',
              pl: stacked ? 0 : '4.5rem',
              mt: stacked ? '4rem' : '2.5rem',
            }}
          >
            <img
              src="/files/img/energiakartta/sidebar/building-info-renovation-building.svg"
              alt=""
              width="239.785"
              height="300"
              style={{ maxWidth: '100%', height: 'auto' }}
            />
          </Box>
        </Box>
        {topShowsWater ? (
          <RenovationWaterConsumptionResult
            result={recommended ? waterResult : undefined}
            variant="recommendation"
            tableSx={tableSx}
          >
            {recommendationDetails}
          </RenovationWaterConsumptionResult>
        ) : (
          <RenovationConsumptionResult
            normalized={recommended?.result ?? null}
            annual={recommended ? annual(measures) : undefined}
            basis={basis}
            locale={locale}
            variant="recommendation"
            tableSx={tableSx}
          >
            {recommendationDetails}
          </RenovationConsumptionResult>
        )}
      </Box>
      <Box
        component="section"
        data-testid="renovation-building-information"
        sx={{
          ...panelSx,
          px: stacked ? panelSx.px : '4.375rem',
          minHeight: stacked ? undefined : 1300,
          gridColumn: stacked ? undefined : 3,
          gridRow: stacked ? undefined : '1 / span 4',
          bgcolor: '#f4f4f4',
        }}
      >
        {buildingInformation ?? (
          <>
            <Heading id="building.title" />
            <Box component="p" sx={textSx}>
              <TText ns="energiakartta" keyName={key('building.missing')} />
            </Box>
          </>
        )}
        {input.status === 'available' && (
          <Box sx={{ ...textSx, mt: '2rem' }}>
            <TText
              ns="energiakartta"
              keyName={key('effective_tuple')}
              params={{
                year: String(input.inputs.year),
                type: t(key(`type.${input.inputs.type}`)),
                heating: t(key(`system.${input.inputs.system}`)),
              }}
            />
            <RenovationBasis basis={input.inputs.basis} locale={locale} />
          </Box>
        )}
        {detailsFooter}
      </Box>
      <Box
        component="section"
        data-testid="renovation-bottom-controls"
        sx={{
          ...panelSx,
          px: stacked ? panelSx.px : '4.875rem',
          // Figma anchors within the lower row: heading y=179, controls y=323.
          pt: stacked ? panelSx.pt : '11.1875rem',
          '& > h2': { ml: stacked ? 0 : '0.125rem' },
          '& > [data-renovation-controls]': {
            mt: stacked ? '4rem' : '1.5625rem',
          },
          bgcolor: '#fdfdfd',
        }}
      >
        <Heading id="comparison.title" color="#a347ff" />
        <Box component="p" sx={{ ...textSx, mt: '2rem' }}>
          {bottomShowsWater ? (
            waterExplanation
          ) : (
            <TText ns="energiakartta" keyName={key('comparison.description')} />
          )}
        </Box>
        <RenovationMetricControls
          group="bottom"
          metric={selections.bottomMetric}
          onChange={(value) => change('bottomMetric', value)}
        />
        {bottomShowsWater && !topShowsWater && waterResidentControl}
      </Box>
      <Box
        component="section"
        data-testid="renovation-comparison"
        aria-label={t(key('comparison.title'))}
        sx={{
          ...panelSx,
          pt: stacked ? panelSx.pt : '18.75rem',
          pr: stacked ? panelSx.px : '4.375rem',
          bgcolor: '#fdfdfd',
        }}
      >
        {(['a', 'b'] as const).map((id) => {
          const scenarioLabel = t(key(`scenario.${id}`))
          return (
            <Box
              key={id}
              data-testid={`renovation-scenario-${id}`}
              data-calculation={
                bottomShowsWater ? undefined : comparison[id].calculation
              }
              sx={{
                pb: '2.5rem',
                mb: '2.5rem',
                borderBottom: '1px solid #dbdbdb',
              }}
            >
              <DropDownMultiSelect
                applyNegativeMargins
                sx={{
                  width: stacked ? '100%' : '16.25rem',
                  maxWidth: '100%',
                  '& > [data-slot="multi-select-header"]': { px: 0 },
                }}
                label={
                  <TText ns="energiakartta" keyName={key(`scenario.${id}`)} />
                }
                placeholder={t(key('baseline'))}
                value={selections[id]}
                options={options}
                ariaLabel={t(key(`scenario.${id}.select`))}
                onChange={(event) =>
                  change(
                    id,
                    event.target.value.filter(
                      (value): value is SelectionToken =>
                        RENOVATION_MEASURES.includes(value as SelectionToken)
                    )
                  )
                }
              />
              <ButtonBase
                type="button"
                aria-label={t(key(`scenario.${id}.clear`))}
                onClick={() => change(id, [])}
                sx={{
                  mt: '0.75rem',
                  p: 0,
                  border: 0,
                  bgcolor: 'transparent',
                  textDecoration: 'underline',
                  cursor: 'pointer',
                  fontSize: '0.625rem',
                  color: '#555',
                }}
              >
                <TText ns="energiakartta" keyName={key('clear')} />
              </ButtonBase>
              <Box
                sx={{
                  display: 'flex',
                  gap: '0.75rem',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  mt: '1.5rem',
                  flexWrap: stacked ? 'wrap' : 'nowrap',
                }}
              >
                <Box sx={{ minWidth: 0, flex: '1 1 10rem' }}>
                  {bottomShowsWater ? (
                    <RenovationWaterConsumptionResult
                      result={waterResult}
                      variant="recommendation"
                      tableSx={{
                        mt: 0,
                        ml: '-1.875rem',
                        width: 'calc(100% + 1.875rem)',
                        '& > [data-metric-value-id]': {
                          width: '100%',
                          maxWidth: 'none',
                        },
                      }}
                    />
                  ) : (
                    <RenovationComparisonOutput
                      scenario={comparison[id]}
                      basis={basis}
                      locale={locale}
                      label={scenarioLabel}
                    />
                  )}
                </Box>
                <RenovationBuildingWireframe selection={selections[id]} />
              </Box>
            </Box>
          )
        })}
        <RenovationLimitations
          provenance={comparison.provenance}
          locale={locale}
        />
      </Box>
      <Box
        component="section"
        data-testid="renovation-static-information"
        sx={{
          ...panelSx,
          px: stacked ? panelSx.px : '4.375rem',
          pt: stacked ? panelSx.pt : '11.75rem',
          bgcolor: '#f0f0f0',
        }}
      >
        <Heading id="information.title" />
        <Box sx={{ ...textSx, mt: '2.5rem' }}>
          <TText ns="energiakartta" keyName={key('information.body')} />
        </Box>
      </Box>
    </Box>
  )
}
export default RenovationTab
