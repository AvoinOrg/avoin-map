import React from 'react'
import { useTranslate } from '@tolgee/react'

import { MAP_HELP_CONTROL_SLOT } from '#/common/constants/map'
import { useIsMobile } from '#/common/hooks/ui/useIsMobile'
import { useUIStore } from '#/common/store'
import { Box } from '#/common/style/theme'
import { MOBILE_SIDEBAR_PADDING_REM } from '#/common/style/theme/constants'
import { IconButton } from '#/components/common/Button'
import {
  OnboardingPanel,
  isOnboardingTargetAvailable,
} from '#/components/common/Onboarding/OnboardingPanel'
import { useOnboardingSequence } from '#/components/common/Onboarding/useOnboardingSequence'
import TText from '#/components/common/TText'
import { InfoCircle, LayersDark, MapPinGlobe, Tip } from '#/components/icons'
import { IntoSlot } from '#/components/context/slotsContext'
import {
  useMapControlAnchors,
  useMapControlHelpRegistration,
} from '#/components/Map/MapControlAnchorContext'
import { useVisibleLayerGroupIds } from '#/common/hooks/map/useVisibleLayerGroupIds'
import { useSavedBuildings } from 'applets/energy/common/savedBuildings/SavedBuildingsProvider'
import {
  useEnergyHelpOwner,
  type EnergyHelpOwner,
} from 'applets/energy/common/savedBuildings/journey/EnergyJourneyProvider'
import energymapBuildingPolygonsLayerConf from 'applets/energy/layers/buildingPolygonsLayerConf'

const PUBLIC_HELP_MARKER = 'avoin-map:energiakartta-map-help:v1'
const TARGET_REVEAL_TIMEOUT_MS = 500
const STEPS = [{ id: 'introduction' }, { id: 'layers' }, { id: 'footer' }]
const sidebarToggleHelpRight = '1.15625rem'
const sidebarToggleHelpSize = 40
export const ENERGY_MOBILE_MAP_HELP_CLEARANCE =
  `calc(${sidebarToggleHelpRight} + ${sidebarToggleHelpSize}px + 0.75rem)`

type ContextValue = {
  setHeaderTrigger: (node: HTMLButtonElement | null) => void
  setFooterAnchor: (node: HTMLElement | null) => void
  footerAnchor: HTMLElement | null
  start: () => void
}

const Context = React.createContext<ContextValue | null>(null)
const DARK_PANEL_SX = {
  '--onboarding-background': '#111111',
  color: '#ffffff',
  '& [data-onboarding-close] img': { filter: 'invert(1)' },
}

export const useEnergyStandaloneHelp = (owner: EnergyHelpOwner) => {
  const { active, claim, release, registerCancellation } =
    useEnergyHelpOwner(owner)
  React.useEffect(() => {
    registerCancellation(release)
    return () => {
      registerCancellation(null)
      release()
    }
  }, [registerCancellation, release])
  return {
    open: active,
    start: React.useCallback(() => claim(true), [claim]),
    dismiss: release,
  }
}

const HelpButton = React.forwardRef<
  HTMLButtonElement,
  { onClick: () => void; mobileOnly?: boolean }
>(({ onClick, mobileOnly = false }, ref) => {
  const { t } = useTranslate('energiakartta')
  return (
    <IconButton
      ref={ref}
      type="button"
      aria-label={t('onboarding.map.replay_label')}
      onClick={onClick}
      size="small"
      sx={{
        display: mobileOnly
          ? { mobile: 'inline-flex', desktop: 'none' }
          : 'inline-flex',
        width: 40,
        minWidth: 40,
        height: 40,
        color: '#111111',
        backgroundColor: '#ffffff',
        boxShadow: '0 2px 8px rgba(17, 17, 17, 0.18)',
        '&:hover': { backgroundColor: '#f4f4f4' },
      }}
    >
      <InfoCircle sx={{ width: 22, height: 22 }} />
    </IconButton>
  )
})
HelpButton.displayName = 'HelpButton'

