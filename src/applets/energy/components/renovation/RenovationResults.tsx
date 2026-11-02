import {
  EnergyConsumptionQuantity,
  EnergyConsumptionValueTable,
} from 'applets/energy/components/EnergyConsumptionSection'
import { useTranslate } from '@tolgee/react'
import { Box } from '#/common/style/theme'
import TText from '#/components/common/TText'
import {
  FIELD_KEYS,
  UNIT_KEYS,
  formatRenovationNumber,
  renovationKey as key,
} from 'applets/energy/common/renovation/presentation'
import type {
  AreaBasis,
  MetricUnit,
  ModelProvenance,
  MetricSelection,
  Reason,
  ScenarioResult,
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
          <TText ns="energiakartta" keyName={key(`reason.${r.code}`)} />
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
}: {
  basis: AreaBasis
  locale: string
}) => (
  <Box
    sx={{
      mt: '0.625rem',
      color: '#555',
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

export const RenovationConsumptionResult = ({
  scenario,
  locale,
  metric,
}: {
  scenario: ScenarioResult
  locale: string
  metric: MetricSelection
}) => {
  if (scenario.result.status !== 'available') {
    return <RenovationReasons reasons={scenario.result.reasons} />
  }

  const { amount, unit, basis } = scenario.result.value
  const quantities = [{ amount, unit, kind: basis.kind }]
  // The model scales its selected intensity (including the distinct total) by
  // this exact effective floor area. Reverse only that scale, before rounding.
  if (
    metric.metric === 'energy' &&
    unit === 'kWh/year' &&
    basis.kind === 'annual' &&
    Number.isFinite(basis.floorArea) &&
    basis.floorArea > 0
  ) {
    const intensity = amount / basis.floorArea
    if (Number.isFinite(intensity) && (intensity > 0 || amount === 0)) {
      quantities.push({
        amount: intensity,
        unit: 'kWh/m²/year',
        kind: 'perSquareMeter',
      })
    }
  }

  return (
    <>
      <EnergyConsumptionValueTable
        data-testid="renovation-consumption-values"
        rows={quantities.map((quantity) => {
          const annual = quantity.kind === 'annual'
          const id = annual ? 'annualTotal' : 'perSquareMeter'
          const unitKey =
            metric.metric === 'energy'
              ? `sidebar.building_info.units.${annual ? 'kwh_per_year' : 'kwh_per_square_meter_year'}`
              : UNIT_KEYS[quantity.unit]
          return {
            id,
            'data-metric-value-id': id,
            metric:
              metric.metric === 'cost' ||
              metric.metric === 'co2' ||
              metric.metric === 'water'
                ? metric.metric
                : 'energy',
            value: (
              <EnergyConsumptionQuantity
                amount={new Intl.NumberFormat(locale, {
                  maximumFractionDigits: annual ? 0 : 1,
                }).format(quantity.amount)}
                unit={<TText ns="energiakartta" keyName={unitKey} />}
              />
            ),
            basis: (
              <TText
                ns="energiakartta"
                keyName={`sidebar.building_info.panels.energy.metric.${annual ? 'annual_total' : 'per_square_meter'}`}
              />
            ),
            help: annual ? (
              <RenovationBasis basis={basis} locale={locale} />
            ) : undefined,
          }
        })}
      />
      <RenovationBasis basis={basis} locale={locale} />
    </>
  )
}

export const RenovationLimitations = ({
  provenance,
  locale,
}: {
  provenance: ModelProvenance
  locale: string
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
