import React, { useSyncExternalStore } from 'react'
import '@testing-library/jest-dom'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { Tolgee, TolgeeProvider } from '@tolgee/react'
import { FormatIcu } from '@tolgee/format-icu'
import { AppThemeProvider } from '#/common/style/theme'
import {
  CreationController,
  sectionStatus,
} from 'applets/energy/common/buildingCreation/controller'
import {
  SYSTEMS_PATHS,
  systemsCompletion,
  validateSystems,
} from 'applets/energy/common/buildingCreation/systems/model'
import { SYSTEMS_PATH } from 'applets/energy/common/savedBuildings/hvac'
import { SavedBuildingsScope } from 'applets/energy/common/savedBuildings/lifecycle'
import { HvacCatalogSchema } from 'applets/energy/common/savedBuildings/hvacCatalog'
import { SavedBuildingV5Schema } from 'applets/energy/common/savedBuildings/schema'
import { projectSystemsCopy } from 'applets/energy/common/buildingCreation/systems/copy'
import { sourceBackedSavedBuilding } from 'applets/energy/common/savedBuildings/__fixtures__/documents'
import examples from 'applets/energy/common/savedBuildings/__fixtures__/personal-v5.json'
import hvacCatalog from 'applets/energy/common/savedBuildings/__fixtures__/hvac-catalog.json'
import en from '@i18n/energiakartta/en.json'
import { SystemsForm } from './SystemsForm'
let mockController: CreationController
let mockKey: string
jest.mock('./SystemsCopySelector', () => ({ SystemsCopySelector: () => null }))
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
        ? sectionStatus(draft, mockController.registration('systems'))
        : null,
      edit: (intent: never) =>
        mockController.editSection({
          key: mockKey,
          section: 'systems',
          intent,
        }),
      buffer: (input: object) =>
        mockController.editBuffer({
          key: mockKey,
          section: 'systems',
          ...input,
        } as never),
      save: () =>
        mockController.saveSection({ key: mockKey, section: 'systems' }),
      reset: () =>
        mockController.resetSection({ key: mockKey, section: 'systems' }),
      discard: () =>
        mockController.discardSectionEdits({
          key: mockKey,
          section: 'systems',
        }),
    }
  },
}))
jest.mock('applets/energy/common/savedBuildings/hvacCatalog', () => ({
  ...jest.requireActual('applets/energy/common/savedBuildings/hvacCatalog'),
  fetchHvacCatalog: jest.fn(async () => null),
}))
jest.mock('applets/energy/common/savedBuildings/client', () => ({
  ...jest.requireActual('applets/energy/common/savedBuildings/client'),
  fetchSavedBuilding: jest.fn(async () => {
    const { SavedBuildingError } = jest.requireActual(
      'applets/energy/common/savedBuildings/errors'
    )
    throw new SavedBuildingError('not-found')
  }),
}))
const setup = async () => {
  const scope = new SavedBuildingsScope({
    identity: 'synthetic-system-form',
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
        key: 'synthetic-systems-operation',
        stamp: '',
        operation: null,
      }
    )
  })
  mockController = new CreationController(scope, 'http://api.test')
  mockController.registerSection({
    id: 'systems',
    paths: SYSTEMS_PATHS,
    available: true,
    completion: systemsCompletion,
    validate: (values, entry) =>
      validateSystems({ values, entry, catalog: mockController.hvacCatalog }),
    render: SystemsForm,
  })
  mockController.confirm(sourceBackedSavedBuilding().base!)
  mockKey = sourceBackedSavedBuilding().building_key
  await mockController.loadBaseline(mockKey)
  mockController.representation.catalog = HvacCatalogSchema.parse(hvacCatalog)
  mockController.representation.status = 'available'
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
        <SystemsForm
          buildingKey={mockKey}
          onBack={() => {}}
          onCancel={() => {}}
        />
      </AppThemeProvider>
    </TolgeeProvider>
  )
  return { scope, form }
}
test('opening does not answer inputs; optional quantities/equipment retain omission, false, null and zero', async () => {
  const { scope, form } = await setup()
  await act(async () => render(form()))
  expect(mockController.get(mockKey)?.values).not.toHaveProperty(SYSTEMS_PATH)
  expect(
    screen.getByRole('switch', {
      name: 'The building has a geothermal heating system',
    })
  ).not.toBeChecked()
  fireEvent.click(
    screen.getByRole('button', {
      name: 'The building has a geothermal heating system: No',
    })
  )
  expect(
    mockController.get(mockKey)?.values[SYSTEMS_PATH]?.equipment
      ?.geothermal_installed
  ).toBe(false)
  fireEvent.change(screen.getByLabelText('Total heated area (m²)'), {
    target: { value: '0' },
  })
  expect(
    mockController.get(mockKey)?.values[SYSTEMS_PATH]?.heated_quantities
      ?.total_area_m2
  ).toBe(0)
  fireEvent.click(
    screen.getByRole('button', { name: 'Total heated area (m²): Unknown' })
  )
  expect(
    mockController.get(mockKey)?.values[SYSTEMS_PATH]?.heated_quantities
      ?.total_area_m2
  ).toBeNull()
  fireEvent.click(
    screen.getByRole('button', { name: 'Total heated area (m²): Clear answer' })
  )
  expect(
    mockController.get(mockKey)?.values[SYSTEMS_PATH]?.heated_quantities
  ).not.toHaveProperty('total_area_m2')
  act(() => scope.clear())
})
test('several invalid numeric buffers survive unmount, block saving, and reset independently', async () => {
  const { scope, form } = await setup()
  const view = await act(async () => render(form()))
  fireEvent.change(screen.getByLabelText('Total heated area (m²)'), {
    target: { value: '-' },
  })
  fireEvent.change(screen.getByLabelText('Total heated volume (m³)'), {
    target: { value: '1e' },
  })
  expect(screen.getByLabelText('Total heated area (m²)')).toHaveAttribute(
    'aria-invalid',
    'true'
  )
  expect(
    screen.getByRole('button', { name: 'Save', exact: true })
  ).toBeDisabled()
  view.unmount()
  await act(async () => render(form()))
  expect(screen.getByLabelText('Total heated area (m²)')).toHaveValue('-')
  expect(screen.getByLabelText('Total heated volume (m³)')).toHaveValue('1e')
  fireEvent.click(
    screen.getByRole('button', { name: 'Total heated area (m²): Clear answer' })
  )
  expect(screen.getByLabelText('Total heated volume (m³)')).toHaveValue('1e')
  fireEvent.click(screen.getByRole('button', { name: 'Clear personal inputs' }))
  expect(mockController.get(mockKey)?.buffers).toEqual({})
  act(() => scope.clear())
})
test('all four disclaimers are readable/described and deferred coefficient controls never edit inputs', async () => {
  const { scope, form } = await setup()
  await act(async () => render(form()))
  for (const group of ['heating', 'quantities', 'equipment', 'coefficients'])
    expect(
      document.getElementById(`systems-${group}-description`)
    ).toBeVisible()
  const description = document.getElementById('systems-heating-description')!
  expect(description).toHaveTextContent(
    'annual useful space heating, excluding hot water'
  )
  expect(
    screen.getByRole('combobox', { name: 'Primary heating source' })
  ).toHaveAccessibleDescription(description.textContent!)
  const summary = screen.getByText('Coefficients and defaults · TBD')
  expect(summary).toBeVisible()
  expect(summary).toHaveAccessibleName('Coefficients and defaults · TBD')
  fireEvent.click(summary)
  for (const button of screen.getAllByRole('button', {
    name: /Coefficients and defaults:/,
  }))
    expect(button).toBeDisabled()
  expect(mockController.get(mockKey)?.values[SYSTEMS_PATH]).toBeUndefined()
  act(() => scope.clear())
})

