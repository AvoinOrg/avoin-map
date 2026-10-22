import React from 'react'
import '@testing-library/jest-dom'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'

import { AppThemeProvider } from '#/common/style/theme'
import { OnboardingPanel } from './OnboardingPanel'

jest.mock('@tolgee/react', () => ({
  useTranslate: () => ({ t: (key: string) => key }),
}))
jest.mock('#/components/common/TText', () => ({
  __esModule: true,
  default: ({ keyName }: { keyName: string }) => keyName,
}))

const createAnchor = () => {
  const target = document.createElement('button')
  target.textContent = 'Existing target'
  document.body.append(target)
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
  target.getBoundingClientRect = () => bounds
  target.getClientRects = () => [bounds] as unknown as DOMRectList
  return target
}

const noop = () => {}
const panel = (
  props: Partial<React.ComponentProps<typeof OnboardingPanel>> = {}
) => (
  <AppThemeProvider>
    <OnboardingPanel
      open
      anchor={null}
      label="Building onboarding"
      onDismiss={noop}
      onTargetLost={noop}
      navigation={{
        pageIndex: 0,
        pageCount: 2,
        isLast: false,
        onNext: noop,
        onPreviousPage: noop,
      }}
      {...props}
    >
      Building details
    </OnboardingPanel>
  </AppThemeProvider>
)

describe('OnboardingPanel with a real Base UI popover', () => {
  beforeEach(() => {
    // jsdom has no layout viewport; Floating UI needs real viewport dimensions.
    Object.defineProperty(document.documentElement, 'clientWidth', {
      configurable: true,
      value: 1024,
    })
    Object.defineProperty(document.documentElement, 'clientHeight', {
      configurable: true,
      value: 768,
    })
  })
  afterEach(() =>
    document.querySelectorAll('body > button').forEach((node) => node.remove())
  )
  it('waits for an external anchor, names its nonmodal dialog, enters focus and dismisses with Escape', async () => {
    const onDismiss = jest.fn()
    const onTargetLost = jest.fn()
    const { rerender, unmount } = render(panel({ onDismiss, onTargetLost }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(onTargetLost).not.toHaveBeenCalled()
    const anchor = createAnchor()
    rerender(panel({ anchor, onDismiss, onTargetLost }))
    const dialog = await screen.findByRole('dialog', {
      name: 'Building onboarding',
    })
    expect(dialog).not.toHaveAttribute('aria-modal', 'true')
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument()
    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: 'onboarding.next' })
      ).toHaveFocus()
    )
    expect(
      screen.getByRole('button', { name: 'onboarding.previous_page' })
    ).toBeDisabled()
    fireEvent.keyDown(dialog, { key: 'Escape' })
    expect(onDismiss).toHaveBeenCalledTimes(1)
    expect(anchor).toHaveFocus()
    unmount()
    anchor.remove()
  })

  it('cancels a missing next target after registration has had a chance to commit', async () => {
    const onTargetLost = jest.fn()
    const { unmount } = render(panel({ onTargetLost }))
    expect(onTargetLost).not.toHaveBeenCalled()
    await waitFor(() => expect(onTargetLost).toHaveBeenCalledTimes(1))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    unmount()
  })

  it('uses the close action and keeps page focus on progression', async () => {
    const anchor = createAnchor()
    const onDismiss = jest.fn()
    const onNext = jest.fn()
    const { rerender, unmount } = render(
      panel({
        anchor,
        onDismiss,
        navigation: {
          pageIndex: 0,
          pageCount: 2,
          isLast: false,
          onNext,
          onPreviousPage: noop,
        },
      })
    )
    const next = await screen.findByRole('button', { name: 'onboarding.next' })
    await waitFor(() => expect(next).toHaveFocus())
    fireEvent.click(next)
    expect(onNext).toHaveBeenCalledTimes(1)
    rerender(
      panel({
        anchor,
        onDismiss,
        navigation: {
          pageIndex: 1,
          pageCount: 2,
          isLast: true,
          onNext,
          onPreviousPage: noop,
        },
      })
    )
    expect(
      screen.getByRole('button', { name: 'onboarding.done' })
    ).toHaveFocus()
    fireEvent.click(screen.getByRole('button', { name: 'onboarding.close' }))
    expect(onDismiss).toHaveBeenCalledTimes(1)
    expect(anchor).toHaveFocus()
    unmount()
    anchor.remove()
  })

  it('cancels once when viewport changes hide the target without a DOM or size mutation', async () => {
    const anchor = createAnchor()
    const onTargetLost = jest.fn()
    // jsdom cannot evaluate media queries. Change computed visibility without
    // mutating the DOM; the browser smoke exercises the actual breakpoint CSS.
    const getComputedStyle = window.getComputedStyle.bind(window)
    let visibility = 'visible'
    const styles = jest
      .spyOn(window, 'getComputedStyle')
      .mockImplementation((element, pseudoElement) => {
        const style = getComputedStyle(element, pseudoElement)
        if (element === anchor) style.visibility = visibility
        return style
      })
    const { unmount } = render(panel({ anchor, onTargetLost }))
    try {
      await screen.findByRole('dialog')
      visibility = 'hidden'
      fireEvent(window, new Event('resize'))
      await waitFor(() => expect(onTargetLost).toHaveBeenCalledTimes(1))
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      fireEvent(window, new Event('resize'))
      visibility = 'visible'
      fireEvent(window, new Event('resize'))
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      expect(onTargetLost).toHaveBeenCalledTimes(1)
    } finally {
      unmount()
      styles.mockRestore()
      anchor.remove()
    }
  })

  it('reports anchor loss once and releases observers on unmount without restoring focus', async () => {
    const anchor = createAnchor()
    const onTargetLost = jest.fn()
    const { unmount } = render(panel({ anchor, onTargetLost }))
    await screen.findByRole('dialog')
    act(() => anchor.remove())
    await waitFor(() => expect(onTargetLost).toHaveBeenCalledTimes(1))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    act(() => document.body.append(anchor))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    const focus = jest.spyOn(anchor, 'focus')
    unmount()
    anchor.remove()
    await act(async () => {})
    expect(onTargetLost).toHaveBeenCalledTimes(1)
    expect(focus).not.toHaveBeenCalled()
  })
})
