import { installOwnerTestRuntime } from 'applets/energy/common/savedBuildings/__fixtures__/ownerRuntime'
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
import { SavedBuildingsScope } from 'applets/energy/common/savedBuildings/lifecycle'
import { acceptedRenovations } from 'applets/energy/common/savedBuildings/__fixtures__/renovations'
import {
  RENOVATIONS_PATH as R,
  RENOVATION_CATEGORIES,
  renovationControl,
  renovationsCompletion,
} from 'applets/energy/common/buildingCreation/renovations/model'
import en from '@i18n/energiakartta/en.json'
import { RenovationsForm } from './RenovationsForm'

let mockController: CreationController
let mockKey: string
let scope: SavedBuildingsScope
let restoreOwnerRuntime: () => void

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
        ? sectionStatus(draft, mockController.registration('renovations'))
        : null,
      edit: (intent: never) =>
        mockController.editSection({
          key: mockKey,
          section: 'renovations',
          intent,
        }),
      buffer: (input: object) =>
        mockController.editBuffer({
          key: mockKey,
          section: 'renovations',
          ...input,
        } as never),
      save: () =>
        mockController.saveSection({ key: mockKey, section: 'renovations' }),
      reset: () =>
        mockController.resetSection({ key: mockKey, section: 'renovations' }),
      discard: () =>
        mockController.discardSectionEdits({
          key: mockKey,
          section: 'renovations',
        }),
    }
  },
}))

beforeEach(() => {
  restoreOwnerRuntime = installOwnerTestRuntime()
})

const setup = async (renovations?: unknown) => {
  scope = new SavedBuildingsScope({
    identity: 'synthetic-renovations-form',
    isCurrent: () => true,
    invalidateAuth: () => {},
  })
  mockController = new CreationController(scope, 'http://api.test')
  mockController.registerSection({
    id: 'renovations',
    paths: [R],
    available: true,
    validate: () => [],
    completion: renovationsCompletion,
    render: RenovationsForm,
  })
  const baseline = acceptedRenovations(renovations)
  mockKey = baseline.document.building_key
  jest.spyOn(mockController, 'loadBaseline').mockResolvedValue()
  mockController.confirm(baseline.document.base!)
  scope.publishSettledObservation(mockController.origin, mockKey, baseline, {
    key: 'synthetic-owner-operation',
    stamp: '',
    operation: null,
  })
  const tolgee = Tolgee()
    .use(FormatIcu())
    .init({
      language: 'en',
      defaultNs: 'energiakartta',
      staticData: { 'en:energiakartta': en },
    })
  render(
    <TolgeeProvider tolgee={tolgee}>
      <AppThemeProvider>
        <RenovationsForm
          buildingKey={mockKey}
          onBack={() => {}}
          onCancel={() => {}}
        />
      </AppThemeProvider>
    </TolgeeProvider>
  )
}

afterEach(() => {
  restoreOwnerRuntime()
  scope?.clear()
  jest.restoreAllMocks()
})

