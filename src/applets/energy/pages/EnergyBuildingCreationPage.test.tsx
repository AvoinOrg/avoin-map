jest.mock('applets/energy/common/savedBuildings/hvacCatalog', () => ({
  ...jest.requireActual('applets/energy/common/savedBuildings/hvacCatalog'),
  fetchHvacCatalog: jest.fn(async () => null),
}))
import React, { useEffect } from 'react'
import { TextEncoder } from 'node:util'
import { installOwnerTestRuntime } from 'applets/energy/common/savedBuildings/__fixtures__/ownerRuntime'
import { readOperation } from 'applets/energy/common/savedBuildings/operations'
import '@testing-library/jest-dom'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { Tolgee, TolgeeProvider } from '@tolgee/react'
import { FormatIcu } from '@tolgee/format-icu'
import en from '@i18n/energiakartta/en.json'
import { AppThemeProvider } from '#/common/style/theme'
import { AuthSessionContext } from '#/common/auth/sessionContext'
import type { AuthSessionResult } from '#/common/auth/types'
import {
  SavedBuildingsProvider,
  useSavedBuildings,
} from 'applets/energy/common/savedBuildings/SavedBuildingsProvider'
import { SavedBuildingError } from 'applets/energy/common/savedBuildings/errors'
import {
  CreationProvider,
  useCreationController,
  useCreationSection,
} from 'applets/energy/common/buildingCreation/CreationProvider'
import { fetchCanonicalBuilding } from 'applets/energy/common/buildingCreation/client'
import { fetchSavedBuilding } from 'applets/energy/common/savedBuildings/client'
import { getAuthAccessTokenForSession } from '#/common/auth/client'
import {
  dirtyPaths,
  sectionStatus,
  type CreationController,
} from 'applets/energy/common/buildingCreation/controller'
import { sourceBackedSavedBuilding } from 'applets/energy/common/savedBuildings/__fixtures__/documents'
import { renovationDocument } from 'applets/energy/common/savedBuildings/__fixtures__/renovations'
import { utilityDocument } from 'applets/energy/common/savedBuildings/__fixtures__/utilities'
import { UTILITIES_PROVENANCE_PATHS } from 'applets/energy/common/savedBuildings/utilities'
import { parseSavedBuilding } from 'applets/energy/common/savedBuildings/contract'
import { UtilitiesRegistration } from 'applets/energy/common/buildingCreation/utilities/UtilitiesRegistration'
import { RenovationsRegistration } from 'applets/energy/common/buildingCreation/renovations/RenovationsRegistration'
import { searchBuildings } from '#/common/search/unifiedSearch/client'
import { searchFixture } from '../../../../utils/test/energyCreation/searchFixture'
import { SearchError } from '#/common/search/unifiedSearch/contract'
import { CreationError } from 'applets/energy/common/buildingCreation/client'
import type { BuildingProbe } from '#/common/search/unifiedSearch/types'
jest.mock('#/common/search/unifiedSearch/client', () => ({
  searchBuildings: jest.fn(),
}))
import EnergyBuildingCreationPage from './EnergyBuildingCreationPage'
import EnergySavedBuildingPage from './EnergySavedBuildingPage'

let mockBlock: () => Promise<boolean>
const mockNavigate = jest.fn(async () => {
  if (await mockBlock?.()) return
})
let mockController: CreationController | null
let mockStatus: AuthSessionResult['status'] = 'authenticated'
const mockMap = {
  selectedFeatures: [] as unknown[],
  _layerGroups: {},
  setSelectedFeatures: jest.fn(),
  setLayoutProperty: jest.fn(),
}
jest.mock('#/common/store/mapStore', () => ({
  useMapStore: (selector: (state: unknown) => unknown) => selector(mockMap),
}))
jest.mock('#/common/hooks/ui/useIsMobile', () => ({ useIsMobile: () => false }))
jest.mock('@tanstack/react-router', () => ({
  useBlocker: (options: { shouldBlockFn: () => Promise<boolean> }) => {
    mockBlock = options.shouldBlockFn
  },
  useNavigate: () => mockNavigate,
}))
jest.mock('#/common/navigation/navigation', () => ({
  ...jest.requireActual('#/common/navigation/navigation'),
  useAppParams: () => ({ locale: 'en' }),
}))
jest.mock('#/common/navigation/appRouteLinks', () => ({
  AppRouteLink: ({ children }: React.PropsWithChildren) => (
    <a href="#saved">{children}</a>
  ),
  useAppRouteHrefBuilder:
    () =>
    ({ search }: { search?: Record<string, string> }) =>
      search?.view === 'report'
        ? '/en/energy/saved-building?' + new URLSearchParams(search)
        : '/en/energy/saved-buildings',
}))
jest.mock('#/components/Sidebar', () => ({
  SidebarBoundary: ({ children }: React.PropsWithChildren) => <>{children}</>,
  SidebarPanelExtensionProvider: ({ children }: React.PropsWithChildren) => (
    <>{children}</>
  ),
  SidebarContentBox: ({ children }: React.PropsWithChildren) => <>{children}</>,
  IntoSidebarHeaderSlot: () => null,
  SidebarHeader: () => null,
  IntoSidebarPanelExtensionPanelSlot: ({
    children,
  }: React.PropsWithChildren) => <>{children}</>,
}))
jest.mock('applets/energy/components/buildingCreation/CreationTip', () => ({
  CreationTip: () => null,
}))
jest.mock(
  'applets/energy/components/savedBuildings/EnergyLoginControls',
  () => ({ EnergyLoginControls: () => <button>Sign in through core</button> })
)
jest.mock('applets/energy/common/savedBuildings/config', () => ({
  ...jest.requireActual('applets/energy/common/savedBuildings/config'),
  getBuildingApiOrigin: () => 'https://owner.test',
}))
jest.mock('applets/energy/common/buildingCreation/config', () => ({
  getCreationCanonicalOrigin: () => 'https://public.test',
}))
jest.mock('applets/energy/common/buildingCreation/client', () => ({
  ...jest.requireActual('applets/energy/common/buildingCreation/client'),
  fetchCanonicalBuilding: jest.fn(),
}))
jest.mock('applets/energy/common/savedBuildings/client', () => ({
  ...jest.requireActual('applets/energy/common/savedBuildings/client'),
  fetchSavedBuilding: jest.fn(),
}))
jest.mock('#/common/auth/client', () => ({
  getAuthAccessTokenForSession: jest.fn(),
  verifyAuthProviderBinding: jest.fn(async () => ({
    status: 200,
    issuer: 'https://issuer.test',
    subject: 'owner',
  })),
}))
const canonical = sourceBackedSavedBuilding().base!
const feature = (key: string) => ({
  source: 'energymap_building_polygons',
  sourceLayer: 'energymap_building_polygons',
  properties: { building_key: key },
  layer: { id: 'rendered' },
})
const tolgee = Tolgee()
  .use(FormatIcu())
  .init({
    language: 'en',
    defaultNs: 'energiakartta',
    staticData: { 'en:energiakartta': en },
  })
