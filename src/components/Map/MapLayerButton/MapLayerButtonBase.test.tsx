import React from 'react'
import '@testing-library/jest-dom'
import { act, render, screen } from '@testing-library/react'

import { AppThemeProvider } from '#/common/style/theme'
import MapLayerButtonBase from './MapLayerButtonBase'

type OpenChangeDetails = {
  reason: string
  event: { target: EventTarget | null }
  cancel: () => void
}

let mockOpenChange:
  | ((nextOpen: boolean, details: OpenChangeDetails) => void)
  | undefined
let mockHelpEnabled = true
let mockActiveHelpOwner: string | null = 'zoom'
const mockSetMapMenuState = jest.fn()

jest.mock('@base-ui/react/popover', () => ({
  Popover: {
    Root: ({
      children,
      onOpenChange,
    }: {
      children: React.ReactNode
      onOpenChange: (nextOpen: boolean, details: OpenChangeDetails) => void
    }) => {
      mockOpenChange = onOpenChange
      return <>{children}</>
    },
    Trigger: ({
      render,
    }: {
      render: (props: Record<string, unknown>) => React.ReactNode
    }) => <>{render({})}</>,
  },
}))
jest.mock('#/common/store', () => ({
  useMapStore: (selector: (state: unknown) => unknown) =>
    selector({
      listedLayerGroups: [],
      toggleLayerGroup: jest.fn(),
      setLayerGroupOpacity: jest.fn(),
    }),
  useUIStore: (selector: (state: unknown) => unknown) =>
    selector({
      activeMapMenu: 'backgroundOverlayLayers',
      setMapMenuState: mockSetMapMenuState,
    }),
}))
jest.mock('#/common/hooks/map/useVisibleLayerGroupIds', () => ({
  useVisibleLayerGroupIds: () => [],
}))
jest.mock('@tolgee/react', () => ({
  useTranslate: () => ({ t: (key: string) => key }),
}))
jest.mock('../MapControlAnchorContext', () => ({
  useMapControlAnchorRef: () => jest.fn(),
  useMapControlHelpEnabled: () => mockHelpEnabled,
}))
jest.mock('#/components/common/HelpOwnerBridgeContext', () => ({
  useHelpOwnerBridge: () => ({ activeOwner: mockActiveHelpOwner }),
}))
jest.mock('../MapButton', () => ({
  MapButton: React.forwardRef<
    HTMLButtonElement,
    React.ButtonHTMLAttributes<HTMLButtonElement> & {
      isVertical?: boolean
      size?: string
      sx?: unknown
      tooltip?: string
    }
  >(({ isVertical, size, sx, tooltip, ...props }, ref) => {
    void isVertical
    void size
    void sx
    void tooltip
    return <button {...props} ref={ref} />
  }),
}))
jest.mock('../MapButtonMenu', () => ({
  MapButtonMenuPositioner: ({ children }: { children: React.ReactNode }) => (
    <>{children}</>
  ),
  MapButtonMenuSurface: ({ children }: { children: React.ReactNode }) => (
    <>{children}</>
  ),
  mapButtonMenuModal: false,
}))
jest.mock('./LayerMenuContent', () => () => null)

const renderButton = (
  mapMenuState: 'backgroundOverlayLayers' | 'backgroundLayers' =
    'backgroundOverlayLayers'
) =>
  render(
    <AppThemeProvider disableCssBaseline>
      <div role="dialog" data-onboarding-owner="zoom">
        <span data-testid="hint-focus" />
      </div>
      <div role="dialog">
        <span data-testid="unrelated-dialog-focus" />
      </div>
      <MapLayerButtonBase
        isVertical
        shownLayerLevels={[]}
        mapMenuState={mapMenuState}
        tooltipLabel="Layers"
        placement="left"
        popperOffset={[0, 0]}
        popperPadding={0}
        resolveAnchorEl={() => null}
      />
    </AppThemeProvider>
  )

it('lets the active Energy layer hint consume Escape before closing the menu', () => {
  const view = renderButton()
  const target = screen.getByTestId('hint-focus')
  const firstCancel = jest.fn()

  act(() => {
    mockOpenChange?.(false, {
      reason: 'escape-key',
      event: { target },
      cancel: firstCancel,
    })
  })
  expect(firstCancel).toHaveBeenCalledTimes(1)
  expect(mockSetMapMenuState).not.toHaveBeenCalled()

  mockActiveHelpOwner = null
  view.rerender(
    <AppThemeProvider disableCssBaseline>
      <div role="dialog" data-onboarding-owner="zoom">
        <span data-testid="hint-focus" />
      </div>
      <div role="dialog">
        <span data-testid="unrelated-dialog-focus" />
      </div>
      <MapLayerButtonBase
        isVertical
        shownLayerLevels={[]}
        mapMenuState="backgroundOverlayLayers"
        tooltipLabel="Layers"
        placement="left"
        popperOffset={[0, 0]}
        popperPadding={0}
        resolveAnchorEl={() => null}
      />
    </AppThemeProvider>
  )
  const secondCancel = jest.fn()
  act(() => {
    mockOpenChange?.(false, {
      reason: 'escape-key',
      event: { target: screen.getByTestId('hint-focus') },
      cancel: secondCancel,
    })
  })
  expect(secondCancel).not.toHaveBeenCalled()
  expect(mockSetMapMenuState).toHaveBeenLastCalledWith(
    'backgroundOverlayLayers',
    false
  )
})

it('does not grant the Escape exception to an unrelated dialog while the hint is active', () => {
  renderButton()
  const cancel = jest.fn()

  act(() => {
    mockOpenChange?.(false, {
      reason: 'escape-key',
      event: { target: screen.getByTestId('unrelated-dialog-focus') },
      cancel,
    })
  })
  expect(cancel).not.toHaveBeenCalled()
  expect(mockSetMapMenuState).toHaveBeenLastCalledWith(
    'backgroundOverlayLayers',
    false
  )
})

it.each([
  ['Energy home has not opted in', false, 'zoom', 'backgroundOverlayLayers'],
  ['the menu is not background overlays', true, 'zoom', 'backgroundLayers'],
  ['the active owner is not a menu hint', true, 'map', 'backgroundOverlayLayers'],
] as const)(
  'keeps the normal Escape behavior when %s',
  (_case, helpEnabled, activeOwner, mapMenuState) => {
    mockHelpEnabled = helpEnabled
    mockActiveHelpOwner = activeOwner
    renderButton(mapMenuState)
    const cancel = jest.fn()

    act(() => {
      mockOpenChange?.(false, {
        reason: 'escape-key',
        event: { target: screen.getByTestId('hint-focus') },
        cancel,
      })
    })

    expect(cancel).not.toHaveBeenCalled()
    expect(mockSetMapMenuState).toHaveBeenLastCalledWith(mapMenuState, false)
  }
)

beforeEach(() => {
  mockOpenChange = undefined
  mockHelpEnabled = true
  mockActiveHelpOwner = 'zoom'
  mockSetMapMenuState.mockClear()
})
