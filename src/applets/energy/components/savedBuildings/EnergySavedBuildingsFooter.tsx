import { useTranslate } from '@tolgee/react'
import { Box } from '#/common/style/theme'
import { AppRouteLink } from '#/common/navigation/appRouteLinks'
import { APP_ROUTE_KEYS } from '#/common/routing/routeMetadata'
import { useSavedBuildings } from 'applets/energy/common/savedBuildings/SavedBuildingsProvider'
import { useEnergyLogin } from 'applets/energy/common/savedBuildings/useEnergyLogin'
import { EnergyLoginStatus } from './EnergyLoginControls'
import { SavedCopy } from './SavedBuildingsFeedback'
import {
  EnergyFooterHelpButton,
  useEnergyFooterHelpAnchor,
} from '../help/EnergyHomeHelp'

const PolymorphicBox = Box as React.ElementType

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
  const name =
    status === 'loading'
      ? 'session_loading'
      : pending
        ? 'login_pending'
        : status === 'authenticated'
          ? 'view'
          : 'login'
  const sx = {
    width: '100%',
    minHeight: { mobile: '4.5rem', desktop: '5rem' },
    boxSizing: 'border-box',
    pt: { mobile: '1.5rem', desktop: 0 },
    pb: 0,
    pl: '1.625rem',
    pr: {
      mobile: mobileActionCount
        ? `${98 + mobileActionCount * 45 + Math.max(0, mobileActionCount - 1) * 10}px`
        : '1.625rem',
      desktop: '1.625rem',
    },
    display: 'flex',
    alignItems: { mobile: 'flex-start', desktop: 'center' },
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
        src="/files/img/common/saved-items/building.svg"
        alt=""
        aria-hidden="true"
        sx={{ width: '1.25rem', height: '1.5rem', flexShrink: 0 }}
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
        pb: { mobile: '3.5rem', desktop: 0 },
        borderRadius: { mobile: 0, desktop: '6px 6px 10px 10px' },
        background:
          'linear-gradient(90deg, #f8fff2 0%, #d9ffbd 48%, #b0ff6b 100%)',
        boxShadow: '0px 1px 1px rgba(189,189,189,0.25)',
      }}
    >
      {action}
      {children && (
        <Box
          sx={{
            px: '1.625rem',
            pb: '0.75rem',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'flex-start',
            gap: '0.5rem',
            fontSize: '0.75rem',
            lineHeight: '1.125rem',
          }}
        >
          {children}
        </Box>
      )}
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
      {status === 'unauthenticated' && attempt.login !== 'idle' && (
        <EnergyLoginStatus attempt={attempt} />
      )}
    </EnergySavedBuildingsFooterView>
  )
}
export default EnergySavedBuildingsFooter
