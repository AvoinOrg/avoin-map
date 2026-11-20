import { useIsMobile } from '#/common/hooks/ui/useIsMobile'
import { BUILDING_INFO_MOBILE_PADDING_X } from 'applets/energy/common/layoutConstants'
import { ButtonBase } from '#/components/common/Button'
import type { ReactNode } from 'react'
import { useTranslate } from '@tolgee/react'
import { Box } from '#/common/style/theme'
import TText from '#/components/common/TText'
import DropDownMultiSelect from '#/components/common/DropDownMultiSelect'
import {
  compareRenovations,
  evaluateScenario,
  onNativeAreaBasis,
  recommendOverallRenovation,
} from 'applets/energy/common/renovation/model'
import {
  MEASURE_KEYS,
  RENOVATION_MEASURES,
  formatRenovationNumber,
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
  RenovationConsumptionResult,
  RenovationLimitations,
  RenovationQuantity,
  RenovationReasons,
  RenovationScenarioOutput,
} from './RenovationResults'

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

const RenovationTab = ({
  input,
  readState,
  controller,
  locale,
  forceMobileLayout,
  buildingInformation,
  detailsFooter,
}: {
  input: InputResolution
  readState: RenovationReadState
  controller: RenovationController
  locale: string
  forceMobileLayout: boolean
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
  const isMobile = useIsMobile()
  const stacked = forceMobileLayout || isMobile
  const panelSx = {
    minWidth: 0,
    px: stacked ? BUILDING_INFO_MOBILE_PADDING_X : '3.75rem',
    pt: '7.5rem',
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
    pb: stacked ? 0 : '5rem',
  }
  const upperPadding = 'calc((100% - 13rem) / 2)'
  const options = RENOVATION_MEASURES.map((value) => ({
    value,
    label: t(MEASURE_KEYS[value]),
    ariaLabel: t(MEASURE_KEYS[value]),
  }))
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
              mt: stacked ? '4rem' : '7.5rem',
            },
          }}
        >
          <Heading id="current.title" color="#075cff" />
          <Box component="p" sx={{ ...textSx, mt: '2rem' }}>
            <TText ns="energiakartta" keyName={key('current.description')} />
          </Box>
          <RenovationMetricControls
            group="top"
            metric={selections.topMetric}
            onChange={(value) => change('topMetric', value)}
          />
        </Box>
        <RenovationConsumptionResult
          normalized={current.result}
          annual={annual([])}
          basis={basis}
          locale={locale}
          tableSx={tableSx}
        >
          <Box
            sx={{ ...textSx, mt: '2rem' }}
            data-testid="renovation-read-state"
          >
            <TText ns="energiakartta" keyName={key(`read.${readState}`)} />
          </Box>
        </RenovationConsumptionResult>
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
        <RenovationConsumptionResult
          normalized={recommended?.result ?? null}
          annual={recommended ? annual(measures) : undefined}
          basis={basis}
          locale={locale}
          variant="recommendation"
          tableSx={tableSx}
        >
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
          <RenovationLimitations
            provenance={current.provenance}
            locale={locale}
          >
            <RankingDisclosure evidence={recommendation.evidence} />
          </RenovationLimitations>
        </RenovationConsumptionResult>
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
          <TText ns="energiakartta" keyName={key('comparison.description')} />
        </Box>
        <RenovationMetricControls
          group="bottom"
          metric={selections.bottomMetric}
          onChange={(value) => change('bottomMetric', value)}
        />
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
        {(['a', 'b'] as const).map((id) => (
          <Box
            key={id}
            data-testid={`renovation-scenario-${id}`}
            sx={{
              pb: '2.5rem',
              mb: '2.5rem',
              borderBottom: '1px solid #dbdbdb',
            }}
          >
            <DropDownMultiSelect
              sx={{ width: stacked ? '100%' : '16.25rem', maxWidth: '100%' }}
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
                  event.target.value.filter((value): value is SelectionToken =>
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
                <RenovationScenarioOutput
                  scenario={comparison[id]}
                  locale={locale}
                />
              </Box>
              <RenovationBuildingWireframe selection={selections[id]} />
            </Box>
          </Box>
        ))}
        <Box data-testid="renovation-difference" sx={textSx}>
          <Box component="h3" sx={textSx}>
            <TText ns="energiakartta" keyName={key('difference')} />
          </Box>
          {comparison.difference.status === 'available' ? (
            <>
              <RenovationQuantity
                amount={comparison.difference.amount}
                unit={comparison.difference.unit}
                locale={locale}
              />
              <Box component="p">
                <TText
                  ns="energiakartta"
                  keyName={key(`direction.${comparison.difference.direction}`)}
                />
              </Box>
              {comparison.difference.percentRelativeToA.status ===
              'available' ? (
                <Box
                  sx={{
                    color: '#a347ff',
                    bgcolor: '#f4e9ff',
                    borderRadius: '1rem',
                    px: '0.75rem',
                    py: '0.375rem',
                    display: 'inline-block',
                  }}
                >
                  <TText
                    ns="energiakartta"
                    keyName={key('difference_percent')}
                    params={{
                      percent: formatRenovationNumber(
                        comparison.difference.percentRelativeToA.value,
                        locale
                      ),
                    }}
                  />
                </Box>
              ) : (
                <RenovationReasons
                  reasons={comparison.difference.percentRelativeToA.reasons}
                />
              )}
              <RenovationBasis
                basis={comparison.difference.basis}
                locale={locale}
              />
            </>
          ) : (
            <RenovationReasons reasons={comparison.difference.reasons} />
          )}
        </Box>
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
