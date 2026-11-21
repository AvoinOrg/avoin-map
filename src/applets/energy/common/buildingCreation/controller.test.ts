/** @jest-environment node */
import {
  installOwnerTestRuntime,
  ownerReply,
  waitForDispatch,
} from 'applets/energy/common/savedBuildings/__fixtures__/ownerRuntime'
import {
  PROPERTY_PATHS,
  propertyCompletion,
  validateProperty,
} from './property/model'
import { catalogFixture } from './property/catalog.fixture'
import {
  CreationController,
  createPreview,
  dirtyPaths,
  draftNeedsGuard,
  sectionStatus,
  type SectionRegistration,
} from './controller'
import {
  SECTION_IDS,
  validateValues,
  type PersonalValues,
  type WritablePath,
} from './fields'
import { SavedBuildingsScope } from '../savedBuildings/lifecycle'
import {
  personalV2SavedBuilding,
  historicalSavedBuilding,
} from '../savedBuildings/__fixtures__/documents'
import { getAuthAccessTokenForSession } from '#/common/auth/client'
import { CreationError } from './client'
jest.mock('#/common/auth/client', () => ({
  getAuthAccessTokenForSession: jest.fn(),
  verifyAuthProviderBinding: jest.fn(async () => ({
    status: 200,
    issuer: 'https://issuer.test',
    subject: 'owner',
  })),
}))
// Keep this existing transport regression suite pinned to its frozen v2 service.
// Production v5 selection/catalog independence is covered by representation/utilities tests.
jest.mock('../savedBuildings/representation', () => {
  const actual = jest.requireActual('../savedBuildings/representation')
  return {
    ...actual,
    PERSONAL_SCHEMA_VERSION: 2,
  }
})
const canonical = () => personalV2SavedBuilding().base!
const registration = (
  id: SectionRegistration['id'],
  paths: SectionRegistration['paths']
): SectionRegistration => ({
  id,
  paths,
  available: true,
  validate: () => [],
  render: () => null,
})
const documentFor = (values: PersonalValues = {}, revision = 1) => {
  const document = personalV2SavedBuilding()
  document.revision = revision
  document.overrides = {}
  document.scenario_inputs = {}
  document.display_name = values.display_name ?? null
  document.effective.details = { ...document.base!.details }
  document.field_provenance = { ...document.base!.field_provenance }
  document.effective.scenario_inputs = {}
  for (const [path, value] of Object.entries(values)) {
    if (path.startsWith('overrides.')) {
      const field = path.slice(10)
      Object.assign(document.overrides, { [field]: value })
      Object.assign(document.effective.details, { [field]: value })
      document.field_provenance[`details.${field}`] = {
        origin: 'user',
        status: value === null ? 'user_unknown' : 'available',
        is_override: true,
      }
    } else if (path.startsWith('scenario_inputs.')) {
      const field = path.slice(16)
      Object.assign(document.scenario_inputs, { [field]: value })
      Object.assign(document.effective.scenario_inputs, { [field]: value })
      document.field_provenance[path] = {
        origin: 'user',
        is_override: true,
        status: value === null ? 'user_unknown' : 'available',
      }
    }
  }
  return document
}
const accepted = (
  values: PersonalValues,
  revision = 1,
  status = revision === 1 ? 201 : 200
) => {
  const document = documentFor(values, revision)
  return ownerReply(JSON.stringify(document), {
    status,
    headers: { etag: `"ub1:${document.saved_id}:${revision}"` },
  })
}
const scopes: SavedBuildingsScope[] = []
const setup = async () => {
  let current = true
  const scope = new SavedBuildingsScope({
    identity: 'synthetic-session',
    isCurrent: () => current,
    invalidateAuth: () => {
      current = false
    },
  })
  scopes.push(scope)
  const controller = new CreationController(scope, 'http://energy.test')
  controller.registerSection(
    registration('property', ['overrides.floor_area', 'display_name'])
  )
  controller.registerSection(
    registration('systems', ['overrides.ventilation_description'])
  )
  controller.confirm(canonical())
  await controller.loadBaseline(canonical().building_key)
  return {
    controller,
    key: canonical().building_key,
    scope,
    expire: () => {
      current = false
      scope.clear()
    },
  }
}
let restoreOwnerRuntime: () => void
beforeEach(() => {
  restoreOwnerRuntime = installOwnerTestRuntime()
  jest.mocked(getAuthAccessTokenForSession).mockResolvedValue({
    ok: true,
    accessToken: 'synthetic',
    expiresAt: null,
  } as never)
  global.fetch = jest.fn(async () => ownerReply('{}', { status: 404 }))
})
afterEach(async () => {
  await new Promise((resolve) => setTimeout(resolve, 0))
  scopes.splice(0).forEach((scope) => scope.clear())
  jest.restoreAllMocks()
})

