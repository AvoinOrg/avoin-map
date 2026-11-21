// These suites intentionally exercise the frozen older-service representation.
jest.mock('applets/energy/common/savedBuildings/hvacCatalog', () => ({
  ...jest.requireActual('applets/energy/common/savedBuildings/hvacCatalog'),
  fetchHvacCatalog: jest.fn(async () => null),
}))
// Preserve the v2 request/response contract of these historical regressions.
// Production v5 selection is covered by representation/utilities tests.
jest.mock('applets/energy/common/savedBuildings/representation', () => {
  const actual = jest.requireActual(
    'applets/energy/common/savedBuildings/representation'
  )
  return {
    ...actual,
    PERSONAL_SCHEMA_VERSION: 2,
  }
})
import { installOwnerTestRuntime } from 'applets/energy/common/savedBuildings/__fixtures__/ownerRuntime'
import { SavedBuildingError } from 'applets/energy/common/savedBuildings/errors'
import { fetchSavedBuilding } from 'applets/energy/common/savedBuildings/client'
import '@testing-library/jest-dom'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { Tolgee, TolgeeProvider } from '@tolgee/react'
import { FormatIcu } from '@tolgee/format-icu'
import { AppThemeProvider } from '#/common/style/theme'
import en from '@i18n/energiakartta/en.json'
import { CreationController } from 'applets/energy/common/buildingCreation/controller'
import { SavedBuildingsScope } from 'applets/energy/common/savedBuildings/lifecycle'
import {
  personalV2SavedBuilding,
  sourceBackedSavedBuilding,
} from 'applets/energy/common/savedBuildings/__fixtures__/documents'
import {
  PROPERTY_PATHS,
  propertyCompletion,
  validateProperty,
} from 'applets/energy/common/buildingCreation/property/model'
import { catalogFixture } from 'applets/energy/common/buildingCreation/property/catalog.fixture'
import { PropertyDetailsForm } from './PropertyDetailsForm'
let mockController: CreationController
let mockKey: string
jest.mock('applets/energy/common/savedBuildings/client', () => ({
  ...jest.requireActual('applets/energy/common/savedBuildings/client'),
  fetchSavedBuilding: jest.fn(),
}))
jest.mock('#/common/auth/client', () => ({
  getAuthAccessTokenForSession: jest.fn(async () => ({
    ok: true,
    accessToken: 'synthetic',
    accessTokenExpiresAt: null,
    scopes: [],
  })),
  verifyAuthProviderBinding: jest.fn(async () => ({
    status: 200,
    issuer: 'https://issuer.test',
    subject: 'owner',
  })),
}))
jest.mock('applets/energy/common/buildingCreation/CreationProvider', () => ({
  useCreationSection: () => {
    const { useSyncExternalStore } = jest.requireActual('react')
    const { createPreview, sectionStatus } = jest.requireActual(
      'applets/energy/common/buildingCreation/controller'
    )
    useSyncExternalStore(mockController.subscribe, mockController.getVersion)
    const draft = mockController.get(mockKey)
    return {
      controller: mockController,
      draft,
      preview: draft ? createPreview(draft) : null,
      status: draft
        ? sectionStatus(draft, mockController.registration('property'))
        : null,
      buffer: (input: Record<string, unknown>) =>
        mockController.editBuffer({
          key: mockKey,
          section: 'property',
          ...input,
        } as never),
      save: () =>
        mockController.saveSection({ key: mockKey, section: 'property' }),
      reset: () =>
        mockController.resetSection({ key: mockKey, section: 'property' }),
    }
  },
}))
const setup = async ({ loadBaseline = true } = {}) => {
  const scope = new SavedBuildingsScope({
    identity: 'synthetic-component',
    isCurrent: () => true,
    invalidateAuth: () => {},
  })
  const observe = scope.observe
  jest.spyOn(scope, 'observe').mockImplementation(async (options) => {
    const read = await observe(options)
    return scope.publishSettledObservation(
      options.origin,
      options.key,
      read.result,
      {
        key: 'synthetic-property-operation',
        stamp: '',
        operation: null,
      }
    )
  })
  mockController = new CreationController(scope, 'http://fixture.test')
  mockController.purposeCatalog = catalogFixture()
  mockController.catalogStatus = 'available'
  mockController.registerSection({
    id: 'property',
    paths: PROPERTY_PATHS,
    available: true,
    validate: (values) =>
      validateProperty(values, mockController.purposeCatalog),
    completion: (entry) =>
      propertyCompletion(entry, mockController.purposeCatalog),
    render: PropertyDetailsForm,
  })
  const canonical = sourceBackedSavedBuilding().base!
  mockKey = canonical.building_key
  await act(async () => {
    mockController.confirm(canonical)
    if (loadBaseline) await mockController.loadBaseline(mockKey)
  })
  const tolgee = Tolgee()
    .use(FormatIcu())
    .init({
      language: 'en',
      defaultNs: 'energiakartta',
      staticData: { 'en:energiakartta': en },
    })
  const form = () => (
    <TolgeeProvider tolgee={tolgee}>
      <AppThemeProvider>
        <PropertyDetailsForm
          buildingKey={mockKey}
          onBack={() => {}}
          onCancel={() => {}}
        />
      </AppThemeProvider>
    </TolgeeProvider>
  )
  return { scope, form }
}
const originalFetch = global.fetch
let restoreOwnerRuntime: () => void
beforeEach(() => {
  restoreOwnerRuntime = installOwnerTestRuntime()
  jest
    .mocked(fetchSavedBuilding)
    .mockRejectedValue(new SavedBuildingError('not-found'))
})
afterEach(() => {
  restoreOwnerRuntime()
  global.fetch = originalFetch
  jest.restoreAllMocks()
})
test('source prefill never invents optional personal answers; raw invalid input remains visible after remount', async () => {
  const { scope, form } = await setup()
  const view = await act(async () => render(form()))
  expect(screen.getAllByRole('textbox')).toHaveLength(9)
  expect(screen.getAllByRole('combobox')).toHaveLength(3)
  const year = screen.getByLabelText('Construction year')
  expect(year).toHaveValue(
    String(
      mockController.get(mockKey)!.canonical!.details.construction_year ?? ''
    )
  )
  for (const id of [
    'name',
    'assessment_year',
    'residents',
    'studio',
    'two_room',
    'three_room',
    'four_plus_room',
    'charge',
  ])
    expect(document.getElementById('energy-property-' + id)).toHaveValue('')
  const residents = screen.getByLabelText('Residents (people)')
  fireEvent.change(residents, { target: { value: '4' } })
  fireEvent.change(residents, { target: { value: '4e' } })
  expect(residents).toHaveValue('4e')
  expect(residents).toHaveAttribute('aria-invalid', 'true')
  expect(
    screen.getByRole('button', { name: 'Save', exact: true })
  ).toBeDisabled()
  view.unmount()
  await act(async () => render(form()))
  expect(screen.getByLabelText('Residents (people)')).toHaveValue('4e')
  fireEvent.click(
    screen.getByRole('button', { name: 'Restore defaults', exact: true })
  )
  expect(screen.getByLabelText('Residents (people)')).toHaveValue('')
  expect(
    screen.getByRole('button', { name: 'Save', exact: true })
  ).toBeEnabled()
  expect(mockController.get(mockKey)!.baselineStatus).toBe('absent')
  act(() => scope.clear())
})
test('zero money/count are valid, zero residents is invalid, and partial class has accessible member errors', async () => {
  const { scope, form } = await setup()
  await act(async () => render(form()))
  fireEvent.change(screen.getByLabelText('Studios / one-room apartments'), {
    target: { value: '0' },
  })
  fireEvent.change(
    screen.getByLabelText(
      'Annual maintenance charge for your dwelling/share (EUR/year)'
    ),
    { target: { value: '0.01' } }
  )
  expect(
    mockController.get(mockKey)!.values[
      'scenario_inputs.annual_maintenance_charge_eur_cents'
    ]
  ).toBe(1)
  expect(
    mockController.get(mockKey)!.values[
      'scenario_inputs.apartment_studio_count'
    ]
  ).toBe(0)
  fireEvent.change(screen.getByLabelText('Residents (people)'), {
    target: { value: '0' },
  })
  expect(
    screen.getByRole('button', { name: 'Save', exact: true })
  ).toBeDisabled()
  fireEvent.change(screen.getByLabelText('Residents (people)'), {
    target: { value: '' },
  })
  act(() =>
    mockController.editBuffer({
      key: mockKey,
      section: 'property',
      path: 'scenario_inputs.personal_energy_class',
      raw: 'C|',
      value: undefined,
    })
  )
  const grade = screen.getByRole('combobox', {
    name: 'Personal energy assessment (optional)',
  })
  const scale = screen.getByRole('combobox', { name: 'Assessment class scale' })
  expect(grade).toHaveAttribute('aria-invalid', 'true')
  expect(scale).toHaveAttribute('aria-invalid', 'true')
  expect(
    document.getElementById(grade.getAttribute('aria-describedby')!)
  ).toHaveTextContent('Choose both grade and scale')
  fireEvent.click(
    screen.getByRole('button', { name: 'Clear class and scale', exact: true })
  )
  expect(
    screen.getByRole('button', { name: 'Save', exact: true })
  ).toBeEnabled()
  act(() => scope.clear())
})

