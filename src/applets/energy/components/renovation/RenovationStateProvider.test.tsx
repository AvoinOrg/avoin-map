import React, { useEffect, useState } from 'react'
import '@testing-library/jest-dom'
import { fireEvent, render, screen } from '@testing-library/react'
import { RenovationStateProvider } from './RenovationStateProvider'
import {
  useRenovationController,
  type RenovationSelections,
} from './useRenovationController'

const initialScope = {
  owner: 'owner-1',
  origin: 'https://api.invalid',
  status: 'authenticated',
}
let mockScope = { ...initialScope }
jest.mock(
  'applets/energy/common/savedBuildings/SavedBuildingsProvider',
  () => ({
    useSavedBuildings: () => ({
      scope:
        mockScope.status === 'authenticated'
          ? { identity: mockScope.owner }
          : null,
      origin: mockScope.origin,
      status: mockScope.status,
    }),
  })
)

const baselineSelections: RenovationSelections = {
  topMetric: { metric: 'energy', components: ['total'] },
  bottomMetric: { metric: 'energy', components: ['total'] },
  a: [],
  b: [],
}

const Selections = ({
  onRead,
}: {
  onRead: (selections: RenovationSelections) => void
}) => {
  // A stable building identity ensures this tests the provider's scope fence,
  // independently of the controller's building/owner identity reset.
  const { selections, change } = useRenovationController('building-key')
  onRead(selections)
  return (
    <>
      <output aria-label="Renovation selections">
        {JSON.stringify(selections)}
      </output>
      <button
        onClick={() => {
          change('topMetric', { metric: 'energy', components: ['heating'] })
          change('topMetric', { metric: 'water' })
          change('bottomMetric', {
            metric: 'energy',
            components: ['electricity'],
          })
          change('bottomMetric', { metric: 'co2' })
          change('a', ['roof-insulation', 'windows'])
          change('b', ['gshp', 'solar'])
        }}
      >
        Edit renovation selections
      </button>
      <button
        onClick={() => {
          change('topMetric', { metric: 'water' })
          change('bottomMetric', { metric: 'co2' })
        }}
      >
        Change metrics
      </button>
      <button
        onClick={() => {
          change('topMetric', { metric: 'energy', components: ['total'] })
          change('bottomMetric', { metric: 'energy', components: ['total'] })
        }}
      >
        Return to Energy
      </button>
    </>
  )
}

const currentSelections = (): RenovationSelections =>
  JSON.parse(screen.getByLabelText('Renovation selections').textContent!)

beforeEach(() => {
  mockScope = { ...initialScope }
})

it.each([
  ['owner', 'owner-2'],
  ['origin', 'https://another-api.invalid'],
  ['status', 'loading'],
  ['status', 'unauthenticated'],
] as const)(
  'clears only renovation state when %s changes to %s, before descendants read it',
  (field, value) => {
    const mount = jest.fn()
    const dispose = jest.fn()
    const onRead = jest.fn()
    const UnrelatedRouteChild = () => {
      const [navigationDepth, setNavigationDepth] = useState(0)
      useEffect(() => {
        mount()
        return dispose
      }, [])
      return (
        <button onClick={() => setNavigationDepth((depth) => depth + 1)}>
          Navigation depth: {navigationDepth}
        </button>
      )
    }
    const route = () => (
      <RenovationStateProvider>
        <UnrelatedRouteChild />
        <Selections onRead={onRead} />
      </RenovationStateProvider>
    )
    const view = render(route())
    fireEvent.click(screen.getByText('Navigation depth: 0'))
    fireEvent.click(screen.getByText('Edit renovation selections'))
    expect(currentSelections()).toMatchObject({
      topMetric: { metric: 'water' },
      bottomMetric: { metric: 'co2' },
      a: ['roof-insulation', 'windows'],
      b: ['gshp', 'solar'],
    })
    const edited = currentSelections()
    view.rerender(route())
    expect(currentSelections()).toEqual(edited)

    onRead.mockClear()
    mockScope = { ...mockScope, [field]: value }
    view.rerender(route())
    expect(currentSelections()).toEqual(baselineSelections)
    expect(onRead).toHaveBeenCalled()
    for (const [selections] of onRead.mock.calls) {
      expect(selections).toEqual(baselineSelections)
    }
    expect(screen.getByText('Navigation depth: 1')).toBeInTheDocument()
    expect(mount).toHaveBeenCalledTimes(1)
    expect(dispose).not.toHaveBeenCalled()

    // Component memory must reset too; changing metrics cannot revive the
    // previous owner's heating/electricity component requests.
    fireEvent.click(screen.getByText('Change metrics'))
    fireEvent.click(screen.getByText('Return to Energy'))
    expect(currentSelections()).toEqual(baselineSelections)
    view.unmount()
    expect(dispose).toHaveBeenCalledTimes(1)
  }
)

it('clears selections while Home is unmounted, including an owner switching away and back', () => {
  const onRead = jest.fn()
  const route = (editing = false) => (
    <RenovationStateProvider>
      {editing ? <p>Existing editor route</p> : <Selections onRead={onRead} />}
    </RenovationStateProvider>
  )
  const view = render(route())
  fireEvent.click(screen.getByText('Edit renovation selections'))
  const edited = currentSelections()
  view.rerender(route(true))
  view.rerender(route())
  expect(currentSelections()).toEqual(edited)

  view.rerender(route(true))
  mockScope.owner = 'owner-2'
  view.rerender(route(true))
  mockScope.owner = initialScope.owner
  view.rerender(route(true))
  view.rerender(route())
  expect(currentSelections()).toEqual(baselineSelections)
})
