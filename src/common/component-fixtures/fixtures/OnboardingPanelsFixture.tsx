import React, { useEffect, useState } from 'react'
import { useTranslate } from '@tolgee/react'

import {
  StaticAuthSessionProvider,
  useAuthSession,
} from '#/common/auth/sessionContext'
import type { AuthSession } from '#/common/auth/types'
import { getComponentFixtureMetadata } from '#/common/component-fixtures/metadata'
import type { ComponentFixture } from '#/common/component-fixtures/types'
import { AppLink, useAppPathname } from '#/common/navigation/navigation'
import { Box } from '#/common/style/theme'
import { Button } from '#/components/common/Button'
import {
  OnboardingPanel,
  isOnboardingTargetAvailable,
  useOnboardingSequence,
} from '#/components/common/Onboarding'
import TText from '#/components/common/TText'
import { InfoCircle, Layers, Tip } from '#/components/icons'

const fixtureSession: AuthSession = {
  session: {
    id: 'onboarding-fixture-session',
    userId: 'onboarding-fixture-user',
    expiresAt: null,
  },
  user: {
    id: 'onboarding-fixture-user',
    name: 'Fixture user',
    email: null,
    image: null,
  },
}
const firstLoginSteps = [{ id: 'saved-buildings' }, { id: 'account' }]

