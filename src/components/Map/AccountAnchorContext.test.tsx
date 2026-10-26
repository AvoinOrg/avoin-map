import React from 'react'
import '@testing-library/jest-dom'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { AppThemeProvider } from '#/common/style/theme'
import { useUserStore } from '#/common/store/userStore'
import { UserAuthState, UserDataState } from '#/common/types/state'
import {
  AccountAnchorProvider,
  useAccountAnchors,
} from './AccountAnchorContext'
import { MapLoginButton } from './MapLoginButton'

jest.mock('#/common/navigation/navigation', () => ({
  useAppParams: () => ({ locale: 'en' }),
}))
jest.mock('@tolgee/react', () => ({
  useTranslate: () => ({ t: (key: string) => key }),
  T: ({ keyName }: { keyName: string }) => <span>{keyName}</span>,
}))
const Reader = () => {
  const anchors = useAccountAnchors()
  return (
    <output data-testid="anchor">
      {anchors.length}:{anchors[0]?.tagName}:
      {anchors[0]?.getAttribute('aria-label')}
    </output>
  )
}
const Harness = () => (
  <AppThemeProvider disableCssBaseline>
    <AccountAnchorProvider>
      <MapLoginButton isVertical={false} />
      <Reader />
    </AccountAnchorProvider>
  </AppThemeProvider>
)
beforeEach(() => {
  useUserStore.setState({
    userAuthState: UserAuthState.Authenticated,
    userDataState: UserDataState.Fetched,
    userData: { id: 'A', name: 'Account A', email: 'a@example.test' },
  })
})
it('registers the actual native menu trigger, preserves the menu, and clears registration at sign-out', async () => {
  render(<Harness />)
  await waitFor(() =>
    expect(screen.getByTestId('anchor')).toHaveTextContent(
      '1:BUTTON:navbar.profile.settings'
    )
  )
  const button = screen.getByRole('button', { name: 'navbar.profile.settings' })
  expect(button).toHaveAttribute('aria-haspopup', 'menu')
  fireEvent.click(button)
  expect(
    await screen.findByRole('menuitem', { name: 'navbar.profile.sign_out' })
  ).toBeVisible()
  fireEvent.keyDown(document.activeElement!, { key: 'Escape' })
  await waitFor(() => expect(screen.queryByRole('menuitem')).toBeNull())
  act(() =>
    useUserStore.setState({
      userAuthState: UserAuthState.Unauthenticated,
      userData: null,
    })
  )
  await waitFor(() =>
    expect(screen.getByTestId('anchor')).toHaveTextContent('0:')
  )
})
it('works without an anchor provider for existing applets and fixtures', async () => {
  render(
    <AppThemeProvider disableCssBaseline>
      <MapLoginButton isVertical />
    </AppThemeProvider>
  )
  fireEvent.click(
    screen.getByRole('button', { name: 'navbar.profile.settings' })
  )
  expect(
    await screen.findByRole('menuitem', { name: 'navbar.profile.settings' })
  ).toBeVisible()
})