const Form = ({
  buildingKey,
  onBack,
  onCancel,
}: {
  buildingKey: string
  onBack: () => void
  onCancel: () => void
}) => {
  const section = useCreationSection({ key: buildingKey, section: 'property' })
  return (
    <>
      <button
        onClick={() => section.edit({ set: { 'overrides.floor_area': 123 } })}
      >
        Controlled local edit
      </button>
      <output aria-label="Draft floor area">
        {section.draft?.values['overrides.floor_area']}
      </output>
      <button disabled={!section.status?.canSave} onClick={section.save}>
        Save property
      </button>
      <button onClick={onBack}>Back</button>
      <button onClick={onCancel}>Cancel</button>
    </>
  )
}
const Register = () => {
  const controller = useCreationController()
  useEffect(
    () =>
      controller?.registerSection({
        id: 'property',
        paths: ['overrides.floor_area'],
        available: true,
        validate: () => [],
        render: Form,
      }),
    [controller]
  )
  return null
}
const preparedScopes = new WeakSet()
const CaptureController = ({ settleReads }: { settleReads: boolean }) => {
  const controller = useCreationController()
  const { status, scope } = useSavedBuildings()
  useEffect(() => {
    mockController = controller
    if (settleReads && scope && !preparedScopes.has(scope)) {
      preparedScopes.add(scope)
      const observe = scope.observe
      scope.observe = async (options) => {
        const read = await observe(options)
        if (scope.detail(options.origin, options.key)?.observation !== read)
          return read
        return scope.publishSettledObservation(
          options.origin,
          options.key,
          read.result,
          readOperation('page-test-owner-operation')
        )
      }
    }
  }, [controller, scope, settleReads])
  return <output data-testid="owner-status">{status}</output>
}
const session = (status = mockStatus): AuthSessionResult => ({
  data:
    status === 'authenticated'
      ? {
          session: {
            id: 'synthetic-test-session',
            userId: 'synthetic-user',
            expiresAt: new Date(Date.now() + 60_000),
          },
          user: { id: 'synthetic-user', name: null, email: null, image: null },
        }
      : null,
  status,
  error: null,
  isLoading: status === 'loading',
  isRefetching: false,
  isAccessTokenLoading: false,
  refetch: async () => {},
})
const Harness = ({
  register = false,
  auth = session(),
  savedBuilding,
  children,
}: {
  register?: boolean
  auth?: AuthSessionResult
  savedBuilding?: React.ComponentProps<typeof EnergySavedBuildingPage>
  children?: React.ReactNode
}) => (
  <TolgeeProvider tolgee={tolgee}>
    <AppThemeProvider disableCssBaseline>
      <AuthSessionContext.Provider value={auth}>
        <SavedBuildingsProvider>
          <CreationProvider>
            <CaptureController settleReads={!savedBuilding} />
            {register && <Register />}
            {children}
            {savedBuilding ? (
              <EnergySavedBuildingPage {...savedBuilding} />
            ) : (
              <EnergyBuildingCreationPage />
            )}
          </CreationProvider>
        </SavedBuildingsProvider>
      </AuthSessionContext.Provider>
    </AppThemeProvider>
  </TolgeeProvider>
)
const originalTextEncoder = global.TextEncoder
let restoreOwnerRuntime: () => void
beforeEach(() => {
  restoreOwnerRuntime = installOwnerTestRuntime()
  global.TextEncoder = TextEncoder as typeof global.TextEncoder
  mockStatus = 'authenticated'
  mockMap.selectedFeatures = []
  mockMap.setSelectedFeatures.mockImplementation((features) => {
    mockMap.selectedFeatures = features
  })
  jest
    .mocked(searchBuildings)
    .mockReset()
    .mockImplementation(async ({ query }) => searchFixture(query))
  jest
    .mocked(fetchSavedBuilding)
    .mockReset()
    .mockRejectedValue(new SavedBuildingError('not-found', 404))
  jest.mocked(fetchCanonicalBuilding).mockResolvedValue(canonical)
  mockNavigate.mockClear()
})
afterEach(() => {
  restoreOwnerRuntime()
  global.TextEncoder = originalTextEncoder
  jest.clearAllMocks()
})
test('map candidate confirms exact key; four unavailable forms and report never imply saved completion', async () => {
  const view = render(<Harness />)
  expect(screen.getByRole('button', { name: 'Add building' })).toHaveAttribute(
    'aria-expanded',
    'true'
  )
  mockMap.selectedFeatures = [feature(canonical.building_key)]
  view.rerender(<Harness />)
  await waitFor(() =>
    expect(
      screen.getByRole('button', { name: 'Use this building' })
    ).toBeEnabled()
  )
  expect(fetchCanonicalBuilding).toHaveBeenCalledWith(
    expect.objectContaining({ buildingKey: canonical.building_key })
  )
  fireEvent.click(screen.getByRole('button', { name: 'Use this building' }))
  for (const label of [
    'Property details',
    'Heating, cooling and ventilation',
    'Electricity and water',
    'Completed renovations',
  ])
    expect(
      screen.getByRole('button', { name: new RegExp(label) })
    ).toBeDisabled()
  expect(screen.getByRole('button', { name: 'Go to form' })).toBeDisabled()
  expect(screen.getByText('The report is not available yet.')).toBeVisible()
})

