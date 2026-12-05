jest.mock('applets/energy/common/savedBuildings/hvacCatalog', () => ({
  ...jest.requireActual('applets/energy/common/savedBuildings/hvacCatalog'),
  fetchHvacCatalog: jest.fn(async () => null),
}))
import React, { useLayoutEffect } from 'react'
import { act, render, screen, waitFor } from '@testing-library/react'
import { Tolgee, TolgeeProvider } from '@tolgee/react'
import { FormatIcu } from '@tolgee/format-icu'
import { AppThemeProvider } from '#/common/style/theme'
import en from '@i18n/energiakartta/en.json'
import { AuthSessionContext } from '#/common/auth/sessionContext'
import type { AuthSessionResult } from '#/common/auth/types'
import {
  CreationProvider,
  useCreationController,
} from 'applets/energy/common/buildingCreation/CreationProvider'
import type { CreationController } from 'applets/energy/common/buildingCreation/controller'
import { PROPERTY_PATHS } from 'applets/energy/common/buildingCreation/property/model'
import { fetchSavedBuilding } from 'applets/energy/common/savedBuildings/client'
import { SavedBuildingError } from 'applets/energy/common/savedBuildings/errors'
import { useSavedBuilding } from 'applets/energy/common/savedBuildings/queries'
import {
  SavedBuildingsProvider,
  useSavedBuildings,
} from 'applets/energy/common/savedBuildings/SavedBuildingsProvider'
import EnergySavedBuildingPage from 'applets/energy/pages/EnergySavedBuildingPage'
import { sourceBackedSavedBuilding } from 'applets/energy/common/savedBuildings/__fixtures__/documents'
import type { CanonicalBuildingV1 } from 'applets/energy/common/savedBuildings/schema'
import type { EnergymapSelectedBuilding } from 'applets/energy/common/types'
import {
  compareRenovations,
  evaluateScenario,
  recommendOverallRenovation,
} from 'applets/energy/common/renovation/model'
import { useEffectiveRenovationInput } from './useEffectiveRenovationInput'

jest.mock('#/common/store/userStore', () => ({
  useUserStore: {
    getState: () => ({
      addSignOutAction: () => {},
      removeSignOutAction: () => {},
    }),
  },
}))
jest.mock('applets/energy/common/savedBuildings/client', () => ({
  fetchSavedBuilding: jest.fn(),
}))
jest.mock('#/common/navigation/navigation', () => ({
  useAppParams: () => ({ locale: 'en' }),
}))
jest.mock('@tanstack/react-router', () => ({
  useBlocker: () => {},
  useNavigate: () => jest.fn(),
}))
jest.mock('applets/energy/common/buildingCreation/useSelectionMap', () => ({
  useSelectionMap: () => {},
}))
jest.mock('#/common/navigation/appRouteLinks', () => ({
  AppRouteLink: ({ children }: React.PropsWithChildren) => (
    <a href="/en/energy">{children}</a>
  ),
  useAppRouteHrefBuilder: () => () => '/en/energy/saved-building',
}))
jest.mock('#/components/Sidebar', () => ({
  SidebarBoundary: ({ children }: React.PropsWithChildren) => <>{children}</>,
  SidebarContentBox: ({ children }: React.PropsWithChildren) => <>{children}</>,
  IntoSidebarHeaderSlot: () => null,
  SidebarHeader: () => null,
  SidebarPanelExtensionProvider: ({ children }: React.PropsWithChildren) => (
    <>{children}</>
  ),
}))

