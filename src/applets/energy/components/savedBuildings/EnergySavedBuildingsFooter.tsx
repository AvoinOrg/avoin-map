import { useTranslate } from '@tolgee/react'
import { Box } from '#/common/style/theme'
import { AppRouteLink } from '#/common/navigation/appRouteLinks'
import { APP_ROUTE_KEYS } from '#/common/routing/routeMetadata'
import { useSavedBuildings } from 'applets/energy/common/savedBuildings/SavedBuildingsProvider'
import { useEnergyLogin } from 'applets/energy/common/savedBuildings/useEnergyLogin'
import { SavedCopy } from './SavedBuildingsFeedback'
import {
  ENERGY_MOBILE_MAP_HELP_CLEARANCE,
  EnergyFooterHelpButton,
  useEnergyFooterHelpAnchor,
} from '../help/EnergyHomeHelp'

const PolymorphicBox = Box as React.ElementType
const footerGradient =
  'linear-gradient(90deg, rgba(227, 255, 203, 0), #b0ff6b), #f8fff2'

// Pure surface also used by the narrow component fixture. Native buttons own
// Enter/Space activation; authenticated navigation retains real link semantics.
export const EnergySavedBuildingsFooterView = ({
  status,
  pending = false,
  onLogin,
  mobileActionCount = 0,
  children,
  actionRef,
}: {
  status: 'loading' | 'authenticated' | 'unauthenticated'
  pending?: boolean
  onLogin: () => void
  mobileActionCount?: number
  children?: React.ReactNode
  actionRef?: (node: HTMLElement | null) => void
}) => {
  const { t } = useTranslate('energiakartta')
  const name = status === 'authenticated' ? 'view' : 'edit'
  const sx = {
    flex: '1 1 0%',
    minWidth: 0,
    minHeight: '5rem',
    boxSizing: 'border-box',
    py: '0.5rem',
    pl: '1.625rem',
    pr: children ? '0.5rem' : '1.625rem',
    display: 'flex',
    alignItems: 'center',
    gap: '1.25rem',
    border: 0,
    borderRadius: 'inherit',
    background: 'transparent',
    color: '#111111',
    cursor: status === 'loading' || pending ? 'wait' : 'pointer',
    textAlign: 'left',
    fontFamily: 'inherit',
    fontSize: '0.6875rem',
    fontWeight: 700,
    lineHeight: '0.8125rem',
    letterSpacing: '0.1em',
    '&:focus-visible': {
      outline: '2px solid #111111',
      outlineOffset: '-0.375rem',
    },
  } as const
  const content = (
    <>
      <PolymorphicBox
        component="img"
        src="/files/img/energiakartta/sidebar/edit-building-details.svg"
        alt=""
        aria-hidden="true"
        sx={{ width: '1.96875rem', height: '1.375rem', flexShrink: 0 }}
      />
      <Box component="span">
        <SavedCopy name={`footer.${name}`} />
      </Box>
    </>
  )
  const props = {
    className: 'energymap-sidebar-footer-action',
    'aria-label': t(`saved_buildings.footer.${name}`),
    'data-mobile-building-info-action-count': mobileActionCount,
    sx,
  }
  const action =
    status === 'authenticated' ? (
      <AppRouteLink
        {...props}
        ref={actionRef}
        routeKey={APP_ROUTE_KEYS.ENERGY_SAVED_BUILDINGS}
        prefetch={false}
      >
        {content}
      </AppRouteLink>
    ) : (
      <PolymorphicBox
        {...props}
        ref={actionRef}
        component="button"
        type="button"
        disabled={status === 'loading' || pending}
        onClick={onLogin}
      >
        {content}
      </PolymorphicBox>
    )
  return (
    <Box
      sx={{
        // Keep every footer control above the mobile floating map controls.
        pb: { mobile: mobileActionCount ? '4rem' : '3.5rem', desktop: 0 },
      }}
    >
      <Box
        sx={{
          display: 'flex',
          alignItems: 'center',
          background: footerGradient,
          borderRadius: { desktop: '6px 6px 10px 10px' },
          boxShadow: { desktop: '0px 1px 1px rgba(189,189,189,0.25)' },
        }}
      >
        {action}
        {children && (
          <Box
            sx={{
              display: 'flex',
              flexShrink: 0,
              mr: {
                mobile: ENERGY_MOBILE_MAP_HELP_CLEARANCE,
                desktop: '1.625rem',
              },
            }}
          >
            {children}
          </Box>
        )}
      </Box>
    </Box>
  )
}
const EnergySavedBuildingsFooter = ({
  mobileActionCount,
}: {
  mobileActionCount: number
}) => {
  const { status } = useSavedBuildings()
  const attempt = useEnergyLogin()
  const actionRef = useEnergyFooterHelpAnchor()
  return (
    <EnergySavedBuildingsFooterView
      status={status}
      pending={attempt.login === 'pending'}
      onLogin={() => void attempt.start()}
      mobileActionCount={mobileActionCount}
      actionRef={actionRef}
    >
      {status !== 'loading' && attempt.login !== 'pending' && (
        <EnergyFooterHelpButton />
      )}
    </EnergySavedBuildingsFooterView>
  )
}
export default EnergySavedBuildingsFooter