test('omitted utilities leave the middle marker incomplete while the final button opens the accepted report', async () => {
  const value = renovationDocument({ facade: { completed: false } })
  const withoutUtilities = utilityDocument()
  delete value.scenario_inputs.utilities
  delete value.effective.scenario_inputs.utilities
  for (const path of UTILITIES_PROVENANCE_PATHS) {
    value.field_provenance[path] = withoutUtilities.field_provenance[path]
    value.source_availability[path] = withoutUtilities.source_availability[path]
  }
  for (const section of ['property', 'systems'] as const) {
    const status = value.input_status[section]
    status.completeness = 'complete'
    status.missing_paths = []
    status.unavailable_paths = []
  }
  const document = parseSavedBuilding({
    value,
    buildingKey: canonical.building_key,
  })
  const accepted = { document, etag: `"ub1:${document.saved_id}:1"` }
  jest.mocked(fetchSavedBuilding).mockResolvedValue(accepted)
  mockMap.selectedFeatures = [feature(canonical.building_key)]
  render(
    <Harness>
      <UtilitiesRegistration />
      <RenovationsRegistration />
    </Harness>
  )
  act(() => {
    for (const id of ['property', 'systems'] as const) {
      mockController!.registerSection({
        id,
        paths: [
          id === 'property'
            ? 'overrides.floor_area'
            : 'scenario_inputs.systems',
        ],
        available: true,
        validate: () => [],
        completion: () => accepted.document.input_status[id],
        render: () => null,
      })
    }
  })
  fireEvent.click(
    await screen.findByRole('button', { name: 'Use this building' })
  )
  const report = screen.getByRole('button', {
    name: 'Energy report and renovation recommendations',
  })
  await waitFor(() => expect(report).toBeEnabled())
  expect(screen.getByTestId('energy-creation-progress')).toHaveTextContent(
    '3/4'
  )
  expect(
    screen
      .getByRole('button', { name: 'Energy consumption details' })
      .querySelector('svg[viewBox="0 0 23 23"]')
  ).toBeNull()
  fireEvent.click(report)
  await waitFor(() =>
    expect(mockNavigate).toHaveBeenCalledWith({
      to:
        '/en/energy/saved-building?' +
        new URLSearchParams({
          building_key: canonical.building_key,
          view: 'report',
        }),
    })
  )
})

