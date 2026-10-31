import '@testing-library/jest-dom'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { AppThemeProvider } from '#/common/style/theme'
import { FieldStatus } from './FieldStatus'
jest.mock('@tolgee/react', () => ({
  useTranslate: () => ({ t: (key: string) => key }),
}))
jest.mock('#/components/common/TText', () => ({
  __esModule: true,
  default: ({ keyName }: { keyName: string }) => keyName,
}))
test('status has a meaningful accessible name; help can open, dismiss and reopen', async () => {
  Object.defineProperty(document.documentElement, 'clientWidth', {
    configurable: true,
    value: 1024,
  })
  Object.defineProperty(document.documentElement, 'clientHeight', {
    configurable: true,
    value: 768,
  })
  render(
    <AppThemeProvider>
      <FieldStatus
        label="Construction year: missing; unsaved"
        status="missing"
        help="Please fill in this information."
      />
    </AppThemeProvider>
  )
  const button = screen.getByRole('button', {
    name: 'Construction year: missing; unsaved',
  })
  const bounds = {
    x: 100,
    y: 100,
    width: 32,
    height: 32,
    top: 100,
    bottom: 132,
    left: 100,
    right: 132,
    toJSON: () => ({}),
  }
  button.getBoundingClientRect = () => bounds
  button.getClientRects = () => [bounds] as unknown as DOMRectList
  button.focus()
  fireEvent.click(button)
  await waitFor(() => expect(button).toHaveAttribute('aria-expanded', 'true'))
  await waitFor(() =>
    expect(screen.getByText('Please fill in this information.')).toBeVisible()
  )
  fireEvent.click(screen.getByRole('button', { name: 'onboarding.close' }))
  await waitFor(() => expect(button).toHaveAttribute('aria-expanded', 'false'))
  expect(button).toHaveFocus()
  fireEvent.click(button)
  await waitFor(() => expect(button).toHaveAttribute('aria-expanded', 'true'))
})
