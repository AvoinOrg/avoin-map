import { useEffect, useRef } from 'react'
import { useTranslate } from '@tolgee/react'
import {
  OnboardingPanel,
  isOnboardingTargetAvailable,
} from '#/components/common/Onboarding/OnboardingPanel'
import { useOnboardingSequence } from '#/components/common/Onboarding/useOnboardingSequence'
import { useCreationController } from 'applets/energy/common/buildingCreation/CreationProvider'
import type { CreationController } from 'applets/energy/common/buildingCreation/controller'
import { CreationCopy } from './CreationSections'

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
  const sequence = useOnboardingSequence({
    journeyId: `energy-creation:${controller.scope.identity}`,
    steps,
    onEnd: () => {
      consumed.add(controller)
    },
  })
  useEffect(() => {
    if (
      eligible.current &&
      anchor &&
      isOnboardingTargetAvailable(anchor) &&
      sequence.status === 'idle'
    ) {
      consumed.add(controller)
      sequence.start(true)
    }
  }, [anchor, controller, sequence])
  return eligible.current && anchor && sequence.status === 'active' ? (
    <OnboardingPanel
      open
      anchor={anchor}
      label={t('creation.tip.label')}
      onDismiss={sequence.dismiss}
      onTargetLost={() => sequence.cancel('target-lost')}
      navigation={{
        pageIndex: 0,
        pageCount: 1,
        isLast: true,
        onNext: sequence.advance,
        onPreviousPage: sequence.previousPage,
      }}
    >
      <CreationCopy name="tip.body" />
    </OnboardingPanel>
  ) : null
}