const properties = {
  main_purpose: '05',
  construction_year: 1990,
  heating_energy_source: '04',
  heating_method: '03',
  floor_area: 100,
}
const selected = (buildingKey = 'opaque/Ä'): EnergymapSelectedBuilding => ({
  id: 'not-the-key',
  buildingKey,
  source: 's',
  sourceLayer: 's',
  layerId: 's',
  properties,
})
const accepted = ({
  area = 150,
  year = 1990,
  revision = 1,
  buildingKey = 'opaque/Ä',
} = {}) => {
  const document = sourceBackedSavedBuilding()
  document.building_key = buildingKey
  document.last_known_summary.building_key = buildingKey
  document.display_name = null
  document.revision = revision
  document.base = {
    ...document.base!,
    building_key: buildingKey,
    details: { ...properties },
    field_provenance: Object.fromEntries(
      Object.keys(properties).map((field) => [
        `details.${field}`,
        { origin: 'ryhti', status: 'available', is_override: false },
      ])
    ),
  }
  document.overrides = { floor_area: area, construction_year: year }
  document.scenario_inputs = {}
  document.effective.details = {
    ...properties,
    floor_area: area,
    construction_year: year,
  }
  document.effective.scenario_prefix = 'delec'
  document.field_provenance = { ...document.base.field_provenance }
  for (const field of ['floor_area', 'construction_year'])
    document.field_provenance[`details.${field}`] = {
      origin: 'user',
      status: 'available',
      is_override: true,
    }
  return { document, etag: `"ub1:${document.saved_id}:${revision}"` }
}
const auth = (owner: string): AuthSessionResult => ({
  data: {
    session: {
      id: `session-${owner}`,
      userId: owner,
      expiresAt: new Date(Date.now() + 60_000),
    },
    user: { id: owner, name: null, email: null, image: null },
  },
  status: 'authenticated',
  error: null,
  isLoading: false,
  isRefetching: false,
  isAccessTokenLoading: false,
  refetch: async () => {},
})
let controller: CreationController
let query: ReturnType<typeof useSavedBuilding>
let current: ReturnType<typeof useEffectiveRenovationInput>
let owner: ReturnType<typeof useSavedBuildings>
const Registrations = () => {
  const next = useCreationController()!
  useLayoutEffect(() => {
    if (!next) return
    controller = next
    const unregister = next.registerSection({
      id: 'property',
      paths: PROPERTY_PATHS,
      available: true,
      validate: () => [],
      render: () => null,
    })
    const unregisterSystems = next.registerSection({
      id: 'systems',
      paths: [
        'overrides.floor_area',
        'overrides.heating_energy_source',
        'overrides.heating_method',
      ],
      available: true,
      validate: () => [],
      render: () => null,
    })
    return () => {
      unregister()
      unregisterSystems()
    }
  }, [next])
  return null
}
const Editor = ({ canonical }: { canonical: CanonicalBuildingV1 }) => {
  const next = useCreationController()!
  useLayoutEffect(() => {
    next.confirm(canonical)
  }, [next, canonical])
  return null
}
const Reader = ({ building }: { building: EnergymapSelectedBuilding }) => {
  const next = useEffectiveRenovationInput(building)
  const detail = useSavedBuilding(building.buildingKey)
  const access = useSavedBuildings()
  useLayoutEffect(() => {
    current = next
    query = detail
    owner = access
  }, [next, detail, access])
  const metric = { metric: 'energy', components: ['total'] } as const
  const context = { input: next.input, metric }
  const top = evaluateScenario({ context, selection: [] }).result
  const winner = recommendOverallRenovation({ input: next.input }).winner
  const projected =
    winner &&
    evaluateScenario({ context, selection: winner.selection.measures }).result
  const compared = compareRenovations({
    context,
    a: [],
    b: [],
  }).a
  const bottom = compared.annual ?? compared.normalized
  return (
    <output data-testid="results">
      {JSON.stringify({
        readState: next.readState,
        top: top.status === 'available' ? top.value.amount : null,
        projected:
          projected?.status === 'available' ? projected.value.amount : null,
        measures: winner?.selection.measures ?? [],
        bottom: bottom.status === 'available' ? bottom.value.amount : null,
      })}
    </output>
  )
}
const Harness = ({
  session,
  building,
  canonical,
  editor = false,
  showDetail = false,
}: {
  session: AuthSessionResult
  building: EnergymapSelectedBuilding
  canonical: CanonicalBuildingV1
  editor?: boolean
  showDetail?: boolean
}) => (
  <AuthSessionContext.Provider value={session}>
    <SavedBuildingsProvider>
      <CreationProvider>
        <Registrations />
        {editor ? (
          <Editor canonical={canonical} />
        ) : (
          <>
            <Reader building={building} />
            {showDetail && (
              <EnergySavedBuildingPage buildingKey={building.buildingKey} />
            )}
          </>
        )}
      </CreationProvider>
    </SavedBuildingsProvider>
  </AuthSessionContext.Provider>
)

const setup = async () => {
  const saved = accepted()
  jest.mocked(fetchSavedBuilding).mockResolvedValue(saved)
  const props = {
    session: auth('A'),
    building: selected(),
    canonical: saved.document.base!,
  }
  const view = render(<Harness {...props} editor />)
  await waitFor(() =>
    expect(controller.get(props.building.buildingKey)?.baselineStatus).toBe(
      'present'
    )
  )
  return { saved, props, view }
}
const expectArea = async (area: number, readState: string) => {
  await waitFor(() =>
    expect(current).toMatchObject({
      readState,
      input: { status: 'available', inputs: { basis: { floorArea: area } } },
    })
  )
  // Both consumers calculate from the reconciled context, through the real model.
  const results = JSON.parse(screen.getByTestId('results').textContent!)
  expect(results.top).toBeGreaterThan(0)
  expect(results.projected).toBeGreaterThan(0)
  expect(results.measures.length).toBeGreaterThan(0)
  expect(results.bottom).toBe(results.top)
  return results.top as number
}
beforeEach(() => {
  process.env.PUBLIC_ENERGY_BUILDING_API_ORIGIN = 'https://private.example.test'
})
afterEach(() => {
  delete process.env.PUBLIC_ENERGY_BUILDING_API_ORIGIN
  jest.resetAllMocks()
})

