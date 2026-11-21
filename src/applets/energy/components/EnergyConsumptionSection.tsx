import type { ReactNode } from 'react'
import { Box, toSxArray, type AppSxProps } from '#/common/style/theme'
import { ButtonBase } from '#/components/common/Button'
import AppTooltip from '#/components/common/AppTooltip'
import TText from '#/components/common/TText'

export const ENERGY_CONSUMPTION_ANNUAL_HELP_KEY =
  'sidebar.building_info.renovation_model.table.annual_calculation_details'

export const EnergyConsumptionBasis = ({
  annual,
  unit,
}: {
  annual: boolean
  unit: string
}) => (
  <TText
    ns="energiakartta"
    keyName={
      annual
        ? 'sidebar.building_info.renovation_model.table.whole_building'
        : 'sidebar.building_info.renovation_model.table.per_square_meter'
    }
    params={{ unit }}
  />
)

// Exact Figma exports; source nodes and intrinsic bounds are recorded in F111's report.
const assetRoot = '/files/img/energiakartta/sidebar/'
type MetricIcon =
  | 'energy'
  | 'water'
  | 'cost'
  | 'co2'
  | 'heating'
  | 'waterHeating'
  | 'electricity'
const icons: Record<
  MetricIcon,
  { file: string; width: number; height: number; white?: boolean }
> = {
  energy: {
    file: 'renovation-control-energy.svg',
    width: 8.2,
    height: 10.8726,
    white: true,
  },
  water: { file: 'renovation-control-water.svg', width: 7, height: 11 },
  cost: {
    file: 'renovation-control-cost.svg',
    width: 10.0001,
    height: 10.9999,
  },
  co2: { file: 'renovation-control-co2.svg', width: 17.949, height: 10.5 },
  heating: {
    file: 'renovation-control-heating.svg',
    width: 12.6,
    height: 9.20016,
  },
  waterHeating: {
    file: 'consumption-water-heating.svg',
    width: 5,
    height: 7.85714,
  },
  electricity: {
    file: 'consumption-electricity.svg',
    width: 7,
    height: 8.89807,
    white: true,
  },
}
const MetricIconImage = ({
  icon,
  selected,
}: {
  icon: MetricIcon
  selected: boolean
}) => {
  const asset = icons[icon]
  return (
    <img
      src={assetRoot + asset.file}
      alt=""
      aria-hidden="true"
      data-testid={`building-info-icon-${icon}`}
      style={{
        display: 'block',
        flexShrink: 0,
        // Display the exported geometry in the control's black/white state.
        filter: asset.white
          ? selected
            ? undefined
            : 'brightness(0)'
          : selected
            ? 'brightness(0) invert(1)'
            : undefined,
      }}
      width={asset.width}
      height={asset.height}
    />
  )
}

type Control = {
  id: string
  label: ReactNode
  ariaLabel?: string
  selected: boolean
  icon: MetricIcon
  onClick: () => void
}
const controlTextSx = {
  fontSize: '0.5625rem',
  fontWeight: 700,
  lineHeight: '0.875rem',
  letterSpacing: '0.2em',
} as const

