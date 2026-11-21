import {
  ENERGY_CONSUMPTION_ANNUAL_HELP_KEY,
  EnergyConsumptionBasis,
  EnergyConsumptionQuantity,
  EnergyConsumptionValueTable,
} from 'applets/energy/components/EnergyConsumptionSection'
import type { ComponentProps, ReactNode } from 'react'
import { useTranslate } from '@tolgee/react'
import { Box, type AppSxProps } from '#/common/style/theme'
import { useLocaleFormatter } from '#/common/hooks/useLocaleFormatter'
import TText from '#/components/common/TText'
import {
  FIELD_KEYS,
  MEASURE_KEYS,
  UNIT_KEYS,
  formatRenovationPercent,
  formatRenovationNumber,
  renovationKey as key,
} from 'applets/energy/common/renovation/presentation'
import type {
  EnergymapBuildingInfoText,
  EnergymapBuildingInfoValue,
} from 'applets/energy/common/buildingInfo'
import { BuildingInfoText } from '../BuildingInfoText'
import type {
  AreaBasis,
  ComparisonScenario,
  MetricUnit,
  ModelProvenance,
  MetricValue,
  Reason,
  ScenarioResult,
  SelectionToken,
} from 'applets/energy/common/renovation/types'

export const RenovationReasons = ({
  reasons,
}: {
  reasons: readonly Reason[]
}) => {
  const { t } = useTranslate('energiakartta')
  const unique = reasons.filter(
    (reason, index) =>
      reasons.findIndex(
        (r) =>
          r.code === reason.code &&
          r.field === reason.field &&
          r.carrier === reason.carrier &&
          r.component === reason.component
      ) === index
  )
  return (
    <Box
      component="ul"
      sx={{
        pl: '1rem',
        my: '1rem',
        fontSize: '0.6875rem',
        lineHeight: '1.125rem',
        '& li + li': { mt: '0.5rem' },
      }}
    >
      {unique.map((r, index) => (
        <li key={index}>
          <TText
            ns="energiakartta"
            keyName={key(`reason.${r.code}`)}
            params={
              r.selection
                ? {
                    measures: r.selection
                      .map((measure) => {
                        const measureKey =
                          MEASURE_KEYS[measure as SelectionToken]
                        return measureKey ? t(measureKey) : measure
                      })
                      .join(', '),
                  }
                : undefined
            }
          />
          {r.field && FIELD_KEYS[r.field] && <> — {t(FIELD_KEYS[r.field])}</>}
          {r.carrier && <> — {t(key(`carrier.${r.carrier}`))}</>}
          {r.component && ['heating', 'electricity'].includes(r.component) && (
            <> ({t(key(`component.${r.component}`))})</>
          )}
        </li>
      ))}
    </Box>
  )
}
export const RenovationBasis = ({
  basis,
  locale,
  tooltip = false,
}: {
  basis: AreaBasis
  locale: string
  tooltip?: boolean
}) => (
  <Box
    sx={{
      mt: tooltip ? 0 : '0.625rem',
      color: tooltip ? 'inherit' : '#555',
      fontSize: '0.625rem',
      lineHeight: '1rem',
    }}
  >
    <TText
      ns="energiakartta"
      keyName={key(basis.kind === 'annual' ? 'basis.annual' : 'basis.area')}
      params={
        basis.kind === 'annual'
          ? { area: formatRenovationNumber(basis.floorArea, locale) }
          : {}
      }
    />
    {(basis.provenance?.origin === 'user' || basis.provenance?.is_override) && (
      <Box sx={{ mt: '0.375rem' }}>
        <TText ns="energiakartta" keyName={key('basis.personal')} />
      </Box>
    )}
    {basis.limitations.length > 0 && (
      <RenovationReasons reasons={basis.limitations} />
    )}
  </Box>
)
export const RenovationQuantity = ({
  amount,
  unit,
  locale,
}: {
  amount: number
  unit: MetricUnit
  locale: string
}) => (
  <>
    <Box
      component="strong"
      sx={{
        fontSize: '0.875rem',
        letterSpacing: '0.03em',
        fontVariantNumeric: 'tabular-nums',
      }}
    >
      {formatRenovationNumber(amount, locale)}
    </Box>{' '}
    <Box component="span" sx={{ fontSize: '0.6875rem' }}>
      <TText ns="energiakartta" keyName={UNIT_KEYS[unit]} />
    </Box>
  </>
)
export const RenovationScenarioOutput = ({
  scenario,
  locale,
}: {
  scenario: ScenarioResult
  locale: string
}) =>
  scenario.result.status === 'available' ? (
    <Box sx={{ mt: '1.5rem' }}>
      <RenovationQuantity
        amount={scenario.result.value.amount}
        unit={scenario.result.value.unit}
        locale={locale}
      />
      <RenovationBasis basis={scenario.result.value.basis} locale={locale} />
    </Box>
  ) : (
    <RenovationReasons reasons={scenario.result.reasons} />
  )

