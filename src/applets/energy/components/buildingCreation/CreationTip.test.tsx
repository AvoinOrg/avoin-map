import React from 'react'
import '@testing-library/jest-dom'
import { render, screen, waitFor } from '@testing-library/react'

import { AppThemeProvider } from '#/common/style/theme'
import type { CreationController } from 'applets/energy/common/buildingCreation/controller'
import { CreationTip } from './CreationTip'

let mockController: CreationController | null = null

jest.mock('@tolgee/react', () => ({
  useTranslate: () => ({ t: (key: string) => key }),
}))
jest.mock(
  'applets/energy/common/buildingCreation/CreationProvider',
  () => ({
    useCreationController: () => mockController,
  })
)
jest.mock('./CreationSections', () => ({
  CreationCopy: ({ name }: { name: string }) => <span>{name}</span>,
}))

const createAnchor = () => {
  const anchor = document.createElement('button')
  const bounds = {
    x: 100,
    y: 100,
    width: 120,
    height: 32,
    top: 100,
    bottom: 132,
    left: 100,
    right: 220,
    toJSON: () => ({}),
  }
  anchor.getBoundingClientRect = () => bounds
  anchor.getClientRects = () => [bounds] as unknown as DOMRectList
  document.body.append(anchor)
  return anchor
}

test('a lost map target cancels the controller tip and restoring it does not replay', async () => {
  Object.defineProperty(document.documentElement, 'clientWidth', {
    configurable: true,
    value: 1024,
  })
  Object.defineProperty(document.documentElement, 'clientHeight', {
    configurable: true,
    value: 768,
  })
  mockController = {
    scope: { identity: 'creation-tip-target-loss' },
  } as unknown as CreationController
  const anchor = createAnchor()
  const view = render(
    <AppThemeProvider>
      <CreationTip anchor={anchor} />
    </AppThemeProvider>
  )

  await screen.findByRole('dialog', { name: 'creation.tip.label' })
  expect(
    screen.queryByRole('button', { name: 'onboarding.done' })
  ).not.toBeInTheDocument()

  view.rerender(
    <AppThemeProvider>
      <CreationTip anchor={null} />
    </AppThemeProvider>
  )
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())

  view.rerender(
    <AppThemeProvider>
      <CreationTip anchor={anchor} />
    </AppThemeProvider>
  )
  expect(screen.queryByRole('dialog')).toBeNull()
  view.unmount()
  anchor.remove()
})
