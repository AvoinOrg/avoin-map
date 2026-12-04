import React from 'react'
import '@testing-library/jest-dom'
import { render, screen } from '@testing-library/react'

import { AppThemeProvider } from '#/common/style/theme'
import { MAP_HELP_CONTROL_SLOT } from '#/common/constants/map'
import { MapActionsWrapper } from './MapActionsWrapper'

let mockHelpEnabled = false

jest.mock('#/common/store', () => ({
  useUIStore: (selector: (state: unknown) => unknown) =>
    selector({
      mapDims: { min: { width: 320 } },
      activeMapMenu: null,
      isSidebarOpen: false,
      sidebarBoundaries: {},
    }),
}))
jest.mock('#/common/hooks/ui/useIsMobile', () => ({
  useIsMobile: () => false,
}))
jest.mock('#/common/utils/sidebarBoundaryRegistry', () => ({
  selectActiveSidebarMode: () => null,
}))
jest.mock('./MapControlAnchorContext', () => ({
  useMapControlHelpEnabled: () => mockHelpEnabled,
}))
jest.mock('../context/slotsContext', () => ({
  Slot: ({ name }: { name: string }) => <div data-testid={`slot-${name}`} />,
}))
jest.mock('./MapButtonGroups', () => ({ MapButtons: () => null }))
jest.mock('./MapSearchBar', () => ({ MapSearchBar: () => null }))

const renderWrapper = () =>
  render(
    <AppThemeProvider disableCssBaseline>
      <MapActionsWrapper />
    </AppThemeProvider>
  )

it('mounts the Energy help slot host only while the home view opts in', () => {
  const view = renderWrapper()
  expect(
    screen.queryByTestId(`slot-${MAP_HELP_CONTROL_SLOT}`)
  ).not.toBeInTheDocument()
  expect(screen.getByTestId('slot-map-sticky-menu-toggle')).toBeInTheDocument()

  mockHelpEnabled = true
  view.rerender(
    <AppThemeProvider disableCssBaseline>
      <MapActionsWrapper />
    </AppThemeProvider>
  )
  expect(screen.getByTestId(`slot-${MAP_HELP_CONTROL_SLOT}`)).toBeInTheDocument()

  mockHelpEnabled = false
  view.rerender(
    <AppThemeProvider disableCssBaseline>
      <MapActionsWrapper />
    </AppThemeProvider>
  )
  expect(
    screen.queryByTestId(`slot-${MAP_HELP_CONTROL_SLOT}`)
  ).not.toBeInTheDocument()
})
