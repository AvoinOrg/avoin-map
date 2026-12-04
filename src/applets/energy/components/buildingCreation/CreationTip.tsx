import { useEffect, useRef, useState } from 'react'
import { useTranslate } from '@tolgee/react'
import {
  OnboardingPanel,
  isOnboardingTargetAvailable,
} from '#/components/common/Onboarding/OnboardingPanel'
import { useOnboardingSequence } from '#/components/common/Onboarding/useOnboardingSequence'
import { IconButton } from '#/components/common/Button'
import TText from '#/components/common/TText'
import { InfoCircle, Tip as TipIcon } from '#/components/icons'
import { useCreationController } from 'applets/energy/common/buildingCreation/CreationProvider'
import type { CreationController } from 'applets/energy/common/buildingCreation/controller'

// UI metadata only. Never store a key, personal value or token in onboarding state.
const consumed = new WeakSet<CreationController>()
const steps = [{ id: 'select-map' }]
export const CreationTip = ({ anchor }: { anchor: HTMLElement | null }) => {
  const controller = useCreationController()
  return controller ? (
    <Tip
      key={controller.scope.identity}
      controller={controller}
      anchor={anchor}
    />
  ) : null
}
const Tip = ({
  controller,
  anchor,
}: {
  controller: CreationController
  anchor: HTMLElement | null
}) => {
  const { t } = useTranslate('energiakartta')
  const eligible = useRef(!consumed.has(controller))
  const [run, setRun] = useState(0)
  const replay = useRef(false)
  const sequence = useOnboardingSequence({
    journeyId: `energy-creation:${controller.scope.identity}:${run}`,
    steps,
    onEnd: () => {
      consumed.add(controller)
    },
  })
  useEffect(() => {
    if (
      (eligible.current || replay.current) &&
      anchor &&
      isOnboardingTargetAvailable(anchor) &&
      sequence.status === 'idle'
    ) {
      eligible.current = false
      replay.current = false
      consumed.add(controller)
      sequence.start(true)
    }
  }, [anchor, controller, sequence])
  return (
    <>
      <IconButton
        type="button"
        size="small"
        aria-label={t('onboarding.creation.replay_label')}
        onClick={() => {
          replay.current = true
          setRun((current) => current + 1)
        }}
        sx={{ width: 34, minWidth: 34, height: 34, color: '#111111' }}
      >
        <InfoCircle sx={{ width: 20, height: 20 }} />
      </IconButton>
      {sequence.status === 'active' && (
        <OnboardingPanel
          open
          anchor={anchor}
          label={t('onboarding.creation.label')}
          icon={<TipIcon sx={{ width: 24, height: 23 }} />}
          sx={{
            '--onboarding-background': '#111111',
            color: '#ffffff',
            '& [data-onboarding-close] img': { filter: 'invert(1)' },
          }}
          onDismiss={sequence.dismiss}
          onTargetLost={() => sequence.cancel('target-lost')}
        >
          <TText ns="energiakartta" keyName="onboarding.creation.body" />
        </OnboardingPanel>
      )}
    </>
  )
}
