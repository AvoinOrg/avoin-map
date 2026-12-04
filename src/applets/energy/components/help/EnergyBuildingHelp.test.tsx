import React from 'react'
import '@testing-library/jest-dom'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'

import { EnergyBuildingHelp } from './EnergyBuildingHelp'

const mockClaim = jest.fn(() => true)
const mockRelease = jest.fn()
const mockRegisterCancellation = jest.fn()

jest.mock('@tolgee/react', () => ({
  useTranslate: () => ({ t: (key: string) => key }),
  T: ({ keyName }: { keyName: string }) => <>{keyName}</>,
}))
jest.mock(
  'applets/energy/common/savedBuildings/journey/EnergyJourneyProvider',
  () => ({
    useEnergyHelpOwner: () => ({
      active: true,
      claim: mockClaim,
      release: mockRelease,
      registerCancellation: mockRegisterCancellation,
    }),
  })
)
jest.mock('#/components/common/Onboarding/OnboardingPanel', () => ({
  isOnboardingTargetAvailable: (anchor: HTMLElement | null) =>
    Boolean(anchor?.isConnected),
  OnboardingPanel: ({
    label,
    children,
    anchor,
    tipNavigation,
    onDismiss,
  }: {
    label: string
    children: React.ReactNode
    anchor: HTMLElement
    tipNavigation: {
      tipIndex: number
      tipCount: number
      onSelectTip: (index: number) => void
    }
    onDismiss: () => void
  }) => (
    <div role="dialog" aria-label={label} data-anchor={anchor.dataset.anchor}>
      {children}
      {Array.from({ length: tipNavigation.tipCount }, (_, index) => (
        <button
          key={index}
          ref={(node) => {
            if (node && index === tipNavigation.tipIndex) node.focus()
          }}
          aria-current={index === tipNavigation.tipIndex ? 'step' : undefined}
          onClick={() => tipNavigation.onSelectTip(index)}
        >
          Tip {index + 1}
        </button>
      ))}
      <button onClick={onDismiss}>Close</button>
    </div>
  ),
}))

const anchor = (name: string) => {
  const node = document.createElement('button')
  node.dataset.anchor = name
  const bounds = {
    x: 100,
    y: 100,
    width: 44,
    height: 44,
    top: 100,
    right: 144,
    bottom: 144,
    left: 100,
    toJSON: () => ({}),
  }
  node.getBoundingClientRect = jest.fn(() => bounds)
  node.getClientRects = jest.fn(() => [bounds] as unknown as DOMRectList)
  document.body.append(node)
  return node
}

beforeEach(() => {
  mockClaim.mockReset()
  mockClaim.mockReturnValue(true)
  mockRelease.mockReset()
  mockRegisterCancellation.mockReset()
})

it('keeps the selected building tip through anchor replacement and replays at tip one', async () => {
  const overview = anchor('expanded-overview')
  const renovation = anchor('expanded-renovation')
  const replay = anchor('replay')
  const onAutoStart = jest.fn()
  const view = render(
    <EnergyBuildingHelp
      selectionKey="building-a"
      overviewAnchor={overview}
      renovationAnchor={renovation}
      hasOverview
      hasRenovation
      autoEligible
      onAutoStart={onAutoStart}
      replayAnchor={replay}
      replaySignal={0}
    />
  )

  await screen.findByRole('dialog', {
    name: 'onboarding.building.overview.label',
  })
  expect(onAutoStart).toHaveBeenCalledTimes(1)
  fireEvent.click(screen.getByRole('button', { name: 'Tip 2' }))
  await screen.findByRole('dialog', {
    name: 'onboarding.building.renovation.label',
  })
  expect(screen.getAllByRole('button', { name: /Tip/ })).toHaveLength(2)
  expect(screen.getByRole('button', { name: 'Tip 2' })).toHaveFocus()

  overview.remove()
  renovation.remove()
  view.rerender(
    <EnergyBuildingHelp
      selectionKey="building-a"
      overviewAnchor={overview}
      renovationAnchor={renovation}
      hasOverview
      hasRenovation
      autoEligible={false}
      onAutoStart={onAutoStart}
      replayAnchor={replay}
      replaySignal={0}
    />
  )
  expect(screen.queryByRole('dialog')).toBeNull()

  const collapsedOverview = anchor('collapsed-overview')
  const collapsedRenovation = anchor('collapsed-renovation')
  view.rerender(
    <EnergyBuildingHelp
      selectionKey="building-a"
      overviewAnchor={collapsedOverview}
      renovationAnchor={collapsedRenovation}
      hasOverview
      hasRenovation
      autoEligible={false}
      onAutoStart={onAutoStart}
      replayAnchor={replay}
      replaySignal={0}
    />
  )
  expect(screen.getByRole('dialog')).toHaveAccessibleName(
    'onboarding.building.renovation.label'
  )
  expect(screen.getByRole('dialog')).toHaveAttribute(
    'data-anchor',
    'collapsed-renovation'
  )
  expect(screen.getByRole('button', { name: 'Tip 2' })).toHaveFocus()

  collapsedOverview.remove()
  collapsedRenovation.remove()
  view.rerender(
    <EnergyBuildingHelp
      selectionKey="building-a"
      overviewAnchor={collapsedOverview}
      renovationAnchor={collapsedRenovation}
      hasOverview
      hasRenovation
      autoEligible={false}
      onAutoStart={onAutoStart}
      replayAnchor={replay}
      replaySignal={0}
    />
  )
  expect(screen.queryByRole('dialog')).toBeNull()
  const fullscreenOverview = anchor('fullscreen-overview')
  const fullscreenRenovation = anchor('fullscreen-renovation')
  view.rerender(
    <EnergyBuildingHelp
      selectionKey="building-a"
      overviewAnchor={fullscreenOverview}
      renovationAnchor={fullscreenRenovation}
      hasOverview
      hasRenovation
      autoEligible={false}
      onAutoStart={onAutoStart}
      replayAnchor={replay}
      replaySignal={0}
    />
  )
  expect(screen.getByRole('dialog')).toHaveAttribute(
    'data-anchor',
    'fullscreen-renovation'
  )

  fullscreenOverview.remove()
  fullscreenRenovation.remove()
  const expandedOverview = anchor('expanded-again-overview')
  const expandedRenovation = anchor('expanded-again-renovation')
  view.rerender(
    <EnergyBuildingHelp
      selectionKey="building-a"
      overviewAnchor={expandedOverview}
      renovationAnchor={expandedRenovation}
      hasOverview
      hasRenovation
      autoEligible={false}
      onAutoStart={onAutoStart}
      replayAnchor={replay}
      replaySignal={0}
    />
  )
  expect(screen.getByRole('dialog')).toHaveAttribute(
    'data-anchor',
    'expanded-again-renovation'
  )

  fireEvent.click(screen.getByRole('button', { name: 'Close' }))
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  view.rerender(
    <EnergyBuildingHelp
      selectionKey="building-a"
      overviewAnchor={expandedOverview}
      renovationAnchor={expandedRenovation}
      hasOverview
      hasRenovation
      autoEligible={false}
      onAutoStart={onAutoStart}
      replayAnchor={replay}
      replaySignal={1}
    />
  )
  await screen.findByRole('dialog', {
    name: 'onboarding.building.overview.label',
  })
  expect(screen.getByRole('dialog')).toHaveAttribute(
    'data-anchor',
    'expanded-again-overview'
  )

  view.unmount()
  expandedOverview.remove()
  expandedRenovation.remove()
  replay.remove()
})

