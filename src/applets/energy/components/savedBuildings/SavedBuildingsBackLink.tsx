import { useTranslate } from '@tolgee/react'
import { AppRouteLink } from '#/common/navigation/appRouteLinks'
import { APP_ROUTE_KEYS } from '#/common/routing/routeMetadata'
import TText from '#/components/common/TText'
import { ArrowLeft } from '#/components/icons'

const SavedBuildingsBackLink = () => {
  const { t } = useTranslate('energiakartta')
  return (
    <AppRouteLink
      routeKey={APP_ROUTE_KEYS.ENERGY_HOME}
      aria-label={[
        t('sidebar.front_page.header.title'),
        t('saved_building.back'),
      ].join(' · ')}
      sx={{
        display: 'flex',
        alignItems: 'center',
        gap: 2,
        minHeight: '4.375rem',
        px: { mobile: '2.5rem', desktop: '2.25rem' },
        fontSize: '0.625rem',
        letterSpacing: '0.1em',
        textTransform: 'uppercase',
        '&:focus-visible': { outlineOffset: '-4px' },
      }}
    >
      <ArrowLeft aria-hidden sx={{ width: 8, height: 13 }} />
      <TText ns="energiakartta" keyName="sidebar.front_page.header.title" />
    </AppRouteLink>
  )
}

export default SavedBuildingsBackLink