/** Controlled presentation only: source selection and modeled totals stay in their adapters. */
export const EnergyConsumptionSection = ({
  primaryControls,
  componentControls = [],
  accentColor = '#075cff',
  ariaLabel,
  children,
}: {
  primaryControls: Control[]
  componentControls?: Control[]
  accentColor?: string
  ariaLabel?: string
  children?: ReactNode
}) => (
  <Box
    role={ariaLabel ? 'group' : undefined}
    aria-label={ariaLabel}
    data-testid="energy-consumption-presentation"
    sx={{
      '--energy-consumption-results-gap':
        componentControls.length > 0
          ? 'var(--building-info-consumption-results-gap, 5rem)'
          : '1.5rem',
    }}
  >
    {primaryControls.length > 0 && (
      <Box
        data-testid="building-info-primary-metric-row"
        sx={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          gap: '5px',
          maxWidth: '100%',
          minHeight: '24px',
        }}
      >
        {primaryControls.map((control) => (
          <AppTooltip
            key={control.id}
            disabled={control.selected}
            title={control.selected ? '' : control.label}
          >
            {(triggerProps) => (
              <ButtonBase
                {...triggerProps}
                type="button"
                aria-label={control.ariaLabel}
                aria-pressed={control.selected}
                data-primary-metric-id={control.id}
                onClick={control.onClick}
                sx={{
                  position: 'relative',
                  isolation: 'isolate',
                  flexShrink: 0,
                  maxWidth: '100%',
                  minWidth: control.selected
                    ? control.id === 'energy'
                      ? '140px'
                      : '104px'
                    : control.id === 'co2'
                      ? '38px'
                      : '34px',
                  minHeight: control.selected ? '24px' : '20px',
                  p: control.selected ? '4px 12px' : '4px 0',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '10px',
                  border: control.selected ? `0.5px solid ${accentColor}` : 0,
                  borderRadius: '15px',
                  bgcolor: control.selected ? 'transparent' : '#f0f0f0',
                  color: control.selected ? '#fff' : '#111',
                  cursor: 'pointer',
                  boxShadow: control.selected
                    ? '0 1px 4px rgba(2, 2, 2, 0.25)'
                    : 'none',
                  '&::before': control.selected
                    ? {
                        content: '""',
                        position: 'absolute',
                        inset: '1.5px',
                        zIndex: -1,
                        borderRadius: '10px',
                        bgcolor: accentColor,
                      }
                    : {},
                  '&:focus-visible': {
                    outline: '2px solid #111',
                    outlineOffset: '3px',
                  },
                }}
              >
                <MetricIconImage
                  icon={control.icon}
                  selected={control.selected}
                />
                {control.selected && (
                  <Box
                    component="span"
                    sx={{
                      ...controlTextSx,
                      minWidth: 0,
                      overflowWrap: 'anywhere',
                    }}
                  >
                    {control.label}
                  </Box>
                )}
              </ButtonBase>
            )}
          </AppTooltip>
        ))}
      </Box>
    )}
    {componentControls.length > 0 && (
      <Box
        data-testid="building-info-energy-submetric-row"
        sx={{
          mt: '1.5rem',
          pl: '2px',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'flex-start',
          gap: '1.5rem',
        }}
      >
        {componentControls.map((control) => (
          <ButtonBase
            key={control.id}
            type="button"
            aria-label={control.ariaLabel}
            aria-pressed={control.selected}
            data-energy-submetric-id={control.id}
            onClick={control.onClick}
            sx={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '8px',
              maxWidth: '100%',
              p: 0,
              textAlign: 'left',
              color: '#111',
              cursor: 'pointer',
              '&:focus-visible': {
                outline: '2px solid #111',
                outlineOffset: '3px',
              },
            }}
          >
            <Box
              component="span"
              aria-hidden="true"
              sx={{
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                boxSizing: 'border-box',
                width: '28px',
                flexShrink: 0,
                height: '20px',
                borderRadius: '10px',
                border: `0.5px solid ${accentColor}`,
                bgcolor: control.selected ? accentColor : 'transparent',
              }}
            >
              <MetricIconImage
                icon={control.icon}
                selected={control.selected}
              />
            </Box>
            <Box
              component="span"
              sx={{ ...controlTextSx, minWidth: 0, overflowWrap: 'anywhere' }}
            >
              {control.label}
            </Box>
          </ButtonBase>
        ))}
      </Box>
    )}
    {children}
  </Box>
)

/** Shared number/unit layout; adapters retain their source-specific values and precision. */
export const EnergyConsumptionQuantity = ({
  amount,
  unit,
}: {
  amount: ReactNode
  unit?: ReactNode
}) => (
  <Box
    component="span"
    sx={{
      display: 'inline-flex',
      flexWrap: 'wrap',
      alignItems: 'baseline',
      gap: '0.25rem',
      maxWidth: '100%',
      wordBreak: 'break-word',
    }}
  >
    <Box component="span">{amount}</Box>{' '}
    {unit && (
      <Box
        component="span"
        sx={{
          fontSize: '0.625rem',
          fontWeight: 400,
          lineHeight: '1.125rem',
          letterSpacing: '0.1em',
        }}
      >
        {unit}
      </Box>
    )}
  </Box>
)

type ValueRowProps = {
  value: ReactNode
  basis: ReactNode
  help?: ReactNode
  helpLabel?: string
  metric?: 'energy' | 'water' | 'cost' | 'co2'
  'data-metric-value-id'?: string
  'data-provenance-id'?: string
  'data-provenance-input-ids'?: string
  'data-source-properties'?: string
}
type ModelTableVariant = 'current' | 'recommendation'

