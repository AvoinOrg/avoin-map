import React from 'react'
import { act, render } from '@testing-library/react'
import type { Map as MapLibreMap } from 'maplibre-gl'
import { useMapInstanceStore } from '#/common/store/mapStore/mapInstanceStore'
import { MapHandler } from './MapHandler'

let mockMapHelpEnabled = false

jest.unmock('zustand')
jest.mock('maplibre-gl', () => ({
  AttributionControl: jest.fn(),
  Map: jest.fn(() => mockCreateMap()),
}))
jest.mock('#/common/auth', () => ({
  useAuthSession: () => ({ data: null }),
}))
jest.mock('#/common/store', () => ({
  useMapStore: (selector: (state: unknown) => unknown) => selector(mockMapState),
  useUIStore: (selector: (state: unknown) => unknown) => selector({}),
}))
jest.mock('#/common/style/theme/system', () => ({
  Box: ({ sx: _sx, ...props }: React.ComponentProps<'div'> & { sx?: unknown }) => <div {...props} />,
}))
jest.mock('./MapActionsWrapper', () => ({ MapActionsWrapper: () => null }))
jest.mock('./MapBottomControls', () => ({ __esModule: true, default: () => null }))
jest.mock('./MapPopupHandler', () => ({ MapPopupHandler: () => null }))
jest.mock('./OverlayMessages', () => ({ OverlayMessages: () => null }))
jest.mock('./mapAuthTransformRequest', () => ({ createMapTransformRequest: jest.fn() }))
jest.mock('./MapControlAnchorContext', () => ({
  useMapControlAnchorRef: () => jest.fn(),
  useMapControlHelpEnabled: () => mockMapHelpEnabled,
}))

const mockMapState = {
  isLoaded: false,
  _isMapReady: false,
  _isHydrated: false,
  _isFunctionQueueExecuting: false,
  _functionQueue: [],
  mapContext: 'energy',
  _setIsLoaded: jest.fn(),
  _setIsMapReady: jest.fn(),
  _executeFunctionQueue: jest.fn((_callback: () => void) => {}),
  setMapAttributionHtml: jest.fn(),
  _addStaleSourceId: jest.fn(),
  _refreshStaleSources: jest.fn(),
  setSelectedFeaturesByClick: jest.fn(),
}
const mockMaps: ReturnType<typeof mockCreateMap>[] = []
const mockCreateMap = () => {
  const callbacks = new globalThis.Map<string, () => void>()
  const map = {
    addControl: jest.fn(),
    on: jest.fn((event: string, callback: () => void) => callbacks.set(event, callback)),
    once: jest.fn(),
    off: jest.fn(),
    getStyle: () => ({ version: 8, sources: {}, layers: [] }),
    getContainer: () => document.createElement('div'),
    setTransformRequest: jest.fn(),
    remove: jest.fn(() => {
      expect(useMapInstanceStore.getState()._map).not.toBe(map)
    }),
    callbacks,
  }
  mockMaps.push(map)
  return map
}

beforeEach(() => {
  mockMapHelpEnabled = false
  mockMaps.length = 0
  useMapInstanceStore.setState({ _map: null })
  mockMapState._isMapReady = false
  mockMapState._isHydrated = false
})

afterEach(() => {
  useMapInstanceStore.setState({ _map: null })
})

it('detaches the map before removal and resets readiness on shell teardown', () => {
  const mounted = render(<MapHandler />)
  expect(useMapInstanceStore.getState()._map).toBe(mockMaps[0])
  mounted.unmount()
  expect(useMapInstanceStore.getState()._map).toBeNull()
  expect(mockMaps[0].remove).toHaveBeenCalledTimes(1)
  expect(mockMapState._setIsMapReady).toHaveBeenCalledWith(false)
  expect(mockMapState._setIsLoaded).toHaveBeenCalledWith(false)
})

it('renders the map help anchor only for an opted-in Energy home', () => {
  const defaultView = render(<MapHandler />)
  expect(
    defaultView.container.querySelector('[data-map-help-anchor]')
  ).toBeNull()
  defaultView.unmount()

  mockMapHelpEnabled = true
  const energyHomeView = render(<MapHandler />)
  expect(
    energyHomeView.container.querySelector('[data-map-help-anchor]')
  ).not.toBeNull()
  energyHomeView.unmount()
})

it('releases MapLibre on document reload even though React has not unmounted', () => {
  const mounted = render(<MapHandler />)
  act(() => window.dispatchEvent(new PageTransitionEvent('pagehide')))
  expect(useMapInstanceStore.getState()._map).toBeNull()
  expect(mockMaps[0].remove).toHaveBeenCalledTimes(1)
  // A later React cleanup must not remove an already destroyed style again.
  mounted.unmount()
  expect(mockMaps[0].remove).toHaveBeenCalledTimes(1)
})

it('keeps its map when the browser preserves the document for Back/Forward', () => {
  const mounted = render(<MapHandler />)
  act(() => window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true })))
  expect(useMapInstanceStore.getState()._map).toBe(mockMaps[0])
  expect(mockMaps[0].remove).not.toHaveBeenCalled()
  mounted.unmount()
  expect(mockMaps[0].remove).toHaveBeenCalledTimes(1)
})

it('does not detach or reset a replacement owned by another mounted handler', () => {
  const mounted = render(<MapHandler />)
  const replacement = mockCreateMap() as unknown as MapLibreMap
  act(() => useMapInstanceStore.setState({ _map: replacement }))
  mockMapState._setIsMapReady.mockClear()
  mockMapState._setIsLoaded.mockClear()
  mounted.unmount()
  expect(useMapInstanceStore.getState()._map).toBe(replacement)
  expect(mockMapState._setIsMapReady).not.toHaveBeenCalled()
  expect(mockMapState._setIsLoaded).not.toHaveBeenCalled()
})

it('survives StrictMode effect cleanup and leaves only its current map registered', () => {
  const mounted = render(<React.StrictMode><MapHandler /></React.StrictMode>)
  expect(mockMaps).toHaveLength(2)
  expect(mockMaps[0].remove).toHaveBeenCalledTimes(1)
  expect(useMapInstanceStore.getState()._map).toBe(mockMaps[1])
  mounted.unmount()
  expect(useMapInstanceStore.getState()._map).toBeNull()
})

it('does not let a finished old function queue mark a replacement map loaded', () => {
  mockMapState._isMapReady = true
  mockMapState._isHydrated = true
  const mounted = render(<MapHandler />)
  const finish = mockMapState._executeFunctionQueue.mock.calls.at(-1)![0] as () => void
  mounted.unmount()
  mockMapState._setIsLoaded.mockClear()
  finish()
  expect(mockMapState._setIsLoaded).not.toHaveBeenCalled()
})
