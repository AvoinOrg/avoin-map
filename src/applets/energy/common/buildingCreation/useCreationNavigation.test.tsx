import React from 'react'
import { act, fireEvent, render, screen } from '@testing-library/react'
import '@testing-library/jest-dom'
import { AppThemeProvider } from '#/common/style/theme'
import { useCreationNavigation } from './useCreationNavigation'

jest.mock('@tanstack/react-router', () => ({ useBlocker: () => {} }))
jest.mock('#/components/common/TText', () => ({
  __esModule: true,
  default: ({ keyName }: { keyName: string }) => keyName,
}))
jest.mock('./controller', () => ({ draftNeedsGuard: () => true }))
let mockMutation = 'idle'
let mockController: ReturnType<typeof controller>
const controller = () => ({
  scope: { lease: () => ({ assertCurrent: () => {} }) },
  get: () => ({ mutation: mockMutation }),
  discardDraftEdits: jest.fn(),
})
jest.mock('./CreationProvider', () => ({
  useCreationDraft: () => ({
    controller: mockController,
    draft: { mutation: mockMutation },
  }),
}))
let current = true
const accept = jest.fn()
const Harness = ({ buildingKey = 'A' }) => {
  const navigation = useCreationNavigation(buildingKey)
  return (
    <AppThemeProvider disableCssBaseline>
      <button onClick={() => void navigation.run(accept, () => current)}>
        Reselect
      </button>
      {navigation.dialog}
    </AppThemeProvider>
  )
}
beforeEach(() => {
  mockController = controller()
  current = true
  mockMutation = 'idle'
  accept.mockClear()
})
test('obsolete intent cannot discard even if its dialog action is invoked', async () => {
  render(<Harness />)
  fireEvent.click(screen.getByText('Reselect'))
  const discard = await screen.findByText('creation.discard_leave')
  current = false
  await act(async () => fireEvent.click(discard))
  expect(mockController.discardDraftEdits).not.toHaveBeenCalled()
  expect(accept).not.toHaveBeenCalled()
})
test.each(['pending', 'outcome-unknown', 'conflict'])(
  'a %s write appearing during the decision remains recoverable',
  async (mutation) => {
    const view = render(<Harness />)
    fireEvent.click(screen.getByText('Reselect'))
    await screen.findByText('creation.discard_leave')
    mockMutation = mutation
    view.rerender(<Harness />)
    await act(async () =>
      fireEvent.click(screen.getByText('creation.leave_keep'))
    )
    expect(mockController.discardDraftEdits).not.toHaveBeenCalled()
    expect(accept).toHaveBeenCalledTimes(1)
  }
)
test('controller/session replacement closes the decision without discarding either scope', async () => {
  const view = render(<Harness />)
  fireEvent.click(screen.getByText('Reselect'))
  await screen.findByRole('dialog')
  const old = mockController
  mockController = controller()
  view.rerender(<Harness />)
  await act(async () => {})
  expect(old.discardDraftEdits).not.toHaveBeenCalled()
  expect(mockController.discardDraftEdits).not.toHaveBeenCalled()
  expect(accept).not.toHaveBeenCalled()
})
