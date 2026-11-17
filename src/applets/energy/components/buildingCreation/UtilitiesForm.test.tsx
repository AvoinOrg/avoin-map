import React, { useSyncExternalStore } from 'react'
import '@testing-library/jest-dom'
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import { Tolgee, TolgeeProvider } from '@tolgee/react'
import { FormatIcu } from '@tolgee/format-icu'
import { AppThemeProvider } from '#/common/style/theme'
import { getAuthAccessTokenForSession } from '#/common/auth/client'
import {
  CreationController,
  sectionStatus,
} from 'applets/energy/common/buildingCreation/controller'
import { SavedBuildingsScope } from 'applets/energy/common/savedBuildings/lifecycle'
import {
  utilityDocument,
  acceptedUtilities,
} from 'applets/energy/common/savedBuildings/__fixtures__/utilities'
import { UTILITIES_PATH as U } from 'applets/energy/common/savedBuildings/utilities'
import en from '@i18n/energiakartta/en.json'
import { UtilitiesForm } from './UtilitiesForm'
import { SavedUtilitiesInputs } from '../savedBuildings/SavedUtilitiesInputs'
let mockController: CreationController
let mockKey: string
const originalFetch = globalThis.fetch
jest.mock('#/common/auth/client', () => ({
  getAuthAccessTokenForSession: jest.fn(),
}))
jest.mock('applets/energy/common/buildingCreation/CreationProvider', () => ({
  useCreationSection: () => {
    useSyncExternalStore(
      mockController.subscribe,
      mockController.getVersion,
      mockController.getVersion
    )
    const draft = mockController.get(mockKey)
    return {
      controller: mockController,
      draft,
      preview: null,
      status: draft
        ? sectionStatus(draft, mockController.registration('utilities'))
        : null,
      edit: (intent: never) =>
        mockController.editSection({
          key: mockKey,
          section: 'utilities',
          intent,
        }),
      buffer: (input: object) =>
        mockController.editBuffer({
          key: mockKey,
          section: 'utilities',
          ...input,
        } as never),
      save: () =>
        mockController.saveSection({ key: mockKey, section: 'utilities' }),
      reset: () =>
        mockController.resetSection({ key: mockKey, section: 'utilities' }),
      discard: () =>
        mockController.discardSectionEdits({
          key: mockKey,
          section: 'utilities',
        }),
    }
  },
}))

