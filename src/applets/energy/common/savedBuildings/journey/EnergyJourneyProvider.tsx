import {
  useCallback,
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { useRouterState } from '@tanstack/react-router'
import { useTranslate } from '@tolgee/react'
import { Tip } from '#/components/icons'
import { useAuthSession } from '#/common/auth/sessionContext'
import { useAccountAnchors } from '#/components/Map/AccountAnchorContext'
import {
  OnboardingPanel,
  isOnboardingTargetAvailable,
} from '#/components/common/Onboarding/OnboardingPanel'
import { useOnboardingSequence } from '#/components/common/Onboarding/useOnboardingSequence'
import TText from '#/components/common/TText'
import {
  type HelpOwnerController,
  useHelpOwnerBridge,
  useHelpOwnerBridgeRegistration,
} from '#/components/common/HelpOwnerBridgeContext'
import { useSavedBuildings } from 'applets/energy/common/savedBuildings/SavedBuildingsProvider'
import {
  ENERGY_JOURNEY_VERSION,
  energyJourneyAccount,
  readEnergyJourney,
  writeEnergyJourney,
} from './lifetime'

export type EnergyHelpOwner =
  | 'first-login'
  | 'map'
  | 'building'
  | 'zoom'
  | 'decade-from'
  | 'decade-only'
  | 'sidebar-open-map'
  | 'sidebar-return-buildings'
  | 'footer'

type EnergyJourneyContextValue = {
  setCard: (node: HTMLAnchorElement | null) => void
  activeOwner: EnergyHelpOwner | null
  claim: (owner: EnergyHelpOwner, explicit: boolean) => boolean
  release: (owner: EnergyHelpOwner) => void
  registerCancellation: (
    owner: EnergyHelpOwner,
    cancellation: (() => void) | null
  ) => void
}

const Context = createContext<EnergyJourneyContextValue | null>(null)
const visibleTarget = (element: HTMLElement | null): element is HTMLElement => {
  if (!isOnboardingTargetAvailable(element)) return false
  const rect = element.getBoundingClientRect()
  if (
    rect.bottom <= 0 ||
    rect.right <= 0 ||
    rect.top >= window.innerHeight ||
    rect.left >= window.innerWidth
  )
    return false
  for (
    let parent = element.parentElement;
    parent;
    parent = parent.parentElement
  ) {
    const style = getComputedStyle(parent)
    if (
      /(auto|scroll|hidden|clip)/.test(
        style.overflow + style.overflowY + style.overflowX
      )
    ) {
      const bounds = parent.getBoundingClientRect()
      if (
        bounds.width &&
        bounds.height &&
        (rect.bottom <= bounds.top ||
          rect.top >= bounds.bottom ||
          rect.right <= bounds.left ||
          rect.left >= bounds.right)
      )
        return false
    }
  }
  return true
}
const steps = [{ id: 'saved-buildings' }, { id: 'account' }]
const TARGET_REPLACEMENT_TIMEOUT_MS = 500
const reachableAccount = (element: HTMLButtonElement) => {
  if (!isOnboardingTargetAvailable(element)) return false
  const rect = element.getBoundingClientRect()
  if (
    rect.bottom <= 0 ||
    rect.right <= 0 ||
    rect.top >= window.innerHeight ||
    rect.left >= window.innerWidth
  )
    return false
  // Full-width mobile sidebars can cover the still-mounted map toolbar. Prefer
  // the actual responsive replacement, rather than anchoring behind that panel.
  // Hit testing also handles the fixed mobile control, which visually escapes
  // the sidebar's scroll container even though it remains a DOM descendant.
  const hit = document.elementFromPoint?.(
    rect.left + rect.width / 2,
    rect.top + rect.height / 2
  )
  return hit === undefined || (hit !== null && element.contains(hit))
}
export const useEnergySavedCardRef = () => useContext(Context)?.setCard ?? null

export const useEnergyHelpOwner = (owner: EnergyHelpOwner) => {
  const localContext = useContext(Context)
  const bridge = useHelpOwnerBridge()
  const context = localContext ?? bridge
  const claimOwner = context?.claim
  const releaseOwner = context?.release
  const registerOwnerCancellation = context?.registerCancellation
  return {
    active: context?.activeOwner === owner,
    claim: useCallback(
      (explicit = false) => claimOwner?.(owner, explicit) ?? false,
      [claimOwner, owner]
    ),
    release: useCallback(() => releaseOwner?.(owner), [owner, releaseOwner]),
    registerCancellation: useCallback(
      (cancellation: (() => void) | null) =>
        registerOwnerCancellation?.(owner, cancellation),
      [owner, registerOwnerCancellation]
    ),
  }
}

// Keyed by verified private session scope. Cleanup and terminal callbacks capture
// the outgoing account; neither can write an incoming principal's marker.
const Journey = ({
  account,
  scopeId,
  card,
  route,
}: {
  account: string
  scopeId: string
  card: HTMLElement | null
  route: string
}) => {
  const accounts = useAccountAnchors()
  const { t } = useTranslate('energiakartta')
  const {
    active: helpActive,
    claim: claimHelp,
    release: releaseHelp,
    registerCancellation,
  } = useEnergyHelpOwner('first-login')
  const [eligible] = useState(() => !readEnergyJourney(account))
  const [ready, setReady] = useState(false)
  const [accountAnchor, setAccountAnchor] = useState<HTMLButtonElement | null>(
    null
  )
  const running = useRef(false)
  const sequence = useOnboardingSequence({
    journeyId: `${ENERGY_JOURNEY_VERSION}:${scopeId}`,
    scopeKey: route,
    steps,
    onEnd: (result) => {
      running.current = false
      writeEnergyJourney(account, result.status)
      releaseHelp()
    },
  })
  useEffect(() => {
    registerCancellation(() => sequence.cancel('eligibility-lost'))
    return () => registerCancellation(null)
  }, [registerCancellation, sequence])
  useEffect(
    () => () => {
      if (running.current) {
        running.current = false
        writeEnergyJourney(account, 'cancelled')
      }
      releaseHelp()
    },
    [account, releaseHelp]
  )
  useEffect(() => {
    const check = () => {
      const target = accounts.find(reachableAccount) ?? null
      setAccountAnchor(target)
      setReady(eligible && visibleTarget(card) && !!target)
    }
    check()
    // Local target/ancestor visibility observation also wakes a collapsed mobile
    // sidebar. No polling or document-wide translated-text discovery.
    const observer = new MutationObserver(check)
    const nodes = [card, ...accounts]
    for (const element of nodes)
      for (
        let node: HTMLElement | null = element;
        node;
        node = node.parentElement
      )
        observer.observe(node, {
          attributes: true,
          childList: true,
          attributeFilter: ['class', 'style', 'hidden', 'inert'],
        })
    const resize =
      typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(check)
    nodes.forEach((node) => {
      if (node) resize?.observe(node)
    })
    const intersection =
      typeof IntersectionObserver === 'undefined'
        ? null
        : new IntersectionObserver(check)
    nodes.forEach((node) => {
      if (node) intersection?.observe(node)
    })
    // Account controls can mount before the returning sign-in popup has yielded
    // focus or before their first painted layout is hit-testable.
    const frame = window.requestAnimationFrame(check)
    const settledLayout = window.setTimeout(check, 250)
    window.addEventListener('focus', check)
    window.addEventListener('resize', check)
    window.addEventListener('scroll', check, true)
    return () => {
      observer.disconnect()
      resize?.disconnect()
      intersection?.disconnect()
      window.cancelAnimationFrame(frame)
      window.clearTimeout(settledLayout)
      window.removeEventListener('focus', check)
      window.removeEventListener('resize', check)
      window.removeEventListener('scroll', check, true)
    }
  }, [accounts, card, eligible])
  useEffect(() => {
    if (!eligible || sequence.status !== 'idle' || !ready || !card) return
    // Readiness can predate this commit's account-control replacement. Never
    // consume an incoming account's run using a detached or hidden old target.
    const target = accounts.find(reachableAccount)
    if (!visibleTarget(card) || !target) return
    if (!claimHelp()) return
    setAccountAnchor(target)
    writeEnergyJourney(account, 'started')
    running.current = true
    sequence.start(true)
  }, [eligible, ready, card, accounts, account, claimHelp, sequence])
  useEffect(() => {
    if (sequence.status !== 'active' || (ready && card)) return
    const timeout = window.setTimeout(
      () => sequence.cancel('target-lost'),
      TARGET_REPLACEMENT_TIMEOUT_MS
    )
    return () => window.clearTimeout(timeout)
  }, [ready, card, sequence])
  const active = sequence.activeId
  const anchor = active === 'saved-buildings' ? card : accountAnchor
  // Readiness gates the initial offer. Once it has started, keep the current
  // tip mounted while the other responsive target is covered or replaced.
  return eligible && card && active && anchor && helpActive ? (
    <OnboardingPanel
      key={active}
      open
      anchor={anchor}
      label={t(`saved_buildings.tip.${active}.label`)}
      side={active === 'account' ? 'left' : 'right'}
      icon={
        active === 'saved-buildings' ? (
          <Tip sx={{ width: '23.846px', height: 23 }} />
        ) : undefined
      }
      sx={{ width: active === 'account' ? '17rem' : '18.6875rem' }}
      onDismiss={sequence.dismiss}
      onTargetLost={() => sequence.cancel('target-lost')}
      tipNavigation={{
        tipIndex: sequence.tipIndex,
        tipCount: sequence.tipCount,
        onSelectTip: sequence.selectTip,
      }}
    >
      <TText
        ns="energiakartta"
        keyName={`onboarding.first_login.${
          active === 'saved-buildings' ? 'saved_buildings' : 'account'
        }`}
      />
    </OnboardingPanel>
  ) : null
}

export const EnergyJourneyProvider = ({
  children,
}: {
  children: ReactNode
}) => {
  const { scope, status } = useSavedBuildings()
  const auth = useAuthSession()
  const route = useRouterState({ select: (state) => state.location.pathname })
  const [card, setCard] = useState<HTMLAnchorElement | null>(null)
  const [activeOwner, setActiveOwner] = useState<EnergyHelpOwner | null>(null)
  const activeOwnerRef = useRef<EnergyHelpOwner | null>(null)
  const activeOwnerExplicitRef = useRef(false)
  const cancellations = useRef(new Map<EnergyHelpOwner, (() => void) | null>())
  const claim = useCallback<EnergyJourneyContextValue['claim']>(
    (owner, explicit) => {
      const current = activeOwnerRef.current
      if (current === owner) {
        if (explicit) activeOwnerExplicitRef.current = true
        return true
      }
      const firstLoginReplacesAutomaticMap =
        owner === 'first-login' &&
        current === 'map' &&
        !activeOwnerExplicitRef.current
      if (current && !explicit && !firstLoginReplacesAutomaticMap) return false
      if (current) cancellations.current.get(current)?.()
      activeOwnerRef.current = owner
      activeOwnerExplicitRef.current = explicit
      setActiveOwner(owner)
      return true
    },
    []
  )
  const release = useCallback<EnergyJourneyContextValue['release']>((owner) => {
    if (activeOwnerRef.current !== owner) return
    activeOwnerRef.current = null
    activeOwnerExplicitRef.current = false
    setActiveOwner(null)
  }, [])
  const registerCancellation = useCallback<
    EnergyJourneyContextValue['registerCancellation']
  >((owner, cancellation) => {
    if (cancellation) cancellations.current.set(owner, cancellation)
    else cancellations.current.delete(owner)
  }, [])
  const context = useMemo(
    () => ({ setCard, activeOwner, claim, release, registerCancellation }),
    [activeOwner, claim, registerCancellation, release]
  )
  const bridgeClaim = useCallback<HelpOwnerController['claim']>(
    (owner, explicit) => claim(owner as EnergyHelpOwner, explicit),
    [claim]
  )
  const bridgeRelease = useCallback<HelpOwnerController['release']>(
    (owner) => release(owner as EnergyHelpOwner),
    [release]
  )
  const bridgeRegisterCancellation = useCallback<
    HelpOwnerController['registerCancellation']
  >(
    (owner, cancellation) =>
      registerCancellation(owner as EnergyHelpOwner, cancellation),
    [registerCancellation]
  )
  const bridgeController = useMemo<HelpOwnerController>(
    () => ({
      activeOwner,
      claim: bridgeClaim,
      release: bridgeRelease,
      registerCancellation: bridgeRegisterCancellation,
    }),
    [activeOwner, bridgeClaim, bridgeRegisterCancellation, bridgeRelease]
  )
  useHelpOwnerBridgeRegistration(bridgeController)
  const account =
    status === 'authenticated' && scope ? energyJourneyAccount(auth.data) : null
  return (
    <Context.Provider value={context}>
      {children}
      {account && scope && (
        <Journey
          key={scope.identity}
          account={account}
          scopeId={scope.identity}
          card={card}
          route={route}
        />
      )}
    </Context.Provider>
  )
}
