import { useIsMobile } from '#/common/hooks/ui/useIsMobile'
import { useUIStore } from '#/common/store'
import { Box } from '#/common/style/theme'
import { MapLoginButton } from '#/components/Map/MapLoginButton'
import { useSavedBuildings } from 'applets/energy/common/savedBuildings/SavedBuildingsProvider'

// The full-width mobile sidebar covers the map toolbar. Reuse its real account
// control above the sidebar so both the account menu and its tip stay reachable.
const EnergyMobileAccountControl = () => {
  const isMobile = useIsMobile('desktop')
  const isSidebarOpen = useUIStore((state) => state.isSidebarOpen)
  const { status } = useSavedBuildings()
  return isMobile && isSidebarOpen && status === 'authenticated' ? (
    <Box
      data-testid="energy-mobile-account"
      sx={{
        position: 'fixed',
        top: '4rem',
        right: '1rem',
        zIndex: (theme) => theme.zIndex.drawer + 6,
        pointerEvents: 'auto',
      }}
    >
      <MapLoginButton isVertical />
    </Box>
  ) : null
}
export default EnergyMobileAccountControl
