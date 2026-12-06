import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { useNavigate } from '@tanstack/react-router'
import { useAppParams } from '#/common/navigation/navigation'
import { useAppRouteHrefBuilder } from '#/common/navigation/appRouteLinks'
import { useIsMobile } from '#/common/hooks/ui/useIsMobile'
import { APP_ROUTE_KEYS } from '#/common/routing/routeMetadata'
import { useUIStore } from '#/common/store/uiStore'
import { Box, useMediaQuery } from '#/common/style/theme'
import { Button } from '#/components/common/Button'
import TText from '#/components/common/TText'
import {
  IntoSidebarPanelExtensionPanelSlot,
  SidebarPanelExtensionProvider,
} from '#/components/Sidebar'
import { CreationSectionPanel } from 'applets/energy/components/buildingCreation/CreationSectionPanel'
import { CreationRecovery } from 'applets/energy/components/buildingCreation/CreationRecovery'
import {
  CreationCopy,
  CreationSections,
} from 'applets/energy/components/buildingCreation/CreationSections'
import { RenovationStateProvider } from 'applets/energy/components/renovation/RenovationStateProvider'
import SavedBuildingDetailView from 'applets/energy/components/SavedBuildingDetailView'
import { useCreationDraft } from 'applets/energy/common/buildingCreation/CreationProvider'
import { useCreationNavigation } from 'applets/energy/common/buildingCreation/useCreationNavigation'
import { useSelectionMap } from 'applets/energy/common/buildingCreation/useSelectionMap'
import {
  ENERGYMAP_BUILDING_INFO_RENOVATION_DESKTOP_MIN_WIDTH_PX,
  ENERGYMAP_BUILDING_INFO_RENOVATION_DESKTOP_PANEL_WIDTH_PX,
  getEnergymapBuildingInfoPanelRuntimeOptions,
} from 'applets/energy/common/buildingInfoPanelRuntime'
import type { SectionId } from 'applets/energy/common/buildingCreation/fields'
import type { OwnerObservation } from 'applets/energy/common/savedBuildings/lifecycle'
import { savedBuildingRouteOptions } from 'applets/energy/common/savedBuildings/navigation'
import type { SavedBuilding } from 'applets/energy/common/savedBuildings/schema'
import {
  ReportCopy,
  SavedBuildingReport,
  savedBuildingName,
} from './SavedBuildingReport'

const focusResume = (node: HTMLButtonElement | null) => node?.focus()

