import { ButtonBase } from '#/components/common/Button'
import type { ReactNode } from 'react'
import { useTranslate } from '@tolgee/react'
import { Box } from '#/common/style/theme'
import TText from '#/components/common/TText'
import DropDownMultiSelect from '#/components/common/DropDownMultiSelect'
import {
  recommendRenovations,
  compareRenovations,
} from 'applets/energy/common/renovation/model'
import {
  MEASURE_KEYS,
  RENOVATION_MEASURES,
  formatRenovationNumber,
  renovationKey as key,
} from 'applets/energy/common/renovation/presentation'
import type {
  InputResolution,
  SelectionToken,
} from 'applets/energy/common/renovation/types'
import type { RenovationController } from './useRenovationController'
import type { RenovationReadState } from './useEffectiveRenovationInput'
import RenovationMetricControls from './RenovationMetricControls'
import RenovationBuildingWireframe from './RenovationBuildingWireframe'
import {
  RenovationBasis,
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
            src="/files/img/energiakartta/sidebar/building-info-energy-lightning.svg"
            alt=""
            width="19"
            height="28"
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
const MeasureNames = ({ measures }: { measures: readonly string[] }) => (
  <>
    {measures.length ? (
      measures.map((measure, index) => (
        <Box component="span" key={measure}>
          {index > 0 && ' + '}
          <TText
            ns="energiakartta"
            keyName={MEASURE_KEYS[measure as SelectionToken]}
          />
        </Box>
      ))
    ) : (
      <TText ns="energiakartta" keyName={key('baseline')} />
    )}
  </>
)

const RenovationTab = ({
  input,
  readState,
  controller,
  locale,
  forceMobileLayout,
  buildingInformation,
  certificateAdvice,
  detailsFooter,
}: {
  input: InputResolution
  readState: RenovationReadState
  controller: RenovationController
  locale: string
  forceMobileLayout: boolean
  buildingInformation?: ReactNode
  certificateAdvice?: ReactNode
  detailsFooter?: ReactNode
}) => {
  const { t } = useTranslate('energiakartta')
  const { selections, change } = controller
  const recommendation = recommendRenovations({
    input,
    metric: selections.topMetric,
  })
  const comparison = compareRenovations({
    context: { input, metric: selections.bottomMetric },
    a: selections.a,
    b: selections.b,
  })
  const winner = recommendation.winner
  const stacked = forceMobileLayout
  const panelSx = {
    minWidth: 0,
    px: stacked ? 'clamp(1.5rem, 15.8vw, 3.75rem)' : '3.75rem',
    pt: '7.5rem',
    pb: '5rem',
  }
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
        alignItems: 'stretch',
      }}
    >
      <Box
        component="section"
        data-testid="renovation-top-controls"
        sx={{
          ...panelSx,
          px: stacked ? panelSx.px : '4.875rem',
          minHeight: stacked ? undefined : 1300,
          bgcolor: '#fdfdfd',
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
        <Box sx={{ mt: '4rem' }}>
          <TText ns="energiakartta" keyName={key('baseline_x0')} />
          <RenovationScenarioOutput
            scenario={recommendation.baseline}
            locale={locale}
          />
        </Box>
        <Box sx={{ ...textSx, mt: '2rem' }} data-testid="renovation-read-state">
          <TText ns="energiakartta" keyName={key(`read.${readState}`)} />
        </Box>
      </Box>
      <Box
        component="section"
        data-testid="renovation-recommendation"
        aria-label={t(key('recommendation.title'))}
        sx={{
          ...panelSx,
          pr: stacked ? panelSx.px : '4.375rem',
          minHeight: stacked ? undefined : 1300,
          bgcolor: '#fafafa',
        }}
      >
        <Heading id="recommendation.title" color="#a347ff" />
        <Box
          sx={{
            display: 'flex',
            justifyContent: stacked ? 'center' : 'flex-start',
            pl: stacked ? 0 : '4.5rem',
            mt: stacked ? '4rem' : '2.5rem',
            mb: '4rem',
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
        <Box sx={{ mt: '1.5rem' }}>
          <TText ns="energiakartta" keyName={key('baseline_x0')} />
          <RenovationScenarioOutput
            scenario={recommendation.baseline}
            locale={locale}
          />
        </Box>
        {recommendation.status === 'recommended' && winner && (
          <>
            <Box component="h3" sx={{ ...textSx, color: '#a347ff' }}>
              <MeasureNames measures={winner.scenario.selection.measures} />
            </Box>
            <TText ns="energiakartta" keyName={key('candidate_xs')} />
            <RenovationScenarioOutput
              scenario={winner.scenario}
              locale={locale}
            />
            {winner.saving.status === 'available' && (
              <Box sx={{ mt: '1.5rem', ...textSx }}>
                <TText ns="energiakartta" keyName={key('saving')} />{' '}
                <RenovationQuantity
                  amount={winner.saving.saving}
                  unit={winner.saving.unit}
                  locale={locale}
                />
                {winner.saving.savingPercent.status === 'available' ? (
                  <Box sx={{ mt: '0.75rem', color: '#a347ff' }}>
                    <TText
                      ns="energiakartta"
                      keyName={key('saving_percent')}
                      params={{
                        percent: formatRenovationNumber(
                          winner.saving.savingPercent.value,
                          locale
                        ),
                      }}
                    />
                  </Box>
                ) : (
                  <RenovationReasons
                    reasons={winner.saving.savingPercent.reasons}
                  />
                )}
              </Box>
            )}
          </>
        )}
        {recommendation.status === 'no-positive-improvement' && (
          <Box component="p" sx={textSx}>
            <TText ns="energiakartta" keyName={key('no_positive')} />
          </Box>
        )}
        {recommendation.status === 'unavailable' && (
          <>
            <Box component="p" sx={textSx}>
              <TText ns="energiakartta" keyName={key('no_winner')} />
            </Box>
            <RenovationReasons reasons={recommendation.reasons} />
          </>
        )}
        <RenovationLimitations
          provenance={recommendation.provenance}
          locale={locale}
        />
        <Box
          sx={{
            mt: '3rem',
            pt: '1rem',
            borderTop: '1px solid #dbdbdb',
            ...textSx,
          }}
        >
          <Box component="h3" sx={textSx}>
            <TText ns="energiakartta" keyName={key('authored_advice')} />
          </Box>
          <Box component="p">
            <TText ns="energiakartta" keyName={key('authored_description')} />
          </Box>
          {certificateAdvice ?? (
            <TText ns="energiakartta" keyName={key('no_authored_advice')} />
          )}
        </Box>
      </Box>
      <Box
        component="section"
        data-testid="renovation-building-information"
        sx={{
          ...panelSx,
          px: stacked ? panelSx.px : '4.375rem',
          minHeight: stacked ? undefined : 1300,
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
          '& > [role="group"]': { mt: stacked ? '4rem' : '1.5625rem' },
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
            <Box component="h3" sx={{ ...textSx, mt: 0 }}>
              <TText ns="energiakartta" keyName={key(`scenario.${id}`)} />
            </Box>
            <DropDownMultiSelect
              sx={{ width: stacked ? '100%' : '16.25rem', maxWidth: '100%' }}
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
              selectSx={{
                minHeight: '2.5rem',
                height: 'auto',
                borderRadius: '1.25rem',
                '& .MuiSelect-select': {
                  whiteSpace: 'normal',
                  overflow: 'visible',
                  py: '0.625rem',
                },
              }}
              renderValue={(_, selected) => (
                <Box
                  component="span"
                  sx={{
                    display: 'block',
                    whiteSpace: 'normal',
                    overflowWrap: 'anywhere',
                    fontSize: '0.6875rem',
                    lineHeight: '1.125rem',
                  }}
                >
                  {selected.length
                    ? selected.map((option) => option.label).join(', ')
                    : t(key('baseline'))}
                </Box>
              )}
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