test('the mounted saved route keeps the draft after a 412, owner 404 and failed Retry, then accepts an explicit recreate', async () => {
  const document = sourceBackedSavedBuilding()
  const buildingKey = document.building_key
  const etag = `"ub1:${document.saved_id}:${document.revision}"`
  let ownerRead:
    | Awaited<ReturnType<typeof fetchSavedBuilding>>
    | SavedBuildingError = {
    document,
    etag,
  }
  jest
    .mocked(fetchSavedBuilding)
    .mockImplementation(async ({ getAccessToken }) => {
      await getAccessToken()
      if (ownerRead instanceof SavedBuildingError) throw ownerRead
      return ownerRead
    })
  jest.mocked(getAuthAccessTokenForSession).mockResolvedValue({
    ok: true,
    accessToken: 'synthetic',
    accessTokenExpiresAt: null,
    scopes: [],
  })
  const originalFetch = global.fetch
  const write = jest.fn<ReturnType<typeof fetch>, Parameters<typeof fetch>>()
  global.fetch = write
  try {
    render(
      <Harness register savedBuilding={{ buildingKey, section: 'property' }} />
    )
    fireEvent.click(
      await screen.findByRole('button', { name: 'Controlled local edit' })
    )
    const save = screen.getByRole('button', { name: 'Save property' })
    expect(save).toBeEnabled()
    const saveAndSettle = async () => {
      const saveSection = jest.spyOn(mockController!, 'saveSection')
      try {
        await act(async () => {
          fireEvent.click(save)
          await saveSection.mock.results[0].value
        })
      } finally {
        saveSection.mockRestore()
      }
    }
    write.mockResolvedValueOnce({
      status: 412,
      headers: {
        get: (name: string) => (name === 'Cache-Control' ? 'no-store' : null),
      },
      clone() {
        return this
      },
      json: async () => ({ detail: { code: 'precondition_failed' } }),
    } as Response)
    ownerRead = new SavedBuildingError('not-found', 404)
    await saveAndSettle()
    const keepEdits = () =>
      screen.getByRole('button', { name: 'Keep local edits' })
    const reportAction = () =>
      screen.queryByRole('button', {
        name: 'Energy report and renovation recommendations',
      })
    expect(keepEdits()).toBeEnabled()
    expect(screen.getByText(/No saved building was observed/)).toBeVisible()
    expect(screen.getByText(/unavailable to this account/)).toBeVisible()
    expect(save).toBeDisabled()
    expect(write).toHaveBeenCalledTimes(1)
    expect(write.mock.calls[0][1]).toMatchObject({
      method: 'PATCH',
      headers: { 'If-Match': etag },
    })

    ownerRead = new SavedBuildingError('network')
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
    expect(await screen.findByText(/Could not reach/)).toBeVisible()
    expect(screen.getByLabelText('Draft floor area')).toHaveTextContent('123')
    expect(
      screen.getByRole('button', { name: 'Read current saved state' })
    ).toBeEnabled()
    expect(keepEdits()).toBeDisabled()
    expect(save).toBeDisabled()
    expect(reportAction()).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Back' }))
    expect(await screen.findByRole('dialog')).toBeVisible()
    fireEvent.click(screen.getByRole('button', { name: 'Stay here' }))

    ownerRead = new SavedBuildingError('not-found', 404)
    fireEvent.click(
      screen.getByRole('button', { name: 'Read current saved state' })
    )
    await waitFor(() => expect(keepEdits()).toBeEnabled())
    expect(screen.getByText(/No saved building was observed/)).toBeVisible()
    fireEvent.click(keepEdits())
    await waitFor(() => expect(save).toBeEnabled())
    expect(screen.getByLabelText('Draft floor area')).toHaveTextContent('123')
    expect(reportAction()).toBeNull()
    expect(write).toHaveBeenCalledTimes(1)

    const created = parseSavedBuilding({
      buildingKey,
      value: {
        ...document,
        saved_id: '00000000-0000-0000-0000-000000000002',
        revision: 1,
        display_name: null,
        overrides: { floor_area: 123 },
        scenario_inputs: {},
        effective: {
          ...document.effective,
          details: { ...document.base!.details, floor_area: 123 },
          scenario_inputs: {},
        },
      },
    })
    const createdTag = `"ub1:${created.saved_id}:1"`
    write.mockResolvedValueOnce({
      status: 201,
      headers: {
        get: (name: string) =>
          name.toLowerCase() === 'cache-control' ? 'no-store' : createdTag,
      },
      json: async () => created,
    } as Response)
    ownerRead = { document: created, etag: createdTag }
    await saveAndSettle()
    expect(mockController?.get(buildingKey)).toMatchObject({
      mutation: 'accepted',
      baselineStatus: 'present',
      baseline: {
        etag: createdTag,
        document: { saved_id: created.saved_id, revision: 1 },
      },
      error: null,
    })
    expect(write).toHaveBeenCalledTimes(2)
    const recreate = write.mock.calls[1][1]
    expect(recreate?.method).toBe('PUT')
    expect(recreate?.headers).toMatchObject({ 'If-None-Match': '*' })
    expect(dirtyPaths(mockController!.get(buildingKey)!)).toEqual([])
    expect(save).toBeDisabled()
    expect(reportAction()).toBeEnabled()
  } finally {
    if (originalFetch) global.fetch = originalFetch
    else Reflect.deleteProperty(globalThis, 'fetch')
  }
})
test('controlled registered section uses actual shell/back and shared route-exit guard', async () => {
  const view = render(<Harness register />)
  mockMap.selectedFeatures = [feature(canonical.building_key)]
  view.rerender(<Harness register />)
  await waitFor(() =>
    expect(
      screen.getByRole('button', { name: 'Use this building' })
    ).toBeEnabled()
  )
  fireEvent.click(screen.getByRole('button', { name: 'Use this building' }))
  fireEvent.click(screen.getByRole('button', { name: '1. Property details' }))
  fireEvent.click(screen.getByRole('button', { name: 'Controlled local edit' }))
  fireEvent.click(screen.getByRole('button', { name: 'Back', exact: true }))
  let decision!: Promise<boolean>
  act(() => {
    decision = mockBlock()
  })
  expect(await screen.findByRole('dialog')).toBeVisible()
  fireEvent.click(screen.getByRole('button', { name: 'Stay here' }))
  await expect(decision).resolves.toBe(true)
  act(() => {
    decision = mockBlock()
  })
  fireEvent.click(
    await screen.findByRole('button', { name: 'Discard changes and continue' })
  )
  await expect(decision).resolves.toBe(false)
})
test('signed-out direct entry keeps public selection available and core login gate explicit', async () => {
  mockStatus = 'unauthenticated'
  render(<Harness />)
  expect(
    screen.getByRole('button', { name: 'Sign in through core' })
  ).toBeVisible()
  expect(screen.getByRole('button', { name: 'Select on map' })).toBeEnabled()
  await act(async () => {})
})
test.each(['entry-loading', 'interrupted-read'] as const)(
  '%s retains the unconfirmed public polygon and confirms it when the session is ready',
  async (scenario) => {
    const originalFetch = global.fetch
    global.fetch = jest.fn()
    let finishOld: ((value: typeof canonical) => void) | undefined
    if (scenario === 'interrupted-read')
      jest.mocked(fetchCanonicalBuilding).mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            finishOld = resolve
          })
      )
    else mockStatus = 'loading'
    const polygon = feature(canonical.building_key)
    mockMap.selectedFeatures = [polygon]
    const view = render(<Harness />)
    try {
      if (scenario === 'interrupted-read') {
        await waitFor(() =>
          expect(fetchCanonicalBuilding).toHaveBeenCalledTimes(1)
        )
        mockStatus = 'loading'
        view.rerender(<Harness />)
      } else expect(fetchCanonicalBuilding).not.toHaveBeenCalled()
      expect(mockMap.selectedFeatures).toEqual([polygon])
      expect(fetchSavedBuilding).not.toHaveBeenCalled()
      mockStatus = 'authenticated'
      view.rerender(<Harness />)
      await waitFor(() =>
        expect(
          screen.getByRole('button', { name: 'Use this building' })
        ).toBeEnabled()
      )
      const controller = mockController!
      expect(controller.get(canonical.building_key)).toBeDefined()
      await act(async () =>
        finishOld?.({ ...canonical, building_key: 'obsolete' })
      )
      expect(controller.get('obsolete')).toBeUndefined()
      expect(mockMap.selectedFeatures).toEqual([polygon])
      expect(fetchCanonicalBuilding).toHaveBeenCalledTimes(
        scenario === 'entry-loading' ? 1 : 2
      )
      expect(global.fetch).not.toHaveBeenCalled()
    } finally {
      view.unmount()
      global.fetch = originalFetch
    }
  }
)
test.each(['absent', 'present'] as const)(
  'same-session recovery restarts an abandoned %s baseline read and permits an explicit section save',
  async (baselineStatus) => {
    let finish!: () => void
    jest.mocked(fetchSavedBuilding).mockImplementationOnce(
      () =>
        new Promise((_, reject) => {
          finish = () => reject(new SavedBuildingError('not-found', 404))
        })
    )
    const view = render(<Harness register />)
    mockMap.selectedFeatures = [feature(canonical.building_key)]
    view.rerender(<Harness register />)
    await waitFor(() => expect(fetchSavedBuilding).toHaveBeenCalledTimes(1))
    const controller = mockController!
    const key = canonical.building_key
    act(() => {
      controller.editSection({
        key,
        section: 'property',
        intent: { set: { 'overrides.floor_area': 123 } },
      })
    })
    // Re-confirmation while the first read is active must not duplicate it.
    act(() => {
      controller.confirm(canonical)
    })
    expect(fetchSavedBuilding).toHaveBeenCalledTimes(1)
    mockStatus = 'loading'
    view.rerender(<Harness register />)
    expect(mockController).toBeNull()
    expect(screen.getByTestId('owner-status')).toHaveTextContent('loading')
    await act(async () => {
      finish()
    })
    expect(controller.get(key)!.baselineStatus).toBe('loading')
    await expect(
      controller.saveSection({ key, section: 'property' })
    ).rejects.toThrow()

    const baseline = sourceBackedSavedBuilding()
    baseline.display_name = null
    baseline.overrides = { ventilation_description: 'accepted sibling note' }
    baseline.scenario_inputs = {}
    baseline.effective.details.ventilation_description = 'accepted sibling note'
    baseline.field_provenance['details.ventilation_description'] = {
      origin: 'user',
      status: 'available',
      is_override: true,
    }
    baseline.revision = 2
    let resolveBaseline!: () => void
    jest.mocked(fetchSavedBuilding).mockImplementationOnce(
      () =>
        new Promise((resolve, reject) => {
          resolveBaseline = () =>
            baselineStatus === 'absent'
              ? reject(new SavedBuildingError('not-found', 404))
              : resolve({
                  document: baseline,
                  etag: `"ub1:${baseline.saved_id}:2"`,
                })
        })
    )
    mockStatus = 'authenticated'
    view.rerender(<Harness register />)
    expect(mockController).toBe(controller)
    await waitFor(() => expect(fetchSavedBuilding).toHaveBeenCalledTimes(2))
    expect(controller.get(key)!.baselineStatus).toBe('loading')
    expect(controller.get(key)!.values['overrides.floor_area']).toBe(123)
    await expect(
      controller.saveSection({ key, section: 'property' })
    ).rejects.toThrow('Draft is not saveable')
    await act(async () => {
      resolveBaseline()
    })
    expect(controller.get(key)!.baselineStatus).toBe(baselineStatus)
    expect(controller.get(key)!.values['overrides.floor_area']).toBe(123)
    expect(
      sectionStatus(controller.get(key)!, controller.registration('property'))
    ).toMatchObject({
      dirty: true,
      touched: true,
      saved: false,
    })

    const saved = sourceBackedSavedBuilding()
    saved.display_name = null
    saved.overrides = {
      ...(baselineStatus === 'present' ? baseline.overrides : {}),
      floor_area: 123,
    }
    saved.scenario_inputs = {}
    saved.effective.details = { ...canonical.details, ...saved.overrides }
    saved.field_provenance = { ...baseline.field_provenance }
    saved.revision = baselineStatus === 'present' ? 3 : 1
    const originalFetch = global.fetch
    const originalEncoder = global.TextEncoder
    global.TextEncoder = TextEncoder as typeof global.TextEncoder
    global.fetch = jest.fn().mockResolvedValue({
      status: baselineStatus === 'present' ? 200 : 201,
      headers: {
        get: (name: string) =>
          name.toLowerCase() === 'cache-control'
            ? 'no-store'
            : `"ub1:${saved.saved_id}:${saved.revision}"`,
      },
      json: async () => saved,
    })
    jest.mocked(getAuthAccessTokenForSession).mockResolvedValue({
      ok: true,
      accessToken: 'synthetic',
      accessTokenExpiresAt: null,
      scopes: [],
    })
    if (baselineStatus === 'absent')
      jest.mocked(fetchSavedBuilding).mockResolvedValueOnce({
        document: saved,
        etag: `"ub1:${saved.saved_id}:${saved.revision}"`,
      })
    try {
      await act(async () => {
        await controller.saveSection({ key, section: 'property' })
      })
      expect(fetch).toHaveBeenCalledWith(
        expect.any(String),
        expect.objectContaining({
          method: baselineStatus === 'present' ? 'PATCH' : 'PUT',
          headers: expect.objectContaining(
            baselineStatus === 'present'
              ? { 'If-Match': `"ub1:${baseline.saved_id}:2"` }
              : { 'If-None-Match': '*' }
          ),
        })
      )
      expect(controller.get(key)!.mutation).toBe('accepted')
      expect(controller.get(key)!.baseline!.document.overrides).toEqual(
        saved.overrides
      )
      expect(
        sectionStatus(controller.get(key)!, controller.registration('property'))
      ).toMatchObject({
        dirty: false,
        touched: true,
        saved: true,
      })
    } finally {
      global.fetch = originalFetch
      global.TextEncoder = originalEncoder
    }
  }
)
test('same-session recovery keeps a still-active owner read instead of starting another', async () => {
  let finish!: () => void
  jest.mocked(fetchSavedBuilding).mockImplementationOnce(
    () =>
      new Promise((_, reject) => {
        finish = () => reject(new SavedBuildingError('not-found', 404))
      })
  )
  const view = render(<Harness register />)
  mockMap.selectedFeatures = [feature(canonical.building_key)]
  view.rerender(<Harness register />)
  await waitFor(() => expect(fetchSavedBuilding).toHaveBeenCalledTimes(1))
  const controller = mockController!
  mockStatus = 'loading'
  view.rerender(<Harness register />)
  expect(mockController).toBeNull()
  mockStatus = 'authenticated'
  view.rerender(<Harness register />)
  expect(mockController).toBe(controller)
  expect(fetchSavedBuilding).toHaveBeenCalledTimes(1)
  await act(async () => {
    finish()
  })
  expect(controller.get(canonical.building_key)!.baselineStatus).toBe('absent')
})
test.each(['sign-out', 'session-change'] as const)(
  '%s purges a draft and fences an owner response interrupted by loading',
  async (change) => {
    let finish!: () => void
    jest.mocked(fetchSavedBuilding).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          const document = sourceBackedSavedBuilding()
          finish = () =>
            resolve({
              document,
              etag: `"ub1:${document.saved_id}:${document.revision}"`,
            })
        })
    )
    const view = render(<Harness register />)
    mockMap.selectedFeatures = [feature(canonical.building_key)]
    view.rerender(<Harness register />)
    await waitFor(() => expect(fetchSavedBuilding).toHaveBeenCalledTimes(1))
    const controller = mockController!
    const key = canonical.building_key
    act(() =>
      controller.editSection({
        key,
        section: 'property',
        intent: { set: { 'overrides.floor_area': 123 } },
      })
    )
    mockStatus = 'loading'
    view.rerender(<Harness register />)
    expect(mockController).toBeNull()
    const next = session('authenticated')
    if (change === 'sign-out') {
      next.status = 'unauthenticated'
      next.data = null
    } else {
      next.status = 'authenticated'
      next.data!.session.id = 'changed-session'
    }
    view.rerender(<Harness register auth={next} />)
    expect(controller.get(key)).toBeUndefined()
    await act(async () => {
      finish()
    })
    expect(controller.get(key)).toBeUndefined()
    expect(mockController).not.toBe(controller)
    expect(
      mockController?.get(key)?.values['overrides.floor_area']
    ).toBeUndefined()
  }
)
test.each(['saved', 'discarded', 'reverted'] as const)(
  'actual recovery action keeps only dirty intent after a %s sibling edit',
  async (previousEdit) => {
    const view = render(<Harness register />)
    mockMap.selectedFeatures = [feature(canonical.building_key)]
    view.rerender(<Harness register />)
    fireEvent.click(
      await screen.findByRole('button', { name: 'Use this building' })
    )
    const controller = mockController!
    const key = canonical.building_key
    const document = sourceBackedSavedBuilding()
    document.display_name = null
    document.overrides = { floor_area: 25 }
    document.scenario_inputs = {}
    document.revision = 1
    document.effective.details.floor_area = 25
    const originalFetch = global.fetch
    const originalEncoder = global.TextEncoder
    global.TextEncoder = TextEncoder as typeof global.TextEncoder
    global.fetch = jest.fn().mockResolvedValue({
      status: 201,
      headers: {
        get: (name: string) =>
          name.toLowerCase() === 'cache-control'
            ? 'no-store'
            : `"ub1:${document.saved_id}:1"`,
      },
      json: async () => document,
    })
    jest.mocked(getAuthAccessTokenForSession).mockResolvedValue({
      ok: true,
      accessToken: 'synthetic',
      accessTokenExpiresAt: null,
      scopes: [],
    })
    try {
      await act(async () => {
        controller.registerSection({
          id: 'systems',
          paths: ['overrides.ventilation_description'],
          available: true,
          validate: () => [],
          render: () => null,
        })
        controller.editSection({
          key,
          section: 'property',
          intent: { set: { 'overrides.floor_area': 25 } },
        })
        jest.mocked(fetchSavedBuilding).mockResolvedValueOnce({
          document,
          etag: `"ub1:${document.saved_id}:1"`,
        })
        await controller.saveSection({ key, section: 'property' })
        expect(controller.get(key)!.mutation).toBe('accepted')
        if (previousEdit !== 'saved') {
          controller.editSection({
            key,
            section: 'property',
            intent: { set: { 'overrides.floor_area': 30 } },
          })
          if (previousEdit === 'discarded')
            controller.discardSectionEdits({ key, section: 'property' })
          else
            controller.editSection({
              key,
              section: 'property',
              intent: { set: { 'overrides.floor_area': 25 } },
            })
        }
        controller.editSection({
          key,
          section: 'systems',
          intent: {
            set: { 'overrides.ventilation_description': 'keep this note' },
          },
        })
        jest.mocked(fetch).mockResolvedValueOnce({
          status: 412,
          headers: {
            get: (name: string) =>
              name.toLowerCase() === 'cache-control' ? 'no-store' : null,
          },
          clone() {
            return this
          },
          json: async () => ({ detail: { code: 'precondition_failed' } }),
        } as never)
        await controller.saveSection({ key, section: 'systems' })
        const current = {
          ...document,
          revision: 2,
          overrides: { floor_area: 50 },
          effective: {
            ...document.effective,
            details: { ...document.effective.details, floor_area: 50 },
          },
        }
        jest.mocked(fetchSavedBuilding).mockResolvedValueOnce({
          document: current,
          etag: `"ub1:${document.saved_id}:2"`,
        })
        await controller.reloadForReconciliation(key)
      })
      const reconcile = jest.spyOn(controller, 'reconcile')
      fireEvent.click(screen.getByRole('button', { name: 'Keep local edits' }))
      expect(reconcile).toHaveBeenCalledWith({
        key,
        keepEdits: ['overrides.ventilation_description'],
      })
      await waitFor(() =>
        expect(controller.get(key)!.values).toMatchObject({
          'overrides.floor_area': 50,
          'overrides.ventilation_description': 'keep this note',
        })
      )
      expect(
        sectionStatus(controller.get(key)!, controller.registration('property'))
          .dirty
      ).toBe(false)
      reconcile.mockRestore()
    } finally {
      global.fetch = originalFetch
      global.TextEncoder = originalEncoder
    }
  }
)