export const SavedBuildingJourney = ({
  buildingKey,
  document,
  identity,
  observation,
  report,
  section,
  focusResidents,
  stale,
  refreshing,
  onRefresh,
}: {
  buildingKey: string
  document?: SavedBuilding
  identity: string
  observation?: OwnerObservation
  report: boolean
  section?: SectionId
  focusResidents: boolean
  stale: boolean
  refreshing: boolean
  onRefresh: () => void
}) => {
  const { controller, draft } = useCreationDraft(buildingKey)
  const navigation = useCreationNavigation(buildingKey)
  useEffect(() => {
    if (observation) controller?.openSaved(buildingKey, observation)
  }, [buildingKey, controller, observation])
  useSelectionMap({
    canonical: observation && !stale ? (document?.base ?? null) : null,
    revision: identity,
  })

  const { locale: appLocale } = useAppParams()
  const locale = typeof appLocale === 'string' ? appLocale : 'fi'
  const mobile = useIsMobile()
  const fitsBesideSidebar = useMediaQuery('(min-width: 940px)')
  const reportFits = useMediaQuery(
    `(min-width: ${ENERGYMAP_BUILDING_INFO_RENOVATION_DESKTOP_MIN_WIDTH_PX}px)`
  )
  const sidebarOpen = useUIStore((state) => state.isSidebarOpen)
  const setSidebarOpen = useUIStore((state) => state.setIsSidebarOpen)
  const [collapsedReport, setCollapsedReport] = useState<string | null>(null)
  const reportIdentity = document
    ? JSON.stringify([identity, document.saved_id])
    : null
  const collapsed = !!reportIdentity && collapsedReport === reportIdentity
  const reportVisible =
    !!document && report && !collapsed && (!mobile || sidebarOpen)
  const registration = section && controller?.registration(section)
  const formVisible =
    !!draft &&
    !!registration &&
    registration.available &&
    (!mobile || sidebarOpen)
  const href = useAppRouteHrefBuilder()
  const navigate = useNavigate()
  const select = (section?: SectionId) =>
    void navigate({
      to: href(savedBuildingRouteOptions({ buildingKey, section })),
    })
  const openReport = () => {
    if (!report)
      void navigate({
        to: href(savedBuildingRouteOptions({ buildingKey, view: 'report' })),
      })
    setCollapsedReport(null)
    if (mobile) setSidebarOpen(true)
  }
  const collapseReport = () => {
    setCollapsedReport(reportIdentity)
    if (mobile) setSidebarOpen(false)
  }
  const overviewButton = (
    <Button
      ref={collapsed && !mobile ? focusResume : undefined}
      onClick={openReport}
    >
      <CreationCopy name="report" />
    </Button>
  )
  const mapReturn = mobile && !sidebarOpen && ((document && report) || section)

  return (
    <SidebarPanelExtensionProvider
      id="energy-saved-building-detail"
      enabled={reportVisible || formVisible}
      runtimeOptions={
        report && document
          ? getEnergymapBuildingInfoPanelRuntimeOptions({
              hasBuildingInfo: true,
              isBuildingInfoCollapsed: !reportVisible,
              isMobileLayout: mobile,
              isDesktopFullscreenFallback: !reportFits,
              desktopContentWidthPx:
                ENERGYMAP_BUILDING_INFO_RENOVATION_DESKTOP_PANEL_WIDTH_PX,
            })
          : {
              visiblePanels: ['main'],
              panelLayout: 'single',
              desktopMainPanelWidth: '380px',
              replaceBaseSidebar: mobile || !fitsBesideSidebar,
              layoutMode:
                !mobile && !fitsBesideSidebar ? 'fullscreen' : 'default',
              mobileMode: 'buttons',
              mobileStackPlacement: 'after',
              activePanel: 'main',
            }
      }
    >
      <Box sx={{ overflowWrap: 'anywhere' }}>
        {document && (
          <Box component="h2" sx={{ fontSize: '1.125rem', mt: 2, mb: 0.5 }}>
            {savedBuildingName(document)}
          </Box>
        )}
        <Box component="p" sx={{ fontSize: '.875rem', mt: 0 }}>
          {buildingKey}
        </Box>
        {document && !document.base && (
          <Box component="p" sx={{ fontSize: '.875rem' }}>
            <TText
              ns="energiakartta"
              keyName="saved_building.historical_identity"
            />
          </Box>
        )}
        {document && (
          <Box component="p" sx={{ fontSize: '.875rem' }}>
            <ReportCopy name="last_saved" />{' '}
            <time dateTime={document.updated_at}>
              {new Intl.DateTimeFormat(locale, {
                dateStyle: 'medium',
                timeStyle: 'short',
              }).format(new Date(document.updated_at))}
            </time>
          </Box>
        )}
        {document && (
          <Box sx={{ my: 3, '& > details > summary': { cursor: 'pointer' } }}>
            <details open>
              <summary>
                <CreationCopy name="detail" />
              </summary>
              <SavedBuildingDetailView document={document} overviewLayout />
            </details>
          </Box>
        )}
        {(draft || !refreshing) && (
          <CreationSections
            buildingKey={buildingKey}
            active={section ?? null}
            onSelect={select}
          />
        )}
        {document && overviewButton}
        {!formVisible && <CreationRecovery buildingKey={buildingKey} />}
      </Box>
      {formVisible && section && registration && (
        <IntoSidebarPanelExtensionPanelSlot panelId="main">
          <Box sx={{ flexShrink: 0, minHeight: '100%', bgcolor: '#f4f4f4' }}>
            <CreationSectionPanel
              buildingKey={buildingKey}
              active={section}
              form={registration.render}
              onBack={() => select()}
              onCancel={() =>
                void navigate({
                  to: href({ routeKey: APP_ROUTE_KEYS.ENERGY_SAVED_BUILDINGS }),
                })
              }
              onSelect={select}
              focusResidents={focusResidents}
              fitsBesideSidebar={fitsBesideSidebar}
            />
          </Box>
        </IntoSidebarPanelExtensionPanelSlot>
      )}
      {document && reportIdentity && (
        <RenovationStateProvider key={reportIdentity}>
          <SavedBuildingReport
            document={document}
            identity={reportIdentity}
            locale={locale}
            visible={reportVisible}
            mobile={mobile}
            fullscreen={!mobile && !reportFits}
            stale={stale}
            refreshing={refreshing}
            onRefresh={onRefresh}
            onCollapse={collapseReport}
            onClose={() => select()}
          />
        </RenovationStateProvider>
      )}
      {mapReturn &&
        typeof window !== 'undefined' &&
        createPortal(
          <Box
            sx={{
              position: 'fixed',
              bottom: '1rem',
              left: '1rem',
              right: '4.5rem',
              zIndex: 1301,
            }}
          >
            {document && report ? (
              overviewButton
            ) : (
              <Button onClick={() => setSidebarOpen(true)}>
                <ReportCopy name="back_to_form" />
              </Button>
            )}
          </Box>,
          window.document.body
        )}
      {navigation.dialog}
    </SidebarPanelExtensionProvider>
  )
}
