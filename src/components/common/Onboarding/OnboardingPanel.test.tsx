import React from 'react'
import '@testing-library/jest-dom'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'

import { AppThemeProvider } from '#/common/style/theme'
import { OnboardingPanel } from './OnboardingPanel'

jest.mock('@tolgee/react', () => ({
  useTranslate: () => ({
    t: (key: string, params?: { current?: number; total?: number }) =>
      key === 'onboarding.tip_position'
        ? `${key}.${params?.current}.${params?.total}`
        : key,
  }),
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

  it('cancels an initially unavailable target immediately without a late popup', () => {
    const anchor = createAnchor()
    const bounds = anchor.getBoundingClientRect()
    let available = false
    anchor.getClientRects = () =>
      (available ? [bounds] : []) as unknown as DOMRectList
    const onTargetLost = jest.fn()
    const { unmount } = render(panel({ anchor, onTargetLost }))

    expect(onTargetLost).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

    available = true
    fireEvent(window, new Event('resize'))
    expect(onTargetLost).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

    unmount()
    anchor.remove()
  })

  it('does not queue target readiness work for a default caller', async () => {
    const anchor = createAnchor()
    const requestFrame = jest.spyOn(window, 'requestAnimationFrame')
    const { unmount } = render(panel({ anchor }))
    try {
      const dialog = await screen.findByRole('dialog')
      await waitFor(() =>
        expect(dialog).toHaveAttribute('data-testid', 'onboarding-panel-ready')
      )
      expect(
        requestFrame.mock.calls.filter(([callback]) => !callback.name)
      ).toHaveLength(0)
    } finally {
      requestFrame.mockRestore()
      unmount()
      anchor.remove()
    }
  })

  it('closes a readiness-enabled panel when positioning reports a clipped anchor', async () => {
    const anchor = createAnchor()
    const onTargetLost = jest.fn()
    const onTargetReady = jest.fn()
    const { unmount } = render(
      panel({ anchor, onTargetLost, onTargetReady })
    )
    const dialog = await screen.findByRole('dialog')
    await waitFor(() => expect(onTargetReady).toHaveBeenCalledTimes(1))
    const positioner = dialog.parentElement
    expect(positioner).not.toBeNull()

    await act(async () => {
      positioner!.setAttribute('data-anchor-hidden', '')
      await Promise.resolve()
    })

    await waitFor(() => expect(dialog).not.toBeInTheDocument())
    expect(onTargetLost).toHaveBeenCalledTimes(1)
    unmount()
    anchor.remove()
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

  it('returns Escape focus to an explicit reachable trigger', async () => {
    const anchor = createAnchor()
    const trigger = createAnchor()
    const onDismiss = jest.fn()
    const { unmount } = render(
      panel({ anchor, returnFocus: trigger, navigation: undefined, onDismiss })
    )

    const dialog = await screen.findByRole('dialog')
    fireEvent.keyDown(dialog, { key: 'Escape' })

    expect(onDismiss).toHaveBeenCalledTimes(1)
    expect(trigger).toHaveFocus()
    unmount()
    anchor.remove()
    trigger.remove()
  })

  it('has only the top close by default', async () => {
    const anchor = createAnchor()
    const { unmount } = render(panel({ anchor, navigation: undefined }))
    await screen.findByRole('dialog')
    const close = screen.getByRole('button', { name: 'onboarding.close' })
    await waitFor(() => expect(close).toHaveFocus())
    expect(
      screen.queryByRole('button', { name: 'onboarding.next' })
    ).not.toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: 'onboarding.done' })
    ).not.toBeInTheDocument()
    expect(
      document.querySelector('[data-onboarding-footer]')
    ).not.toBeInTheDocument()
    unmount()
    anchor.remove()
  })

  it('names selectable journey marks and focuses the selected mark after reanchoring', async () => {
    const first = createAnchor()
    const last = createAnchor()
    const onSelectTip = jest.fn()
    const firstPanel = panel({
      anchor: first,
      navigation: undefined,
      tipNavigation: { tipIndex: 0, tipCount: 3, onSelectTip },
    })
    const { rerender, unmount } = render(
      <React.Fragment key="first">{firstPanel}</React.Fragment>
    )
    const firstMark = await screen.findByRole('button', {
      name: 'onboarding.tip_position.1.3',
    })
    await waitFor(() => expect(firstMark).toHaveFocus())
    expect(firstMark).toHaveAttribute('aria-current', 'step')
    const lastMark = screen.getByRole('button', {
      name: 'onboarding.tip_position.3.3',
    })
    expect(lastMark).not.toHaveAttribute('aria-current')
    expect(lastMark).toHaveStyle({
      width: '24px',
      minWidth: '24px',
      height: '32px',
    })
    fireEvent.click(lastMark)
    expect(onSelectTip).toHaveBeenCalledWith(2)

    rerender(
      <React.Fragment key="last">
        {panel({
          anchor: last,
          navigation: undefined,
          tipNavigation: { tipIndex: 2, tipCount: 3, onSelectTip },
        })}
      </React.Fragment>
    )
    const selectedLastMark = await screen.findByRole('button', {
      name: 'onboarding.tip_position.3.3',
    })
    await waitFor(() => expect(selectedLastMark).toHaveFocus())
    expect(selectedLastMark).toHaveAttribute('aria-current', 'step')
    unmount()
    first.remove()
    last.remove()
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
