import { createPortal } from 'react-dom'
import { CreationRecovery } from 'applets/energy/components/buildingCreation/CreationRecovery'
import { CreationTip } from 'applets/energy/components/buildingCreation/CreationTip'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { MapGeoJSONFeature } from 'maplibre-gl'
import { useTranslate } from '@tolgee/react'
import { Box, useMediaQuery } from '#/common/style/theme'
import { useMapStore } from '#/common/store/mapStore'
import { useUIStore } from '#/common/store/uiStore'
import { useIsMobile } from '#/common/hooks/ui/useIsMobile'
import {
  AppRouteLink,
  useAppRouteHrefBuilder,
} from '#/common/navigation/appRouteLinks'
import { APP_ROUTE_KEYS } from '#/common/routing/routeMetadata'
import { useNavigate } from '@tanstack/react-router'
import { Button } from '#/components/common/Button'
import { ArrowLeft } from '#/components/icons'
import {
  NodeFlowContainer,
  NodeFlowAccordion,
  NodeFlowButton,
} from '#/components/common/NodeFlow'
import {
  SidebarBoundary,
  SidebarContentBox,
  IntoSidebarHeaderSlot,
  SidebarHeader,
  SidebarPanelExtensionProvider,
  IntoSidebarPanelExtensionPanelSlot,
} from '#/components/Sidebar'
import { useSavedBuildings } from 'applets/energy/common/savedBuildings/SavedBuildingsProvider'
import { EnergyLoginControls } from 'applets/energy/components/savedBuildings/EnergyLoginControls'
import { useCreationDraft } from 'applets/energy/common/buildingCreation/CreationProvider'
import { isCreationReportReady } from 'applets/energy/common/buildingCreation/reportReady'
import { savedBuildingRouteOptions } from 'applets/energy/common/savedBuildings/navigation'
import { CreationSectionPanel } from 'applets/energy/components/buildingCreation/CreationSectionPanel'
import {
  creationCandidate,
  CanonicalSelectionLane,
} from 'applets/energy/common/buildingCreation/selection'
import { useCreationNavigation } from 'applets/energy/common/buildingCreation/useCreationNavigation'
import {
  CreationSections,
  CreationCopy as Copy,
  creationSectionStatuses,
} from 'applets/energy/components/buildingCreation/CreationSections'
import { CanonicalBuildingDetail } from 'applets/energy/components/buildingCreation/CanonicalBuildingDetail'
import type { CanonicalBuildingV1 } from 'applets/energy/common/savedBuildings/schema'
import type { SectionId } from 'applets/energy/common/buildingCreation/fields'
import {
  ENERGYMAP_BUILDING_POLYGONS_LAYER_IDS,
  ENERGYMAP_BUILDING_POLYGONS_LAYER_GROUP_ID,
} from 'applets/energy/layers/buildingPolygonsLayerConf'
import { useAppletStore } from 'applets/energy/state/appletStore'
import { BuildingLookup } from 'applets/energy/components/buildingCreation/BuildingLookup'
import { getCreationCanonicalOrigin } from 'applets/energy/common/buildingCreation/config'
import {
  selectionLocation,
  useSelectionMap,
} from 'applets/energy/common/buildingCreation/useSelectionMap'
import { isEnergymapBuildingFeature } from 'applets/energy/common/utils'
import type { BuildingResult } from '#/common/search/unifiedSearch/types'

