import { useEffect, useId, useState, type ReactNode } from 'react'
import { Box } from '#/common/style/theme'
import { ButtonBase } from '#/components/common/Button'
import {
  CheckcircleCheckedFilled,
  QuestionCircleOutline,
  InfoCircle,
} from '#/components/icons'
import { OnboardingPanel } from '#/components/common/Onboarding/OnboardingPanel'
import { useOnboardingSequence } from '#/components/common/Onboarding/useOnboardingSequence'

const steps = [{ id: 'field-help' }]
/** Caller-supplied copy and status only; never stores field values or identity. */
export const FieldStatus = ({
  label,
  status,
  help,
}: {
  label: string
  status: 'source' | 'personal' | 'unknown' | 'missing' | 'invalid'
  help: ReactNode
}) => {
  const id = useId()
  const [anchor, setAnchor] = useState<HTMLElement | null>(null)
  const [run, setRun] = useState(0)
  const sequence = useOnboardingSequence({ journeyId: `${id}:${run}`, steps })
  useEffect(() => {
    if (run && sequence.status === 'idle') sequence.start(true)
  }, [run, sequence])
  const Icon =
    status === 'source' || status === 'personal'
      ? CheckcircleCheckedFilled
      : status === 'missing'
        ? QuestionCircleOutline
        : InfoCircle
  return (
    <>
      <ButtonBase
        ref={setAnchor}
        type="button"
        aria-label={label}
        aria-expanded={sequence.status === 'active'}
        onClick={() => setRun((value) => value + 1)}
        sx={{
          width: 32,
          minWidth: 32,
          height: 32,
          p: 0,
          color: status === 'invalid' ? '#b32121' : '#0e6145',
          borderRadius: '50%',
        }}
      >
        <Icon aria-hidden sx={{ width: 12, height: 12 }} />
      </ButtonBase>
      <OnboardingPanel
        open={sequence.status === 'active'}
        anchor={anchor}
        label={label}
        onDismiss={sequence.dismiss}
        onTargetLost={() => sequence.cancel('target-lost')}
        sx={{
          '--onboarding-background': '#444',
          width: 229,
          minHeight: 83,
          bgcolor: '#444',
          letterSpacing: '1px',
          '& [data-onboarding-content]': { p: '24px 38px 20px 20px' },
          '& [data-onboarding-close]': { top: 2, right: 2 },
          '& [data-onboarding-close] img': { filter: 'invert(1)' },
          color: '#fff',
          fontSize: '10px',
          lineHeight: '14px',
          maxWidth: 229,
        }}
      >
        <Box>{help}</Box>
      </OnboardingPanel>
    </>
  )
}