const modeledRow = ({
  value,
  locale,
  helpLabel,
}: {
  value: MetricValue
  locale: string
  helpLabel: string
}): ComponentProps<typeof EnergyConsumptionValueTable>['rows'][number] => {
  const { amount, unit, basis } = value
  const metric = unit.startsWith('kWh')
    ? 'energy'
    : unit.startsWith('EUR')
      ? 'cost'
      : 'co2'
  const symbol = { energy: 'kWh', cost: '€', co2: 'kg CO₂' }[metric]
  const annual = basis.kind === 'annual'
  const id = annual ? 'annualTotal' : 'perSquareMeter'
  return {
    id,
    'data-metric-value-id': id,
    metric,
    value: (
      <EnergyConsumptionQuantity
        amount={new Intl.NumberFormat(locale, {
          maximumFractionDigits: annual ? 0 : 1,
        }).format(amount)}
        unit={symbol}
      />
    ),
    basis: <EnergyConsumptionBasis annual={annual} unit={symbol} />,
    help: annual ? (
      <RenovationBasis basis={basis} locale={locale} tooltip />
    ) : undefined,
    helpLabel,
  }
}

export type RenovationWaterResult =
  | {
      status: 'available'
      amount: number
      value: EnergymapBuildingInfoValue
    }
  | {
      status: 'unavailable'
      reason: EnergymapBuildingInfoText
    }

const waterRow = ({
  result,
  formatNumber,
}: {
  result: Extract<RenovationWaterResult, { status: 'available' }>
  formatNumber: (
    value: number,
    options?: Intl.NumberFormatOptions
  ) => string
}): ComponentProps<typeof EnergyConsumptionValueTable>['rows'][number] => ({
  id: 'annualTotal',
  'data-metric-value-id': 'annualTotal',
  'data-provenance-id': result.value.provenance?.id,
  'data-provenance-input-ids': result.value.provenance?.inputIds?.join(' '),
  'data-source-properties': result.value.sourceProperties?.join(' '),
  metric: 'water',
  value: (
    <EnergyConsumptionQuantity
      amount={formatNumber(result.amount, { maximumFractionDigits: 1 })}
      unit={
        <TText
          ns="energiakartta"
          keyName={
            result.value.unitKey ??
            'sidebar.building_info.units.cubic_meters_per_year'
          }
        />
      }
    />
  ),
  basis: (
    <TText
      ns="energiakartta"
      keyName="sidebar.building_info.panels.energy.metric.annual_total"
    />
  ),
})