const search = async (probe: BuildingProbe = 'address', text = 'Koekatu 1') => {
  if (probe !== 'address')
    fireEvent.change(screen.getByLabelText('Identifier type'), {
      target: { value: probe },
    })
  const labels = {
    address: 'Building address',
    property_identifier: 'Property identifier',
    permanent_building_identifier: 'Permanent building identifier',
  }
  fireEvent.change(screen.getByLabelText(labels[probe], { exact: true }), {
    target: { value: text },
  })
  fireEvent.keyDown(screen.getByLabelText(labels[probe], { exact: true }), {
    key: 'Enter',
  })
  await screen.findByRole('button', { name: /Choose and confirm building/ })
}
const choose = async () => {
  await act(async () => {
    fireEvent.click(
      screen.getByRole('button', { name: /Choose and confirm building/ })
    )
  })
}
const selectA = async (view: ReturnType<typeof render>) => {
  mockMap.selectedFeatures = [feature(canonical.building_key)]
  view.rerender(<Harness register />)
  await waitFor(() =>
    expect(mockController?.get(canonical.building_key)).toBeDefined()
  )
  await act(async () => {})
}
const dirtyA = () =>
  act(() => {
    mockController!.editSection({
      key: canonical.building_key,
      section: 'property',
      intent: { set: { 'overrides.floor_area': 123 } },
    })
    mockController!.editBuffer({
      key: canonical.building_key,
      section: 'property',
      path: 'overrides.floor_area',
      raw: 'invalid raw',
    })
  })
