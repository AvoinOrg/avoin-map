// These suites intentionally exercise the frozen older-service representation.
jest.mock('applets/energy/common/savedBuildings/hvacCatalog', () => ({
  ...jest.requireActual('applets/energy/common/savedBuildings/hvacCatalog'),
  fetchHvacCatalog: jest.fn(async () => null),
}))
import React, { useEffect } from 'react'
import { TextEncoder } from 'node:util'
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
  sectionStatus,
  type CreationController,
} from 'applets/energy/common/buildingCreation/controller'
import { personalV2SavedBuilding as sourceBackedSavedBuilding } from 'applets/energy/common/savedBuildings/__fixtures__/documents'
import EnergyBuildingCreationPage from './EnergyBuildingCreationPage'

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
jest.mock('#/common/navigation/appRouteLinks', () => ({
  AppRouteLink: ({ children }: React.PropsWithChildren) => (
    <a href="#saved">{children}</a>
  ),
  useAppRouteHrefBuilder: () => () => '/en/energy/saved-buildings',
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
jest.mock('applets/energy/common/buildingCreation/client', () => ({
  ...jest.requireActual('applets/energy/common/buildingCreation/client'),
  fetchCanonicalBuilding: jest.fn(),
}))
jest.mock('applets/energy/common/savedBuildings/client', () => ({
  fetchSavedBuilding: jest.fn(),
}))
jest.mock('#/common/auth/client', () => ({
  getAuthAccessTokenForSession: jest.fn(),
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
const CaptureController = () => {
  const controller = useCreationController()
  const { status } = useSavedBuildings()
  useEffect(() => {
    mockController = controller
  }, [controller])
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
}: {
  register?: boolean
  auth?: AuthSessionResult
}) => (
  <TolgeeProvider tolgee={tolgee}>
    <AppThemeProvider disableCssBaseline>
      <AuthSessionContext.Provider value={auth}>
        <SavedBuildingsProvider>
          <CreationProvider>
            <CaptureController />
            {register && <Register />}
            <EnergyBuildingCreationPage />
          </CreationProvider>
        </SavedBuildingsProvider>
      </AuthSessionContext.Provider>
    </AppThemeProvider>
  </TolgeeProvider>
)
const originalTextEncoder = global.TextEncoder
beforeEach(() => {
  global.TextEncoder = TextEncoder as typeof global.TextEncoder
  mockStatus = 'authenticated'
  mockMap.selectedFeatures = []
  jest
    .mocked(fetchSavedBuilding)
    .mockReset()
    .mockRejectedValue(new SavedBuildingError('not-found', 404))
  jest.mocked(fetchCanonicalBuilding).mockResolvedValue(canonical)
  mockNavigate.mockClear()
})
afterEach(() => {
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
      headers: { get: () => `"ub1:${saved.saved_id}:${saved.revision}"` },
      json: async () => saved,
    })
    jest.mocked(getAuthAccessTokenForSession).mockResolvedValue({
      ok: true,
      accessToken: 'synthetic',
      accessTokenExpiresAt: null,
      scopes: [],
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
      headers: { get: () => `"ub1:${document.saved_id}:1"` },
      json: async () => document,
    })
    jest.mocked(getAuthAccessTokenForSession).mockResolvedValue({
      ok: true,
      accessToken: 'synthetic',
      expiresAt: null,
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
          headers: { get: () => null },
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
      expect(controller.get(key)!.values).toMatchObject({
        'overrides.floor_area': 50,
        'overrides.ventilation_description': 'keep this note',
      })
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
