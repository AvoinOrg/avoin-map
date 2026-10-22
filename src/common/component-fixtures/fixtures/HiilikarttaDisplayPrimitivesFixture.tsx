import React from 'react'

import { StaticAuthSessionProvider } from '#/common/auth/sessionContext'
import type { AuthSession } from '#/common/auth/types'
import type { ComponentFixture } from '#/common/component-fixtures/types'
import { Box } from '#/common/style/theme'
import PlanFolder from 'applets/carbon/components/PlanFolder'
import PlanFolderLoading from 'applets/carbon/components/PlanFolderLoading'
import PlanListItem from 'applets/carbon/components/PlanListItem'
import PlanListItemLoading from 'applets/carbon/components/PlanListItemLoading'
import PlanOutlineIcon from 'applets/carbon/components/PlanOutlineIcon'
import {
  CalculationState,
  type PlaceholderPlanConf,
  type PlanConf,
} from 'applets/carbon/common/types'

const authenticatedSession: AuthSession = {
  session: {
    id: 'fixture-session',
    userId: 'fixture-user',
    expiresAt: new Date('2099-01-01T00:00:00.000Z'),
  },
  user: {
    id: 'fixture-user',
    name: 'Fixture User',
    email: 'fixture@example.test',
    image: null,
  },
  accessToken: 'fixture-access-token',
  accessTokenExpiresAt: new Date('2099-01-01T00:00:00.000Z'),
}

const fixturePlanFeature: PlanConf['data']['features'][number] = {
  id: 'fixture-feature',
  type: 'Feature',
  geometry: {
    type: 'Polygon',
    coordinates: [
      [
        [24.93, 60.17],
        [24.94, 60.17],
        [24.94, 60.18],
        [24.93, 60.18],
        [24.93, 60.17],
      ],
    ],
  },
  properties: {
    id: 'fixture-feature',
    name: 'Fixture zoning area',
    area_ha: 3.4,
    zoning_code: 'AK',
  },
}

const createFixturePlan = (
  overrides: Partial<PlanConf> = {}
): PlanConf => ({
  id: 'fixture-plan',
  serverId: 'fixture-server-plan',
  created: 1704067200000,
  name: 'Keskustan viherkorttelin asemakaava',
  areaHa: 3.4,
  data: {
    type: 'FeatureCollection',
    features: [fixturePlanFeature],
  },
  calculationState: CalculationState.NOT_STARTED,
  reportData: undefined,
  localLastEdited: 1704067200000,
  state: undefined,
  userId: 'fixture-user',
  isHidden: false,
  ...overrides,
})

const loadingPlan: PlaceholderPlanConf = {
  id: 'fixture-loading-plan',
  serverId: 'fixture-loading-server-plan',
  name: 'Loading fixture plan',
  cloudLastSaved: 1704067200000,
  userId: 'fixture-user',
}

const freezeSvgAnimations = (root: HTMLDivElement | null) => {
  root?.querySelectorAll('svg').forEach((svg) => {
    svg.setCurrentTime(0)
    svg.pauseAnimations()
  })
}

const FixtureStack = ({ children }: { children: React.ReactNode }) => {
  const rootRef = React.useRef<HTMLDivElement | null>(null)

  React.useLayoutEffect(() => {
    freezeSvgAnimations(rootRef.current)
    const timeoutId = window.setTimeout(() => {
      freezeSvgAnimations(rootRef.current)
    }, 0)

    return () => window.clearTimeout(timeoutId)
  }, [])

  return (
    <Box
      ref={rootRef}
      sx={{
        width: 390,
        maxWidth: '100%',
        display: 'flex',
        flexDirection: 'column',
        gap: 1.5,
      }}
    >
      {children}
    </Box>
  )
}

const AuthenticatedFixture = ({ children }: { children: React.ReactNode }) => (
  <StaticAuthSessionProvider session={authenticatedSession}>
    {children}
  </StaticAuthSessionProvider>
)

const UnauthenticatedFixture = ({ children }: { children: React.ReactNode }) => (
  <StaticAuthSessionProvider session={null}>
    <FixtureStack>{children}</FixtureStack>
  </StaticAuthSessionProvider>
)

