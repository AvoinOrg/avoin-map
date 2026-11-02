import type { ReactNode } from 'react'
import { useTranslate } from '@tolgee/react'
import { Box } from '#/common/style/theme'
import TText from '#/components/common/TText'
import { EnergyConsumptionSection } from 'applets/energy/components/EnergyConsumptionSection'
import type { MetricSelection } from 'applets/energy/common/renovation/types'
import { renovationKey as key } from 'applets/energy/common/renovation/presentation'

const primary = ['energy', 'water', 'cost', 'co2'] as const
const components = ['electricity', 'heating', 'waterHeating'] as const

// Adapt modeled selection semantics; ['total'] must continue to read row.total.
const RenovationMetricControls = ({
  metric,
  onChange,
  group,
  children,
}: {
  metric: MetricSelection
  onChange: (metric: MetricSelection) => void
  group: 'top' | 'bottom'
  children?: ReactNode
}) => {
  const { t } = useTranslate('energiakartta')
  const selected = metric.metric === 'energy' ? metric.components : []
  return (
    <Box data-renovation-controls={group} sx={{ mt: '4rem' }}>
      <EnergyConsumptionSection
        ariaLabel={t(key(`controls.${group}`))}
        accentColor={group === 'top' ? '#075cff' : '#a347ff'}
        primaryControls={primary.map((id) => ({
          id,
          icon: id,
          label: <TText ns="energiakartta" keyName={key(`metric.${id}`)} />,
          ariaLabel: `${t(key(`controls.${group}`))}: ${t(key(`metric.${id}`))}`,
          selected: metric.metric === id,
          onClick: () => {
            if (metric.metric === id) return
            onChange(
              id === 'energy'
                ? { metric: 'energy', components: ['total'] }
                : { metric: id }
            )
          },
        }))}
        componentControls={
          metric.metric === 'energy'
            ? components.map((id) => ({
                id,
                icon: id,
                label: (
                  <TText ns="energiakartta" keyName={key(`component.${id}`)} />
                ),
                ariaLabel: t(key(`component.${id}`)),
                selected: selected.includes(id),
                onClick: () => {
                  const next = selected.includes(id)
                    ? selected.filter((c) => c !== id)
                    : [...selected.filter((c) => c !== 'total'), id]
                  onChange({
                    metric: 'energy',
                    components: next.length ? next : ['total'],
                  })
                },
              }))
            : []
        }
      >
        {children}
      </EnergyConsumptionSection>
    </Box>
  )
}
export default RenovationMetricControls