test('baseline service errors expose an in-form retry and retain personal edits until an authoritative read', async () => {
  const { scope, form } = await setup()
  mockController.editBuffer({
    key: mockKey,
    section: 'property',
    path: 'scenario_inputs.resident_count',
    raw: '4',
    value: 4,
  })
  jest
    .mocked(fetchSavedBuilding)
    .mockRejectedValueOnce(new SavedBuildingError('unavailable', 503))
  await mockController.loadBaseline(mockKey)
  await act(async () => render(form()))
  expect(
    screen.getByRole('button', { name: 'Save', exact: true })
  ).toBeDisabled()
  expect(
    screen.getByRole('button', { name: 'Try again', exact: true })
  ).toBeVisible()
  await act(async () => {
    fireEvent.click(
      screen.getByRole('button', { name: 'Try again', exact: true })
    )
  })
  await waitFor(() =>
    expect(
      screen.getByRole('button', { name: 'Save', exact: true })
    ).toBeEnabled()
  )
  expect(mockController.get(mockKey)!.baselineStatus).toBe('absent')
  expect(screen.getByLabelText('Residents (people)')).toHaveValue('4')
  act(() => scope.clear())
})

test('clearing a name during initial loading stays visibly unsaved and the explicit save clears the stored name', async () => {
  const document = personalV2SavedBuilding()
  document.display_name = 'Personal home'
  let finishRead!: (
    value: Awaited<ReturnType<typeof fetchSavedBuilding>>
  ) => void
  jest.mocked(fetchSavedBuilding).mockReturnValue(
    new Promise((resolve) => {
      finishRead = resolve
    })
  )
  const { scope, form } = await setup({ loadBaseline: false })
  await act(async () => render(form()))
  const name = screen.getByLabelText('Private property or housing-company name')
  fireEvent.change(name, { target: { value: 'a' } })
  fireEvent.change(name, { target: { value: '' } })
  expect(name).toHaveValue('')
  expect(
    screen.getByRole('button', { name: 'Save', exact: true })
  ).toBeDisabled()
  await act(async () => {
    finishRead({
      document,
      etag: `"ub1:${document.saved_id}:${document.revision}"`,
    })
  })
  expect(name).toHaveValue('')
  expect(screen.getByText('Unsaved changes', { exact: true })).toBeVisible()
  expect(screen.queryByText('Saved', { exact: true })).not.toBeInTheDocument()
  expect(
    screen.getByRole('button', { name: 'Save', exact: true })
  ).toBeEnabled()
  const saved = {
    ...document,
    display_name: null,
    revision: document.revision + 1,
  }
  global.fetch = jest.fn().mockResolvedValue({
    status: 200,
    headers: {
      get: (key: string) =>
        key.toLowerCase() === 'etag'
          ? `"ub1:${saved.saved_id}:${saved.revision}"`
          : key.toLowerCase() === 'cache-control'
            ? 'no-store'
            : null,
    },
    json: async () => saved,
  })
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Save', exact: true }))
  })
  await waitFor(() => expect(global.fetch).toHaveBeenCalledTimes(1))
  const request = jest.mocked(fetch).mock.calls[0][1]!
  expect(request.method).toBe('PATCH')
  expect(JSON.parse(request.body as string)).toEqual({
    schema_version: 2,
    display_name: null,
    set: {},
    unset: [],
  })
  expect(name).toHaveValue('')
  expect(screen.getByText('Saved', { exact: true })).toBeVisible()
  expect(
    screen.getByRole('button', { name: 'Save', exact: true })
  ).toBeDisabled()
  act(() => scope.clear())
})