export const EnergyMapHelpHeaderTrigger = () => {
  const context = React.useContext(Context)
  return context ? (
    <Box
      data-slot="energy-map-help-action-row"
      sx={{
        display: { mobile: 'flex', desktop: 'none' },
        alignItems: 'center',
        minHeight: 40,
        px: `${MOBILE_SIDEBAR_PADDING_REM}rem`,
        pb: '0.375rem',
        flexShrink: 0,
        gap: 1,
      }}
    >
      <HelpButton
        ref={context.setHeaderTrigger}
        onClick={context.start}
        mobileOnly
      />
      <EnergySidebarToggleHelp variant="open-map" />
    </Box>
  ) : null
}

export const EnergyMapHelpPanelTrigger = () => {
  const context = React.useContext(Context)
  return context ? (
    <HelpButton onClick={context.start} mobileOnly />
  ) : null
}

const EnergySidebarToggleHelp = ({
  variant,
}: {
  variant: 'open-map' | 'return-buildings'
}) => {
  const { t } = useTranslate('energiakartta')
  const mobile = useIsMobile('desktop')
  const sidebarOpen = useUIStore((state) => state.isSidebarOpen)
  const mapControls = useMapControlAnchors()
  const [trigger, setTrigger] = React.useState<HTMLButtonElement | null>(null)
  const { open, start, dismiss } = useEnergyStandaloneHelp(
    `sidebar-${variant}`
  )
  const eligible =
    mobile &&
    (variant === 'open-map' ? sidebarOpen : !sidebarOpen)

  React.useEffect(() => {
    if (!eligible) dismiss()
  }, [dismiss, eligible])

  if (!eligible) return null

  return (
    <>
      <IconButton
        ref={setTrigger}
        type="button"
        size="small"
        aria-label={t(`onboarding.sidebar_toggle.${variant}.replay_label`)}
        onClick={start}
        sx={{
          position: 'fixed',
          right: sidebarToggleHelpRight,
          bottom: '4.4375rem',
          zIndex: (theme) => (theme.zIndex.drawer ?? 1200) + 13,
          width: sidebarToggleHelpSize,
          minWidth: sidebarToggleHelpSize,
          height: sidebarToggleHelpSize,
          color: '#111111',
          backgroundColor: '#ffffff',
          boxShadow: '0 2px 8px rgba(17, 17, 17, 0.18)',
          '&:hover': { backgroundColor: '#f4f4f4' },
        }}
      >
        <InfoCircle sx={{ width: 22, height: 22 }} />
      </IconButton>
      <OnboardingPanel
        open={open}
        anchor={mapControls['sidebar-toggle'] ?? null}
        returnFocus={trigger}
        label={t(`onboarding.sidebar_toggle.${variant}.label`)}
        icon={<MapPinGlobe sx={{ width: 31, height: 31 }} />}
        sx={
          variant === 'open-map'
            ? {
                ...DARK_PANEL_SX,
              }
            : undefined
        }
        onDismiss={dismiss}
        onTargetLost={dismiss}
      >
        <TText
          ns="energiakartta"
          keyName={`onboarding.sidebar_toggle.${variant}.body`}
        />
      </OnboardingPanel>
    </>
  )
}

export const useEnergyFooterHelpAnchor = () =>
  React.useContext(Context)?.setFooterAnchor

export const EnergyFooterHelpButton = () => {
  const context = React.useContext(Context)
  const { t } = useTranslate('energiakartta')
  const mobile = useIsMobile('desktop')
  const [trigger, setTrigger] = React.useState<HTMLButtonElement | null>(null)
  const help = useEnergyStandaloneHelp('footer')

  if (!context) return null
  return (
    <>
      <IconButton
        ref={setTrigger}
        type="button"
        size="small"
        aria-label={t('onboarding.footer.replay_label')}
        onClick={help.start}
        sx={{ width: 32, minWidth: 32, height: 32, color: '#111111' }}
      >
        <InfoCircle sx={{ width: 19, height: 19 }} />
      </IconButton>
      <OnboardingPanel
        open={help.open}
        anchor={context.footerAnchor}
        returnFocus={trigger}
        label={t('onboarding.footer.label')}
        icon={<Tip sx={{ width: 24, height: 23 }} />}
        sx={
          mobile
            ? {
                ...DARK_PANEL_SX,
              }
            : undefined
        }
        onDismiss={help.dismiss}
        onTargetLost={help.dismiss}
      >
        <TText
          ns="energiakartta"
          keyName={
            mobile ? 'onboarding.footer.mobile' : 'onboarding.footer.desktop'
          }
        />
      </OnboardingPanel>
    </>
  )
}