export const RenovationWaterConsumptionResult = ({
  result,
  variant = 'current',
  tableSx,
  children,
}: {
  result?: RenovationWaterResult
  variant?: 'current' | 'recommendation'
  tableSx?: AppSxProps
  children?: ReactNode
}) => {
  const { formatNumber } = useLocaleFormatter()

  return (
    <>
      {result?.status === 'available' && (
        <EnergyConsumptionValueTable
          data-testid="renovation-consumption-values"
          rows={[waterRow({ result, formatNumber })]}
          variant={variant}
          sx={tableSx}
        />
      )}
      <Box data-renovation-result-details="">
        {result?.status === 'unavailable' && (
          <Box
            data-testid="renovation-water-unavailable"
            sx={{ my: '1rem', fontSize: '0.6875rem', lineHeight: '1.125rem' }}
          >
            <BuildingInfoText text={result.reason} />
          </Box>
        )}
        {children}
      </Box>
    </>
  )
}

export const RenovationConsumptionResult = ({
  normalized,
  annual,
  basis,
  locale,
  variant = 'current',
  tableSx,
  helpLabel,
  childrenBeforeBasis,
  children,
}: {
  normalized: ScenarioResult['result'] | null
  annual?: ScenarioResult['result']
  basis?: AreaBasis
  locale: string
  variant?: 'current' | 'recommendation'
  tableSx?: AppSxProps
  helpLabel?: string
  childrenBeforeBasis?: ReactNode
  children?: ReactNode
}) => {
  const { t } = useTranslate('energiakartta')
  const annualHelpLabel =
    helpLabel ??
    (variant === 'current'
      ? t(ENERGY_CONSUMPTION_ANNUAL_HELP_KEY)
      : t(key('table.area_help'), { section: t(key('recommendation.title')) }))
  const rows = []
  const reasons = []
  for (const result of [annual, normalized]) {
    if (result?.status === 'available') {
      rows.push(
        modeledRow({
          value: result.value,
          locale,
          helpLabel: annualHelpLabel,
        })
      )
    } else if (result?.status === 'unavailable') {
      reasons.push(...result.reasons)
    }
  }
  return (
    <>
      {rows.length > 0 && (
        <EnergyConsumptionValueTable
          data-testid="renovation-consumption-values"
          rows={rows}
          variant={variant}
          sx={tableSx}
        />
      )}
      <Box data-renovation-result-details="">
        {reasons.length > 0 && <RenovationReasons reasons={reasons} />}
        {childrenBeforeBasis}
        {basis && (rows.length > 0 || normalized?.status === 'unavailable') && (
          <Box sx={{ overflowWrap: 'anywhere' }}>
            <RenovationBasis basis={basis} locale={locale} />
          </Box>
        )}
        {children}
      </Box>
    </>
  )
}

export const RenovationComparisonOutput = ({
  scenario,
  basis,
  locale,
  label,
}: {
  scenario: ComparisonScenario
  basis?: AreaBasis
  locale: string
  label: string
}) => {
  const { t } = useTranslate('energiakartta')
  const sources = scenario.contributors
    .map((contributor) =>
      contributor.measures
        .map((measure) => t(MEASURE_KEYS[measure as SelectionToken]))
        .join(' + ')
    )
    .join('; ')
  return (
    <RenovationConsumptionResult
      normalized={scenario.normalized}
      annual={scenario.annual}
      basis={basis}
      locale={locale}
      variant="recommendation"
      helpLabel={t(key('table.area_help'), { section: label })}
      tableSx={{
        mt: 0,
        ml: '-1.875rem',
        width: 'calc(100% + 1.875rem)',
        '& > [data-metric-value-id]': { width: '100%', maxWidth: 'none' },
      }}
      childrenBeforeBasis={
        <>
          {scenario.calculation === 'estimate' && (
            <Box
              data-testid="renovation-scenario-estimate"
              sx={{ mt: '0.625rem', overflowWrap: 'anywhere' }}
            >
              <Box component="strong">
                <TText
                  ns="energiakartta"
                  keyName={key('comparison.estimate')}
                />
              </Box>
              <Box>
                <TText
                  ns="energiakartta"
                  keyName={key('comparison.estimate_sources')}
                  params={{ sources }}
                />
              </Box>
            </Box>
          )}
          {scenario.normalized.status === 'available' &&
            (scenario.change.status === 'available' ? (
              <Box
                data-testid="renovation-scenario-change"
                sx={{
                  mt: '0.75rem',
                  color: '#a347ff',
                  bgcolor: 'rgba(163, 71, 255, 0.1)',
                  borderRadius: '0.75rem',
                  px: '0.75rem',
                  py: '0.125rem',
                  display: 'inline-block',
                  fontSize: '0.625rem',
                  lineHeight: '1.125rem',
                  letterSpacing: '0.1em',
                }}
              >
                <TText
                  ns="energiakartta"
                  keyName={key(
                    `comparison.change.${scenario.change.direction}`
                  )}
                  params={{
                    percent: formatRenovationPercent(
                      scenario.change.value,
                      locale
                    ),
                  }}
                />
              </Box>
            ) : (
              <RenovationReasons reasons={scenario.change.reasons} />
            ))}
        </>
      }
    />
  )
}

