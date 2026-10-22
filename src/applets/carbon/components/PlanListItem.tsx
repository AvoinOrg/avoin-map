import type { ReactNode } from 'react'

import { AppRouteLink } from '#/common/navigation/appRouteLinks'
import { APP_ROUTE_KEYS } from '#/common/routing/routeMetadata'
import { LoadingSpinner } from '#/components/Loading'
import SavedItemListItem from '#/components/common/SavedItem/SavedItemListItem'
import TText from '#/components/common/TText'
import { Error as ErrorIcon, Info } from '#/components/icons'
import { CalculationState } from 'applets/carbon/common/types'
import PlanOutlineIcon from 'applets/carbon/components/PlanOutlineIcon'

type StatusDisplay = {
  color: string
  icon: ReactNode
  content: ReactNode
}

const getStatusDisplay = (
  calculationState: CalculationState
): StatusDisplay | null => {
  switch (calculationState) {
    case CalculationState.INITIALIZING:
    case CalculationState.CALCULATING:
      return {
        color: '#0D6044',
        icon: (
          <LoadingSpinner
            size={10}
            thickness={7}
            color="inherit"
            sx={{ color: 'inherit', flexShrink: 0 }}
          />
        ),
        content: (
          <TText
            ns="hiilikartta"
            keyName={
              calculationState === CalculationState.INITIALIZING
                ? 'sidebar.my_plans.calculations_starting'
                : 'sidebar.my_plans.calculations_in_progress'
            }
          />
        ),
      }
    case CalculationState.ERRORED:
      return {
        color: '#7A3D2B',
        icon: (
          <ErrorIcon sx={{ width: '0.625rem', height: '0.625rem', color: 'inherit' }} />
        ),
        content: (
          <TText keyName="sidebar.my_plans.calculations_errored" ns="hiilikartta" />
        ),
      }
    case CalculationState.FINISHED:
      return {
        color: '#0D6044',
        icon: (
          <Info sx={{ width: '0.625rem', height: '0.625rem', color: 'inherit' }} />
        ),
        content: (
          <TText keyName="sidebar.my_plans.calculations_finished" ns="hiilikartta" />
        ),
      }
    case CalculationState.NOT_STARTED:
    default:
      return null
  }
}

const PlanListItem = ({
  planId,
  name,
  calculationState,
  statusText,
  statusColor = '#0D6044',
}: {
  planId: string
  name: string
  calculationState?: CalculationState
  statusText?: string
  statusColor?: string
}) => {
  const statusDisplay =
    statusText != null
      ? {
          color: statusColor,
          icon: (
            <Info sx={{ width: '0.625rem', height: '0.625rem', color: 'inherit' }} />
          ),
          content: statusText,
        }
      : calculationState != null
        ? getStatusDisplay(calculationState)
        : null

  return (
    <SavedItemListItem
      title={name}
      leadingIcon={<PlanOutlineIcon sx={{ flexShrink: 0, color: 'inherit' }} />}
      status={statusDisplay}
      renderRoot={({ children, sx }) => (
        <AppRouteLink
          routeKey={APP_ROUTE_KEYS.CARBON_PLAN}
          routeParams={{ planId }}
          aria-label={`Open plan ${name}`}
          sx={sx}
        >
          {children}
        </AppRouteLink>
      )}
    />
  )
}

export default PlanListItem