export const EnergyHomeHelpProvider = ({
  children,
  prepareFooterTarget,
}: {
  children: React.ReactNode
  prepareFooterTarget?: () => void
}) => {
  useMapControlHelpRegistration()
  const { t } = useTranslate('energiakartta')
  const { status } = useSavedBuildings()
  const mapControls = useMapControlAnchors()
  const visibleLayerGroupIds = useVisibleLayerGroupIds()
  const buildingsLayerVisible = visibleLayerGroupIds.includes(
    energymapBuildingPolygonsLayerConf.id
  )
  const mobile = useIsMobile('desktop')
  const sidebarOpen = useUIStore((state) => state.isSidebarOpen)
  const setSidebarOpen = useUIStore((state) => state.setIsSidebarOpen)
  const [mapTrigger, setMapTrigger] = React.useState<HTMLButtonElement | null>(
    null
  )
  const [headerTrigger, setHeaderTrigger] =
    React.useState<HTMLButtonElement | null>(null)
  const [footerAnchor, setFooterAnchor] = React.useState<HTMLElement | null>(
    null
  )
  const [run, setRun] = React.useState(0)
  const [pendingTip, setPendingTip] = React.useState<number | null>(null)
  const request = React.useRef<{ explicit: boolean } | null>(null)
  const autoRequested = React.useRef(false)
  const {
    active: ownsHelp,
    claim,
    release,
    registerCancellation,
  } = useEnergyHelpOwner('map')
  const sequence = useOnboardingSequence({
    journeyId: `energy-map-help:${run}`,
    steps: STEPS,
    onEnd: release,
  })
  const infoAnchor = mobile && sidebarOpen ? headerTrigger : mapTrigger
  const anchor =
    sequence.activeId === 'introduction'
      ? (mapControls.map ?? null)
      : sequence.activeId === 'layers'
        ? (mapControls['overlay-layers'] ?? null)
        : sequence.activeId === 'footer'
          ? footerAnchor
          : null

  const requestStart = React.useCallback((explicit: boolean) => {
    setPendingTip(null)
    request.current = { explicit }
    setRun((current) => current + 1)
  }, [])

  const cancel = React.useCallback(
    (reason: 'eligibility-lost' | 'target-lost') => {
      request.current = null
      setPendingTip(null)
      sequence.cancel(reason)
    },
    [sequence]
  )

  const dismiss = React.useCallback(() => {
    setPendingTip(null)
    sequence.dismiss()
  }, [sequence])

  React.useEffect(() => {
    registerCancellation(() => cancel('eligibility-lost'))
    return () => registerCancellation(null)
  }, [cancel, registerCancellation])
  React.useEffect(() => () => release(), [release])

  React.useEffect(() => {
    const pending = request.current
    if (
      !pending ||
      sequence.status !== 'idle' ||
      !isOnboardingTargetAvailable(infoAnchor) ||
      !isOnboardingTargetAvailable(mapControls.map ?? null)
    )
      return
    if (!claim(pending.explicit)) {
      request.current = null
      return
    }
    request.current = null
    if (!pending.explicit) localStorage.setItem(PUBLIC_HELP_MARKER, 'shown')
    sequence.start(true)
  }, [claim, infoAnchor, mapControls.map, run, sequence])

  React.useEffect(() => {
    if (
      autoRequested.current ||
      status !== 'unauthenticated' ||
      !isOnboardingTargetAvailable(infoAnchor) ||
      !isOnboardingTargetAvailable(mapControls.map ?? null) ||
      (mobile && sidebarOpen) ||
      localStorage.getItem(PUBLIC_HELP_MARKER)
    )
      return
    autoRequested.current = true
    requestStart(false)
  }, [infoAnchor, mapControls.map, mobile, requestStart, sidebarOpen, status])

  React.useEffect(() => {
    if (pendingTip == null) return
    const nextAnchor =
      pendingTip === 0
        ? (mapControls.map ?? null)
        : pendingTip === 1
          ? (mapControls['overlay-layers'] ?? null)
          : footerAnchor
    if (!nextAnchor) {
      const timeout = window.setTimeout(
        () => cancel('target-lost'),
        TARGET_REVEAL_TIMEOUT_MS
      )
      return () => window.clearTimeout(timeout)
    }
    const isReady = (anchor: HTMLElement): boolean => {
      if (!isOnboardingTargetAvailable(anchor)) return false
      const bounds = anchor.getBoundingClientRect()
      // The sidebar target can be mounted and styled as visible while it is
      // still translating in. Let its transition finish before Base UI checks
      // clipping, or the new panel immediately reports a lost anchor.
      if (!bounds.width || !bounds.height) return true
      return (
        bounds.top >= 0 &&
        bounds.left >= 0 &&
        bounds.bottom <= window.innerHeight &&
        bounds.right <= window.innerWidth
      )
    }
    const selectWhenReady = () => {
      if (!nextAnchor.isConnected) {
        cancel('target-lost')
        return
      }
      if (!isReady(nextAnchor)) return
      sequence.selectTip(pendingTip)
      setPendingTip(null)
    }
    selectWhenReady()
    if (isReady(nextAnchor)) return
    const observer = new MutationObserver(selectWhenReady)
    const nodes: HTMLElement[] = []
    for (
      let node: HTMLElement | null = nextAnchor;
      node;
      node = node.parentElement
    ) {
      nodes.push(node)
      observer.observe(node, {
        attributes: true,
        childList: true,
        attributeFilter: ['class', 'style', 'hidden', 'inert'],
      })
      node.addEventListener('transitionend', selectWhenReady)
    }
    const frame = window.requestAnimationFrame(selectWhenReady)
    const timeout = window.setTimeout(() => {
      if (isReady(nextAnchor)) selectWhenReady()
      else cancel('target-lost')
    }, TARGET_REVEAL_TIMEOUT_MS)
    return () => {
      observer.disconnect()
      nodes.forEach((node) =>
        node.removeEventListener('transitionend', selectWhenReady)
      )
      window.cancelAnimationFrame(frame)
      window.clearTimeout(timeout)
    }
  }, [cancel, footerAnchor, mapControls, pendingTip, sequence])

  const selectTip = (tipIndex: number) => {
    if (tipIndex === sequence.tipIndex) return
    if (mobile || tipIndex === 2) {
      setSidebarOpen(tipIndex === 2)
    }
    if (tipIndex === 2) prepareFooterTarget?.()
    setPendingTip(tipIndex)
  }

  const context = React.useMemo(
    () => ({
      setHeaderTrigger,
      setFooterAnchor,
      footerAnchor,
      start: () => {
        setSidebarOpen(false)
        requestStart(true)
      },
    }),
    [footerAnchor, requestStart, setSidebarOpen]
  )

  return (
    <Context.Provider value={context}>
      {children}
      <IntoSlot name={MAP_HELP_CONTROL_SLOT}>
        <Box
          sx={{
            display: mobile && sidebarOpen ? 'none' : 'flex',
            gap: 1,
          }}
        >
          <EnergySidebarToggleHelp variant="return-buildings" />
          <HelpButton ref={setMapTrigger} onClick={() => requestStart(true)} />
        </Box>
      </IntoSlot>
      {ownsHelp && sequence.activeId && pendingTip == null && anchor && (
        <OnboardingPanel
          key={sequence.activeId}
          open
          anchor={anchor}
          label={t(`onboarding.map.${sequence.activeId}.label`)}
          icon={
            sequence.activeId === 'layers' ? (
              <LayersDark sx={{ width: 25, height: 25 }} />
            ) : (
              <Tip sx={{ width: 24, height: 23 }} />
            )
          }
          side={sequence.activeId === 'footer' ? 'top' : 'left'}
          returnFocus={infoAnchor}
          onDismiss={dismiss}
          onTargetLost={() => cancel('target-lost')}
          tipNavigation={{
            tipIndex: sequence.tipIndex,
            tipCount: sequence.tipCount,
            onSelectTip: selectTip,
          }}
        >
          {sequence.activeId === 'introduction' && mobile && (
            <Box component="strong" sx={{ display: 'block', mb: 2 }}>
              <TText
                ns="energiakartta"
                keyName="onboarding.map.mobile_heading"
              />
            </Box>
          )}
          <TText
            ns="energiakartta"
            keyName={`onboarding.map.${sequence.activeId}.body`}
            params={
              sequence.activeId === 'introduction'
                ? { enabled: buildingsLayerVisible ? 'true' : 'false' }
                : undefined
            }
          />
        </OnboardingPanel>
      )}
    </Context.Provider>
  )
}