export const RenovationLimitations = ({
  provenance,
  locale,
  children,
}: {
  provenance: ModelProvenance
  locale: string
  children?: ReactNode
}) => {
  return (
    <Box
      component="details"
      sx={{
        mt: '2rem',
        borderTop: '1px solid #dbdbdb',
        pt: '1rem',
        fontSize: '0.6875rem',
        lineHeight: '1.125rem',
        overflowWrap: 'anywhere',
        '& summary': { cursor: 'pointer', fontWeight: 700 },
        '& p': { my: '1rem' },
      }}
    >
      <summary>
        <TText ns="energiakartta" keyName={key('limitations.title')} />
      </summary>
      {children}
      <p>
        <TText ns="energiakartta" keyName={key('limitations.model')} />
      </p>
      <p>
        <TText ns="energiakartta" keyName={key('limitations.feasibility')} />
      </p>
      <p>
        <TText ns="energiakartta" keyName={key('limitations.cost')} />
      </p>
      <p>
        <TText ns="energiakartta" keyName={key('limitations.fossil')} />
      </p>
      <p>
        <TText
          ns="energiakartta"
          keyName={key('limitations.reference')}
          params={{
            reference: provenance.referenceVersion,
            version: provenance.factors.version,
            date: provenance.factors.lastReviewed,
          }}
        />
      </p>
      <p>
        <TText ns="energiakartta" keyName={key('limitations.factors')} />
      </p>
      <Box
        component="dl"
        sx={{ m: 0, '& dt': { mt: '0.5rem' }, '& dd': { ml: 0 } }}
      >
        {(
          ['electricity', 'districtHeat', 'lightFuelOil', 'pellet'] as const
        ).map((carrier) => {
          const price = provenance.factors.buildingClass
            ? provenance.factors.annualEnergyCostPrices.byBuildingClass[
                provenance.factors.buildingClass
              ][carrier]
            : null
          const emission = provenance.factors.emissionFactors.byCarrier[carrier]
          return (
            <Box key={carrier}>
              <dt>
                <TText ns="energiakartta" keyName={key(`carrier.${carrier}`)} />
              </dt>
              <dd>
                <TText ns="energiakartta" keyName={key('factor.price')} />:{' '}
                {price?.status === 'supported' ? (
                  formatRenovationNumber(price.value, locale)
                ) : (
                  <TText ns="energiakartta" keyName={key('factor.missing')} />
                )}{' '}
                {provenance.factors.annualEnergyCostPrices.unit};{' '}
                <TText ns="energiakartta" keyName={key('factor.emission')} />:{' '}
                {emission.status === 'supported' ? (
                  formatRenovationNumber(emission.value, locale)
                ) : (
                  <TText ns="energiakartta" keyName={key('factor.missing')} />
                )}{' '}
                {provenance.factors.emissionFactors.unit}
              </dd>
            </Box>
          )
        })}
      </Box>
    </Box>
  )
}