it('rebases a clean retained editor entry on route return and on a newer query refresh', async () => {
  const { props, view } = await setup()
  jest
    .mocked(fetchSavedBuilding)
    .mockResolvedValue(accepted({ area: 250, revision: 2 }))
  view.rerender(<Harness {...props} />)
  const first = await expectArea(250, 'saved')
  expect(
    controller.get(props.building.buildingKey)?.values['overrides.floor_area']
  ).toBe(250)
  jest
    .mocked(fetchSavedBuilding)
    .mockResolvedValue(accepted({ area: 300, year: 2019, revision: 3 }))
  await act(async () => {
    await query.refresh()
  })
  await expectArea(300, 'saved')
  expect(current.input).toMatchObject({ inputs: { year: 2019 } })
  expect(JSON.parse(screen.getByTestId('results').textContent!).top).not.toBe(
    first
  )
})

it('clears a clean obsolete saved baseline after authoritative 404 and uses current public source', async () => {
  const { props, view } = await setup()
  jest
    .mocked(fetchSavedBuilding)
    .mockRejectedValue(new SavedBuildingError('not-found', 404))
  view.rerender(<Harness {...props} />)
  await expectArea(100, 'public')
  expect(controller.get(props.building.buildingKey)).toMatchObject({
    baselineStatus: 'absent',
    baseline: null,
    values: { display_name: null },
  })
  expect(query.data).toBeUndefined()
})

it('preserves dirty edits, explicit unknown, reset intent and invalid buffers over refreshed baselines', async () => {
  const { props, view } = await setup()
  act(() => {
    controller.editSection({
      key: props.building.buildingKey,
      section: 'systems',
      intent: { set: { 'overrides.floor_area': 175 } },
    })
    controller.editSection({
      key: props.building.buildingKey,
      section: 'property',
      intent: { set: { 'overrides.construction_year': null } },
    })
  })
  jest
    .mocked(fetchSavedBuilding)
    .mockResolvedValue(accepted({ area: 250, year: 2019, revision: 2 }))
  view.rerender(<Harness {...props} />)
  await waitFor(() =>
    expect(
      controller.get(props.building.buildingKey)?.baseline?.document.revision
    ).toBe(2)
  )
  expect(current).toMatchObject({
    readState: 'draft',
    input: {
      status: 'unavailable',
      reasons: expect.arrayContaining([
        { code: 'personal-unknown', field: 'construction_year' },
      ]),
    },
  })
  expect(controller.get(props.building.buildingKey)?.values).toMatchObject({
    'overrides.floor_area': 175,
    'overrides.construction_year': null,
  })
  // Reset uses the refreshed canonical source; it cannot restore the old override.
  act(() => {
    controller.resetSection({
      key: props.building.buildingKey,
      section: 'property',
    })
    controller.resetSection({
      key: props.building.buildingKey,
      section: 'systems',
    })
  })
  await expectArea(100, 'draft')
  jest
    .mocked(fetchSavedBuilding)
    .mockResolvedValue(accepted({ area: 300, revision: 3 }))
  await act(async () => {
    await query.refresh()
  })
  await expectArea(100, 'draft')
  act(() =>
    controller.editBuffer({
      key: props.building.buildingKey,
      section: 'systems',
      path: 'overrides.floor_area',
      raw: '-',
    })
  )
  jest
    .mocked(fetchSavedBuilding)
    .mockResolvedValue(accepted({ area: 400, revision: 4 }))
  await act(async () => {
    await query.refresh()
  })
  expect(current.input).toMatchObject({
    status: 'unavailable',
    reasons: [{ code: 'invalid-input', field: 'floor_area' }],
  })
  expect(
    controller.get(props.building.buildingKey)?.buffers?.[
      'overrides.floor_area'
    ]?.raw
  ).toBe('-')
})

it('preserves actual dirty personal values when the saved record definitively disappears', async () => {
  const { props, view } = await setup()
  act(() =>
    controller.editSection({
      key: props.building.buildingKey,
      section: 'systems',
      intent: { set: { 'overrides.floor_area': 175 } },
    })
  )
  jest
    .mocked(fetchSavedBuilding)
    .mockRejectedValue(new SavedBuildingError('not-found', 404))
  view.rerender(<Harness {...props} />)
  await waitFor(() => expect(current.readState).toBe('failed'))
  expect(controller.get(props.building.buildingKey)?.mutation).toBe('conflict')
  expect(
    controller.get(props.building.buildingKey)?.values['overrides.floor_area']
  ).toBe(175)
})