const Journey = ({
  stateId,
  onSessionChange,
}: {
  stateId: string
  onSessionChange: (signedIn: boolean) => void
}) => {
  const { status: sessionStatus } = useAuthSession()
  const signedIn = sessionStatus === 'authenticated'
  const pathname = useAppPathname()
  const { t } = useTranslate('avoin-map')
  const [buildings, setBuildings] = useState<HTMLElement | null>(null)
  const [account, setAccount] = useState<HTMLElement | null>(null)
  const [details, setDetails] = useState<HTMLElement | null>(null)
  const [replay, setReplay] = useState(0)
  const [moved, setMoved] = useState(false)
  const [hidden, setHidden] = useState(false)
  const [mounted, setMounted] = useState(true)
  const [scope, setScope] = useState(0)
  const [ends, setEnds] = useState(0)
  const [reason, setReason] = useState('none')
  const [longCopy, setLongCopy] = useState(false)
  const [targetActivations, setTargetActivations] = useState(0)
  const sessionExample = stateId === 'session-journey'
  const openJourney = stateId === 'open-journey'
  const compact = stateId === 'compact-help'
  const multipage = stateId === 'multipage'
  const steps = openJourney
    ? [{ id: 'saved-buildings' }, { id: 'account' }, { id: 'details' }]
    : sessionExample
      ? firstLoginSteps
      : multipage
        ? [{ id: 'saved-buildings', pageCount: 2 }, { id: 'account' }]
        : [{ id: stateId === 'account' ? 'account' : 'saved-buildings' }]
  const sequence = useOnboardingSequence({
    journeyId: `${stateId}:${replay}`,
    scopeKey: `${pathname}:${scope}`,
    steps,
    onEnd: (result) => {
      setEnds((count) => count + 1)
      setReason(result.status === 'cancelled' ? result.reason : result.status)
    },
  })
  const { start, cancel } = sequence
  const initialTarget = stateId === 'account' ? account : buildings

  useEffect(() => {
    if (signedIn) start(isOnboardingTargetAvailable(initialTarget))
    else cancel('eligibility-lost')
  }, [signedIn, initialTarget, start, cancel])

  const anchor =
    sequence.activeId === 'account'
      ? account
      : sequence.activeId === 'details'
        ? details
        : buildings
  const targetIsAccount = sequence.activeId === 'account'
  const targetIsDetails = sequence.activeId === 'details'
  return (
    <Box sx={{ width: '100%', minWidth: 0 }}>
      <Box
        sx={{
          display: 'flex',
          flexWrap: 'wrap',
          gap: 1,
          mb: 2,
          maxHeight: 96,
          overflowY: 'auto',
          '& button, & a': { fontSize: '11px' },
        }}
      >
        {sessionExample && (
          <>
            <Button
              size="small"
              variant="outlined"
              onClick={() => onSessionChange(!signedIn)}
            >
              {signedIn ? 'Simulate sign out' : 'Simulate sign in'}
            </Button>
            <Button
              size="small"
              variant="outlined"
              onClick={() => onSessionChange(signedIn)}
            >
              Refresh fixture session
            </Button>
          </>
        )}
        <Button
          size="small"
          variant="outlined"
          onClick={() => setReplay((count) => count + 1)}
        >
          Replay journey
        </Button>
        <Button
          size="small"
          variant="outlined"
          onClick={() => start(isOnboardingTargetAvailable(initialTarget))}
        >
          Start same journey
        </Button>
        <Button
          size="small"
          variant="outlined"
          onClick={() => setMoved((value) => !value)}
        >
          Move and resize targets
        </Button>
        <Button
          size="small"
          variant="outlined"
          onClick={() => setHidden((value) => !value)}
        >
          {hidden ? 'Show targets' : 'Hide targets'}
        </Button>
        <Button
          size="small"
          variant="outlined"
          onClick={() => setMounted((value) => !value)}
        >
          {mounted ? 'Unmount targets' : 'Mount targets'}
        </Button>
        <Button
          size="small"
          variant="outlined"
          onClick={() => setScope((count) => count + 1)}
        >
          Change owner scope
        </Button>
        <Button
          size="small"
          variant="outlined"
          onClick={() => setLongCopy((value) => !value)}
        >
          Toggle long content
        </Button>
        <AppLink href="/dev/component-fixtures/color-picker-with-popover/closed-swatch">
          Leave onboarding fixture
        </AppLink>
      </Box>
      <Box
        component="output"
        data-testid="onboarding-run"
        sx={{
          display: 'block',
          mb: 1,
          fontSize: '11px',
          overflowWrap: 'anywhere',
        }}
      >
        {sessionStatus}; {sequence.status}; tip: {sequence.activeId ?? 'none'};
        page: {sequence.pageIndex + 1}; ends: {ends}; reason: {reason}; target
        clicks: {targetActivations}
      </Box>
      <Box
        data-testid="onboarding-scroll-container"
        sx={{
          width: '100%',
          height: 320,
          overflow: 'auto',
          border: '1px dashed #aaa',
          minWidth: 0,
        }}
      >
        <Box
          sx={{
            minHeight: 600,
            position: 'relative',
            px: 2,
            pt: moved ? '200px' : '140px',
            '@media (max-height: 480px)': { pt: moved ? '70px' : '40px' },
          }}
        >
          <Box
            sx={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 2,
              visibility: hidden ? 'hidden' : 'visible',
            }}
          >
            {mounted && (
              <>
                <Button
                  ref={setBuildings}
                  aria-label="Fixture saved buildings"
                  variant="contained"
                  size="small"
                  onClick={() => setTargetActivations((count) => count + 1)}
                  sx={{
                    width: moved ? 150 : 120,
                    minWidth: 0,
                    fontSize: '12px',
                    borderRadius: '5px',
                  }}
                >
                  Saved buildings
                </Button>
                <Button
                  ref={setAccount}
                  aria-label="Fixture account"
                  variant="contained"
                  size="small"
                  onClick={() => setTargetActivations((count) => count + 1)}
                  sx={{
                    width: moved ? 64 : 40,
                    minWidth: 0,
                    borderRadius: '5px',
                  }}
                >
                  JK
                </Button>
                {openJourney && (
                  <Button
                    ref={setDetails}
                    aria-label="Fixture building details"
                    variant="contained"
                    size="small"
                    onClick={() =>
                      setTargetActivations((count) => count + 1)
                    }
                    sx={{
                      width: moved ? 130 : 104,
                      minWidth: 0,
                      fontSize: '12px',
                      borderRadius: '5px',
                    }}
                  >
                    Details
                  </Button>
                )}
              </>
            )}
          </Box>
        </Box>
      </Box>
      {sequence.activeId && (
        <OnboardingPanel
          key={`${replay}:${sequence.activeId}`}
          open={signedIn && sequence.status === 'active'}
          anchor={anchor}
          label={t('onboarding.label')}
          side={targetIsAccount ? 'left' : targetIsDetails ? 'top' : 'right'}
          onDismiss={sequence.dismiss}
          onTargetLost={() => sequence.cancel('target-lost')}
          icon={
            compact ? undefined : openJourney ? (
              sequence.activeId === 'saved-buildings' ? (
                <Tip sx={{ width: '23.846px', height: 23 }} />
              ) : sequence.activeId === 'account' ? (
                <Layers sx={{ width: 22, height: 22 }} />
              ) : (
                <InfoCircle sx={{ width: 22, height: 22 }} />
              )
            ) : !targetIsAccount ? (
              <Tip sx={{ width: '23.846px', height: 23 }} />
            ) : undefined
          }
          navigation={
            multipage
              ? {
                  pageIndex: sequence.pageIndex,
                  pageCount: sequence.pageCount,
                  isLast: sequence.isLast,
                  onNext: sequence.advance,
                  onPreviousPage: sequence.previousPage,
                }
              : undefined
          }
          tipNavigation={
            openJourney || sessionExample
              ? {
                  tipIndex: sequence.tipIndex,
                  tipCount: sequence.tipCount,
                  onSelectTip: sequence.selectTip,
                }
              : undefined
          }
          sx={
            compact
              ? {
                  '--onboarding-background': '#3e3e3e',
                  color: '#fff',
                  width: 220,
                  fontSize: '10px',
                  lineHeight: '14px',
                  letterSpacing: '1px',
                  '& [data-onboarding-content]': { p: '27px 26px 28px 30px' },
                  '& button img': { filter: 'invert(1)' },
                  '& [data-onboarding-close]': { top: 0, right: 0 },
                }
              : { width: targetIsAccount ? 263 : 290 }
          }
        >
          {compact ? (
            <TText ns="energiakartta" keyName="onboarding.missing_fields" />
          ) : openJourney ? (
            <Box data-testid="onboarding-tip-copy">
              {sequence.activeId === 'saved-buildings'
                ? 'First tip: save a building for later.'
                : sequence.activeId === 'account'
                  ? 'Second tip: open your account settings.'
                  : 'Third tip: review the building details.'}
            </Box>
          ) : multipage ? (
            <Box data-testid="onboarding-page-copy">
              {sequence.activeId === 'account'
                ? 'The next tip starts on its own first page.'
                : sequence.pageIndex === 0
                  ? 'Page one: save a building to keep its details together.'
                  : 'Page two: you can add more details later.'}
            </Box>
          ) : (
            <TText
              ns="energiakartta"
              keyName={
                targetIsAccount
                  ? 'onboarding.first_login.account'
                  : 'onboarding.first_login.saved_buildings'
              }
            />
          )}
          {longCopy && (
            <Box sx={{ mt: 1 }}>
              {Array.from({ length: 16 }, (_, index) => (
                <p key={index}>
                  Long fixture content checks scrolling, wrapping and reachable
                  navigation in a short viewport.
                </p>
              ))}
            </Box>
          )}
        </OnboardingPanel>
      )}
    </Box>
  )
}

const OnboardingExample = ({ stateId }: { stateId: string }) => {
  const [session, setSession] = useState<AuthSession | null>(
    stateId === 'session-journey' ? null : fixtureSession
  )
  return (
    <StaticAuthSessionProvider session={session}>
      <Journey
        stateId={stateId}
        onSessionChange={(signedIn) =>
          setSession(signedIn ? { ...fixtureSession } : null)
        }
      />
    </StaticAuthSessionProvider>
  )
}

const metadata = getComponentFixtureMetadata('onboarding-panels')!
export const onboardingPanelsFixture: ComponentFixture = {
  ...metadata,
  canvasSx: {
    width: 880,
    minWidth: 0,
    p: { mobile: 1, desktop: 3 },
    alignItems: 'stretch',
    overflow: 'visible',
  },
  states: metadata.states.map((state) => ({
    ...state,
    render: () => <OnboardingExample key={state.id} stateId={state.id} />,
  })),
}