export const EnergyConsumptionValueTable = ({
  rows,
  variant,
  sx,
  'data-testid': testId,
}: {
  rows: (ValueRowProps & { id: string })[]
  variant?: ModelTableVariant
  sx?: AppSxProps
  'data-testid'?: string
}) => (
  <Box
    data-testid={testId}
    sx={[
      { mt: variant ? '1.5rem' : 'var(--energy-consumption-results-gap)' },
      ...toSxArray(sx),
    ]}
  >
    {rows.map(({ id, ...row }) => (
      <EnergyConsumptionValueRow key={id} {...row} variant={variant} />
    ))}
  </Box>
)

export const EnergyConsumptionValueRow = ({
  value,
  basis,
  help,
  helpLabel,
  metric = 'energy',
  variant,
  ...attributes
}: ValueRowProps & { variant?: ModelTableVariant }) => (
  <Box
    {...attributes}
    sx={{
      position: 'relative',
      width: '282px',
      maxWidth: '100%',
      minHeight: '40px',
      display: 'grid',
      gridTemplateColumns: '20px minmax(0, 1.4fr) minmax(0, 1fr) 16px',
      columnGap: '10px',
      alignItems: variant ? 'center' : 'start',
      pb: '14px',
      '&::after': {
        content: '""',
        position: 'absolute',
        left: '26px',
        right: '26px',
        bottom: '7px',
        borderBottom: '0.3px solid #d7d7d7',
      },
    }}
  >
    <Box
      aria-hidden="true"
      sx={{
        width: '20px',
        height: '16px',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      {metric === 'energy' ? (
        variant === 'recommendation' ? (
          <img
            src={assetRoot + 'consumption-table-recommendation.svg'}
            width="20.6001"
            height="16.6"
            alt=""
          />
        ) : (
          <img
            src={assetRoot + 'consumption-table-energy.svg'}
            width="20"
            height="17.5002"
            alt=""
          />
        )
      ) : variant ? (
        <Box
          component="span"
          sx={{
            width: `${icons[metric].width}px`,
            height: `${icons[metric].height}px`,
            bgcolor: variant === 'current' ? '#075cff' : '#a347ff',
            mask: `url("${assetRoot + icons[metric].file}") center / contain no-repeat`,
          }}
        />
      ) : (
        <MetricIconImage icon={metric} selected={false} />
      )}
    </Box>
    <Box
      sx={{
        fontSize: '0.75rem',
        fontWeight: 700,
        lineHeight: '1.125rem',
        letterSpacing: '0.1em',
        minWidth: 0,
        overflowWrap: 'anywhere',
      }}
    >
      {value}
    </Box>
    <Box
      sx={{
        fontSize: '0.625rem',
        fontWeight: 400,
        lineHeight: '1.125rem',
        letterSpacing: '0.1em',
        textAlign: 'right',
        minWidth: 0,
        overflowWrap: 'anywhere',
      }}
    >
      {basis}
    </Box>
    {help && (
      <AppTooltip title={help}>
        {(triggerProps) => (
          <Box
            {...triggerProps}
            component={variant ? 'button' : 'span'}
            {...(variant && { type: 'button' })}
            tabIndex={0}
            aria-label={
              helpLabel ?? (typeof help === 'string' ? help : undefined)
            }
            sx={{
              position: 'relative',
              display: 'inline-flex',
              width: '16px',
              height: '16px',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: '8px',
              letterSpacing: '0.1em',
              fontWeight: 400,
              color: '#a0a0a0',
              cursor: 'help',
              ...(variant && {
                p: 0,
                border: 0,
                bgcolor: 'transparent',
                '&:focus-visible': { outline: '2px solid #111' },
              }),
            }}
          >
            <img
              src={assetRoot + 'consumption-help-circle.svg'}
              alt=""
              style={{ position: 'absolute' }}
            />
            <Box component="span" aria-hidden="true">
              ?
            </Box>
            {!variant && (
              <Box
                component="span"
                sx={{
                  position: 'absolute',
                  width: 1,
                  height: 1,
                  overflow: 'hidden',
                  clipPath: 'inset(50%)',
                  whiteSpace: 'nowrap',
                }}
              >
                {help}
              </Box>
            )}
          </Box>
        )}
      </AppTooltip>
    )}
  </Box>
)