let scope: SavedBuildingsScope
const setup = async ({
  baseline = acceptedUtilities(undefined),
  deferBaseline = false,
}: {
  baseline?: ReturnType<typeof acceptedUtilities> | null
  deferBaseline?: boolean
} = {}) => {
  scope = new SavedBuildingsScope({
    identity: 'synthetic-form',
    isCurrent: () => true,
    invalidateAuth: () => {},
  })
  mockController = new CreationController(scope, 'http://api.test')
  mockController.registerSection({
    id: 'utilities',
    paths: [U],
    available: true,
    validate: () => [],
    render: UtilitiesForm,
  })
  const document = utilityDocument(undefined)
  mockKey = document.building_key
  let resolveBaseline: (() => void) | null = null
  const baselineDelay = deferBaseline
    ? new Promise<void>((resolve) => {
        resolveBaseline = resolve
      })
    : Promise.resolve()
  const baselineRead = baselineDelay.then(() => {
    if (deferBaseline && baseline)
      mockController.rebaseBaseline({ key: mockKey, result: baseline })
  })
  jest
    .spyOn(mockController, 'loadBaseline')
    .mockImplementation(() => baselineRead)
  mockController.confirm(document.base)
  if (!deferBaseline && baseline)
    mockController.rebaseBaseline({ key: mockKey, result: baseline })
  const tolgee = Tolgee()
    .use(FormatIcu())
    .init({
      language: 'en',
      defaultNs: 'energiakartta',
      staticData: { 'en:energiakartta': en },
    })
  const view = render(
    <TolgeeProvider tolgee={tolgee}>
      <AppThemeProvider>
        <UtilitiesForm
          buildingKey={mockKey}
          onBack={() => {}}
          onCancel={() => {}}
        />
      </AppThemeProvider>
    </TolgeeProvider>
  )
  return {
    view,
    releaseBaseline: async () => {
      resolveBaseline?.()
      await baselineRead
    },
  }
}
afterEach(() => {
  scope?.clear()
  jest.restoreAllMocks()
  if (originalFetch) globalThis.fetch = originalFetch
  else Reflect.deleteProperty(globalThis, 'fetch')
})
it('labels four empty optional controls; preserves zero and independently invalid buffers, then resets only U', async () => {
  await act(async () => {
    await setup()
  })
  const electricity = screen.getByRole('textbox', {
    name: en.utilities.field.electricity_amount,
  })
  const water = screen.getByRole('textbox', {
    name: en.utilities.field.water_amount,
  })
  expect(screen.getAllByRole('textbox')).toHaveLength(4)
  expect(electricity).toHaveValue('')
  expect(electricity).not.toBeRequired()
  expect(screen.getByRole('button', { name: en.property.save })).toBeDisabled()
  fireEvent.change(electricity, { target: { value: '-' } })
  fireEvent.change(water, { target: { value: '0' } })
  expect(electricity).toHaveValue('-')
  expect(electricity).toHaveAttribute('aria-invalid', 'true')
  expect(
    document.getElementById(electricity.getAttribute('aria-describedby')!)
  ).toHaveTextContent(en.utilities.error.amount)
  expect(screen.getByRole('button', { name: en.property.save })).toBeDisabled()
  fireEvent.change(electricity, { target: { value: '12.5' } })
  expect(screen.getByRole('button', { name: en.property.save })).toBeEnabled()
  const names = screen
    .getAllByRole('button')
    .map((button) => button.getAttribute('aria-label'))
    .filter(Boolean)
  expect(new Set(names).size).toBe(names.length)
  const sibling =
    mockController.get(mockKey)!.values['scenario_inputs.renovations']
  fireEvent.click(screen.getByRole('button', { name: en.utilities.reset }))
  expect(electricity).toHaveValue('')
  expect(
    mockController.get(mockKey)!.values['scenario_inputs.renovations']
  ).toEqual(sibling)
})
it('gates edits until the first owner read and preserves untouched utility answers in the accepted PATCH', async () => {
  const existing = {
    electricity: { calendar_year: 2023 },
    water: { supplied_volume_m3: 456.25, calendar_year: 2022 },
  }
  let releaseBaseline: (() => Promise<void>) | undefined
  await act(async () => {
    const result = await setup({
      baseline: acceptedUtilities(existing),
      deferBaseline: true,
    })
    releaseBaseline = result.releaseBaseline
  })
  const electricity = screen.getByRole('textbox', {
    name: en.utilities.field.electricity_amount,
  })
  const reset = screen.getByRole('button', { name: en.utilities.reset })
  const save = screen.getByRole('button', { name: en.property.save })
  expect(electricity).toBeDisabled()
  expect(reset).toBeDisabled()
  expect(save).toBeDisabled()
  fireEvent.change(electricity, { target: { value: '12.5' } })
  fireEvent.click(reset)
  expect(mockController.get(mockKey)!.values[U]).toBeUndefined()

  await act(async () => {
    await releaseBaseline?.()
  })
  expect(electricity).toBeEnabled()
  expect(reset).toBeEnabled()
  expect(
    screen.getByRole('textbox', {
      name: en.utilities.field.electricity_year,
    })
  ).toHaveValue('2023')
  expect(
    screen.getByRole('textbox', { name: en.utilities.field.water_amount })
  ).toHaveValue('456.25')
  fireEvent.change(electricity, { target: { value: '12.5' } })
  expect(mockController.get(mockKey)!.values[U]).toEqual({
    electricity: { grid_import_kwh: 12.5, calendar_year: 2023 },
    water: { supplied_volume_m3: 456.25, calendar_year: 2022 },
  })

  jest.mocked(getAuthAccessTokenForSession).mockResolvedValue({
    ok: true,
    accessToken: 'synthetic',
    accessTokenExpiresAt: null,
    scopes: [],
  })
  const accepted = utilityDocument(mockController.get(mockKey)!.values[U], 2)
  const request = jest.fn(
    async (..._args: Parameters<typeof fetch>): Promise<Response> =>
      ({
        status: 200,
        headers: {
          get: (name: string) =>
            name.toLowerCase() === 'etag'
              ? `"ub1:${accepted.saved_id}:2"`
              : null,
        },
        json: async () => accepted,
      }) as Response
  )
  globalThis.fetch = request as typeof fetch
  fireEvent.click(save)
  await waitFor(() => expect(request).toHaveBeenCalledTimes(1))
  const [, init] = request.mock.calls[0]
  expect(init?.headers).toMatchObject({
    'If-Match': `"ub1:${accepted.saved_id}:1"`,
  })
  expect(JSON.parse(String(init?.body))).toEqual({
    schema_version: 5,
    set: {
      scenario_inputs: {
        utilities: {
          electricity: { grid_import_kwh: 12.5, calendar_year: 2023 },
          water: { supplied_volume_m3: 456.25, calendar_year: 2022 },
        },
      },
    },
    unset: [],
  })
  await waitFor(() =>
    expect(mockController.get(mockKey)!.mutation).toBe('accepted')
  )
})
it('distinguishes null ancestors, unanswered and zero in saved/current-state display', async () => {
  const tolgee = Tolgee()
    .use(FormatIcu())
    .init({
      language: 'en',
      defaultNs: 'energiakartta',
      staticData: { 'en:energiakartta': en },
    })
  await act(async () => {
    render(
      <TolgeeProvider tolgee={tolgee}>
        <AppThemeProvider>
          <SavedUtilitiesInputs
            utilities={{ electricity: { grid_import_kwh: 0 }, water: null }}
          />
        </AppThemeProvider>
      </TolgeeProvider>
    )
  })
  const display = within(screen.getByTestId('energy-saved-utilities'))
  expect(display.getByText('0 kWh')).toBeVisible()
  expect(display.getByText(en.utilities.status.missing)).toBeVisible()
  expect(display.getAllByText(en.utilities.status.unknown)).toHaveLength(2)
})
