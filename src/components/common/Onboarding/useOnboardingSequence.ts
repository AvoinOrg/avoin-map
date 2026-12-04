import { useEffect, useRef, useState } from 'react'

export type OnboardingStep = { id: string; pageCount?: number }
export type OnboardingCancellation =
  | 'target-lost'
  | 'eligibility-lost'
  | 'scope-changed'
  | 'steps-changed'
export type OnboardingResult =
  | { status: 'completed' | 'dismissed' }
  | { status: 'cancelled'; reason: OnboardingCancellation }

type Run = {
  journeyId: string
  scopeKey?: string
  steps: Required<OnboardingStep>[]
  tipIndex: number
  pageIndex: number
} & ({ status: 'idle' | 'active' } | OnboardingResult)

type Options = {
  journeyId: string
  steps: readonly OnboardingStep[]
  scopeKey?: string
  onEnd?: (result: OnboardingResult) => void
}

const unusedRun = (options: Pick<Options, 'journeyId' | 'scopeKey'>): Run => ({
  ...options,
  status: 'idle',
  steps: [],
  tipIndex: 0,
  pageIndex: 0,
})

const normalizeSteps = (steps: readonly OnboardingStep[]) => {
  const normalized = steps.map(({ id, pageCount = 1 }) => ({ id, pageCount }))
  return normalized.length > 0 &&
    new Set(normalized.map(({ id }) => id)).size === normalized.length &&
    normalized.every(
      ({ id, pageCount }) => id && Number.isInteger(pageCount) && pageCount > 0
    )
    ? normalized
    : null
}

/**
 * Local, nonpersistent mechanics. The caller owns targets, content, eligibility,
 * order and activation. Keep this owner (or its result) above route remounts if a
 * terminated journey must remain closed there. Only a new journeyId permits replay.
 * start(false) waits for initial anchor registration without consuming the run.
 */
export const useOnboardingSequence = ({
  journeyId,
  steps,
  scopeKey,
  onEnd,
}: Options) => {
  const [run, setRun] = useState<Run>(() => unusedRun({ journeyId, scopeKey }))
  const notifiedRun = useRef<string | null>(null)
  const endCallback = useRef(onEnd)
  endCallback.current = onEnd

  // Reset by explicit identity, never by descriptor-array or content identity.
  if (run.journeyId !== journeyId) {
    setRun(unusedRun({ journeyId, scopeKey }))
  } else if (run.scopeKey !== scopeKey) {
    setRun(
      run.status === 'active'
        ? { ...run, scopeKey, status: 'cancelled', reason: 'scope-changed' }
        : { ...run, scopeKey }
    )
  } else if (
    run.status === 'active' &&
    run.steps.some(
      (step) =>
        !steps.some(
          (candidate) =>
            candidate.id === step.id &&
            (candidate.pageCount ?? 1) === step.pageCount
        )
    )
  ) {
    setRun({ ...run, status: 'cancelled', reason: 'steps-changed' })
  }

  useEffect(() => {
    if (
      (run.status === 'completed' ||
        run.status === 'dismissed' ||
        run.status === 'cancelled') &&
      notifiedRun.current !== run.journeyId
    ) {
      notifiedRun.current = run.journeyId
      endCallback.current?.(
        run.status === 'cancelled'
          ? { status: run.status, reason: run.reason }
          : { status: run.status }
      )
    }
  }, [run])

  const start = (ready = true) => {
    const definitions = normalizeSteps(steps)
    if (!ready || !definitions) return
    setRun((current) =>
      current.status === 'idle'
        ? { ...current, status: 'active', steps: definitions }
        : current
    )
  }
  const advance = () =>
    setRun((current) => {
      if (current.status !== 'active') return current
      if (current.pageIndex + 1 < current.steps[current.tipIndex].pageCount) {
        return { ...current, pageIndex: current.pageIndex + 1 }
      }
      if (current.tipIndex + 1 < current.steps.length) {
        return { ...current, tipIndex: current.tipIndex + 1, pageIndex: 0 }
      }
      return { ...current, status: 'completed' }
    })
  const previousPage = () =>
    setRun((current) =>
      current.status === 'active' && current.pageIndex > 0
        ? { ...current, pageIndex: current.pageIndex - 1 }
        : current
    )
  const selectTip = (tipIndex: number) =>
    setRun((current) => {
      if (
        current.status !== 'active' ||
        tipIndex === current.tipIndex ||
        !Number.isInteger(tipIndex) ||
        tipIndex < 0 ||
        tipIndex >= current.steps.length
      )
        return current
      return { ...current, tipIndex, pageIndex: 0 }
    })
  const dismiss = () =>
    setRun((current) =>
      current.status === 'active'
        ? { ...current, status: 'dismissed' }
        : current
    )
  const cancel = (reason: OnboardingCancellation) =>
    setRun((current) =>
      current.status === 'active'
        ? { ...current, status: 'cancelled', reason }
        : current
    )

  const active = run.status === 'active' ? run.steps[run.tipIndex] : null
  return {
    status: run.status,
    activeId: active?.id ?? null,
    tipIndex: run.tipIndex,
    tipCount: run.status === 'active' ? run.steps.length : 0,
    pageIndex: run.pageIndex,
    pageCount: active?.pageCount ?? 0,
    isLast:
      !!active &&
      run.tipIndex === run.steps.length - 1 &&
      run.pageIndex === active.pageCount - 1,
    start,
    advance,
    previousPage,
    selectTip,
    dismiss,
    cancel,
  }
}