test('editing one explicitly unknown quantity/equipment answer retains unknown siblings', async () => {
  const { scope, form } = await setup()
  act(() =>
    mockController.editSection({
      key: mockKey,
      section: 'systems',
      intent: { set: { [SYSTEMS_PATH]: null } },
    })
  )
  await act(async () => render(form()))
  fireEvent.click(
    screen.getByRole('button', {
      name: 'The building has a geothermal heating system: No',
    })
  )
  fireEvent.change(screen.getByLabelText('Total heated area (m²)'), {
    target: { value: '0' },
  })
  expect(mockController.get(mockKey)?.values[SYSTEMS_PATH]).toMatchObject({
    heating: null,
    cooling: null,
    ventilation: null,
    heated_quantities: {
      total_area_m2: 0,
      total_volume_m3: null,
      residential_area_m2: null,
      residential_volume_m3: null,
    },
    equipment: {
      geothermal_installed: false,
      solar_panels_installed: null,
      energy_storage_ready: null,
    },
  })
  act(() => scope.clear())
})

test('UUID-addressed backend source errors describe the corresponding source selector', async () => {
  const { scope, form } = await setup()
  const { CreationError } =
    await import('applets/energy/common/buildingCreation/client')
  const { sourceControl } =
    await import('applets/energy/common/buildingCreation/systems/controls')
  const id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
  act(() => {
    mockController.editSection({
      key: mockKey,
      section: 'systems',
      intent: {
        set: {
          [SYSTEMS_PATH]: {
            defaults_version: 'hvac-inputs-2026-10-31.1',
            heating: {
              sources: [
                {
                  source_id: id,
                  source_code: 'ryhti:heating_energy_source:01',
                },
              ],
              primary_source_id: id,
            },
          },
        },
      },
    })
    mockController.get(mockKey)!.error = new CreationError(
      'invalid',
      422,
      [SYSTEMS_PATH],
      [sourceControl(id)]
    )
  })
  await act(async () => render(form()))
  const select = screen.getByRole('combobox', {
    name: 'Primary heating source',
  })
  expect(select).toHaveAttribute('aria-invalid', 'true')
  expect(select).toHaveAccessibleDescription(
    expect.stringContaining('Check the value or choice')
  )
  expect(
    screen.getByLabelText('District heating: coefficients and defaults · TBD')
  ).toHaveAccessibleName('District heating: coefficients and defaults · TBD')
  act(() => scope.clear())
})

