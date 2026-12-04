import { AccountAnchorProvider } from '#/components/Map/AccountAnchorContext'
import { MapControlAnchorProvider } from '#/components/Map/MapControlAnchorContext'
import { HelpOwnerBridgeProvider } from '#/components/common/HelpOwnerBridgeContext'
import React, { useSyncExternalStore } from 'react'

import { Box } from '#/common/style/theme'
import { MapHandler } from '#/components/Map'
import { LoginModal } from '#/components/Modal'
import { ConfirmationDialog } from '#/components/Notification'
import UserStateHandler from './userStateHandler'
import UIStateHandler from './uiStateHandler'
import { SlotsProvider } from '#/components/context/slotsContext'
import { SidebarRoot } from '#/components/Sidebar'
import { FullscreenPageSlot } from '#/components/common/FullscreenPage'

const subscribeToHydration = () => () => undefined
const getHydratedSnapshot = () => true
const getServerHydrationSnapshot = () => false
const MapAnchorProviders = ({ children }: { children: React.ReactNode }) => (
  <AccountAnchorProvider>
    <HelpOwnerBridgeProvider>
      <MapControlAnchorProvider>{children}</MapControlAnchorProvider>
    </HelpOwnerBridgeProvider>
  </AccountAnchorProvider>
)

const LayoutClient = ({
  // Layouts must accept a children prop.
  // This will be populated with nested layouts or pages
  children,
}: {
  children?: React.ReactNode
}) => {
  const isHydrated = useSyncExternalStore(
    subscribeToHydration,
    getHydratedSnapshot,
    getServerHydrationSnapshot
  )

  return (
    <>
      {/* <UserStateProvider> */}
      {isHydrated && (
        <UserStateHandler>
          <UIStateHandler>
            <SlotsProvider>
              <MapAnchorProviders>
                <MapHandler>
                  {/* <UserModal /> */}
                  <Box
                    className="layout-container"
                    sx={{
                      display: 'flex',
                      flexDirection: 'column',
                      height: '100vh',
                      width: '100vw',
                      zIndex: 'drawer',
                    }}
                  >
                    <SidebarRoot>{children}</SidebarRoot>
                  </Box>
                  <FullscreenPageSlot />
                  <LoginModal></LoginModal>
                  <ConfirmationDialog></ConfirmationDialog>
                </MapHandler>
              </MapAnchorProviders>
            </SlotsProvider>
          </UIStateHandler>
        </UserStateHandler>
      )}
      {/* </UserStateProvider> */}
    </>
  )
}

export default LayoutClient