test('a semantically clean name buffer follows the refreshed baseline visibly and remains saved', async () => {
  const { scope, form } = await setup()
  const document = personalV2SavedBuilding()
  document.display_name = 'Personal home'
  jest.mocked(fetchSavedBuilding).mockResolvedValue({
    document,
    etag: `"ub1:${document.saved_id}:${document.revision}"`,
  })
  await act(async () => mockController.loadBaseline(mockKey))
  await act(async () => render(form()))
  const name = screen.getByLabelText('Private property or housing-company name')
  fireEvent.change(name, { target: { value: 'Temporary edit' } })
  fireEvent.change(name, { target: { value: 'Personal home' } })
  expect(screen.getByText('Saved', { exact: true })).toBeVisible()
  const refreshed = {
    ...document,
    display_name: 'Updated in another tab',
    revision: document.revision + 1,
  }
  jest.mocked(fetchSavedBuilding).mockResolvedValue({
    document: refreshed,
    etag: `"ub1:${refreshed.saved_id}:${refreshed.revision}"`,
  })
  await act(async () => mockController.loadBaseline(mockKey))
  expect(name).toHaveValue(refreshed.display_name)
  expect(screen.getByText('Saved', { exact: true })).toBeVisible()
  expect(
    screen.getByRole('button', { name: 'Save', exact: true })
  ).toBeDisabled()
  act(() => scope.clear())
})