test('deselecting the first polygon retires loading and ignores its late confirmation', async () => {
  let finish!: (value: typeof canonical) => void
  jest.mocked(fetchCanonicalBuilding).mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve
      })
  )
  const view = render(<Harness register />)
  mockMap.selectedFeatures = [feature(canonical.building_key)]
  view.rerender(<Harness register />)
  expect(await screen.findByText('Confirming building…')).toBeVisible()
  const signal = jest.mocked(fetchCanonicalBuilding).mock.calls[0][0].signal!

  mockMap.selectedFeatures = []
  view.rerender(<Harness register />)
  expect(signal.aborted).toBe(true)
  expect(screen.queryByText('Confirming building…')).not.toBeInTheDocument()
  expect(mockController!.get(canonical.building_key)).toBeUndefined()

  // The transport ignores abort; cancellation must also fence its result.
  await act(async () => finish(canonical))
  expect(screen.queryByText('Confirming building…')).not.toBeInTheDocument()
  expect(mockMap.selectedFeatures).toEqual([])
  expect(mockController!.get(canonical.building_key)).toBeUndefined()
  expect(fetchSavedBuilding).not.toHaveBeenCalled()
  expect(
    screen.queryByRole('button', { name: 'Use this building' })
  ).not.toBeInTheDocument()
})
test('staying after route departure retires B confirmation and preserves dirty A', async () => {
  const view = render(<Harness register />)
  await selectA(view)
  dirtyA()
  const controller = mockController!
  const entry = controller.get(canonical.building_key)
  await search()
  let finish!: (value: typeof canonical) => void
  jest.mocked(fetchCanonicalBuilding).mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve
      })
  )
  await choose()
  expect(screen.getByText('Confirming building…')).toBeVisible()
  const signal = jest.mocked(fetchCanonicalBuilding).mock.calls[1][0].signal!

  let decision!: Promise<boolean>
  act(() => {
    decision = mockBlock()
  })
  fireEvent.click(await screen.findByRole('button', { name: 'Stay here' }))
  await act(async () => expect(await decision).toBe(true))
  expect(signal.aborted).toBe(true)
  expect(screen.queryByText('Confirming building…')).not.toBeInTheDocument()

  await act(async () => finish({ ...canonical, building_key: 'B-1' }))
  expect(screen.queryByText('Confirming building…')).not.toBeInTheDocument()
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  expect(
    screen.getByText(new RegExp(`: ${canonical.building_key}$`))
  ).toBeVisible()
  expect(controller.get(canonical.building_key)).toBe(entry)
  expect(controller.get('B-1')).toBeUndefined()
  expect(mockMap.selectedFeatures).toEqual([feature(canonical.building_key)])
})
test.each([
  ['address', 'Koekatu 1'],
  ['property_identifier', '00123456789012'],
  ['permanent_building_identifier', ' 001Å/% '],
] as const)(
  '%s requires explicit choice and independently confirms the exact key with the public origin',
  async (probe, text) => {
    render(<Harness />)
    await search(probe, text)
    expect(searchBuildings).toHaveBeenCalledWith(
      expect.objectContaining({ query: { probe, text } })
    )
    expect(fetchCanonicalBuilding).not.toHaveBeenCalled()
    jest
      .mocked(fetchCanonicalBuilding)
      .mockResolvedValueOnce({ ...canonical, building_key: 'B-1' })
    await choose()
    await waitFor(() => expect(mockController?.get('B-1')).toBeDefined())
    expect(fetchCanonicalBuilding).toHaveBeenCalledWith(
      expect.objectContaining({
        origin: 'https://public.test',
        buildingKey: 'B-1',
      })
    )
  }
)
test('mode values remain separate and invalid exact identifier never dispatches', async () => {
  render(<Harness />)
  fireEvent.change(
    screen.getByLabelText('Property identifier', { exact: true }),
    { target: { value: '0012' } }
  )
  fireEvent.click(
    screen.getByRole('button', { name: 'Search by property identifier' })
  )
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'exactly 14 digits'
  )
  expect(searchBuildings).not.toHaveBeenCalled()
  fireEvent.change(screen.getByLabelText('Identifier type'), {
    target: { value: 'permanent_building_identifier' },
  })
  expect(
    screen.getByLabelText('Permanent building identifier', { exact: true })
  ).toHaveValue('')
  fireEvent.change(screen.getByLabelText('Identifier type'), {
    target: { value: 'property_identifier' },
  })
  expect(
    screen.getByLabelText('Property identifier', { exact: true })
  ).toHaveValue('0012')
})
test('reverse discovery responses including ignored abort cannot populate new input', async () => {
  let finish!: (value: ReturnType<typeof searchFixture>) => void
  jest.mocked(searchBuildings).mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve
      })
  )
  render(<Harness />)
  const input = screen.getByLabelText('Building address')
  fireEvent.change(input, { target: { value: 'Old address' } })
  fireEvent.keyDown(input, { key: 'Enter' })
  await search('address', 'Current address')
  const old = searchFixture()
  old.results[0].label.text = 'OBSOLETE RESULT'
  await act(async () => finish(old))
  expect(screen.queryByText('OBSOLETE RESULT')).not.toBeInTheDocument()
  expect(input).toHaveValue('Current address')
})
test('same-label different buildings remain distinct; dismiss never confirms', async () => {
  const page = searchFixture()
  page.results.push({ ...page.results[0], building_key: 'different-key' })
  jest.mocked(searchBuildings).mockResolvedValueOnce(page)
  render(<Harness />)
  const input = screen.getByLabelText('Building address')
  fireEvent.change(input, { target: { value: 'Koekatu 1' } })
  fireEvent.keyDown(input, { key: 'Enter' })
  await waitFor(() =>
    expect(
      screen.getAllByRole('button', { name: /Choose and confirm building/ })
    ).toHaveLength(2)
  )
  fireEvent.click(
    screen.getByRole('button', { name: 'Dismiss search results' })
  )
  expect(input).toHaveFocus()
  expect(fetchCanonicalBuilding).not.toHaveBeenCalled()
})
test.each([
  'missing',
  'ambiguous',
  'unavailable',
  'contract',
  'network',
] as const)(
  'canonical %s preserves confirmed A, draft buffers and highlight',
  async (kind) => {
    const view = render(<Harness register />)
    await selectA(view)
    dirtyA()
    const entry = mockController!.get(canonical.building_key)!
    await search()
    jest
      .mocked(fetchCanonicalBuilding)
      .mockRejectedValueOnce(new CreationError(kind))
    await choose()
    await waitFor(() => expect(screen.getByRole('alert')).toBeVisible())
    expect(mockController!.get(canonical.building_key)).toBe(entry)
    expect(mockMap.selectedFeatures).toEqual([feature(canonical.building_key)])
    expect(mockController!.get('B-1')).toBeUndefined()
  }
)
test('same-key lookup converges without discarding edits or resetting NodeFlow', async () => {
  const view = render(<Harness register />)
  await selectA(view)
  dirtyA()
  const page = searchFixture()
  page.results[0].building_key = canonical.building_key
  jest.mocked(searchBuildings).mockResolvedValueOnce(page)
  const before = mockController!.get(canonical.building_key)!
  await search()
  await choose()
  await waitFor(() => expect(fetchCanonicalBuilding).toHaveBeenCalledTimes(2))
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  expect(mockController!.get(canonical.building_key)!.buffers).toEqual(
    before.buffers
  )
  expect(mockController!.get(canonical.building_key)!.values).toEqual(
    before.values
  )
  expect(mockController!.get(canonical.building_key)!.baseline).toBe(
    before.baseline
  )
})
test('new input invalidates a pending discard decision before it can touch A', async () => {
  const view = render(<Harness register />)
  await selectA(view)
  dirtyA()
  await search()
  jest
    .mocked(fetchCanonicalBuilding)
    .mockResolvedValueOnce({ ...canonical, building_key: 'B-1' })
  await choose()
  await screen.findByRole('dialog')
  const entry = mockController!.get(canonical.building_key)
  // A newer map intent is possible even while the discard decision is pending.
  let finish!: (value: typeof canonical) => void
  jest.mocked(fetchCanonicalBuilding).mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve
      })
  )
  mockMap.selectedFeatures = [feature('C')]
  view.rerender(<Harness register />)
  await waitFor(() =>
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  )
  expect(mockController!.get(canonical.building_key)).toBe(entry)
  expect(mockController!.get('B-1')).toBeUndefined()
  await act(async () => finish({ ...canonical, building_key: 'C' }))
  const stay = await screen.findByRole('button', { name: 'Stay here' })
  await act(async () => fireEvent.click(stay))
  expect(mockController!.get(canonical.building_key)).toBe(entry)
}, 15000)
test('map beats delayed lookup confirmation even when the transport ignores abort', async () => {
  const view = render(<Harness register />)
  await selectA(view)
  await search()
  let finish!: (value: typeof canonical) => void
  jest.mocked(fetchCanonicalBuilding).mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve
      })
  )
  await choose()
  jest
    .mocked(fetchCanonicalBuilding)
    .mockResolvedValueOnce({ ...canonical, building_key: 'C' })
  mockMap.selectedFeatures = [feature('C')]
  view.rerender(<Harness register />)
  await waitFor(() => expect(mockController!.get('C')).toBeDefined())
  await act(async () => finish({ ...canonical, building_key: 'B-1' }))
  expect(mockController!.get('B-1')).toBeUndefined()
  expect(screen.getByText(/: C$/)).toBeVisible()
})
test('no-match and service errors preserve confirmed edits and do not call confirmation', async () => {
  const view = render(<Harness register />)
  await selectA(view)
  dirtyA()
  const entry = mockController!.get(canonical.building_key)
  const empty = searchFixture()
  empty.results = []
  empty.outcome = 'no_match_in_scope'
  jest
    .mocked(searchBuildings)
    .mockResolvedValueOnce(empty)
    .mockRejectedValueOnce(new SearchError('unavailable'))
  const input = screen.getByLabelText('Building address')
  fireEvent.change(input, { target: { value: 'No match' } })
  fireEvent.keyDown(input, { key: 'Enter' })
  expect(
    await screen.findByText('No matches in the searched source scope.')
  ).toBeVisible()
  fireEvent.keyDown(input, { key: 'Enter' })
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'currently unavailable'
  )
  expect(mockController!.get(canonical.building_key)).toBe(entry)
  expect(fetchCanonicalBuilding).toHaveBeenCalledTimes(1)
})
test('edited query retires a pending next page and repeats the frozen opaque cursor unchanged', async () => {
  const page = searchFixture()
  page.pagination.has_more = true
  page.pagination.next_cursor = 'opaque.next'
  page.pagination.total_retained = 2
  let finish!: (page: ReturnType<typeof searchFixture>) => void
  jest
    .mocked(searchBuildings)
    .mockResolvedValueOnce(page)
    .mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve
        })
    )
  render(<Harness />)
  await search()
  fireEvent.click(screen.getByRole('button', { name: 'Next results page' }))
  expect(searchBuildings).toHaveBeenLastCalledWith(
    expect.objectContaining({
      query: { probe: 'address', text: 'Koekatu 1' },
      previous: page,
    })
  )
  fireEvent.change(screen.getByLabelText('Building address'), {
    target: { value: 'Changed query' },
  })
  await act(async () => finish(searchFixture()))
  expect(
    screen.queryByRole('button', { name: /Choose and confirm building/ })
  ).not.toBeInTheDocument()
  expect(fetchCanonicalBuilding).not.toHaveBeenCalled()
})
test('lookup beats an older map confirmation that ignores abort', async () => {
  const view = render(<Harness register />)
  await selectA(view)
  let finish!: (value: typeof canonical) => void
  jest.mocked(fetchCanonicalBuilding).mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve
      })
  )
  mockMap.selectedFeatures = [feature('C')]
  view.rerender(<Harness register />)
  await search()
  jest
    .mocked(fetchCanonicalBuilding)
    .mockResolvedValueOnce({ ...canonical, building_key: 'B-1' })
  await choose()
  await waitFor(() => expect(mockController!.get('B-1')).toBeDefined())
  await act(async () => finish({ ...canonical, building_key: 'C' }))
  expect(mockController!.get('C')).toBeUndefined()
})
test.each([
  'same-session',
  'replacement-session',
  'replacement-account',
] as const)(
  '%s fences pending canonical lookup before draft admission',
  async (change) => {
    const view = render(<Harness register />)
    await selectA(view)
    dirtyA()
    const old = mockController!
    await search()
    let finish!: (value: typeof canonical) => void
    jest.mocked(fetchCanonicalBuilding).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve
        })
    )
    await choose()
    mockStatus = 'loading'
    view.rerender(<Harness register />)
    const next = session('authenticated')
    if (change !== 'same-session') next.data!.session.id = 'replacement-session'
    if (change === 'replacement-account') {
      next.data!.session.userId = 'replacement-user'
      next.data!.user.id = 'replacement-user'
    }
    mockStatus = 'authenticated'
    view.rerender(<Harness register auth={next} />)
    // Resolve only after the replacement scope is live; the mock ignores abort.
    await act(async () => finish({ ...canonical, building_key: 'B-1' }))
    expect(mockController!.get('B-1')).toBeUndefined()
    expect(old.get('B-1')).toBeUndefined()
    if (change === 'same-session') {
      expect(mockController).toBe(old)
      expect(old.get(canonical.building_key)!.buffers).toBeDefined()
    } else {
      expect(mockController).not.toBe(old)
      expect(old.get(canonical.building_key)).toBeUndefined()
      expect(mockController!.get(canonical.building_key)!.buffers).toEqual({})
    }
  }
)
