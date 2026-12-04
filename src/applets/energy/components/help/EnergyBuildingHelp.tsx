import React from 'react'
import { useTranslate } from '@tolgee/react'

import {
  OnboardingPanel,
  isOnboardingTargetAvailable,
} from '#/components/common/Onboarding/OnboardingPanel'
import { useOnboardingSequence } from '#/components/common/Onboarding/useOnboardingSequence'
import TText from '#/components/common/TText'
import { useEnergyHelpOwner } from 'applets/energy/common/savedBuildings/journey/EnergyJourneyProvider'

const TARGET_REPLACEMENT_TIMEOUT_MS = 500

const isBuildingHelpTargetReachable = (
  anchor: HTMLButtonElement | null
): anchor is HTMLButtonElement => {
  if (!isOnboardingTargetAvailable(anchor)) return false
  const bounds = anchor.getBoundingClientRect()
  if (
    bounds.bottom <= 0 ||
    bounds.right <= 0 ||
    bounds.top >= window.innerHeight ||
    bounds.left >= window.innerWidth
  )
    return false
  for (
    let parent = anchor.parentElement;
    parent;
    parent = parent.parentElement
  ) {
    const style = window.getComputedStyle(parent)
    const clipsX = ['auto', 'clip', 'hidden', 'scroll'].includes(
      style.overflowX
    )
    const clipsY = ['auto', 'clip', 'hidden', 'scroll'].includes(
      style.overflowY
    )
    if (!clipsX && !clipsY) continue
    const parentBounds = parent.getBoundingClientRect()
    if (
      (clipsX &&
        (bounds.right <= parentBounds.left ||
          bounds.left >= parentBounds.right)) ||
      (clipsY &&
        (bounds.bottom <= parentBounds.top ||
          bounds.top >= parentBounds.bottom))
    )
      return false
  }
  return true
}