test('closed field bounds retain zero/null and reject unsupported or invalid input', () => {
  expect(
    validateValues({
      'overrides.floor_area': 0,
      'overrides.heated_net_area': null,
    })
  ).toEqual([])
  for (const value of [NaN, Infinity, -1, 10_000_001, '0', false])
    expect(validateValues({ 'overrides.floor_area': value } as never)).toEqual([
      'overrides.floor_area',
    ])
  expect(
    validateValues(
      {
        'scenario_inputs.resident_count': 0,
        'overrides.construction_year': 2032,
      },
      2026
    )
  ).toHaveLength(2)
  expect(
    validateValues({ 'overrides.ventilation_description': 'text\n\tmore' })
  ).toEqual([])
  expect(validateValues({ display_name: '\u0000name' })).toEqual([
    'display_name',
  ])
  expect(() =>
    validateValues({ 'overrides.annual_cost': 1 } as never)
  ).toThrow()
})
test('unimplemented sections stay unavailable; registration rejects duplicate and cross-section paths', async () => {
  const { controller, key } = await setup()
  expect(
    sectionStatus(controller.get(key)!, controller.registration('utilities'))
  ).toMatchObject({ available: false, valid: false, complete: false })
  expect(() =>
    controller.registerSection(
      registration('utilities', ['overrides.floor_area'])
    )
  ).toThrow()
  expect(() =>
    controller.registerSection(
      registration('utilities', ['overrides.unknown'] as never)
    )
  ).toThrow()
  expect(() =>
    controller.editSection({
      key,
      section: 'property',
      intent: { set: { 'overrides.ventilation_description': 'other' } },
    })
  ).toThrow()
  await expect(
    controller.saveSection({ key, section: 'utilities' })
  ).rejects.toThrow()
  expect(SECTION_IDS).toEqual([
    'property',
    'systems',
    'utilities',
    'renovations',
  ])
})
test('confirmation/reset/navigation never save; drafts reuse exact key and preserve sibling edits', async () => {
  const { controller, key } = await setup()
  controller.confirm(canonical())
  controller.editSection({
    key,
    section: 'property',
    intent: { set: { 'overrides.floor_area': 0 } },
  })
  controller.editSection({
    key,
    section: 'systems',
    intent: { set: { 'overrides.ventilation_description': 'local' } },
  })
  controller.resetSection({ key, section: 'property' })
  expect(controller.get(key)!.values).toEqual({
    'overrides.ventilation_description': 'local',
    display_name: null,
  })
  expect(
    jest
      .mocked(fetch)
      .mock.calls.every(
        ([, request]) => !request?.method || request.method === 'GET'
      )
  ).toBe(true)
  expect(draftNeedsGuard(controller.get(key)!)).toBe(true)
})
test('initial section PUT excludes sibling dirty values; later PATCH/reset preserve accepted siblings and newer edits', async () => {
  const { controller, key } = await setup()
  controller.editSection({
    key,
    section: 'property',
    intent: { set: { 'overrides.floor_area': 0 } },
  })
  controller.editSection({
    key,
    section: 'systems',
    intent: { set: { 'overrides.ventilation_description': 'keep local' } },
  })
  let finish!: (value: Response) => void
  jest.mocked(fetch).mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve
      })
  )
  const saving = controller.saveSection({ key, section: 'property' })
  await waitForDispatch(() => finish)
  const [, request] = jest.mocked(fetch).mock.calls.at(-1)!
  expect(request?.method).toBe('PUT')
  expect(request?.headers).toMatchObject({ 'If-None-Match': '*' })
  expect(JSON.parse(request!.body as string)).toEqual({
    schema_version: 2,
    overrides: { floor_area: 0 },
  })
  await expect(
    controller.saveSection({ key, section: 'systems' })
  ).rejects.toThrow()
  controller.editSection({
    key,
    section: 'property',
    intent: { set: { 'overrides.floor_area': 120 } },
  })
  jest
    .mocked(fetch)
    .mockResolvedValueOnce(accepted({ 'overrides.floor_area': 0 }, 1, 200))
  finish(accepted({ 'overrides.floor_area': 0 }))
  await saving
  expect(controller.get(key)!.values).toMatchObject({
    'overrides.floor_area': 120,
    'overrides.ventilation_description': 'keep local',
  })
  expect(
    sectionStatus(controller.get(key)!, controller.registration('property'))
  ).toMatchObject({ dirty: true, touched: true, valid: true, saved: false })
  controller.discardSectionEdits({ key, section: 'property' })
  expect(controller.get(key)!.values['overrides.floor_area']).toBe(0)
  controller.resetSection({ key, section: 'property' })
  jest.mocked(fetch).mockResolvedValueOnce(accepted({}, 2))
  await controller.saveSection({ key, section: 'property' })
  const [, patch] = jest.mocked(fetch).mock.calls.at(-1)!
  expect(patch?.method).toBe('PATCH')
  expect(patch?.headers).toMatchObject({
    'If-Match': `"ub1:${documentFor().saved_id}:1"`,
  })
  expect(JSON.parse(patch!.body as string)).toMatchObject({
    unset: ['overrides.floor_area'],
  })
  expect(controller.get(key)!.values['overrides.ventilation_description']).toBe(
    'keep local'
  )
  expect(controller.get(key)!.baseline!.document.overrides).toEqual({})
})
test('412 retains edits, requires a deliberate read/reconciliation and never retries', async () => {
  const { controller, key } = await setup()
  controller.editSection({
    key,
    section: 'property',
    intent: { set: { 'overrides.floor_area': 25 } },
  })
  jest.mocked(fetch).mockResolvedValueOnce(ownerReply('{}', { status: 412 }))
  await controller.saveSection({ key, section: 'property' })
  expect(controller.get(key)!.mutation).toBe('conflict')
  await expect(
    controller.saveSection({ key, section: 'property' })
  ).rejects.toThrow()
  const response = accepted({ 'overrides.floor_area': 10 }, 2)
  jest.mocked(fetch).mockResolvedValueOnce(response)
  // Owner GET uses 200; revision two fixture is a current existing document.
  await controller.reloadForReconciliation(key)
  await controller.reconcile({ key, keepEdits: ['overrides.floor_area'] })
  expect(controller.get(key)!.values['overrides.floor_area']).toBe(25)
  expect(controller.get(key)!.baseline!.document.revision).toBe(2)
})
test.each([
  { mode: 'refresh', keepPropertyEdit: false },
  { mode: 'refresh', keepPropertyEdit: true },
  { mode: 'reconciliation', keepPropertyEdit: false },
  { mode: 'reconciliation', keepPropertyEdit: true },
] as const)(
  'owner absence clears accepted section status after $mode (keep property edit: $keepPropertyEdit)',
  async ({ mode, keepPropertyEdit }) => {
    const { controller, key } = await setup()
    const property = controller.registration('property')
    controller.editSection({
      key,
      section: 'property',
      intent: { set: { 'overrides.floor_area': 25 } },
    })
    jest
      .mocked(fetch)
      .mockResolvedValueOnce(accepted({ 'overrides.floor_area': 25 }))
      .mockResolvedValueOnce(accepted({ 'overrides.floor_area': 25 }, 1, 200))
    await controller.saveSection({ key, section: 'property' })
    expect(sectionStatus(controller.get(key)!, property)).toMatchObject({
      dirty: false,
      saved: true,
      complete: true,
    })
    controller.editSection({
      key,
      section: 'systems',
      intent: { set: { 'overrides.ventilation_description': 'keep local' } },
    })
    if (keepPropertyEdit || mode === 'reconciliation')
      controller.editSection({
        key,
        section: 'property',
        intent: { set: { 'overrides.floor_area': 50 } },
      })
    if (mode === 'refresh') {
      await controller.loadBaseline(key)
      expect(controller.get(key)!.mutation).toBe('conflict')
      await controller.reloadForReconciliation(key)
      const affected = controller.get(key)!.recoverySection
      await controller.reconcile({
        key,
        keepEdits:
          affected === 'systems'
            ? ['overrides.ventilation_description']
            : keepPropertyEdit
              ? ['overrides.floor_area']
              : [],
      })
    } else {
      jest
        .mocked(fetch)
        .mockResolvedValueOnce(ownerReply('{}', { status: 412 }))
      await controller.saveSection({ key, section: 'property' })
      expect(controller.get(key)!.mutation).toBe('conflict')
      await controller.reloadForReconciliation(key)
      expect(controller.get(key)!.reconciliation).toBe('absent')
      // Reading conflict state does not adopt it or discard either section.
      expect(controller.get(key)!.baselineStatus).toBe('present')
      expect(controller.get(key)!.values['overrides.floor_area']).toBe(50)
      await controller.reconcile({
        key,
        keepEdits: [
          'overrides.ventilation_description',
          ...(keepPropertyEdit ? ['overrides.floor_area' as const] : []),
        ],
      })
    }
    const entry = controller.get(key)!
    expect(entry.baselineStatus).toBe('absent')
    expect(entry.baseline).toBeNull()
    expect(entry.acceptedSections).toEqual({})
    expect(entry.values).toEqual({
      display_name: null,
      'overrides.ventilation_description': 'keep local',
      ...(keepPropertyEdit ? { 'overrides.floor_area': 50 } : {}),
    })
    expect(sectionStatus(entry, property)).toMatchObject({
      dirty: keepPropertyEdit,
      touched: true,
      valid: true,
      saved: false,
      complete: false,
    })
    expect(
      sectionStatus(entry, controller.registration('systems'))
    ).toMatchObject({
      dirty: true,
      touched: true,
      saved: false,
      complete: false,
    })
    // A later read cannot resurrect completion from the vanished record.
    jest
      .mocked(fetch)
      .mockResolvedValueOnce(accepted({ 'overrides.floor_area': 12 }, 2))
    await controller.loadBaseline(key)
    expect(controller.get(key)!.baselineStatus).toBe('present')
    expect(sectionStatus(controller.get(key)!, property)).toMatchObject({
      saved: !keepPropertyEdit,
      complete: !keepPropertyEdit,
    })
    expect(
      controller.get(key)!.values['overrides.ventilation_description']
    ).toBe('keep local')
  }
)
test('section persistence requires a present accepted baseline; unregistered sections are untouched', async () => {
  const { controller, key } = await setup()
  controller.editSection({
    key,
    section: 'property',
    intent: { set: { 'overrides.floor_area': 25 } },
  })
  jest
    .mocked(fetch)
    .mockResolvedValueOnce(accepted({ 'overrides.floor_area': 25 }))
    .mockResolvedValueOnce(accepted({ 'overrides.floor_area': 25 }, 1, 200))
  await controller.saveSection({ key, section: 'property' })
  const entry = controller.get(key)!
  const property = controller.registration('property')
  for (const baselineStatus of ['loading', 'absent', 'unavailable'] as const)
    expect(sectionStatus({ ...entry, baselineStatus }, property)).toMatchObject(
      {
        saved: false,
        complete: false,
      }
    )
  expect(
    sectionStatus(
      { ...entry, baseline: null, values: { display_name: null } },
      property
    )
  ).toMatchObject({
    dirty: false,
    saved: false,
    complete: false,
  })
  expect(sectionStatus(entry)).toMatchObject({
    available: false,
    touched: false,
    saved: false,
    complete: false,
  })
})
test('discard during a pending save retains its response fence and becomes dirty against the accepted result', async () => {
  const { controller, key } = await setup()
  jest
    .mocked(fetch)
    .mockResolvedValueOnce(accepted({ 'overrides.floor_area': 10 }, 2))
  await controller.loadBaseline(key)
  controller.editSection({
    key,
    section: 'property',
    intent: { set: { 'overrides.floor_area': 20 } },
  })
  let finish!: (response: Response) => void
  jest.mocked(fetch).mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve
      })
  )
  const saving = controller.saveSection({ key, section: 'property' })
  await waitForDispatch(() => finish)
  controller.discardSectionEdits({ key, section: 'property' })
  expect(dirtyPaths(controller.get(key)!)).toEqual([])
  finish(accepted({ 'overrides.floor_area': 20 }, 3))
  await saving
  expect(controller.get(key)!.values['overrides.floor_area']).toBe(10)
  expect(controller.get(key)!.baseline!.document.overrides.floor_area).toBe(20)
  expect(dirtyPaths(controller.get(key)!)).toEqual(['overrides.floor_area'])
})
test.each(['saved', 'discarded', 'reverted'] as const)(
  'conflict recovery adopts authoritative clean siblings after a %s edit',
  async (previousEdit) => {
    const { controller, key } = await setup()
    controller.editSection({
      key,
      section: 'property',
      intent: { set: { 'overrides.floor_area': 25 } },
    })
    jest
      .mocked(fetch)
      .mockResolvedValueOnce(accepted({ 'overrides.floor_area': 25 }))
      .mockResolvedValueOnce(accepted({ 'overrides.floor_area': 25 }, 1, 200))
    await controller.saveSection({ key, section: 'property' })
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
      intent: { set: { 'overrides.ventilation_description': 'local note' } },
    })
    jest.mocked(fetch).mockResolvedValueOnce(ownerReply('{}', { status: 412 }))
    await controller.saveSection({ key, section: 'systems' })
    jest
      .mocked(fetch)
      .mockResolvedValueOnce(accepted({ 'overrides.floor_area': 50 }, 2))
    await controller.reloadForReconciliation(key)
    expect(dirtyPaths(controller.get(key)!)).toEqual([
      'overrides.ventilation_description',
    ])
    // Even a caller supplying obsolete generation keys cannot resurrect clean values.
    await controller.reconcile({
      key,
      keepEdits: Object.keys(controller.get(key)!.edits) as WritablePath[],
    })
    expect(controller.get(key)!.values).toMatchObject({
      'overrides.floor_area': 50,
      'overrides.ventilation_description': 'local note',
    })
    expect(
      sectionStatus(controller.get(key)!, controller.registration('property'))
        .dirty
    ).toBe(false)
    expect(controller.get(key)!.edits).not.toHaveProperty(
      'overrides.floor_area'
    )
  }
)
test('recovery retains current zero/null/unset intent and post-dispatch edits, then saves only that intent', async () => {
  const { controller, key } = await setup()
  controller.registerSection(
    registration('utilities', ['scenario_inputs.resident_count'])
  )
  jest.mocked(fetch).mockResolvedValueOnce(
    accepted(
      {
        display_name: 'Accepted name',
        'overrides.floor_area': 25,
        'scenario_inputs.resident_count': 2,
      },
      2
    )
  )
  await controller.loadBaseline(key)
  controller.editSection({
    key,
    section: 'property',
    intent: { set: { 'overrides.floor_area': 0, display_name: null } },
  })
  controller.resetSection({ key, section: 'utilities' })
  let finish!: (response: Response) => void
  jest.mocked(fetch).mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve
      })
  )
  const saving = controller.saveSection({ key, section: 'property' })
  await waitForDispatch(() => finish)
  controller.editSection({
    key,
    section: 'systems',
    intent: {
      set: { 'overrides.ventilation_description': 'newer local note' },
    },
  })
  finish(ownerReply('{}', { status: 412 }))
  await saving
  const server = {
    display_name: 'Server name',
    'overrides.floor_area': 50,
    'scenario_inputs.resident_count': 3,
  }
  jest.mocked(fetch).mockResolvedValueOnce(accepted(server, 3))
  await controller.reloadForReconciliation(key)
  await controller.reconcile({
    key,
    keepEdits: dirtyPaths(controller.get(key)!),
  })
  expect(controller.get(key)!.values).toEqual({
    display_name: null,
    'overrides.floor_area': 0,
    'overrides.ventilation_description': 'newer local note',
  })
  jest.mocked(fetch).mockResolvedValueOnce(
    accepted(
      {
        ...server,
        display_name: null,
        'overrides.floor_area': 0,
      },
      4
    )
  )
  await controller.saveSection({ key, section: 'property' })
  const [, request] = jest.mocked(fetch).mock.calls.at(-1)!
  expect(request?.headers).toMatchObject({
    'If-Match': `"ub1:${documentFor().saved_id}:3"`,
  })
  expect(JSON.parse(request!.body as string)).toEqual({
    schema_version: 2,
    display_name: null,
    set: { overrides: { floor_area: 0 } },
    unset: [],
  })
  expect(dirtyPaths(controller.get(key)!)).toEqual(
    expect.arrayContaining([
      'scenario_inputs.resident_count',
      'overrides.ventilation_description',
    ])
  )
})
test('lost response and 404 readback remain unknown and block creation retry; sign-out fences late writes', async () => {
  const { controller, key, expire } = await setup()
  controller.editSection({
    key,
    section: 'property',
    intent: { set: { 'overrides.floor_area': 0 } },
  })
  jest.mocked(fetch).mockRejectedValueOnce(new Error('response lost'))
  await controller.saveSection({ key, section: 'property' })
  expect(controller.get(key)!.mutation).toBe('outcome-unknown')
  await controller.reloadForReconciliation(key)
  await expect(controller.reconcile({ key, keepEdits: [] })).rejects.toThrow(
    'unknown'
  )
  await expect(
    controller.saveSection({ key, section: 'property' })
  ).rejects.toThrow()
  expire()
  expect(controller.get(key)).toBeUndefined()
})
test('matching persisted readback leaves an unresolved create fenced', async () => {
  const { controller, key } = await setup()
  controller.editSection({
    key,
    section: 'property',
    intent: { set: { 'overrides.floor_area': null } },
  })
  jest.mocked(fetch).mockRejectedValueOnce(new CreationError('network'))
  await controller.saveSection({ key, section: 'property' })
  const value = accepted({ 'overrides.floor_area': null })
  jest
    .mocked(fetch)
    .mockResolvedValueOnce(
      ownerReply(await value.text(), { status: 200, headers: value.headers })
    )
  await controller.reloadForReconciliation(key)
  await expect(controller.reconcile({ key, keepEdits: [] })).rejects.toThrow(
    'unknown'
  )
  expect(controller.get(key)!.mutation).toBe('outcome-unknown')
})
test('reset on an absent draft is local; a later explicit empty save is allowed', async () => {
  const { controller, key } = await setup()
  controller.editSection({
    key,
    section: 'property',
    intent: { set: { display_name: 'temporary', 'overrides.floor_area': 10 } },
  })
  controller.resetSection({ key, section: 'property' })
  expect(
    sectionStatus(controller.get(key)!, controller.registration('property'))
      .dirty
  ).toBe(false)
  expect(
    sectionStatus(controller.get(key)!, controller.registration('property'))
      .canSave
  ).toBe(true)
  expect(
    jest
      .mocked(fetch)
      .mock.calls.every(
        ([, request]) => !request?.method || request.method === 'GET'
      )
  ).toBe(true)
})
test('an owner read in progress disables Save until the current result qualifies', async () => {
  const { controller, key } = await setup()
  let releaseRead!: (response: Response) => void
  jest.mocked(fetch).mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        releaseRead = resolve
      })
  )
  const reading = controller.loadBaseline(key)
  while (!releaseRead)
    await new Promise<void>((resolve) => setImmediate(resolve))
  controller.editSection({
    key,
    section: 'property',
    intent: { set: { 'overrides.floor_area': 25 } },
  })
  await expect(
    controller.saveSection({ key, section: 'property' })
  ).rejects.toThrow('not saveable')
  releaseRead(ownerReply('{}', { status: 404 }))
  await reading
  expect(
    sectionStatus(controller.get(key)!, controller.registration('property'))
      .canSave
  ).toBe(true)
})
test('sign-out during dispatch purges values and fences a late accepted response', async () => {
  const { controller, key, expire } = await setup()
  let finish!: (response: Response) => void
  controller.editSection({
    key,
    section: 'property',
    intent: { set: { 'overrides.floor_area': 1 } },
  })
  jest.mocked(fetch).mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve
      })
  )
  const saving = controller.saveSection({ key, section: 'property' })
  await waitForDispatch(() => finish)
  expire()
  finish(accepted({ 'overrides.floor_area': 1 }))
  await saving
  expect(controller.get(key)).toBeUndefined()
})
test('failed ordinary owner reads never establish absence or permit PUT', async () => {
  const { controller, key } = await setup()
  jest.mocked(fetch).mockResolvedValueOnce(ownerReply('{}', { status: 503 }))
  await controller.loadBaseline(key)
  expect(controller.get(key)!.baselineStatus).toBe('unavailable')
  controller.editSection({
    key,
    section: 'property',
    intent: { set: { 'overrides.floor_area': 1 } },
  })
  await expect(
    controller.saveSection({ key, section: 'property' })
  ).rejects.toThrow()
})
test('an unchanged baseline after an unknown PATCH cannot authorize retry', async () => {
  const { controller, key } = await setup()
  const existing = accepted({ 'overrides.floor_area': 10 }, 2)
  const originalBody = await existing.text()
  jest
    .mocked(fetch)
    .mockResolvedValueOnce(
      ownerReply(originalBody, { status: 200, headers: existing.headers })
    )
  await controller.loadBaseline(key)
  controller.editSection({
    key,
    section: 'property',
    intent: { set: { 'overrides.floor_area': 20 } },
  })
  jest
    .mocked(fetch)
    .mockRejectedValueOnce(new Error('lost'))
    .mockResolvedValueOnce(
      ownerReply(originalBody, { status: 200, headers: existing.headers })
    )
  await controller.saveSection({ key, section: 'property' })
  jest
    .mocked(fetch)
    .mockResolvedValueOnce(
      ownerReply(originalBody, { status: 200, headers: existing.headers })
    )
  await controller.reloadForReconciliation(key)
  await expect(controller.reconcile({ key, keepEdits: [] })).rejects.toThrow(
    'unknown'
  )
  await expect(
    controller.saveSection({ key, section: 'property' })
  ).rejects.toThrow()
})
test('temporarily unverified write results are hidden and become unknown, without erasing the same lifetime', async () => {
  let trusted = true
  const scope = new SavedBuildingsScope({
    identity: 'rolling-session',
    isCurrent: () => trusted,
    invalidateAuth: () => {},
  })
  scopes.push(scope)
  const controller = new CreationController(scope, 'http://energy.test')
  controller.registerSection(registration('property', ['overrides.floor_area']))
  const key = canonical().building_key
  controller.confirm(canonical())
  await controller.loadBaseline(key)
  controller.editSection({
    key,
    section: 'property',
    intent: { set: { 'overrides.floor_area': 1 } },
  })
  let finish!: (response: Response) => void
  jest.mocked(fetch).mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve
      })
  )
  const saving = controller.saveSection({ key, section: 'property' })
  await waitForDispatch(() => finish)
  trusted = false
  finish(accepted({ 'overrides.floor_area': 1 }))
  await saving
  trusted = true
  expect(controller.get(key)!.mutation).toBe('outcome-unknown')
  expect(controller.get(key)!.values['overrides.floor_area']).toBe(1)
  expect(controller.get(key)!.baseline).toBeNull()
})
test('same key reuses one entry while buildings and API origins stay isolated', async () => {
  const { controller, key, scope } = await setup()
  controller.editSection({
    key,
    section: 'property',
    intent: { set: { 'overrides.floor_area': 12 } },
  })
  controller.confirm(canonical())
  expect(controller.get(key)!.values['overrides.floor_area']).toBe(12)
  const otherBase = { ...canonical(), building_key: 'another-building' }
  controller.confirm(otherBase)
  await controller.loadBaseline(otherBase.building_key)
  expect(controller.get(otherBase.building_key)!.values).not.toHaveProperty(
    'overrides.floor_area'
  )
  const otherOrigin = new CreationController(scope, 'http://another.test')
  otherOrigin.confirm(canonical())
  await otherOrigin.loadBaseline(key)
  expect(otherOrigin.get(key)!.values).not.toHaveProperty(
    'overrides.floor_area'
  )
})
test('a delayed cache refresh from an older accepted mutation cannot publish over a newer revision', async () => {
  const { controller, key, scope } = await setup()
  let release!: () => void
  jest.spyOn(scope.queryClient, 'cancelQueries').mockImplementationOnce(
    () =>
      new Promise<void>((done) => {
        release = done
      })
  )
  controller.editSection({
    key,
    section: 'property',
    intent: { set: { 'overrides.floor_area': 25 } },
  })
  jest
    .mocked(fetch)
    .mockResolvedValueOnce(accepted({ 'overrides.floor_area': 25 }))
    .mockResolvedValueOnce(accepted({ 'overrides.floor_area': 25 }, 1, 200))
  await controller.saveSection({ key, section: 'property' })
  controller.editSection({
    key,
    section: 'property',
    intent: { set: { 'overrides.floor_area': 35 } },
  })
  jest
    .mocked(fetch)
    .mockResolvedValueOnce(accepted({ 'overrides.floor_area': 35 }, 2))
  await controller.saveSection({ key, section: 'property' })
  release()
  await new Promise((done) => setTimeout(done, 0))
  expect(
    scope.queryClient.getQueryData<{
      result: { document: { revision: number } }
    }>(['energy-owner-detail', scope.identity, 'http://energy.test', key, 2])
      ?.result.document.revision
  ).toBe(2)
})
test('core NoSession during token acquisition destroys private values before a write can dispatch', async () => {
  const { controller, key } = await setup()
  controller.editSection({
    key,
    section: 'property',
    intent: { set: { 'overrides.floor_area': 25 } },
  })
  jest.mocked(getAuthAccessTokenForSession).mockResolvedValueOnce({
    ok: false,
    accessToken: null,
    accessTokenExpiresAt: null,
    scopes: [],
    error: 'NoSession',
  })
  const before = jest.mocked(fetch).mock.calls.length
  await controller.saveSection({ key, section: 'property' })
  expect(jest.mocked(fetch).mock.calls.length).toBe(before)
  expect(controller.get(key)).toBeUndefined()
})
test('preview retains unknown/null and removes stale labels rather than promoting invalid input', async () => {
  const { controller, key } = await setup()
  const base = {
    ...canonical(),
    details: {
      ...canonical().details,
      main_purpose: '05',
      ventilation_type_id: null,
      ventilation_description: null,
    },
    code_labels: { main_purpose: { label_en: 'Source code label' } },
  }
  controller.confirm(base)
  controller.registerSection(
    registration('utilities', [
      'overrides.main_purpose',
      'overrides.ventilation_type_id',
    ])
  )
  controller.editSection({
    key,
    section: 'utilities',
    intent: {
      set: {
        'overrides.main_purpose': '06',
        'overrides.ventilation_type_id': null,
      },
    },
  })
  const preview = createPreview(controller.get(key)!)
  expect(preview.codeLabels.main_purpose).toBeUndefined()
  expect(preview.details.ventilation_category).toBe('no_info')
  expect(preview.provenance['details.ventilation_category'].status).toBe(
    'available'
  )
  controller.editSection({
    key,
    section: 'property',
    intent: { set: { 'overrides.floor_area': -1 } },
  })
  expect(
    createPreview(controller.get(key)!).provenance['details.floor_area'].status
  ).toBe('invalid')
})
test('current source loss retains accepted personal history without using historical address as fallback', async () => {
  const { controller, key } = await setup()
  const document = {
    ...historicalSavedBuilding(),
    schema_version: 2,
    document_schema_version: 2,
    input_status: personalV2SavedBuilding().input_status,
  }
  document.field_provenance['scenario_inputs.resident_count'] = {
    origin: 'user',
    is_override: true,
    status: 'user_unknown',
  }
  jest.mocked(fetch).mockResolvedValueOnce(
    ownerReply(JSON.stringify(document), {
      status: 200,
      headers: { etag: `"ub1:${document.saved_id}:${document.revision}"` },
    })
  )
  await controller.loadBaseline(key)
  const entry = controller.get(key)!
  expect(entry.baseline!.document.last_known_summary.address_fin).toBeTruthy()
  const preview = createPreview(entry)
  expect(preview.details.address_fin).toBeUndefined()
  expect(preview.details.floor_area).toBe(0)
  expect(preview.model).toBeUndefined()
  controller.resetSection({ key, section: 'property' })
  expect(createPreview(controller.get(key)!).details.floor_area).toBeUndefined()
})
test.each([true, false])(
  'ventilation preview follows overlay policy with canonical base available=%s',
  async (available) => {
    const { controller, key } = await setup()
    const base = canonical()
    base.details.ventilation_type_id = null
    base.details.ventilation_description = null
    controller.confirm(base)
    controller.registerSection(
      registration('utilities', ['overrides.ventilation_type_id'])
    )
    const preview = () =>
      createPreview({
        ...controller.get(key)!,
        canonical: available ? base : null,
      })
    expect(preview().details.ventilation_category).toBe(
      available ? 'no_info' : null
    )
    expect(preview().provenance['details.ventilation_category']).toMatchObject({
      origin: 'derived',
      source: 'ventilation_policy_v1',
      status: available ? 'available' : 'source_unavailable',
      is_override: false,
    })
    controller.editSection({
      key,
      section: 'utilities',
      intent: { set: { 'overrides.ventilation_type_id': null } },
    })
    expect(preview().details.ventilation_category).toBe(
      available ? 'no_info' : null
    )
    expect(preview().provenance['details.ventilation_category']).toMatchObject({
      status: available ? 'available' : 'user_unknown',
      is_override: true,
    })
    controller.editSection({
      key,
      section: 'utilities',
      intent: { set: { 'overrides.ventilation_type_id': '1' } },
    })
    expect(preview().details.ventilation_category).toBe('mechanical')
    controller.editSection({
      key,
      section: 'utilities',
      intent: { set: { 'overrides.ventilation_type_id': 'invalid' } },
    })
    expect(preview().details.ventilation_category).toBeNull()
    expect(preview().provenance['details.ventilation_category'].status).toBe(
      'invalid'
    )
    controller.resetSection({ key, section: 'utilities' })
    expect(preview().details.ventilation_category).toBe(
      available ? 'no_info' : null
    )
    expect(
      preview().provenance['details.ventilation_category'].is_override
    ).toBe(false)
  }
)
test('resident preview distinguishes supplied, unknown, invalid and absent/default input', async () => {
  const { controller, key } = await setup()
  controller.registerSection(
    registration('utilities', ['scenario_inputs.resident_count'])
  )
  const preview = () => createPreview(controller.get(key)!)
  const defaultProvenance = {
    origin: 'unavailable',
    source: 'frontend_default',
    status: 'missing',
    reason: 'frontend_default_not_computed',
    is_override: false,
  }
  expect(preview().scenarioInputs).not.toHaveProperty('resident_count')
  expect(preview().provenance['scenario_inputs.resident_count']).toMatchObject(
    defaultProvenance
  )
  for (const [value, status] of [
    [2, 'available'],
    [null, 'user_unknown'],
    [0, 'invalid'],
  ] as const) {
    controller.editSection({
      key,
      section: 'utilities',
      intent: { set: { 'scenario_inputs.resident_count': value } },
    })
    expect(preview().scenarioInputs.resident_count).toBe(value)
    expect(
      preview().provenance['scenario_inputs.resident_count']
    ).toMatchObject({
      origin: 'user',
      source: 'scenario_inputs.resident_count',
      status,
      is_override: true,
    })
  }
  controller.resetSection({ key, section: 'utilities' })
  expect(preview().scenarioInputs).not.toHaveProperty('resident_count')
  expect(preview().provenance['scenario_inputs.resident_count']).toMatchObject(
    defaultProvenance
  )
})
test('unchanged accepted resident provenance is retained until a local set or unset replaces it', async () => {
  const { controller, key } = await setup()
  controller.registerSection(
    registration('utilities', ['scenario_inputs.resident_count'])
  )
  const document = documentFor({ 'scenario_inputs.resident_count': 2 }, 2)
  const provenance = {
    origin: 'user' as const,
    source: 'scenario_inputs.resident_count',
    status: 'available' as const,
    is_override: true,
    reason: 'accepted provenance',
  }
  document.field_provenance['scenario_inputs.resident_count'] = provenance
  jest.mocked(fetch).mockResolvedValueOnce(
    ownerReply(JSON.stringify(document), {
      status: 200,
      headers: { etag: `"ub1:${document.saved_id}:2"` },
    })
  )
  await controller.loadBaseline(key)
  expect(
    createPreview(controller.get(key)!).provenance[
      'scenario_inputs.resident_count'
    ]
  ).toEqual(provenance)
  controller.resetSection({ key, section: 'utilities' })
  expect(
    createPreview(controller.get(key)!).provenance[
      'scenario_inputs.resident_count'
    ]
  ).toMatchObject({
    origin: 'unavailable',
    source: 'frontend_default',
    status: 'missing',
  })
})
test('a competing saved row does not retire an uncertain initial create', async () => {
  const { controller, key } = await setup()
  controller.editSection({
    key,
    section: 'property',
    intent: { set: { 'overrides.floor_area': 25 } },
  })
  jest.mocked(fetch).mockRejectedValueOnce(new Error('response lost'))
  jest
    .mocked(fetch)
    .mockResolvedValueOnce(accepted({ 'overrides.floor_area': 99 }, 2))
  await controller.saveSection({ key, section: 'property' })
  expect(controller.get(key)!.mutation).toBe('outcome-unknown')
  expect(controller.reconciliationStatus(key)).toBe('different')
  await expect(
    controller.reconcile({ key, keepEdits: ['overrides.floor_area'] })
  ).rejects.toThrow('unknown')
  await expect(
    controller.saveSection({ key, section: 'property' })
  ).rejects.toThrow()
})

