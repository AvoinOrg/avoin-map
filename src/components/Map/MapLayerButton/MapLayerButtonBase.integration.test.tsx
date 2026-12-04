import React from 'react'
import '@testing-library/jest-dom'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { Popover } from '@base-ui/react/popover'

import { AppThemeProvider } from '#/common/style/theme'
import DropDownSelect from '#/components/common/DropDownSelect'
import MapLayerButtonBase from './MapLayerButtonBase'

const mockSetMapMenuState = jest.fn()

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
  useMapControlHelpEnabled: () => true,
}))
jest.mock('#/components/common/HelpOwnerBridgeContext', () => ({
  useHelpOwnerBridge: () => ({ activeOwner: 'zoom' }),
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
jest.mock('./LayerMenuContent', () => {
  const MockLayerMenuContent = ({
    onKeyDownCapture,
  }: {
    onKeyDownCapture?: React.KeyboardEventHandler<HTMLElement>
  }) => {
    const [hintOpen, setHintOpen] = React.useState(true)
    const [buildingType, setBuildingType] = React.useState('all')
    const [constructionDecade, setConstructionDecade] =
      React.useState('any')
    return (
      <div onKeyDownCapture={onKeyDownCapture}>
        <button type="button">Another layer control</button>
        <DropDownSelect
          value={buildingType}
          options={[
            { value: 'all', label: 'All buildings' },
            { value: 'residential', label: 'Residential' },
          ]}
          ariaLabel="Building type filter"
          onChange={(event) => setBuildingType(event.target.value)}
        />
        <DropDownSelect
          value={constructionDecade}
          options={[
            { value: 'any', label: 'Any year' },
            { value: '1970', label: '1970 - 1979' },
          ]}
          ariaLabel="Construction year filter"
          onChange={(event) => setConstructionDecade(event.target.value)}
        />
        <Popover.Root open={hintOpen} onOpenChange={setHintOpen} modal={false}>
          <Popover.Trigger render={<button type="button">Zoom help</button>} />
          <Popover.Portal>
            <Popover.Positioner>
              <Popover.Popup data-onboarding-owner="zoom">
                <button type="button">Zoom hint content</button>
              </Popover.Popup>
            </Popover.Positioner>
          </Popover.Portal>
        </Popover.Root>
      </div>
    )
  }
  return { __esModule: true, default: MockLayerMenuContent }
})

const renderButton = () =>
  render(
    <AppThemeProvider disableCssBaseline>
      <MapLayerButtonBase
        isVertical
        shownLayerLevels={[]}
        mapMenuState="backgroundOverlayLayers"
        tooltipLabel="Layers"
        placement="left"
        popperOffset={[0, 0]}
        popperPadding={0}
        resolveAnchorEl={(anchorRef) => anchorRef.current}
      />
    </AppThemeProvider>
  )

beforeEach(() => {
  mockSetMapMenuState.mockClear()
})

it('lets the nested Energy hint close before the real layer menu', async () => {
  renderButton()
  const hint = await screen.findByRole('button', {
    name: 'Zoom hint content',
  })

  hint.focus()
  fireEvent.keyDown(hint, { key: 'Escape' })

  await waitFor(() =>
    expect(
      screen.queryByRole('button', { name: 'Zoom hint content' })
    ).not.toBeInTheDocument()
  )
  expect(mockSetMapMenuState).not.toHaveBeenCalled()

  const trigger = screen.getByRole('button', { name: 'Zoom help' })
  trigger.focus()
  fireEvent.keyDown(trigger, { key: 'Escape' })

  expect(mockSetMapMenuState).toHaveBeenLastCalledWith(
    'backgroundOverlayLayers',
    false
  )
})

it('closes the real layer menu when Escape comes from another overlay control', async () => {
  renderButton()
  await screen.findByRole('button', { name: 'Zoom hint content' })
  const otherControl = screen.getByRole('button', {
    name: 'Another layer control',
  })

  otherControl.focus()
  fireEvent.keyDown(otherControl, { key: 'Escape' })

  expect(mockSetMapMenuState).toHaveBeenLastCalledWith(
    'backgroundOverlayLayers',
    false
  )
})

it.each([
  ['Building type filter', 'Residential'],
  ['Construction year filter', '1970 - 1979'],
])(
  'lets Escape close only the %s dropdown and restore its trigger focus',
  async (triggerName, optionName) => {
    renderButton()
    await screen.findByRole('button', { name: 'Zoom hint content' })
    const trigger = screen.getByRole('combobox', { name: triggerName })

    fireEvent.click(trigger)
    const option = await screen.findByRole('option', { name: optionName })
    fireEvent.keyDown(option, { key: 'Escape' })

    await waitFor(() =>
      expect(
        screen.queryByRole('option', { name: optionName })
      ).not.toBeInTheDocument()
    )
    await waitFor(() => expect(trigger).toHaveFocus())
    expect(mockSetMapMenuState).not.toHaveBeenCalled()
  }
)