test('renders all eight switches and only insulation reveals its validated details', async () => {
  await act(setup)
  expect(screen.getAllByRole('switch')).toHaveLength(8)
  for (const category of RENOVATION_CATEGORIES)
    expect(
      screen.getByRole('switch', {
        name: en.renovations.category[category],
      })
    ).not.toBeChecked()
  expect(screen.queryAllByRole('textbox')).toHaveLength(0)

  const insulation = screen.getByRole('switch', {
    name: en.renovations.category.top_floor_insulation,
  })
  fireEvent.click(insulation)
  const thickness = screen.getByRole('textbox', {
    name: en.renovations.field.added_insulation_thickness_mm,
  })
  const year = screen.getByRole('textbox', {
    name: en.renovations.field.execution_year,
  })
  expect(screen.getAllByRole('textbox')).toHaveLength(2)
  fireEvent.change(thickness, { target: { value: '-' } })
  expect(thickness).toHaveAttribute('aria-invalid', 'true')
  expect(screen.getByRole('button', { name: en.property.save })).toBeDisabled()
  fireEvent.click(
    screen.getByRole('switch', { name: en.renovations.category.roof })
  )
  expect(thickness).toHaveValue('-')
  expect(thickness).toHaveAttribute('aria-invalid', 'true')
  expect(screen.getByRole('button', { name: en.property.save })).toBeDisabled()
  fireEvent.change(thickness, { target: { value: '0.5' } })
  fireEvent.change(year, {
    target: { value: String(new Date().getUTCFullYear()) },
  })
  expect(screen.getByRole('button', { name: en.property.save })).toBeEnabled()
  expect(mockController.get(mockKey)!.values[R]).toMatchObject({
    top_floor_insulation: {
      completed: true,
      added_insulation_thickness_mm: 0.5,
      execution_year: new Date().getUTCFullYear(),
    },
  })

  fireEvent.click(insulation)
  expect(screen.queryAllByRole('textbox')).toHaveLength(0)
  expect(mockController.get(mockKey)!.values[R]).toEqual({
    roof: { completed: true },
    top_floor_insulation: { completed: false },
  })
  expect(
    mockController.get(mockKey)!.buffers?.[
      renovationControl('added_insulation_thickness_mm')
    ]
  ).toBeUndefined()
  expect(
    mockController.get(mockKey)!.buffers?.[renovationControl('execution_year')]
  ).toBeUndefined()

  fireEvent.click(insulation)
  const resetThickness = screen.getByRole('textbox', {
    name: en.renovations.field.added_insulation_thickness_mm,
  })
  fireEvent.change(resetThickness, { target: { value: '-' } })
  fireEvent.click(screen.getByRole('button', { name: en.renovations.reset }))
  expect(screen.queryAllByRole('textbox')).toHaveLength(0)
  expect(mockController.get(mockKey)!.buffers).toEqual({})
})

test.each([
  ['unanswered', undefined, en.creation.not_saved],
  ['explicit', { facade: { completed: false } }, en.creation.saved],
] as const)('reports %s accepted renovation status', async (_, value, copy) => {
  await act(() => setup(value))
  expect(screen.getByRole('status')).toHaveTextContent(copy)
})

test('no-work, unknown, clear and reset preserve explicit sparse semantics and unrelated data', async () => {
  await act(setup)
  const facade = en.renovations.category.facade
  const windows = en.renovations.category.windows
  fireEvent.click(
    screen.getByRole('button', {
      name: `${facade}: ${en.renovations.action.no_work}`,
    })
  )
  fireEvent.click(
    screen.getByRole('button', {
      name: `${windows}: ${en.renovations.action.unknown}`,
    })
  )
  expect(mockController.get(mockKey)!.values[R]).toEqual({
    facade: { completed: false },
    windows: null,
  })
  fireEvent.click(
    screen.getByRole('button', {
      name: `${windows}: ${en.renovations.action.clear}`,
    })
  )
  expect(mockController.get(mockKey)!.values[R]).toEqual({
    facade: { completed: false },
  })
  const utilities =
    mockController.get(mockKey)!.values['scenario_inputs.utilities']
  fireEvent.click(screen.getByRole('button', { name: en.renovations.reset }))
  expect(mockController.get(mockKey)!.values[R]).toBeUndefined()
  expect(
    mockController.get(mockKey)!.values['scenario_inputs.utilities']
  ).toEqual(utilities)
})

test('keeps a historical stored year readable until a renovation edit would resubmit it', async () => {
  await act(() =>
    setup({
      top_floor_insulation: { completed: true, execution_year: 9999 },
    })
  )
  const year = screen.getByRole('textbox', {
    name: en.renovations.field.execution_year,
  })
  expect(year).toHaveValue('9999')
  expect(year).not.toHaveAttribute('aria-invalid', 'true')
  expect(screen.getByRole('button', { name: en.property.save })).toBeDisabled()

  fireEvent.click(
    screen.getByRole('switch', { name: en.renovations.category.roof })
  )
  expect(year).toHaveAttribute('aria-invalid', 'true')
  expect(screen.getByRole('button', { name: en.property.save })).toBeDisabled()
})