it('uses the visible replay control as the one-action fallback', async () => {
  const replay = anchor('one-action-replay')
  const view = render(
    <EnergyBuildingHelp
      selectionKey="building-one-action"
      overviewAnchor={null}
      renovationAnchor={null}
      hasOverview
      hasRenovation={false}
      autoEligible
      onAutoStart={jest.fn()}
      replayAnchor={replay}
      replaySignal={0}
    />
  )

  expect(
    await screen.findByRole('dialog', {
      name: 'onboarding.building.overview.label',
    })
  ).toHaveAttribute('data-anchor', 'one-action-replay')
  expect(screen.getAllByRole('button', { name: /Tip/ })).toHaveLength(1)

  view.unmount()
  replay.remove()
})

it('replays renovation-only help through the visible one-action control', async () => {
  const replay = anchor('renovation-only-replay')
  const view = render(
    <EnergyBuildingHelp
      selectionKey="building-renovation-only"
      overviewAnchor={null}
      renovationAnchor={null}
      hasOverview={false}
      hasRenovation
      autoEligible={false}
      onAutoStart={jest.fn()}
      replayAnchor={replay}
      replaySignal={0}
    />
  )

  expect(screen.queryByRole('dialog')).toBeNull()
  view.rerender(
    <EnergyBuildingHelp
      selectionKey="building-renovation-only"
      overviewAnchor={null}
      renovationAnchor={null}
      hasOverview={false}
      hasRenovation
      autoEligible={false}
      onAutoStart={jest.fn()}
      replayAnchor={replay}
      replaySignal={1}
    />
  )

  expect(
    await screen.findByRole('dialog', {
      name: 'onboarding.building.renovation.label',
    })
  ).toHaveAttribute('data-anchor', 'renovation-only-replay')
  expect(screen.getAllByRole('button', { name: /Tip/ })).toHaveLength(1)

  view.unmount()
  replay.remove()
})

it('consumes the automatic offer only after the help owner accepts it', async () => {
  const overview = anchor('overview')
  const replay = anchor('replay')
  const onAutoStart = jest.fn()
  mockClaim.mockReturnValue(false)
  const view = render(
    <EnergyBuildingHelp
      selectionKey="building-busy-owner"
      overviewAnchor={overview}
      renovationAnchor={null}
      hasOverview
      hasRenovation={false}
      autoEligible
      onAutoStart={onAutoStart}
      replayAnchor={replay}
      replaySignal={0}
    />
  )

  await waitFor(() => expect(mockClaim).toHaveBeenCalled())
  expect(onAutoStart).not.toHaveBeenCalled()
  expect(screen.queryByRole('dialog')).toBeNull()

  mockClaim.mockReturnValue(true)
  view.rerender(
    <EnergyBuildingHelp
      selectionKey="building-busy-owner"
      overviewAnchor={overview}
      renovationAnchor={null}
      hasOverview
      hasRenovation={false}
      autoEligible
      onAutoStart={onAutoStart}
      replayAnchor={replay}
      replaySignal={0}
    />
  )

  await screen.findByRole('dialog', {
    name: 'onboarding.building.overview.label',
  })
  expect(onAutoStart).toHaveBeenCalledTimes(1)

  view.unmount()
  overview.remove()
  replay.remove()
})
