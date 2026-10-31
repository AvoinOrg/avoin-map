import { ButtonBase } from '#/components/common/Button'
import { useTranslate } from '@tolgee/react'
import { Box } from '#/common/style/theme'
import TText from '#/components/common/TText'
import type { MetricSelection } from 'applets/energy/common/renovation/types'
import { renovationKey as key } from 'applets/energy/common/renovation/presentation'

const primary = ['energy', 'water', 'cost', 'co2'] as const
const RenovationMetricControls = ({
  metric,
  onChange,
  group,
}: {
  metric: MetricSelection
  onChange: (metric: MetricSelection) => void
  group: 'top' | 'bottom'
}) => {
  const { t } = useTranslate('energiakartta')
  const color = group === 'top' ? '#075cff' : '#a347ff'
  // The route controller retains Energy components while another metric is active.
  const components: Extract<
    MetricSelection,
    { metric: 'energy' }
  >['components'] = metric.metric === 'energy' ? metric.components : ['total']
  return (
    <Box
      role="group"
      aria-label={t(key(`controls.${group}`))}
      sx={{ mt: '4rem', maxWidth: '18rem' }}
    >
      <Box
        sx={{
          bgcolor: '#f0f0f0',
          borderRadius: '1rem',
          px: '0.75rem',
          py: '0.25rem',
          fontWeight: 700,
          fontSize: '0.625rem',
          letterSpacing: '0.1em',
        }}
      >
        <TText ns="energiakartta" keyName={key('modeled_period')} />
      </Box>
      <Box
        sx={{
          display: 'flex',
          gap: '0.375rem',
          mt: '2rem',
          alignItems: 'center',
          flexWrap: 'wrap',
        }}
      >
        {primary.map((id) => (
          <ButtonBase
            type="button"
            key={id}
            aria-label={`${t(key(`controls.${group}`))}: ${t(key(`metric.${id}`))}`}
            aria-pressed={metric.metric === id}
            onClick={() => {
              if (metric.metric === id) return
              onChange(
                id === 'energy'
                  ? { metric: 'energy', components: ['total'] }
                  : { metric: id }
              )
            }}
            sx={{
              border: `1px solid ${metric.metric === id ? color : 'transparent'}`,
              borderRadius: '1rem',
              minWidth: 32,
              minHeight: 28,
              px: '0.5rem',
              bgcolor: metric.metric === id ? color : '#f0f0f0',
              color: metric.metric === id ? '#fff' : '#111',
              fontSize: '0.625rem',
              fontWeight: 700,
              cursor: 'pointer',
              '&:focus-visible': {
                outline: `2px solid ${color}`,
                outlineOffset: 3,
              },
            }}
          >
            <Box
              component="span"
              aria-hidden="true"
              sx={{
                display: 'inline-block',
                width: id === 'co2' ? 18 : 10,
                height: 14,
                bgcolor: 'currentColor',
                mask: `url(/files/img/energiakartta/sidebar/renovation-control-${id}.svg) center / contain no-repeat`,
              }}
            />
            {metric.metric === id && (
              <Box
                component="span"
                sx={{ ml: '0.375rem', letterSpacing: '0.1em' }}
              >
                <TText ns="energiakartta" keyName={key(`metric.${id}`)} />
              </Box>
            )}
          </ButtonBase>
        ))}
      </Box>
      {metric.metric === 'energy' && (
        <Box
          sx={{
            mt: '1.5rem',
            display: 'flex',
            flexDirection: 'column',
            gap: '1rem',
          }}
        >
          {(['total', 'electricity', 'heating', 'waterHeating'] as const).map(
            (component) => (
              <Box
                component="label"
                key={component}
                sx={{
                  position: 'relative',
                  display: 'flex',
                  alignItems: 'center',
                  '&:focus-within': {
                    outline: `2px solid ${color}`,
                    outlineOffset: 4,
                    borderRadius: '0.25rem',
                  },
                  gap: '0.625rem',
                  fontWeight: 700,
                  fontSize: '0.625rem',
                  letterSpacing: '0.1em',
                  cursor: 'pointer',
                }}
              >
                <input
                  type="checkbox"
                  aria-label={t(key(`component.${component}`))}
                  checked={components.includes(component)}
                  style={{
                    position: 'absolute',
                    inset: 0,
                    opacity: 0,
                    margin: 0,
                    width: '100%',
                    height: '100%',
                    cursor: 'pointer',
                  }}
                  onChange={() => {
                    const next =
                      component === 'total'
                        ? (['total'] as const)
                        : components.includes(component)
                          ? components.filter((c) => c !== component)
                          : [
                              ...components.filter((c) => c !== 'total'),
                              component,
                            ]
                    onChange({
                      metric: 'energy',
                      components: next.length ? next : ['total'],
                    })
                  }}
                />
                <Box
                  component="span"
                  aria-hidden="true"
                  sx={{
                    width: 28,
                    height: 20,
                    border: `0.5px solid ${color}`,
                    borderRadius: '1rem',
                    bgcolor: components.includes(component)
                      ? color
                      : 'transparent',
                    color: components.includes(component) ? '#fff' : color,
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                  }}
                >
                  <Box
                    component="span"
                    sx={{
                      width: 13,
                      height: 13,
                      bgcolor: 'currentColor',
                      mask: `url(/files/img/energiakartta/sidebar/renovation-control-${component === 'heating' ? 'heating' : component === 'waterHeating' ? 'water' : 'energy'}.svg) center / contain no-repeat`,
                    }}
                  />
                </Box>
                <TText
                  ns="energiakartta"
                  keyName={key(`component.${component}`)}
                />
              </Box>
            )
          )}
        </Box>
      )}
    </Box>
  )
}
export default RenovationMetricControls