it.each([
  ['network', undefined],
  ['unavailable', 503],
] as const)(
  'retains the permitted same-owner query document on %s',
  async (kind, status) => {
    const { props, view } = await setup()
    view.rerender(<Harness {...props} />)
    const amount = await expectArea(150, 'saved')
    jest
      .mocked(fetchSavedBuilding)
      .mockRejectedValue(new SavedBuildingError(kind, status))
    await act(async () => {
      await query.refresh()
    })
    expect(await expectArea(150, 'retained')).toBe(amount)
    expect(
      controller.get(props.building.buildingKey)?.baseline?.document.revision
    ).toBe(1)
  }
)

it.each([
  { owner: 'B', buildingKey: 'opaque/Ä' },
  { owner: 'A', buildingKey: 'other/key' },
  { owner: 'B', buildingKey: 'other/key' },
])(
  'fences late reads when switching to owner $owner / building $buildingKey',
  async ({ owner, buildingKey }) => {
    const { props, view } = await setup()
    const previousController = controller
    let release!: (value: ReturnType<typeof accepted>) => void
    jest.mocked(fetchSavedBuilding).mockImplementation(
      () =>
        new Promise((resolve) => {
          release = resolve
        })
    )
    view.rerender(<Harness {...props} />)
    await waitFor(() => expect(release).toBeDefined())
    expect(current.readState).toBe('pending')
    expect(
      JSON.parse(screen.getByTestId('results').textContent!)
    ).toMatchObject({
      top: null,
      projected: null,
      measures: [],
    })
    const next = {
      ...props,
      session: auth(owner),
      building: selected(buildingKey),
    }
    jest
      .mocked(fetchSavedBuilding)
      .mockResolvedValue(accepted({ buildingKey, area: 350 }))
    view.rerender(<Harness {...next} />)
    await expectArea(350, 'saved')
    await act(async () => {
      release(accepted({ area: 900, revision: 2 }))
    })
    await expectArea(350, 'saved')
    if (owner !== 'A')
      expect(previousController.get(props.building.buildingKey)).toBeUndefined()
    view.rerender(
      <Harness
        {...next}
        session={{ ...next.session, status: 'unauthenticated', data: null }}
      />
    )
    await expectArea(100, 'public')
    expect(previousController.get(props.building.buildingKey)).toBeUndefined()
  }
)

it.each(['late-200', 'late-404'])(
  'shares the latest owner observation between saved detail and renovation after %s',
  async (late) => {
    const first = accepted()
    first.document.display_name = 'First private record'
    jest.mocked(fetchSavedBuilding).mockResolvedValue(first)
    const building = selected()
    const tolgee = Tolgee()
      .use(FormatIcu())
      .init({
        language: 'en',
        defaultNs: 'energiakartta',
        staticData: { 'en:energiakartta': en },
      })
    render(
      <TolgeeProvider tolgee={tolgee}>
        <AppThemeProvider disableCssBaseline>
          <Harness
            session={auth('A')}
            building={building}
            canonical={first.document.base!}
            showDetail
          />
        </AppThemeProvider>
      </TolgeeProvider>
    )
    await screen.findByTestId('saved-building-detail')
    await expectArea(150, 'saved')
    const scope = owner.scope!
    const options = { origin: owner.origin!, key: building.buildingKey! }
    let release!: () => void
    const earlier = new Promise<ReturnType<typeof accepted>>(
      (resolve, reject) => {
        release = () =>
          late === 'late-200'
            ? resolve(accepted({ area: 900, revision: 2 }))
            : reject(new SavedBuildingError('not-found', 404))
      }
    )
    jest.mocked(fetchSavedBuilding).mockReturnValueOnce(earlier)
    await act(async () => {
      const superseded = scope.observe(options).catch((error) => error)
      if (late === 'late-200')
        jest
          .mocked(fetchSavedBuilding)
          .mockRejectedValueOnce(new SavedBuildingError('not-found', 404))
      else
        jest
          .mocked(fetchSavedBuilding)
          .mockResolvedValueOnce(accepted({ area: 350, revision: 3 }))
      await scope.observe(options)
      release()
      expect(await superseded).toMatchObject({ name: 'AbortError' })
    })
    if (late === 'late-200') {
      expect(screen.queryByTestId('saved-building-detail')).toBeNull()
      expect(screen.getByRole('alert').textContent).toContain(
        'unavailable to this account'
      )
      await expectArea(100, 'public')
      expect(query.observation?.result).toBe('absent')
    } else {
      expect(screen.getByTestId('saved-building-detail')).toBeTruthy()
      await expectArea(350, 'saved')
      expect(query.observation?.result).toMatchObject({
        document: { revision: 3 },
      })
    }
  }
)
