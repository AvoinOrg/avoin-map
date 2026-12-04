import { act, renderHook } from '@testing-library/react'

import { useOnboardingSequence } from './useOnboardingSequence'

const steps = [{ id: 'buildings', pageCount: 2 }, { id: 'account' }]

describe('useOnboardingSequence', () => {
  it('advances pages before tips, never pages back into retired tips, and completes once', () => {
    const onEnd = jest.fn()
    const { result } = renderHook(() =>
      useOnboardingSequence({ journeyId: 'first', steps, onEnd })
    )
    act(() => result.current.start())
    expect(result.current.activeId).toBe('buildings')
    act(() => result.current.previousPage())
    expect(result.current.pageIndex).toBe(0)
    act(() => result.current.advance())
    expect(result.current.pageIndex).toBe(1)
    act(() => result.current.previousPage())
    expect(result.current.pageIndex).toBe(0)
    act(() => {
      result.current.advance()
      result.current.advance()
    })
    expect(result.current.activeId).toBe('account')
    expect(result.current.pageIndex).toBe(0)
    act(() => result.current.previousPage())
    expect(result.current.activeId).toBe('account')
    expect(result.current.isLast).toBe(true)
    act(() => {
      result.current.advance()
      result.current.advance()
      result.current.start()
    })
    expect(result.current.status).toBe('completed')
    expect(result.current.activeId).toBeNull()
    expect(onEnd).toHaveBeenCalledTimes(1)
    expect(onEnd).toHaveBeenCalledWith({ status: 'completed' })
  })

  it('selects earlier and later tips directly, resets their page and can revisit the last tip', () => {
    const definitions = [
      { id: 'first', pageCount: 2 },
      { id: 'middle' },
      { id: 'last', pageCount: 2 },
    ]
    const { result } = renderHook(() =>
      useOnboardingSequence({ journeyId: 'direct', steps: definitions })
    )

    act(() => result.current.start())
    act(() => result.current.advance())
    expect(result.current.pageIndex).toBe(1)
    expect(result.current.tipIndex).toBe(0)
    expect(result.current.tipCount).toBe(3)

    act(() => result.current.selectTip(2))
    expect(result.current.activeId).toBe('last')
    expect(result.current.tipIndex).toBe(2)
    expect(result.current.pageIndex).toBe(0)

    act(() => result.current.advance())
    expect(result.current.pageIndex).toBe(1)
    act(() => result.current.selectTip(0))
    expect(result.current.activeId).toBe('first')
    expect(result.current.pageIndex).toBe(0)
    act(() => result.current.selectTip(2))
    expect(result.current.activeId).toBe('last')
    expect(result.current.pageIndex).toBe(0)
  })

  it('ignores the current or invalid tip and selection after the run ends', () => {
    const { result } = renderHook(() =>
      useOnboardingSequence({ journeyId: 'guarded', steps })
    )
    act(() => result.current.start())
    act(() => {
      result.current.advance()
      result.current.selectTip(0)
      result.current.selectTip(-1)
      result.current.selectTip(2)
      result.current.selectTip(1.5)
    })
    expect(result.current.activeId).toBe('buildings')
    expect(result.current.pageIndex).toBe(1)
    act(() => result.current.dismiss())
    act(() => result.current.selectTip(1))
    expect(result.current.status).toBe('dismissed')
    expect(result.current.activeId).toBeNull()
    expect(result.current.tipCount).toBe(0)
  })

  it('waits for readiness and makes dismissal terminal across fresh descriptors and scope changes', () => {
    const onEnd = jest.fn()
    const { result, rerender } = renderHook(
      ({ journeyId, scopeKey }) =>
        useOnboardingSequence({
          journeyId,
          scopeKey,
          steps: steps.map((step) => ({ ...step })),
          onEnd,
        }),
      { initialProps: { journeyId: 'one', scopeKey: '/one' } }
    )
    act(() => result.current.start(false))
    expect(result.current.status).toBe('idle')
    act(() => result.current.start())
    act(() => result.current.dismiss())
    rerender({ journeyId: 'one', scopeKey: '/two' })
    act(() => result.current.start())
    expect(result.current.status).toBe('dismissed')
    expect(onEnd).toHaveBeenCalledTimes(1)
    rerender({ journeyId: 'replay', scopeKey: '/two' })
    expect(result.current.status).toBe('idle')
    act(() => result.current.start())
    expect(result.current.activeId).toBe('buildings')
  })

  it.each(['target-lost', 'eligibility-lost'] as const)(
    'cancels once for %s and stays closed',
    (reason) => {
      const onEnd = jest.fn()
      const { result } = renderHook(() =>
        useOnboardingSequence({ journeyId: 'one', steps, onEnd })
      )
      act(() => result.current.start())
      act(() => {
        result.current.cancel(reason)
        result.current.cancel(reason)
        result.current.start()
      })
      expect(result.current.status).toBe('cancelled')
      expect(onEnd).toHaveBeenCalledTimes(1)
      expect(onEnd).toHaveBeenCalledWith({ status: 'cancelled', reason })
    }
  )

  it('closes synchronously when its scope or active definitions change', () => {
    const onEnd = jest.fn()
    const { result, rerender } = renderHook(
      ({ scopeKey, definitions }) =>
        useOnboardingSequence({
          journeyId: 'one',
          steps: definitions,
          scopeKey,
          onEnd,
        }),
      { initialProps: { scopeKey: '/one', definitions: steps } }
    )
    act(() => result.current.start())
    rerender({ scopeKey: '/two', definitions: steps })
    expect(result.current.activeId).toBeNull()
    expect(onEnd).toHaveBeenCalledWith({
      status: 'cancelled',
      reason: 'scope-changed',
    })
    rerender({ scopeKey: '/three', definitions: [] })
    expect(onEnd).toHaveBeenCalledTimes(1)
  })

  it('fails closed if definitions disappear during a run', () => {
    const onEnd = jest.fn()
    const { result, rerender } = renderHook(
      ({ definitions }) =>
        useOnboardingSequence({
          journeyId: 'one',
          steps: definitions,
          onEnd,
        }),
      { initialProps: { definitions: steps } }
    )
    act(() => result.current.start())
    rerender({ definitions: [] })
    expect(result.current.activeId).toBeNull()
    expect(onEnd).toHaveBeenCalledWith({
      status: 'cancelled',
      reason: 'steps-changed',
    })
  })

  it.each(
    [
      [],
      [{ id: 'duplicate' }, { id: 'duplicate' }],
      [{ id: 'invalid', pageCount: 0 }],
    ].map((definitions) => ({ definitions }))
  )('does not consume invalid definitions %j', ({ definitions }) => {
    const { result, rerender } = renderHook(
      ({ definitions }) =>
        useOnboardingSequence({ journeyId: 'one', steps: definitions }),
      { initialProps: { definitions } }
    )
    act(() => result.current.start())
    expect(result.current.status).toBe('idle')
    rerender({ definitions: steps })
    act(() => result.current.start())
    expect(result.current.activeId).toBe('buildings')
  })
})