const EnergyBuildingCreationPage = () => {
  const { t } = useTranslate('energiakartta')
  const { status, retryOwnerSession } = useSavedBuildings()
  const origin = getCreationCanonicalOrigin()
  const features = useMapStore((state) => state.selectedFeatures)
  const setFeatures = useMapStore((state) => state.setSelectedFeatures)
  const setLayout = useMapStore((state) => state.setLayoutProperty)
  const registered = useMapStore(
    (state) => !!state._layerGroups[ENERGYMAP_BUILDING_POLYGONS_LAYER_GROUP_ID]
  )
  const buildingApplicable = useAppletStore(
    (state) => state.effectiveGeography === 'buildings'
  )
  const setSidebar = useUIStore((state) => state.setIsSidebarOpen)
  const sidebarOpen = useUIStore((state) => state.isSidebarOpen)
  const mobile = useIsMobile()
  const detailFitsBesideSidebar = useMediaQuery('(min-width: 940px)')
  const [confirmed, setConfirmed] = useState<{
    origin: string | null
    document: CanonicalBuildingV1
    candidate?: BuildingResult
  } | null>(null)
  const canonical = confirmed?.origin === origin ? confirmed.document : null
  const [read, setRead] = useState<
    | 'idle'
    | 'loading'
    | 'confirmed'
    | 'invalid'
    | 'ambiguous'
    | 'missing'
    | 'unavailable'
    | 'network'
    | 'contract'
  >('idle')
  const [overview, setOverview] = useState(false)
  const [selectionExpanded, setSelectionExpanded] = useState(true)
  const [details, setDetails] = useState(false)
  const [mapAnchor, setMapAnchor] = useState<HTMLButtonElement | null>(null)
  const [active, setActive] = useState<SectionId | null>(null)
  const { controller, draft } = useCreationDraft(
    canonical?.building_key ?? null
  )
  const sectionsComplete = creationSectionStatuses(draft, controller).every(
    (section) => section?.complete
  )
  const reportReady = isCreationReportReady(draft, controller)
  const lookupScope = useMemo(
    () => ({ origin, controller, status }),
    [origin, controller, status]
  )
  const mapFeatures = useRef(features)
  mapFeatures.current = features
  const live = useRef({ origin, controller, status, canonical })
  live.current = { origin, controller, status, canonical }
  const publicSelection = useRef(new CanonicalSelectionLane())
  const selectionIntent = useRef(0)
  const previousSelection = useRef<MapGeoJSONFeature[]>([])
  const observed = useRef<string | null>(null)
  const lookupControl = useRef<{ retire: () => void }>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const href = useAppRouteHrefBuilder()
  const navigate = useNavigate()
  const cancel = () => {
    void navigate({
      to: href({ routeKey: APP_ROUTE_KEYS.ENERGY_SAVED_BUILDINGS }),
    })
  }
  // Same delivered visibility policy as Energy home; direct entry needs no Home mount.
  useEffect(() => {
    if (registered)
      for (const id of ENERGYMAP_BUILDING_POLYGONS_LAYER_IDS)
        void setLayout(
          id,
          'visibility',
          buildingApplicable ? 'visible' : 'none'
        )
  }, [registered, buildingApplicable, setLayout])
  const candidate = creationCandidate(features)
  const mapSignature = (selected: MapGeoJSONFeature[]) => {
    const value = creationCandidate(selected)
    return JSON.stringify([
      value.kind,
      value.kind === 'candidate' ? value.key : null,
    ])
  }
  const restoreSelection = useCallback(() => {
    const accepted = [
      ...mapFeatures.current.filter(
        (feature) => !isEnergymapBuildingFeature(feature)
      ),
      ...previousSelection.current.filter(isEnergymapBuildingFeature),
    ]
    observed.current = mapSignature(accepted)
    setFeatures(accepted)
  }, [setFeatures])
  const invalidateSelection = useCallback(() => {
    selectionIntent.current++
    publicSelection.current.clear()
  }, [])
  const navigation = useCreationNavigation(
    canonical?.building_key ?? null,
    () => {
      invalidateSelection()
      setRead(live.current.canonical ? 'confirmed' : 'idle')
    }
  )
  const requestSelection = async ({
    key,
    selected,
    lookup,
    current = () => true,
  }: {
    key: string
    selected?: MapGeoJSONFeature[]
    lookup?: BuildingResult
    current?: () => boolean
  }) => {
    invalidateSelection()
    navigation.cancel()
    const intent = selectionIntent.current
    const scope = live.current
    const applicable = () =>
      current() &&
      intent === selectionIntent.current &&
      live.current.origin === scope.origin &&
      live.current.controller === scope.controller &&
      live.current.status === scope.status
    setRead('loading')
    if (!origin || status === 'loading') {
      setRead('unavailable')
      restoreSelection()
      return
    }
    const result = await publicSelection.current.select({
      origin,
      buildingKey: key,
    })
    if (!applicable() || result.status === 'stale') return
    if (result.status === 'error') {
      switch (result.error.kind) {
        case 'invalid':
        case 'ambiguous':
        case 'missing':
        case 'network':
        case 'contract':
          setRead(result.error.kind)
          break
        default:
          setRead('unavailable')
      }
      restoreSelection()
      setSidebar(true)
      return
    }
    const accept = () => {
      if (!applicable()) return
      const same = live.current.canonical?.building_key === key
      const snapshot = [
        ...mapFeatures.current.filter(
          (feature) => !isEnergymapBuildingFeature(feature)
        ),
        ...(selected?.filter(isEnergymapBuildingFeature) ?? []),
      ]
      previousSelection.current = snapshot
      observed.current = mapSignature(snapshot)
      setFeatures(snapshot)
      setConfirmed({ origin, document: result.canonical, candidate: lookup })
      setRead('confirmed')
      if (!same) {
        setSelectionExpanded(true)
        setOverview(false)
        setActive(null)
        setDetails(false)
      }
      setSidebar(true)
    }
    if (scope.canonical?.building_key === key) accept()
    else if (!(await navigation.run(accept, applicable)) && applicable()) {
      setRead(scope.canonical ? 'confirmed' : 'idle')
      restoreSelection()
    }
  }
  useEffect(() => {
    if (canonical && controller) controller.confirm(canonical)
  }, [canonical, controller])
  useEffect(() => {
    invalidateSelection()
    navigation.cancel()
    setRead(canonical ? 'confirmed' : 'idle')
    // An initial public map intent survives session loading. Its old read is
    // retired above and must be reconsidered once the current scope is ready.
    if (!canonical) observed.current = null
    return invalidateSelection
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [origin, controller, status])
  const signature = mapSignature(features)
  useEffect(() => {
    if (status === 'loading') return
    if (observed.current === signature) return
    observed.current = signature
    invalidateSelection()
    navigation.cancel()
    setRead(canonical ? 'confirmed' : 'idle')
    lookupControl.current?.retire()
    if (candidate.kind === 'candidate') {
      if (canonical) restoreSelection()
      void requestSelection({ key: candidate.key, selected: features })
    } else if (candidate.kind !== 'empty') {
      setRead(candidate.kind)
      restoreSelection()
    } else if (canonical) {
      const intent = selectionIntent.current
      const scope = live.current
      const applicable = () =>
        intent === selectionIntent.current &&
        live.current.controller === scope.controller &&
        live.current.origin === scope.origin &&
        live.current.status === scope.status
      void navigation
        .run(() => {
          previousSelection.current = features
          setConfirmed(null)
          setRead('idle')
          setOverview(false)
          setActive(null)
          setDetails(false)
        }, applicable)
        .then((accepted) => {
          if (!accepted && applicable()) restoreSelection()
        })
    }
    // Readiness can retire an initial read without changing the public polygon.
    // Programmatic restoration is observed above and is not another intent.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature, origin, controller, status])
  useSelectionMap({
    canonical,
    candidate: confirmed?.candidate,
    revision: features,
  })
  useEffect(() => {
    if (status !== 'authenticated') {
      setOverview(false)
      setActive(null)
    }
  }, [status])
  useEffect(() => {
    heading.current?.focus()
    return invalidateSelection
  }, [invalidateSelection])
  const showMap = () => setSidebar(false)
  const selectionBody = (
    <>
      <Box component="p" sx={{ my: '1.5rem' }}>
        <Copy name="map_instruction" />
      </Box>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
        <Button ref={setMapAnchor} onClick={showMap}>
          <Copy name="select_map" />
        </Button>
        <CreationTip anchor={mapAnchor} />
      </Box>
      <BuildingLookup
        ref={lookupControl}
        scope={lookupScope}
        onInvalidate={() => {
          invalidateSelection()
          navigation.cancel()
          setRead(canonical ? 'confirmed' : 'idle')
        }}
        onChoose={(lookup, current) =>
          requestSelection({ key: lookup.building_key, lookup, current })
        }
      />
      {read === 'loading' && (
        <Box role="status">
          <Copy name="loading" />
        </Box>
      )}
      {!['idle', 'loading', 'confirmed'].includes(read) && (
        <Box role="alert">
          <Copy name={`error.${read}`} />
        </Box>
      )}
      {canonical && (
        <>
          {!selectionLocation(canonical, confirmed?.candidate) && (
            <Box role="status">
              <Copy name="lookup.no_focus" />
            </Box>
          )}
          <Box
            sx={{
              border: '0.5px solid #0e6145',
              borderRadius: '12px',
              p: '0.75rem',
              overflowWrap: 'anywhere',
            }}
          >
            <Box component="strong">
              {canonical.details.address_fin ??
                t('saved_building.availability.missing')}
            </Box>
            <Box>
              <Copy name="canonical_key" />: {canonical.building_key}
            </Box>
          </Box>
          <Button
            onClick={() => {
              setDetails(true)
              setSidebar(true)
            }}
          >
            <Copy name="detail" />
          </Button>
          <Button
            disabled={status !== 'authenticated' || !draft}
            onClick={() => {
              setOverview(true)
              setDetails(false)
            }}
          >
            <Copy name="use_building" />
          </Button>
        </>
      )}
    </>
  )
  const activeRegistration = active ? controller?.registration(active) : null
  const ActiveForm = activeRegistration?.available
    ? activeRegistration.render
    : null
  const propertyPanel =
    canonical && overview && ActiveForm && status === 'authenticated'
  const panel =
    canonical && (propertyPanel || details) && (!mobile || sidebarOpen)
  const flowSx = {
    '& > div': { bgcolor: 'transparent', border: 0, boxShadow: 'none', py: 0 },
  }
  return (
    <SidebarBoundary
      id="energy-creation"
      mode="floating"
      config={{ width: 'compact' }}
    >
      <SidebarPanelExtensionProvider
        id="energy-creation-detail"
        enabled={!!panel}
        runtimeOptions={{
          visiblePanels: panel ? ['main'] : [],
          panelLayout: 'single',
          desktopMainPanelWidth: propertyPanel ? '380px' : '400px',
          replaceBaseSidebar: mobile || !detailFitsBesideSidebar,
          layoutMode:
            !mobile && !detailFitsBesideSidebar ? 'fullscreen' : 'default',
          mobileMode: propertyPanel ? 'buttons' : 'stacked',
          mobileStackPlacement: 'after',
          activePanel: 'main',
        }}
      >
        <IntoSidebarHeaderSlot>
          <SidebarHeader
            sx={{
              '& > div': { minHeight: { mobile: '5.125rem', desktop: '4rem' } },
            }}
            title={
              <AppRouteLink
                routeKey={APP_ROUTE_KEYS.ENERGY_SAVED_BUILDINGS}
                sx={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 2,
                  fontSize: '0.625rem',
                  fontWeight: 400,
                }}
              >
                <ArrowLeft aria-hidden sx={{ width: 8, height: 12 }} />
                <Copy name="back_saved" />
              </AppRouteLink>
            }
          />
        </IntoSidebarHeaderSlot>
        <SidebarContentBox
          sxInner={{
            pt: { mobile: '0.75rem', desktop: 0 },
            pb: { mobile: '5rem', desktop: '1.875rem' },
          }}
        >
          <Box
            data-testid="energy-creation-page"
            sx={{
              width: '100%',
              maxWidth: 320,
              mx: 'auto',
              fontSize: '0.625rem',
              lineHeight: '1.125rem',
              letterSpacing: '1px',
            }}
          >
            <Box
              sx={{
                bgcolor: '#e4f6d5',
                borderRadius: '20px',
                overflow: 'hidden',
                minHeight: overview ? 880 : 620,
              }}
            >
              <Box
                role="presentation"
                sx={{
                  backgroundImage:
                    'url(/files/img/energiakartta/sidebar/creation-hero.png)',
                  backgroundSize: '100% 100%',
                  backgroundPosition: 'bottom',
                  width: '100%',
                  height: { mobile: 90, desktop: overview ? 90 : 120 },
                }}
              />
              <Box
                sx={{
                  px: '2.6875rem',
                  pt: overview ? '2.25rem' : '4rem',
                  pb: '3rem',
                }}
              >
                <Box
                  component="h1"
                  ref={heading}
                  tabIndex={-1}
                  sx={{
                    fontSize: 'inherit',
                    lineHeight: 'inherit',
                    textTransform: 'uppercase',
                    m: 0,
                    mb: '2.5rem',
                    '&:focus': { outline: 'none' },
                  }}
                >
                  <Copy name="title" />
                </Box>
                {!overview && (
                  <Box component="p" sx={{ mb: '4rem' }}>
                    <Copy name="intro" />
                  </Box>
                )}
                {status === 'loading' ? (
                  <Box role="status">
                    <Copy name="session_loading" />
                  </Box>
                ) : status === 'unauthenticated' ? (
                  <Box sx={{ mb: 3 }}>
                    <Box component="p">
                      <Copy
                        name={
                          retryOwnerSession
                            ? 'error.unavailable'
                            : 'login_required'
                        }
                      />
                    </Box>
                    <EnergyLoginControls />
                  </Box>
                ) : null}
                <NodeFlowContainer spacing="2rem">
                  <NodeFlowAccordion
                    sx={flowSx}
                    title={
                      overview && canonical ? (
                        <Box sx={{ overflowWrap: 'anywhere', fontWeight: 400 }}>
                          <Box component="strong">
                            {canonical.details.address_fin ??
                              t('saved_building.availability.missing')}
                          </Box>
                          <Box>
                            <Copy name="canonical_key" />:{' '}
                            {canonical.building_key}
                          </Box>
                        </Box>
                      ) : (
                        <Copy name="add" />
                      )
                    }
                    ariaLabel={t('creation.add')}
                    status={overview ? 'complete' : 'incomplete'}
                    open={!overview && selectionExpanded}
                    onOpenChange={(open) => {
                      setSelectionExpanded(open)
                      if (open) {
                        setOverview(false)
                        setActive(null)
                      }
                    }}
                    rowSx={{
                      border: overview ? '0.5px solid #0e6145' : 0,
                      bgcolor: overview ? 'transparent' : '#b9d8b8',
                      fontSize: 'inherit',
                      letterSpacing: 'inherit',
                    }}
                    bodySx={{ pl: '1rem', pr: 0 }}
                  >
                    {selectionBody}
                  </NodeFlowAccordion>
                  {canonical && status === 'authenticated' && draft ? (
                    <NodeFlowAccordion
                      sx={flowSx}
                      title={<Copy name="consumption" />}
                      ariaLabel={t('creation.consumption')}
                      status={sectionsComplete ? 'complete' : 'incomplete'}
                      open={overview}
                      onOpenChange={setOverview}
                      rowSx={{
                        border: 0,
                        fontSize: 'inherit',
                        letterSpacing: 'inherit',
                        bgcolor: overview ? '#b9d8b8' : 'transparent',
                      }}
                      bodySx={{ pl: 0, pr: 0 }}
                    >
                      {overview && (
                        <>
                          <CreationSections
                            buildingKey={canonical.building_key}
                            active={active}
                            onSelect={(id) => {
                              setDetails(false)
                              setActive(id)
                            }}
                          />
                        </>
                      )}
                    </NodeFlowAccordion>
                  ) : (
                    <NodeFlowButton
                      title={<Copy name="consumption" />}
                      helper={<Copy name="select_first" />}
                      disabled
                      rowSx={{ border: 0, bgcolor: 'transparent' }}
                    />
                  )}
                  <NodeFlowButton
                    title={<Copy name="report" />}
                    helper={!reportReady && <Copy name="report_unavailable" />}
                    disabled={!reportReady}
                    onClick={() => {
                      if (!canonical || !reportReady) return
                      void navigate({
                        to: href(
                          savedBuildingRouteOptions({
                            buildingKey: canonical.building_key,
                            view: 'report',
                          })
                        ),
                      })
                    }}
                    rowSx={{
                      border: 0,
                      bgcolor: 'transparent',
                      fontSize: 'inherit',
                      letterSpacing: 'inherit',
                    }}
                  />
                </NodeFlowContainer>
                {canonical && !propertyPanel && (
                  <CreationRecovery buildingKey={canonical.building_key} />
                )}
                {!propertyPanel &&
                  draft?.error &&
                  !['conflict', 'outcome-unknown'].includes(draft.mutation) && (
                    <Box role="alert" sx={{ mt: 2 }}>
                      <Copy name={`error.${draft.error.kind}`} />
                      {draft.baselineStatus === 'unavailable' && (
                        <Button
                          onClick={() =>
                            void controller?.loadBaseline(draft.buildingKey)
                          }
                        >
                          <Copy name="retry" />
                        </Button>
                      )}
                    </Box>
                  )}
                <Button onClick={cancel} sx={{ mt: '2rem' }}>
                  <Copy name="cancel" />
                </Button>
              </Box>
            </Box>
          </Box>
        </SidebarContentBox>
        {panel && canonical && (
          <IntoSidebarPanelExtensionPanelSlot panelId="main">
            <Box
              sx={{
                height: '100%',
                overflow: propertyPanel ? 'visible' : 'auto',
                bgcolor: '#fff',
                p: propertyPanel ? 0 : 3,
                boxSizing: 'border-box',
              }}
            >
              {propertyPanel && ActiveForm && active ? (
                <CreationSectionPanel
                  buildingKey={canonical.building_key}
                  active={active}
                  form={ActiveForm}
                  onBack={() => setActive(null)}
                  onCancel={cancel}
                  onSelect={setActive}
                  fitsBesideSidebar={detailFitsBesideSidebar}
                />
              ) : (
                <>
                  <Button onClick={() => setDetails(false)}>
                    <Copy name="back" />
                  </Button>
                  <CanonicalBuildingDetail canonical={canonical} />
                </>
              )}
            </Box>
          </IntoSidebarPanelExtensionPanelSlot>
        )}
        {mobile &&
          !sidebarOpen &&
          canonical &&
          typeof document !== 'undefined' &&
          createPortal(
            <Box
              sx={{
                position: 'fixed',
                left: '1rem',
                right: '4.5rem',
                bottom: '1rem',
                zIndex: 1301,
                bgcolor: '#e4f6d5',
                borderRadius: '12px',
                p: 1,
              }}
            >
              <Button onClick={() => setSidebar(true)}>
                {canonical.details.address_fin ?? canonical.building_key}
              </Button>
            </Box>,
            document.body
          )}
        {navigation.dialog}
      </SidebarPanelExtensionProvider>
    </SidebarBoundary>
  )
}
export default EnergyBuildingCreationPage
