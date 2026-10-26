import {
  createContext,
  useContext,
  useEffect,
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
import { useSavedBuildings } from 'applets/energy/common/savedBuildings/SavedBuildingsProvider'
import { SavedCopy } from 'applets/energy/components/savedBuildings/SavedBuildingsFeedback'
import {
  ENERGY_JOURNEY_VERSION,
  energyJourneyAccount,
  readEnergyJourney,
  writeEnergyJourney,
} from './lifetime'

const Context = createContext<
  ((node: HTMLAnchorElement | null) => void) | null
>(null)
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
const reachableAccount = (element: HTMLButtonElement) => {
  if (!visibleTarget(element)) return false
  const rect = element.getBoundingClientRect()
  // Full-width mobile sidebars can cover the still-mounted map toolbar. Prefer
  // the actual responsive replacement, rather than anchoring behind that panel.
  const hit = document.elementFromPoint?.(
    rect.left + rect.width / 2,
    rect.top + rect.height / 2
  )
  return hit === undefined || (hit !== null && element.contains(hit))
}
export const useEnergySavedCardRef = () => useContext(Context)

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
    },
  })
  useEffect(
    () => () => {
      if (running.current) writeEnergyJourney(account, 'cancelled')
    },
    [account]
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
    window.addEventListener('resize', check)
    window.addEventListener('scroll', check, true)
    return () => {
      observer.disconnect()
      resize?.disconnect()
      intersection?.disconnect()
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
    setAccountAnchor(target)
    writeEnergyJourney(account, 'started')
    running.current = true
    sequence.start(true)
  }, [eligible, ready, card, accounts, account, sequence])
  useEffect(() => {
    if (sequence.status === 'active' && (!ready || !card))
      sequence.cancel('target-lost')
  }, [ready, card, sequence])
  const active = sequence.activeId
  const anchor = active === 'saved-buildings' ? card : accountAnchor
  // Synchronous target gates prevent an outgoing home/account panel rendering
  // during the commit before cancellation effects run.
  return eligible && ready && card && active ? (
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
      navigation={{
        pageIndex: sequence.pageIndex,
        pageCount: sequence.pageCount,
        isLast: sequence.isLast,
        onNext: sequence.advance,
        onPreviousPage: sequence.previousPage,
      }}
    >
      <SavedCopy name={`tip.${active}.body`} />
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
  const account =
    status === 'authenticated' && scope ? energyJourneyAccount(auth.data) : null
  return (
    <Context.Provider value={setCard}>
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
