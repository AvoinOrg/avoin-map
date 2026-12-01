import { UtilitiesRegistration } from 'applets/energy/common/buildingCreation/utilities/UtilitiesRegistration'
import { RenovationsRegistration } from 'applets/energy/common/buildingCreation/renovations/RenovationsRegistration'
import { SystemsRegistration } from 'applets/energy/common/buildingCreation/systems/SystemsRegistration'
import { RenovationStateProvider } from 'applets/energy/components/renovation/RenovationStateProvider'
import { PropertyRegistration } from 'applets/energy/common/buildingCreation/property/PropertyRegistration'
import { CreationProvider } from 'applets/energy/common/buildingCreation/CreationProvider'
import { EnergyJourneyProvider } from 'applets/energy/common/savedBuildings/journey/EnergyJourneyProvider'
import EnergyMobileAccountControl from 'applets/energy/components/savedBuildings/EnergyMobileAccountControl'
import React from 'react'
import { SavedBuildingsProvider } from 'applets/energy/common/savedBuildings/SavedBuildingsProvider'

import { BreadcrumbNav, SidebarBoundary } from '#/components/Sidebar'
import EnergyAreaRuntime from 'applets/energy/components/EnergyAreaRuntime'
import AppletWrapper from '#/components/common/AppletWrapper'
import { listedLayerGroups } from '../common/constants'

const localizationNamespace = 'energiakartta'
const HELSINKI_DEFAULT_VIEW = {
  center: [24.9384, 60.1699] as [number, number],
  zoom: 12,
  duration: 0,
}

const EnergyAppletRuntime = ({ children }: { children: React.ReactNode }) => {
  return (
    <SidebarBoundary
      id="energiakartta-floating"
      mode="floating"
      config={{
        width: 'compact',
      }}
    >
      <AppletWrapper
        mapContext="energy"
        localizationNamespace={localizationNamespace}
        isNavbarHidden={true}
        defaultView={HELSINKI_DEFAULT_VIEW}
        listedLayerGroups={listedLayerGroups}
        sidebarHeaderTitle={'Energiakartta'}
        sidebarHeaderChildren={
          <BreadcrumbNav collapseIfRoot={true}></BreadcrumbNav>
        }
        sx={{
          pt: 0,
          display: 'flex',
          flexDirection: 'column',
        }}
      >
        <SavedBuildingsProvider>
          <EnergyMobileAccountControl />
          <EnergyJourneyProvider>
            <CreationProvider>
              <PropertyRegistration />
              <SystemsRegistration />
              <UtilitiesRegistration />
              <RenovationsRegistration />
              <RenovationStateProvider>
                <EnergyAreaRuntime>{children}</EnergyAreaRuntime>
              </RenovationStateProvider>
            </CreationProvider>
          </EnergyJourneyProvider>
        </SavedBuildingsProvider>
      </AppletWrapper>
    </SidebarBoundary>
  )
}

export default EnergyAppletRuntime
