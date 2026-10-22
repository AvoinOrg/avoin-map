import React from 'react'
import '@testing-library/jest-dom'
import { render, screen } from '@testing-library/react'

import { AppThemeProvider, Box, type AppSxProps } from '#/common/style/theme'
import { AppRouteLink } from '#/common/navigation/appRouteLinks'
import { APP_ROUTE_KEYS } from '#/common/routing/routeMetadata'
import { CalculationState } from 'applets/carbon/common/types'
import PlanListItem from 'applets/carbon/components/PlanListItem'

jest.mock('#/common/navigation/appRouteLinks', () => ({
  AppRouteLink: jest.fn(({ children, sx, routeParams, ...props }: {
    children: React.ReactNode
    sx: AppSxProps
    routeKey: string
    routeParams: { planId: string }
    'aria-label': string
  }) => <Box component="a" href={`/fi/carbon/plans/${routeParams.planId}`} aria-label={props['aria-label']} sx={sx}>{children}</Box>),
}))

jest.mock('@tolgee/react', () => ({
  T: ({ keyName, ns }: { keyName: string; ns: string }) => <span data-translation-ns={ns}>{keyName}</span>,
}))

const renderItem = (props: Partial<React.ComponentProps<typeof PlanListItem>> = {}) =>
  render(<AppThemeProvider><PlanListItem planId="correct-plan-id" name="Long accessible plan name" {...props} /></AppThemeProvider>)

describe('Carbon PlanListItem adapter', () => {
  it('hands the correct route, plan id, accessible name and shared content to AppRouteLink', () => {
    renderItem()
    expect(screen.getByRole('link', { name: 'Open plan Long accessible plan name' })).toHaveAttribute('href', '/fi/carbon/plans/correct-plan-id')
    expect(jest.mocked(AppRouteLink).mock.calls[0][0]).toMatchObject({ routeKey: APP_ROUTE_KEYS.CARBON_PLAN, routeParams: { planId: 'correct-plan-id' } })
    expect(screen.getByRole('link')).toHaveTextContent('Long accessible plan name')
  })

  it.each([
    [CalculationState.NOT_STARTED, null, null],
    [CalculationState.INITIALIZING, 'calculations_starting', '#0D6044'],
    [CalculationState.CALCULATING, 'calculations_in_progress', '#0D6044'],
    [CalculationState.ERRORED, 'calculations_errored', '#7A3D2B'],
    [CalculationState.FINISHED, 'calculations_finished', '#0D6044'],
  ])('owns status mapping for calculation state %s', (calculationState, key, color) => {
    const { container } = renderItem({ calculationState })
    const status = container.querySelector('[data-slot="saved-item-status"]')
    if (key) {
      expect(status).toHaveTextContent(`sidebar.my_plans.${key}`)
      expect(status?.querySelector('[data-translation-ns]')).toHaveAttribute('data-translation-ns', 'hiilikartta')
      expect(status).toHaveStyle({ color })
    } else {
      expect(status).toBeNull()
    }
  })

  it.each([['Custom import status', undefined, '#0D6044'], ['Custom import status', '#123456', '#123456'], ['', undefined, '#0D6044']])(
    'keeps custom status %j ahead of calculation errors', (statusText, statusColor, expectedColor) => {
      const { container } = renderItem({ calculationState: CalculationState.ERRORED, statusText, statusColor })
      const status = container.querySelector('[data-slot="saved-item-status"]')
      expect(status).toBeInTheDocument()
      expect(status?.textContent).toBe(statusText)
      expect(status).toHaveStyle({ color: expectedColor })
      expect(screen.queryByText('sidebar.my_plans.calculations_errored')).toBeNull()
    }
  )
})