test('copied historical choices have field errors and invalid status until corrected', async () => {
  const { scope, form } = await setup()
  const source = SavedBuildingV5Schema.parse(examples.owner_read)
  source.scenario_inputs.systems = {
    defaults_version: 'hvac-inputs-2026-10-31.1',
    heating: {
      sources: [
        {
          source_id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
          source_code: 'historical:unsupported:heat',
          share_percent: 0,
        },
        {
          source_id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
          source_code: 'historical:unsupported:additional',
          share_percent: null,
        },
      ],
      primary_source_id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
    },
    cooling: { kind: 'selected', codes: ['historical:unsupported:cooling'] },
    ventilation: {
      kind: 'selected',
      code: 'historical:unsupported:ventilation',
    },
  }
  let id = 0
  const copied = projectSystemsCopy({
    document: source,
    destination: mockController.get(mockKey)!,
    uuid: () => `cccccccc-cccc-4ccc-8ccc-${String(++id).padStart(12, '0')}`,
  })
  act(() =>
    mockController.editSection({
      key: mockKey,
      section: 'systems',
      intent: { set: copied },
    })
  )
  await act(async () => render(form()))
  for (const name of [
    en.systems.primary,
    en.systems.additional,
    en.systems.cooling,
    en.systems.ventilation,
  ]) {
    const select = screen.getByRole('combobox', { name, exact: true })
    expect(select).toHaveAttribute('aria-invalid', 'true')
    expect(select).toHaveAccessibleDescription(
      expect.stringContaining(en.systems.error.input)
    )
  }
  expect(
    screen.getByRole('button', {
      name: `${en.systems.primary}: ${en.property.status.invalid}`,
      exact: true,
    })
  ).toBeVisible()
  expect(
    screen.getByRole('textbox', {
      name: 'Retained choice (historical:unsupported:heat): share of heating (%)',
      exact: true,
    })
  ).toHaveValue('0')
  expect(
    screen.getByRole('button', { name: en.systems.save, exact: true })
  ).toBeDisabled()
  expect(mockController.get(mockKey)?.values[SYSTEMS_PATH]).toEqual(
    copied[SYSTEMS_PATH]
  )

  act(() =>
    mockController.editSection({
      key: mockKey,
      section: 'systems',
      intent: {
        set: {
          [SYSTEMS_PATH]: {
            ...copied[SYSTEMS_PATH]!,
            heating: {
              sources: [
                {
                  ...copied[SYSTEMS_PATH]!.heating!.sources[0],
                  source_code: 'ryhti:heating_energy_source:01',
                },
              ],
              primary_source_id:
                copied[SYSTEMS_PATH]!.heating!.primary_source_id,
            },
            cooling: { kind: 'none' },
            ventilation: null,
          },
        },
      },
    })
  )
  expect(
    screen.getByRole('combobox', { name: en.systems.primary, exact: true })
  ).not.toHaveAttribute('aria-invalid', 'true')
  expect(
    screen.getByRole('button', { name: en.systems.save, exact: true })
  ).toBeEnabled()
  act(() => scope.clear())
})