test('unexpected bodyless success cannot be treated as a failed write or retried', async () => {
  const { controller, key } = await setup()
  controller.editSection({
    key,
    section: 'property',
    intent: { set: { 'overrides.floor_area': 25 } },
  })
  jest.mocked(fetch).mockResolvedValueOnce(ownerReply(null, { status: 204 }))
  await controller.saveSection({ key, section: 'property' })
  expect(controller.get(key)!.mutation).toBe('outcome-unknown')
  await expect(
    controller.saveSection({ key, section: 'property' })
  ).rejects.toThrow()
})

const setupProperty = async () => {
  const { scope, key } = await setup()
  const controller = new CreationController(scope, 'http://energy.test')
  controller.purposeCatalog = catalogFixture()
  controller.catalogStatus = 'available'
  controller.registerSection({
    ...registration('property', PROPERTY_PATHS),
    completion: (entry) => propertyCompletion(entry, controller.purposeCatalog),
    validate: (values) => validateProperty(values, controller.purposeCatalog),
  })
  controller.registerSection(
    registration('systems', [
      'overrides.floor_area',
      'overrides.heating_method',
    ])
  )
  controller.confirm(canonical())
  await controller.loadBaseline(key)
  return { controller, key, scope }
}
test('typing then clearing before the initial owner read preserves explicit null and the next sparse write', async () => {
  const { scope, key } = await setup()
  const controller = new CreationController(scope, 'http://energy.test')
  controller.registerSection(registration('property', PROPERTY_PATHS))
  controller.registerSection(registration('systems', ['overrides.floor_area']))
  let resolveRead!: () => void
  const pending = new Promise<void>((resolve) => {
    resolveRead = resolve
  })
  jest.mocked(fetch).mockImplementation(async () => {
    await pending
    const document = documentFor({ display_name: 'Personal home' })
    return ownerReply(JSON.stringify(document), {
      headers: { etag: `"ub1:${document.saved_id}:1"` },
    })
  })
  controller.confirm(canonical())
  const reading = controller.loadBaseline(key)
  controller.editBuffer({
    key,
    section: 'property',
    path: 'display_name',
    raw: 'a',
    value: 'a',
  })
  controller.editBuffer({
    key,
    section: 'property',
    path: 'display_name',
    raw: '',
    value: null,
  })
  const guardedWhileLoading = draftNeedsGuard(controller.get(key)!)
  controller.editSection({
    key,
    section: 'systems',
    intent: { set: { 'overrides.floor_area': 0 } },
  })
  resolveRead()
  await reading
  expect(guardedWhileLoading).toBe(true)
  const entry = controller.get(key)!
  expect(entry.values.display_name).toBeNull()
  expect(entry.buffers?.display_name?.raw).toBe('')
  expect(
    sectionStatus(entry, controller.registration('property'))
  ).toMatchObject({ dirty: true, saved: false, canSave: true })
  jest.mocked(fetch).mockResolvedValueOnce(accepted({ display_name: null }, 2))
  await controller.saveSection({ key, section: 'property' })
  const request = jest.mocked(fetch).mock.calls.at(-1)![1]!
  expect(request).toMatchObject({
    method: 'PATCH',
    headers: { 'If-Match': `"ub1:${documentFor().saved_id}:1"` },
  })
  expect(JSON.parse(request.body as string)).toEqual({
    schema_version: 2,
    display_name: null,
    set: {},
    unset: [],
  })
  expect(controller.get(key)!.values).toEqual({
    display_name: null,
    'overrides.floor_area': 0,
  })
  expect(
    sectionStatus(controller.get(key)!, controller.registration('property'))
  ).toMatchObject({ dirty: false, saved: true, canSave: false })
})
test('a clean raw buffer follows a refreshed owner baseline while invalid and dirty sibling inputs survive', async () => {
  const { controller, key } = await setupProperty()
  const values = {
    display_name: 'Personal home',
    'scenario_inputs.resident_count': 4,
    'overrides.floor_area': 10,
  } as const
  const document = documentFor(values)
  jest.mocked(fetch).mockResolvedValueOnce(
    ownerReply(JSON.stringify(document), {
      headers: { etag: `"ub1:${document.saved_id}:1"` },
    })
  )
  await controller.loadBaseline(key)
  controller.editBuffer({
    key,
    section: 'property',
    path: 'display_name',
    raw: values.display_name,
    value: values.display_name,
  })
  controller.editBuffer({
    key,
    section: 'property',
    path: 'scenario_inputs.resident_count',
    raw: '4e',
  })
  controller.editBuffer({
    key,
    section: 'systems',
    path: 'overrides.floor_area',
    raw: '20',
    value: 20,
  })
  const refreshed = { ...values, display_name: 'Updated in another tab' }
  jest.mocked(fetch).mockResolvedValueOnce(accepted(refreshed, 2))
  await controller.loadBaseline(key)
  const entry = controller.get(key)!
  expect(entry.values.display_name).toBe(refreshed.display_name)
  expect(entry.buffers?.display_name).toBeUndefined()
  expect(entry.buffers?.['scenario_inputs.resident_count']?.raw).toBe('4e')
  expect(entry.buffers?.['overrides.floor_area']?.raw).toBe('20')
  expect(entry.values['overrides.floor_area']).toBe(20)
  expect(
    sectionStatus(entry, controller.registration('property'))
  ).toMatchObject({ dirty: true, saved: false, canSave: false })
  controller.discardSectionEdits({ key, section: 'property' })
  expect(
    sectionStatus(controller.get(key)!, controller.registration('property'))
  ).toMatchObject({ dirty: false, saved: true, canSave: false })
  controller.editBuffer({
    key,
    section: 'property',
    path: 'scenario_inputs.resident_count',
    raw: '5',
    value: 5,
  })
  jest
    .mocked(fetch)
    .mockResolvedValueOnce(
      accepted({ ...refreshed, 'scenario_inputs.resident_count': 5 }, 3)
    )
  await controller.saveSection({ key, section: 'property' })
  expect(
    JSON.parse(jest.mocked(fetch).mock.calls.at(-1)![1]!.body as string)
  ).toEqual({
    schema_version: 2,
    set: { scenario_inputs: { resident_count: 5 } },
    unset: [],
  })
  expect(controller.get(key)!.values['overrides.floor_area']).toBe(20)
})
test('explicit empty v2 save is permitted; saved partial is independent of completeness and cache representation', async () => {
  const { controller, key, scope } = await setupProperty()
  expect(
    sectionStatus(controller.get(key)!, controller.registration('property'))
  ).toMatchObject({ dirty: false, canSave: true, saved: false })
  jest
    .mocked(fetch)
    .mockResolvedValueOnce(accepted({}))
    .mockResolvedValueOnce(accepted({}, 1, 200))
  await controller.saveSection({ key, section: 'property' })
  expect(jest.mocked(fetch).mock.calls.at(-1)![0]).toContain(
    '?personal_schema_version=2'
  )
  expect(
    JSON.parse(
      jest
        .mocked(fetch)
        .mock.calls.find(([, request]) => request?.method === 'PUT')![1]!
        .body as string
    )
  ).toEqual({ schema_version: 2 })
  expect(
    sectionStatus(controller.get(key)!, controller.registration('property'))
  ).toMatchObject({ saved: true, complete: false, canSave: false })
  await expect(
    controller.saveSection({ key, section: 'property' })
  ).rejects.toThrow()
  await new Promise((resolve) => setTimeout(resolve, 0))
  expect(
    scope.queryClient.getQueryData([
      'energy-owner-detail',
      scope.identity,
      'http://energy.test',
      key,
      2,
    ])
  ).toBeTruthy()
  expect(
    scope.queryClient.getQueryData([
      'energy-owner-detail',
      scope.identity,
      'http://energy.test',
      key,
    ])
  ).toBeUndefined()
})
test('invalid raw/partial atomic buffers guard across remount, reset only property, and never send stale values', async () => {
  const { controller, key } = await setupProperty()
  controller.editBuffer({
    key,
    section: 'property',
    path: 'scenario_inputs.resident_count',
    raw: '2',
    value: 2,
  })
  controller.editBuffer({
    key,
    section: 'property',
    path: 'scenario_inputs.resident_count',
    raw: '2e',
    value: undefined,
  })
  controller.confirm(canonical())
  expect(
    controller.get(key)!.buffers?.['scenario_inputs.resident_count']?.raw
  ).toBe('2e')
  expect(draftNeedsGuard(controller.get(key)!)).toBe(true)
  expect(
    sectionStatus(controller.get(key)!, controller.registration('property'))
  ).toMatchObject({ valid: false, canSave: false })
  await expect(
    controller.saveSection({ key, section: 'property' })
  ).rejects.toThrow()
  controller.editSection({
    key,
    section: 'systems',
    intent: { set: { 'overrides.floor_area': 0 } },
  })
  controller.resetSection({ key, section: 'property' })
  expect(controller.get(key)!.buffers).toEqual({})
  expect(controller.get(key)!.values).toEqual({
    display_name: null,
    'overrides.floor_area': 0,
  })
  controller.editBuffer({
    key,
    section: 'property',
    path: 'scenario_inputs.personal_energy_class',
    raw: 'C|',
    value: undefined,
  })
  // An invalid sibling buffer doesn't block the systems save.
  jest
    .mocked(fetch)
    .mockResolvedValueOnce(accepted({ 'overrides.floor_area': 0 }))
  await controller.saveSection({ key, section: 'systems' })
  expect(controller.get(key)!.mutation).toBe('accepted')
  expect(
    controller.get(key)!.buffers?.['scenario_inputs.personal_energy_class']?.raw
  ).toBe('C|')
})
test('atomic copies/equality and newer same-leaf buffers survive the accepted save', async () => {
  const { controller, key } = await setupProperty()
  const path = 'scenario_inputs.personal_energy_class'
  const value = { grade: 'C', scale: 2013 } as const
  controller.editSection({
    key,
    section: 'property',
    intent: { set: { [path]: value } },
  })
  expect(controller.get(key)!.values[path]).not.toBe(value)
  let finish!: (response: Response) => void
  jest.mocked(fetch).mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve
      })
  )
  const saving = controller.saveSection({ key, section: 'property' })
  await waitForDispatch(() => finish)
  controller.editBuffer({
    key,
    section: 'property',
    path,
    raw: 'G|',
    value: undefined,
  })
  jest.mocked(fetch).mockResolvedValueOnce(accepted({ [path]: value }, 1, 200))
  finish(accepted({ [path]: value }))
  await saving
  expect(controller.get(key)!.mutation).toBe('accepted')
  expect(controller.get(key)!.buffers?.[path]?.raw).toBe('G|')
  expect(
    sectionStatus(controller.get(key)!, controller.registration('property'))
      .canSave
  ).toBe(false)
  controller.discardSectionEdits({ key, section: 'property' })
  controller.editSection({
    key,
    section: 'property',
    intent: { set: { [path]: { grade: 'C', scale: 2013 } } },
  })
  expect(dirtyPaths(controller.get(key)!)).toEqual([])
})
test('historical future estimate/unknown purpose preserve unrelated PATCH; explicit null/zero and resets stay distinct', async () => {
  const { controller, key } = await setupProperty()
  const existing = {
    'scenario_inputs.personal_energy_class_date': {
      precision: 'year',
      year: 2099,
    },
    'overrides.main_purpose': 'retired',
  } as const
  const doc = documentFor(existing, 2)
  jest.mocked(fetch).mockResolvedValueOnce(
    ownerReply(JSON.stringify(doc), {
      headers: { etag: `"ub1:${doc.saved_id}:2"` },
    })
  )
  await controller.loadBaseline(key)
  controller.purposeCatalog = null
  controller.editSection({
    key,
    section: 'property',
    intent: {
      set: {
        'scenario_inputs.apartment_studio_count': 0,
        'scenario_inputs.resident_count': null,
      },
    },
  })
  expect(
    sectionStatus(controller.get(key)!, controller.registration('property'))
      .canSave
  ).toBe(true)
  jest.mocked(fetch).mockResolvedValueOnce(
    accepted(
      {
        ...existing,
        'scenario_inputs.apartment_studio_count': 0,
        'scenario_inputs.resident_count': null,
      },
      3
    )
  )
  await controller.saveSection({ key, section: 'property' })
  const body = JSON.parse(
    jest.mocked(fetch).mock.calls.at(-1)![1]!.body as string
  )
  expect(body).toEqual({
    schema_version: 2,
    set: {
      scenario_inputs: { apartment_studio_count: 0, resident_count: null },
    },
    unset: [],
  })
  expect(controller.get(key)!.mutation).toBe('accepted')
})
test('nested class/year and indexed unset 422 errors map to atomic controls', async () => {
  const { controller, key } = await setupProperty()
  const path = 'scenario_inputs.personal_energy_class'
  controller.editSection({
    key,
    section: 'property',
    intent: { set: { [path]: { grade: 'C', scale: 2013 } } },
  })
  jest.mocked(fetch).mockResolvedValueOnce(
    ownerReply(
      JSON.stringify({
        detail: [
          {
            loc: ['body', 'scenario_inputs', 'personal_energy_class', 'scale'],
          },
        ],
      }),
      { status: 422 }
    )
  )
  await controller.saveSection({ key, section: 'property' })
  expect(controller.get(key)!.error?.fields).toEqual([path])
  jest
    .mocked(fetch)
    .mockResolvedValueOnce(accepted({ [path]: { grade: 'C', scale: 2013 } }))
    .mockResolvedValueOnce(
      accepted({ [path]: { grade: 'C', scale: 2013 } }, 1, 200)
    )
  await controller.saveSection({ key, section: 'property' })
  controller.resetSection({ key, section: 'property' })
  jest
    .mocked(fetch)
    .mockResolvedValueOnce(
      ownerReply(JSON.stringify({ detail: [{ loc: ['body', 'unset', 0] }] }), {
        status: 422,
      })
    )
    .mockResolvedValueOnce(
      accepted({ [path]: { grade: 'C', scale: 2013 } }, 1, 200)
    )
  await controller.saveSection({ key, section: 'property' })
  expect(controller.get(key)!.error?.fields).toEqual([path])
})
test('uncertain atomic write matches a fresh object readback and retains later invalid buffers', async () => {
  const { controller, key } = await setupProperty()
  const path = 'scenario_inputs.personal_energy_class'
  const values = {
    [path]: { grade: 'C', scale: 2013 },
    'scenario_inputs.personal_energy_class_date': {
      precision: 'year',
      year: 2020,
    },
  } as const
  controller.editSection({ key, section: 'property', intent: { set: values } })
  const document = documentFor(values)
  jest
    .mocked(fetch)
    .mockResolvedValueOnce(ownerReply('{}', { status: 201 }))
    .mockResolvedValueOnce(
      ownerReply(JSON.stringify(document), {
        headers: { etag: `"ub1:${document.saved_id}:1"` },
      })
    )
  await controller.saveSection({ key, section: 'property' })
  expect(controller.get(key)!.mutation).toBe('outcome-unknown')
  expect(controller.reconciliationStatus(key)).toBe('different')
  controller.editBuffer({
    key,
    section: 'property',
    path,
    raw: 'G|',
    value: undefined,
  })
  await expect(
    controller.reconcile({ key, keepEdits: [path] })
  ).rejects.toThrow('unknown')
  expect(controller.get(key)!.mutation).toBe('outcome-unknown')
  expect(controller.get(key)!.buffers?.[path]?.raw).toBe('G|')
  expect(
    controller.get(key)!.values['scenario_inputs.personal_energy_class_date']
  ).toEqual({ precision: 'year', year: 2020 })
  expect(
    jest
      .mocked(fetch)
      .mock.calls.filter(([, request]) => request?.method === 'PUT')
  ).toHaveLength(1)
})
