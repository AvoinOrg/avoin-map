import React from 'react'
import { randomUUID } from 'node:crypto'
Object.defineProperty(globalThis.crypto, 'randomUUID', {
  value: randomUUID,
  configurable: true,
})
import '@testing-library/jest-dom'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { Tolgee, TolgeeProvider } from '@tolgee/react'
import { FormatIcu } from '@tolgee/format-icu'
import { AppThemeProvider } from '#/common/style/theme'
import en from '@i18n/energiakartta/en.json'
import sharedEn from '@i18n/avoin-map/en.json'
import { SystemsCopySelector } from './SystemsCopySelector'
import { CreationController } from 'applets/energy/common/buildingCreation/controller'
import { SYSTEMS_PATHS } from 'applets/energy/common/buildingCreation/systems/model'
import { SavedBuildingsScope } from 'applets/energy/common/savedBuildings/lifecycle'
import { fetchSavedBuilding } from 'applets/energy/common/savedBuildings/client'
import { SavedBuildingError } from 'applets/energy/common/savedBuildings/errors'
import { HvacCatalogSchema } from 'applets/energy/common/savedBuildings/hvacCatalog'
import type { SavedBuildingSummary } from 'applets/energy/common/savedBuildings/schema'
import examples from 'applets/energy/common/savedBuildings/__fixtures__/personal-v5.json'
import hvacCatalog from 'applets/energy/common/savedBuildings/__fixtures__/hvac-catalog.json'
import type { useSavedBuildingsList } from 'applets/energy/common/savedBuildings/queries'
let mockController: CreationController
let mockList: ReturnType<typeof useSavedBuildingsList>
let mockVisible = true
jest.mock('applets/energy/common/savedBuildings/queries', () => ({
  useSavedBuildingsList: () => mockList,
}))
jest.mock(
  'applets/energy/common/savedBuildings/SavedBuildingsProvider',
  () => ({
    useSavedBuildings: () => ({
      scope: mockVisible ? mockController.scope : null,
    }),
  })
)
jest.mock('applets/energy/common/savedBuildings/client', () => ({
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
const summary = (key: string, id: string): SavedBuildingSummary =>
  ({
    ...examples.summary_page.items[0],
    building_key: key,
    saved_id: id,
    display_name: key,
  }) as SavedBuildingSummary
const source = summary(
  'Source building',
  'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee'
)
const key = examples.owner_read.building_key
const copy = en.systems.copy
const setup = async () => {
  mockVisible = true
  mockController = new CreationController(
    new SavedBuildingsScope({
      identity: 'ui-copy',
      isCurrent: () => mockVisible,
      invalidateAuth: () => {},
    }),
    'http://api.test'
  )
  mockController.registerSection({
    id: 'systems',
    paths: SYSTEMS_PATHS,
    available: true,
    validate: () => [],
    render: () => null,
  })
  mockController.representation.catalog = HvacCatalogSchema.parse(hvacCatalog)
  mockController.representation.status = 'available'
  jest.mocked(fetchSavedBuilding).mockResolvedValue({
    document: examples.owner_read as never,
    etag: `"ub1:${examples.owner_read.saved_id}:${examples.owner_read.revision}"`,
  })
  mockController.confirm(examples.owner_read.base!)
  await mockController.loadBaseline(key)
  mockList = {
    items: [summary(key, examples.owner_read.saved_id), source],
    configured: true,
    hasLoaded: true,
    isLoading: false,
    isFetching: false,
    hasNextPage: false,
    error: null,
    refresh: jest.fn(),
    fetchNextPage: jest.fn(),
  } as unknown as ReturnType<typeof useSavedBuildingsList>
  const document = JSON.parse(JSON.stringify(examples.owner_read))
  Object.assign(document, {
    building_key: source.building_key,
    saved_id: source.saved_id,
  })
  jest.mocked(fetchSavedBuilding).mockResolvedValue({
    document: document as never,
    etag: '"read-only-source"',
  })
  const tolgee = Tolgee()
    .use(FormatIcu())
    .init({
      language: 'en',
      defaultNs: 'energiakartta',
      staticData: { 'en:energiakartta': en, 'en:avoin-map': sharedEn },
    })
  const tree = () => (
    <TolgeeProvider tolgee={tolgee}>
      <AppThemeProvider>
        <SystemsCopySelector controller={mockController} buildingKey={key} />
      </AppThemeProvider>
    </TolgeeProvider>
  )
  const result = await act(async () => render(tree()))
  return { ...result, document, rerenderTree: () => result.rerender(tree()) }
}
afterEach(() => {
  mockController?.scope.clear()
  jest.restoreAllMocks()
})
const choose = async () => {
  fireEvent.click(await screen.findByRole('combobox', { name: copy.select }))
  const option = await screen.findByRole('option', { name: /Source building/ })
  fireEvent.mouseMove(option)
  await act(async () => {
    fireEvent.keyDown(option, { key: 'Enter', code: 'Enter' })
  })
}
test('optional source shortcut excludes destination, keep preserves exact saved draft and replace is unsaved', async () => {
  await setup()
  const initial = mockController.get(key)
  await choose()
  expect(
    screen.queryByRole('option', { name: new RegExp(key) })
  ).not.toBeInTheDocument()
  await screen.findByRole('alertdialog')
  expect(screen.getByRole('button', { name: copy.keep })).toHaveFocus()
  fireEvent.click(screen.getByRole('button', { name: copy.keep }))
  expect(mockController.get(key)).toBe(initial)
  await choose()
  fireEvent.click(
    await screen.findByRole('button', { name: copy.replace, exact: true })
  )
  await waitFor(() =>
    expect(screen.getByRole('status')).toHaveTextContent(
      'Changes have not been saved'
    )
  )
  expect(mockController.get(key)?.baseline).toBe(initial?.baseline)
  act(() => mockController.resetSection({ key, section: 'systems' }))
  expect(screen.getByRole('status')).not.toHaveTextContent(
    'Changes have not been saved'
  )
})
test('destination-only loaded page with cursor offers more; later error never becomes empty and refresh is explicit', async () => {
  const result = await setup()
  mockList = {
    ...mockList,
    items: [summary(key, examples.owner_read.saved_id)],
    hasNextPage: true,
  }
  result.rerenderTree()
  expect(screen.getByRole('status')).toHaveTextContent(copy.more_candidates)
  expect(screen.getByRole('status')).not.toHaveTextContent(copy.list_empty)
  fireEvent.click(screen.getByRole('button', { name: copy.load_more }))
  expect(mockList.fetchNextPage).toHaveBeenCalledTimes(1)
  mockList = {
    ...mockList,
    error: new SavedBuildingError('invalid-request'),
    hasNextPage: false,
  }
  result.rerenderTree()
  expect(screen.getByRole('status')).toHaveTextContent(
    copy.error['invalid-request']
  )
  expect(screen.getByRole('status')).not.toHaveTextContent(copy.list_empty)
  fireEvent.click(screen.getByRole('button', { name: copy.refresh }))
  expect(mockList.refresh).toHaveBeenCalledTimes(1)
})
test.each(['source UUID drift', 'detail contract error'])(
  '%s explains refresh/reselection and preserves destination until a successful replacement',
  async (failure) => {
    const result = await setup()
    const initial = mockController.get(key)
    const refreshedSource = {
      ...source,
      saved_id:
        failure === 'source UUID drift'
          ? 'ffffffff-ffff-4fff-8fff-ffffffffffff'
          : source.saved_id,
    }
    jest.mocked(fetchSavedBuilding).mockResolvedValue({
      document: {
        ...result.document,
        saved_id: refreshedSource.saved_id,
      } as never,
      etag: '"refreshed-source"',
    })
    if (failure === 'detail contract error')
      jest
        .mocked(fetchSavedBuilding)
        .mockRejectedValueOnce(new SavedBuildingError('contract'))

    await choose()
    await waitFor(() =>
      expect(screen.getByRole('status')).toHaveTextContent(copy.error.contract)
    )
    expect(screen.getByRole('combobox', { name: copy.select })).toHaveAttribute(
      'aria-describedby',
      expect.stringContaining(screen.getByRole('status').id)
    )
    expect(mockController.get(key)).toBe(initial)
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    expect(screen.getByRole('status')).not.toHaveTextContent(
      'Changes have not been saved'
    )
    // A stale incarnation needs a new list observation, not a retry of its UUID.
    expect(
      screen.queryByRole('button', { name: copy.retry })
    ).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: copy.refresh }))
    expect(mockList.refresh).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('status')).not.toHaveTextContent(
      copy.error.contract
    )
    expect(mockController.get(key)).toBe(initial)

    mockList = {
      ...mockList,
      items: [summary(key, examples.owner_read.saved_id), refreshedSource],
    }
    result.rerenderTree()
    await choose()
    await screen.findByRole('alertdialog')
    expect(mockController.get(key)).toBe(initial)
    fireEvent.click(
      screen.getByRole('button', { name: copy.replace, exact: true })
    )
    await waitFor(() =>
      expect(screen.getByRole('status')).toHaveTextContent(
        'Changes have not been saved'
      )
    )
    expect(mockController.get(key)?.baseline).toBe(initial?.baseline)
  }
)
test('no supported personal values preserves work and auth fence hides all rows and receipts immediately', async () => {
  const result = await setup(),
    initial = mockController.get(key)
  jest.mocked(fetchSavedBuilding).mockResolvedValue({
    document: {
      ...examples.owner_read,
      building_key: source.building_key,
      saved_id: source.saved_id,
      overrides: {},
      scenario_inputs: {},
    } as never,
    etag: '"read-only"',
  })
  await choose()
  await waitFor(() =>
    expect(screen.getByRole('status')).toHaveTextContent(copy.no_answers)
  )
  expect(mockController.get(key)).toBe(initial)
  mockVisible = false
  result.rerenderTree()
  expect(screen.queryByTestId('energy-systems-copy')).not.toBeInTheDocument()
})