export const hiilikarttaDisplayPrimitivesFixture: ComponentFixture = {
  id: 'hiilikartta-display-primitives',
  label: 'Hiilikartta display primitives',
  description:
    'Applet-local public display primitive states for the Hiilikartta remigration.',
  sourceGlobs: [
    'src/applets/carbon/components/PlanOutlineIcon.tsx',
    'src/applets/carbon/components/PlanListItem.tsx',
    'src/applets/carbon/components/PlanListItemLoading.tsx',
    'src/applets/carbon/components/PlanFolder.tsx',
    'src/applets/carbon/components/PlanFolderLoading.tsx',
    'src/components/common/SavedItem/SavedItemListItem.tsx',
    'src/components/common/SavedItem/SavedItemListItemLoading.tsx',
    'src/common/component-fixtures/fixtures/HiilikarttaDisplayPrimitivesFixture.tsx',
  ],
  wrapper: UnauthenticatedFixture,
  states: [
    {
      id: 'plan-outline-icons',
      label: 'Plan outline icons',
      description: 'Small and large plan outline icons with color and size overrides.',
      render: () => (
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 3 }}>
          <PlanOutlineIcon sx={{ color: '#0D6044' }} />
          <PlanOutlineIcon
            variant="large"
            sx={{ width: '2rem', height: '1.5rem', color: '#7A3D2B' }}
          />
        </Box>
      ),
    },
    {
      id: 'plan-list-default',
      label: 'Plan list default',
      description: 'Normal plan list row with a long name and arrow affordance.',
      render: () => (
        <PlanListItem
          planId="fixture-plan"
          name="Pitkan rannan osayleiskaavan ilmastovaikutusten vertailusuunnitelma"
        />
      ),
    },
    {
      id: 'plan-list-statuses',
      label: 'Plan list statuses',
      description: 'Calculation, error, finished, and custom status rows.',
      render: () => (
        <>
          <PlanListItem
            planId="fixture-initializing"
            name="Calculations starting"
            calculationState={CalculationState.INITIALIZING}
          />
          <PlanListItem
            planId="fixture-calculating"
            name="Calculations in progress"
            calculationState={CalculationState.CALCULATING}
          />
          <PlanListItem
            planId="fixture-errored"
            name="Errored calculation"
            calculationState={CalculationState.ERRORED}
          />
          <PlanListItem
            planId="fixture-finished"
            name="Finished calculation"
            calculationState={CalculationState.FINISHED}
          />
          <PlanListItem
            planId="fixture-custom"
            name="Custom status"
            statusText="Imported from fixture storage"
            statusColor="#7A3D2B"
          />
        </>
      ),
    },
    {
      id: 'plan-list-status-precedence',
      label: 'Plan list status precedence',
      description: 'Not-started, explicit empty status, and long custom status with the default color.',
      render: () => (
        <>
          <PlanListItem planId="fixture-not-started" name="Uncalculated plan" calculationState={CalculationState.NOT_STARTED} />
          <PlanListItem planId="fixture-empty-status" name="Explicit empty status" calculationState={CalculationState.ERRORED} statusText="" />
          <PlanListItem planId="fixture-long-status" name="Imported plan" calculationState={CalculationState.ERRORED} statusText="Imported from fixture storage; this longer creation status wraps independently of the plan name." />
        </>
      ),
    },
    {
      id: 'plan-list-loading',
      label: 'Plan list loading',
      description: 'Plan list loading placeholder row.',
      render: () => <PlanListItemLoading />,
    },
    {
      id: 'plan-folder-unsaved',
      label: 'Plan folder unsaved',
      description: 'Save-enabled folder with no cloud save timestamp.',
      wrapper: AuthenticatedFixture,
      render: () => <PlanFolder planConf={createFixturePlan()} height={118} />,
    },
    {
      id: 'plan-folder-last-saved',
      label: 'Plan folder last saved',
      description: 'Folder showing a deterministic last-saved timestamp.',
      wrapper: AuthenticatedFixture,
      render: () => (
        <PlanFolder
          planConf={createFixturePlan({ cloudLastSaved: 1704070800000 })}
          height={118}
        />
      ),
    },
    {
      id: 'plan-folder-editable-name',
      label: 'Plan folder editable name',
      description: 'Folder rendering the editable plan name affordance.',
      wrapper: AuthenticatedFixture,
      render: () => (
        <PlanFolder
          planConf={createFixturePlan({
            name: 'Muokattava kaavan nimi',
          })}
          height={118}
          isNameEditable
        />
      ),
    },
    {
      id: 'plan-folder-calculating',
      label: 'Plan folder calculating',
      description: 'Folder with calculation progress status.',
      render: () => (
        <PlanFolder
          planConf={createFixturePlan({
            calculationState: CalculationState.CALCULATING,
          })}
          height={118}
        />
      ),
    },
    {
      id: 'plan-folder-errored',
      label: 'Plan folder errored',
      description: 'Folder with calculation error status.',
      render: () => (
        <PlanFolder
          planConf={createFixturePlan({
            calculationState: CalculationState.ERRORED,
          })}
          height={118}
        />
      ),
    },
    {
      id: 'plan-folder-loading',
      label: 'Plan folder loading',
      description: 'Folder loading state for cloud plan placeholders.',
      render: () => <PlanFolderLoading planConf={loadingPlan} height={118} />,
    },
    {
      id: 'plan-folder-initializing',
      locale: 'fi',
      label: 'Plan folder initializing',
      render: () => <PlanFolder planConf={createFixturePlan({ calculationState: CalculationState.INITIALIZING })} height={118} />,
    },
    {
      id: 'plan-folder-finished',
      locale: 'fi',
      label: 'Plan folder finished',
      wrapper: AuthenticatedFixture,
      render: () => <PlanFolder planConf={createFixturePlan({ calculationState: CalculationState.FINISHED })} height={118} />,
    },
    {
      id: 'plan-folder-empty',
      locale: 'fi',
      label: 'Plan folder empty',
      wrapper: AuthenticatedFixture,
      render: () => <PlanFolder planConf={createFixturePlan({ data: { type: 'FeatureCollection', features: [] } })} height={118} />,
    },
    {
      id: 'plan-folder-unauthenticated',
      locale: 'fi',
      label: 'Plan folder unauthenticated',
      wrapper: UnauthenticatedFixture,
      render: () => <PlanFolder planConf={createFixturePlan()} height={118} />,
    },
  ],
}
