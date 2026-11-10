let mockPublicSelection: {
  source: string
  sourceLayer: string
  properties: { building_key: string }
}[] = []
jest.mock('#/common/store/mapStore', () => ({
  useMapStore: { getState: () => ({ selectedFeatures: mockPublicSelection }) },
}))
afterEach(() => {
  mockPublicSelection = []
})
import { renderHook } from '@testing-library/react'
import { sourceBackedSavedBuilding } from '../savedBuildings/__fixtures__/documents'
import { selectionLocation, useSelectionMap } from './useSelectionMap'
import template from '../../../../../utils/test/energyCreation/synthetic-search-page.json'
import type { BuildingResult } from '#/common/search/unifiedSearch/types'
const mockMap = {
  getStyle: () => ({}),
  getSource: () => ({}),
  setFeatureState: jest.fn(),
  on: jest.fn(),
  off: jest.fn(),
  flyTo: jest.fn(),
  getZoom: jest.fn(() => 12),
}
jest.mock('#/common/store/mapStore/mapInstanceStore', () => ({
  useMapInstanceStore: (selector: (state: unknown) => unknown) =>
    selector({ _map: mockMap }),
}))
test('focus accepts finite WGS84 location only, never raw native geometry', () => {
  const canonical = sourceBackedSavedBuilding().base!
  canonical.location = { longitude: 1e6, latitude: 7e6 }
  expect(selectionLocation(canonical)).toBeNull()
  canonical.location = { longitude: 24.9, latitude: 60.2 }
  expect(selectionLocation(canonical)).toEqual([24.9, 60.2])
})
test('lookup focus returns an over-zoomed map to a zoom with visible building layers', () => {
  mockMap.getZoom.mockReturnValueOnce(20)
  const canonical = {
    ...sourceBackedSavedBuilding().base!,
    location: { longitude: 24.9, latitude: 60.2 },
  }
  const view = renderHook(() => useSelectionMap({ canonical, revision: 0 }))
  expect(mockMap.flyTo).toHaveBeenLastCalledWith({
    center: [24.9, 60.2],
    zoom: 17,
    essential: false,
  })
  view.unmount()
})
test('promoted-key highlight reattaches; retired listeners never highlight an older choice', () => {
  const a = sourceBackedSavedBuilding().base!
  const b = { ...a, building_key: 'B' }
  const view = renderHook(
    ({ canonical }) => useSelectionMap({ canonical, revision: 0 }),
    { initialProps: { canonical: a } }
  )
  const old = mockMap.on.mock.calls.find(
    ([event]) => event === 'sourcedata'
  )![1]
  view.rerender({ canonical: b })
  mockMap.setFeatureState.mockClear()
  old()
  expect(mockMap.setFeatureState).not.toHaveBeenCalled()
  const latest = mockMap.on.mock.calls
    .filter(([event]) => event === 'sourcedata')
    .at(-1)![1]
  latest()
  expect(mockMap.setFeatureState).toHaveBeenCalledWith(
    expect.objectContaining({ id: 'B' }),
    { selected: true }
  )
  view.unmount()
  expect(mockMap.setFeatureState).toHaveBeenLastCalledWith(
    expect.objectContaining({ id: 'B' }),
    { selected: false }
  )
})

test('route exit preserves a polygon-click highlight owned by the public map store', () => {
  mockMap.setFeatureState.mockClear()
  const canonical = sourceBackedSavedBuilding().base!
  mockPublicSelection = [
    {
      source: 'energymap_building_polygons',
      sourceLayer: 'energymap_building_polygons',
      properties: { building_key: canonical.building_key },
    },
  ]
  const view = renderHook(() => useSelectionMap({ canonical, revision: 0 }))
  view.unmount()
  expect(mockMap.setFeatureState).not.toHaveBeenCalledWith(expect.anything(), {
    selected: false,
  })
})

const footprint = [
  [
    [24.8, 60.1],
    [25, 60.1],
    [25, 60.3],
    [24.8, 60.1],
  ],
]
test.each<NonNullable<BuildingResult['geometry']>>([
  { type: 'Point', coordinates: [24.9, 60.2] },
  { type: 'Polygon', coordinates: footprint },
  { type: 'MultiPolygon', coordinates: [footprint] },
])('same-key validated $type focuses a confirmed building without canonical location', (geometry) => {
  const canonical = { ...sourceBackedSavedBuilding().base!, location: null }
  const candidate = {
    ...(template.results[0] as BuildingResult),
    building_key: canonical.building_key,
    geometry_state: 'validated_wgs84',
    geometry,
  }
  expect(selectionLocation(canonical, candidate)).toEqual([24.9, 60.2])
  const view = renderHook(() =>
    useSelectionMap({ canonical, candidate, revision: 0 })
  )
  expect(mockMap.flyTo).toHaveBeenLastCalledWith(
    expect.objectContaining({ center: [24.9, 60.2] })
  )
  view.unmount()
})

test.each([
  { geometry: null },
  { geometry_state: 'unvalidated' },
  { building_key: 'different-key' },
  { geometry: { type: 'Point' as const, coordinates: [1e6, 7e6] } },
])('absent, unvalidated, native or different-key lookup geometry cannot focus', (overrides) => {
  const canonical = { ...sourceBackedSavedBuilding().base!, location: null }
  const candidate = {
    ...(template.results[0] as BuildingResult),
    building_key: canonical.building_key,
    geometry_state: 'validated_wgs84',
    geometry: { type: 'Polygon' as const, coordinates: footprint },
    ...overrides,
  }
  expect(selectionLocation(canonical, candidate)).toBeNull()
  mockMap.flyTo.mockClear()
  const view = renderHook(() =>
    useSelectionMap({ canonical, candidate, revision: 0 })
  )
  expect(mockMap.flyTo).not.toHaveBeenCalled()
  view.unmount()
})