export const EnergyBuildingHelp = ({
  selectionKey,
  overviewAnchor,
  renovationAnchor,
  hasOverview,
  hasRenovation,
  autoEligible,
  onAutoStart,
  replayAnchor,
  replaySignal,
}: {
  selectionKey: string
  overviewAnchor: HTMLButtonElement | null
  renovationAnchor: HTMLButtonElement | null
  hasOverview: boolean
  hasRenovation: boolean
  autoEligible: boolean
  onAutoStart: () => void
  replayAnchor: HTMLButtonElement | null
  replaySignal: number
}) => {
  const { t } = useTranslate('energiakartta')
  const [run, setRun] = React.useState(0)
  const [requestVersion, setRequestVersion] = React.useState(0)
  const requested = React.useRef<{ explicit: boolean } | null>(null)
  const autoStarted = React.useRef(false)
  const handledReplay = React.useRef(replaySignal)
  const {
    active: ownsHelp,
    claim,
    release,
    registerCancellation,
  } = useEnergyHelpOwner('building')
  const steps = React.useMemo(
    () => [
      ...(hasOverview ? [{ id: 'overview' }] : []),
      ...(hasRenovation ? [{ id: 'renovation' }] : []),
    ],
    [hasOverview, hasRenovation]
  )
  const sequence = useOnboardingSequence({
    journeyId: `energy-building:${selectionKey}:${run}`,
    scopeKey: selectionKey,
    steps,
    onEnd: release,
  })
  const actionAnchor = (stepId: string | null) =>
    stepId === 'renovation'
      ? renovationAnchor
      : stepId === 'overview'
        ? overviewAnchor
        : null
  const selectedAnchor = actionAnchor(sequence.activeId)
  const candidateAnchor =
    selectedAnchor ?? (steps.length === 1 ? replayAnchor : null)
  const candidateAnchorRef = React.useRef(candidateAnchor)
  candidateAnchorRef.current = candidateAnchor
  const initialActionAnchor = actionAnchor(steps[0]?.id ?? null)
  const initialAnchor =
    initialActionAnchor ?? (steps.length === 1 ? replayAnchor : null)
  const anchor = isBuildingHelpTargetReachable(candidateAnchor)
    ? candidateAnchor
    : null
  const [targetLossVersion, setTargetLossVersion] = React.useState(0)
  const panelAnchorIdentity = React.useRef({
    anchor: null as HTMLButtonElement | null,
    version: 0,
  })
  if (panelAnchorIdentity.current.anchor !== anchor) {
    panelAnchorIdentity.current.anchor = anchor
    panelAnchorIdentity.current.version += 1
  }
  const targetLossTimeout = React.useRef<number | null>(null)
  const targetRecoveryFrame = React.useRef<number | null>(null)
  const recoveryTargetWasReachable = React.useRef(false)
  const targetLossPending = React.useRef(false)

  const stopTargetRecoveryWatch = React.useCallback(() => {
    if (targetRecoveryFrame.current != null)
      window.cancelAnimationFrame(targetRecoveryFrame.current)
    targetRecoveryFrame.current = null
    recoveryTargetWasReachable.current = false
  }, [])

  const clearTargetLossTimeout = React.useCallback(() => {
    targetLossPending.current = false
    stopTargetRecoveryWatch()
    if (targetLossTimeout.current != null)
      window.clearTimeout(targetLossTimeout.current)
    targetLossTimeout.current = null
  }, [stopTargetRecoveryWatch])

  const startTargetRecoveryWatch = React.useCallback(() => {
    const checkTarget = () => {
      if (!targetLossPending.current) return
      const targetIsReachable = isBuildingHelpTargetReachable(
        candidateAnchorRef.current
      )
      if (targetIsReachable && !recoveryTargetWasReachable.current)
        setTargetLossVersion((current) => current + 1)
      recoveryTargetWasReachable.current = targetIsReachable
      targetRecoveryFrame.current = window.requestAnimationFrame(checkTarget)
    }
    targetRecoveryFrame.current = window.requestAnimationFrame(checkTarget)
  }, [])

  const handleTargetLost = React.useCallback(() => {
    if (targetLossPending.current) {
      // Re-arm the bounded watch when positioning still finds clipping even
      // though the caller's coarser geometry check remains reachable.
      recoveryTargetWasReachable.current = false
      return
    }
    targetLossPending.current = true
    recoveryTargetWasReachable.current = false
    startTargetRecoveryWatch()
    targetLossTimeout.current = window.setTimeout(() => {
      targetLossTimeout.current = null
      if (!targetLossPending.current) return
      targetLossPending.current = false
      stopTargetRecoveryWatch()
      sequence.cancel('target-lost')
    }, TARGET_REPLACEMENT_TIMEOUT_MS)
  }, [sequence, startTargetRecoveryWatch, stopTargetRecoveryWatch])

  const handleTargetReady = React.useCallback(() => {
    clearTargetLossTimeout()
  }, [clearTargetLossTimeout])

  const requestStart = React.useCallback((explicit: boolean) => {
    requested.current = { explicit }
    if (explicit) setRun((current) => current + 1)
    else setRequestVersion((current) => current + 1)
  }, [])

  React.useEffect(() => {
    registerCancellation(() => sequence.cancel('eligibility-lost'))
    return () => registerCancellation(null)
  }, [registerCancellation, sequence])
  React.useEffect(
    () => () => {
      clearTargetLossTimeout()
      release()
    },
    [clearTargetLossTimeout, release]
  )

  React.useEffect(() => {
    const pending = requested.current
    if (
      !pending ||
      sequence.status !== 'idle' ||
      !isOnboardingTargetAvailable(initialAnchor)
    )
      return
    if (!claim(pending.explicit)) {
      if (pending.explicit) requested.current = null
      return
    }
    requested.current = null
    if (!pending.explicit) {
      autoStarted.current = true
      onAutoStart()
    }
    sequence.start(true)
  }, [claim, initialAnchor, onAutoStart, requestVersion, run, sequence])

  React.useEffect(() => {
    if (replaySignal === handledReplay.current) return
    handledReplay.current = replaySignal
    requestStart(true)
  }, [replaySignal, requestStart])

  React.useEffect(() => {
    if (
      autoStarted.current ||
      sequence.status !== 'idle' ||
      !autoEligible ||
      !isOnboardingTargetAvailable(initialAnchor)
    )
      return
    requestStart(false)
  }, [autoEligible, initialAnchor, requestStart, sequence.status])

  React.useEffect(() => {
    if (!anchor && ownsHelp && sequence.activeId) handleTargetLost()
  }, [anchor, handleTargetLost, ownsHelp, sequence.activeId])

  return (
    <>
      {ownsHelp && sequence.activeId && anchor && (
        <OnboardingPanel
          key={`${sequence.activeId}:${panelAnchorIdentity.current.version}:${targetLossVersion}`}
          open
          anchor={anchor}
          label={t(`onboarding.building.${sequence.activeId}.label`)}
          icon={
            <img
              alt=""
              aria-hidden="true"
              src={
                sequence.activeId === 'renovation'
                  ? '/files/img/energiakartta/sidebar/building-info-renovation-help.svg'
                  : '/files/img/energiakartta/sidebar/building-info-energy-lightning.svg'
              }
              style={{ width: sequence.activeId === 'renovation' ? 33 : 24 }}
            />
          }
          sx={
            sequence.activeId === 'renovation'
              ? { '--onboarding-background': '#e8d0ff' }
              : undefined
          }
          onDismiss={sequence.dismiss}
          onTargetLost={handleTargetLost}
          onTargetReady={handleTargetReady}
          tipNavigation={{
            tipIndex: sequence.tipIndex,
            tipCount: sequence.tipCount,
            onSelectTip: sequence.selectTip,
          }}
        >
          <TText
            ns="energiakartta"
            keyName={`onboarding.building.${sequence.activeId}.body`}
          />
        </OnboardingPanel>
      )}
    </>
  )
}
