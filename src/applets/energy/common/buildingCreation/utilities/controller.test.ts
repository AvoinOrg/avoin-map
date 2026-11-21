/** @jest-environment node */
import { CreationController, sectionStatus } from '../controller'
import {
  SavedBuildingsScope,
  type OwnerObservation,
} from '../../savedBuildings/lifecycle'
import { readOperation } from '../../savedBuildings/operations'
import {
  UTILITY_FIELDS,
  UTILITIES_PATH as U,
  utilityControl,
} from '../../savedBuildings/utilities'
import {
  acceptedUtilities,
  utilityDocument,
} from '../../savedBuildings/__fixtures__/utilities'
import examples from '../../savedBuildings/__fixtures__/personal-v5.json'
import systemsExamples from '../../savedBuildings/__fixtures__/personal-v3.json'
import { waitForDispatch } from '../../savedBuildings/__fixtures__/ownerRuntime'
import { SYSTEMS_PROVENANCE_PATHS } from '../../savedBuildings/hvac'
import { getAuthAccessTokenForSession } from '#/common/auth/client'
import { changeUtility } from './model'
import { SystemsCopySession } from '../systems/copySession'
jest.mock('#/common/auth/client', () => ({
  getAuthAccessTokenForSession: jest.fn(),
  verifyAuthProviderBinding: jest.fn(async () => ({
    status: 200,
    issuer: 'https://issuer.test',
    subject: 'owner',
  })),
}))
const initial = examples.owner_read.scenario_inputs.utilities
let stored = utilityDocument(initial)
const scopes: SavedBuildingsScope[] = []
const response = (status = 200) =>
  new Response(JSON.stringify(stored), {
    status,
    headers: {
      'Cache-Control': 'no-store',
      etag: `"ub1:${stored.saved_id}:${stored.revision}"`,
    },
  })
const errorResponse = (status: number, code: string) =>
  Response.json(
    { detail: { code } },
    { status, headers: { 'Cache-Control': 'no-store' } }
  )
const absent = () => errorResponse(404, 'saved_building_not_found')
const rejectedWaterYear = () =>
  Response.json(
    {
      detail: [
        {
          loc: [
            'body',
            'set',
            'scenario_inputs',
            'utilities',
            'water',
            'calendar_year',
          ],
          msg: 'redacted',
          type: 'value_error',
        },
      ],
    },
    { status: 422, headers: { 'Cache-Control': 'no-store' } }
  )
const freshRow = (utilities: unknown, revision: number) => {
  const document = utilityDocument(utilities, revision)
  document.overrides = {}
  document.scenario_inputs = { utilities }
  document.effective.scenario_inputs = { utilities }
  document.systems_source_provenance = []
  document.systems_defaults.defaults_version = null
  document.systems_defaults.status = 'not_requested'
  for (const path of SYSTEMS_PROVENANCE_PATHS) {
    document.field_provenance[path] = {
      status: 'missing',
      origin: 'unavailable',
      reason: 'no_personal_default',
      is_override: false,
    }
    document.source_availability[path] = {
      status: 'missing',
      reason: 'no_personal_default',
    }
  }
  return document
}
const setup = async (isCurrent = () => true) => {
  const scope = new SavedBuildingsScope({
    identity: 'synthetic-v5-owner',
    isCurrent,
    invalidateAuth: () => {},
  })
  scopes.push(scope)
  const controller = new CreationController(scope, 'http://api.test')
  for (const [id, paths] of [
    ['utilities', [U]],
    ['property', ['display_name']],
    ['systems', ['scenario_inputs.systems']],
  ] as const)
    controller.registerSection({
      id,
      paths,
      available: true,
      validate: () => [],
      render: () => null,
    })
  controller.confirm(stored.base!)
  await controller.loadBaseline(stored.building_key)
  return { controller, key: stored.building_key, scope }
}
const editField = (
  controller: CreationController,
  key: string,
  index: number,
  value: number | null,
  raw = value === null ? '' : String(value)
) => {
  const field = UTILITY_FIELDS[index]
  const utilities = changeUtility({
    utilities: controller.get(key)!.values[U],
    field,
    value,
  })
  controller.editBuffer({
    key,
    section: 'utilities',
    path: U,
    control: utilityControl(field),
    raw,
    value: utilities,
  })
  return controller.get(key)!.values[U]!
}
const edit = (controller: CreationController, key: string, value = 0) =>
  editField(controller, key, 0, value)
beforeEach(() => {
  const storage = new Map<string, string>()
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => storage.set(key, value),
    },
  })
  Object.defineProperty(globalThis.navigator, 'locks', {
    configurable: true,
    value: { request: async (_key: string, run: () => unknown) => run() },
  })
  stored = utilityDocument(initial)
  global.fetch = jest.fn(async () => response())
  jest.mocked(getAuthAccessTokenForSession).mockResolvedValue({
    ok: true,
    accessToken: 'synthetic',
    accessTokenExpiresAt: null,
    scopes: [],
  })
})
afterEach(() => {
  scopes.splice(0).forEach((scope) => scope.clear())
  jest.restoreAllMocks()
  Reflect.deleteProperty(globalThis, 'localStorage')
  Reflect.deleteProperty(globalThis.navigator, 'locks')
})
it.each([false, true])(
  'blocks owner-read-before-save overlap; deliberate keep=%s carries only edited utility controls',
  async (keep) => {
    const { controller, key } = await setup()
    const local = edit(controller, key)
    const baseline = controller.get(key)!.baseline
    const incoming = acceptedUtilities(
      { ...initial, water: { supplied_volume_m3: 999, calendar_year: 2023 } },
      2
    )
    stored = incoming.document
    await controller.loadBaseline(key)
    expect(controller.get(key)).toMatchObject({
      mutation: 'conflict',
      baseline,
      reconciliation: null,
      values: { [U]: local },
    })
    expect(controller.get(key)!.baseline).toBe(baseline)
    const requests = jest.mocked(fetch).mock.calls.length
    await expect(
      controller.saveSection({ key, section: 'utilities' })
    ).rejects.toThrow()
    expect(fetch).toHaveBeenCalledTimes(requests)
    await controller.reloadForReconciliation(key)
    await controller.reconcile({ key, keepEdits: keep ? [U] : [] })
    expect(controller.get(key)!.baseline!.etag).toBe(incoming.etag)
    const kept = {
      ...incoming.document.scenario_inputs.utilities,
      electricity: local.electricity,
    }
    expect(controller.get(key)!.values[U]).toEqual(
      keep ? kept : incoming.document.scenario_inputs.utilities
    )
    if (keep) {
      stored = utilityDocument(kept, 3)
      await controller.saveSection({ key, section: 'utilities' })
      const [, init] = jest.mocked(fetch).mock.calls.at(-1)!
      expect(init?.headers).toMatchObject({ 'If-Match': incoming.etag })
      expect(JSON.parse(String(init?.body))).toEqual({
        schema_version: 5,
        set: { scenario_inputs: { utilities: kept } },
        unset: [],
      })
      expect(controller.get(key)!.mutation).toBe('accepted')
    }
  }
)
it('requires reconciliation when a record appears after an authoritative absence', async () => {
  global.fetch = jest.fn(async () => absent())
  const { controller, key } = await setup()
  expect(controller.get(key)!.baselineStatus).toBe('absent')
  const local = edit(controller, key, 321)
  const incoming = acceptedUtilities(
    { water: { supplied_volume_m3: 999, calendar_year: 2023 } },
    1
  )
  stored = incoming.document
  jest.mocked(fetch).mockImplementation(async () => response())

  await controller.loadBaseline(key)

  expect(controller.get(key)).toMatchObject({
    baselineStatus: 'absent',
    baseline: null,
    mutation: 'conflict',
    values: { [U]: local },
  })
  expect(controller.get(key)!.reconciliation).toBeNull()
  const requests = jest.mocked(fetch).mock.calls.length
  await expect(
    controller.saveSection({ key, section: 'utilities' })
  ).rejects.toThrow()
  expect(fetch).toHaveBeenCalledTimes(requests)

  await controller.reloadForReconciliation(key)
  await controller.reconcile({ key, keepEdits: [U] })
  const combined = controller.get(key)!.values[U]
  stored = utilityDocument(combined, 2)
  await controller.saveSection({ key, section: 'utilities' })
  const [, init] = jest.mocked(fetch).mock.calls.at(-1)!
  expect(init?.headers).toMatchObject({ 'If-Match': incoming.etag })
  expect(JSON.parse(String(init?.body))).toMatchObject({
    set: { scenario_inputs: { utilities: combined } },
  })
  expect(combined).toMatchObject({
    electricity: { grid_import_kwh: 321 },
    water: { supplied_volume_m3: 999, calendar_year: 2023 },
  })
})
it('keeps only an edited leaf when the previous utilities answer was null', async () => {
  stored = utilityDocument(null)
  const { controller, key } = await setup()
  const local = edit(controller, key, 654)
  expect(local).toEqual({
    electricity: { grid_import_kwh: 654, calendar_year: null },
    water: null,
  })
  const incoming = acceptedUtilities(
    { water: { supplied_volume_m3: 777, calendar_year: 2022 } },
    2
  )

  stored = incoming.document
  await controller.loadBaseline(key)
  await controller.reloadForReconciliation(key)
  await controller.reconcile({ key, keepEdits: [U] })

  expect(controller.get(key)!.values[U]).toEqual({
    electricity: { grid_import_kwh: 654 },
    water: { supplied_volume_m3: 777, calendar_year: 2022 },
  })
})
it('rebases edited utility leaves onto a 412 readback before retry', async () => {
  const { controller, key } = await setup()
  edit(controller, key, 222)
  jest
    .mocked(fetch)
    .mockResolvedValueOnce(errorResponse(412, 'precondition_failed'))

  await controller.saveSection({ key, section: 'utilities' })
  expect(controller.get(key)!.mutation).toBe('conflict')
  const incoming = acceptedUtilities(
    { ...initial, water: { supplied_volume_m3: 333, calendar_year: 2021 } },
    2
  )
  stored = incoming.document
  await controller.reloadForReconciliation(key)
  await controller.reloadForReconciliation(key)
  await controller.reconcile({ key, keepEdits: [U] })

  expect(controller.get(key)!.baseline!.etag).toBe(incoming.etag)
  expect(controller.get(key)!.values[U]).toEqual({
    ...incoming.document.scenario_inputs.utilities,
    electricity: {
      ...incoming.document.scenario_inputs.utilities?.electricity,
      grid_import_kwh: 222,
    },
  })
})
it('requires reconciliation when the first successful read follows an outage', async () => {
  global.fetch = jest.fn(async () => new Response('{}', { status: 503 }))
  const { controller, key } = await setup()
  expect(controller.get(key)!.baselineStatus).toBe('unavailable')
  const local = edit(controller, key, 654)
  const incoming = acceptedUtilities(
    { water: { supplied_volume_m3: 777, calendar_year: 2022 } },
    1
  )
  stored = incoming.document
  jest.mocked(fetch).mockImplementation(async () => response())

  await controller.loadBaseline(key)

  expect(controller.get(key)).toMatchObject({
    baselineStatus: 'loading',
    baseline: null,
    mutation: 'conflict',
    values: { [U]: local },
  })
  expect(controller.get(key)!.reconciliation).toBeNull()
  const requests = jest.mocked(fetch).mock.calls.length
  await expect(
    controller.saveSection({ key, section: 'utilities' })
  ).rejects.toThrow()
  expect(fetch).toHaveBeenCalledTimes(requests)
  await controller.reloadForReconciliation(key)
  await controller.reconcile({ key, keepEdits: [] })
  expect(controller.get(key)!.values[U]).toEqual(
    incoming.document.scenario_inputs.utilities
  )
})
it('adopts a genuinely matching utilities observation after absence', async () => {
  global.fetch = jest.fn(async () => absent())
  const { controller, key } = await setup()
  const local = edit(controller, key, 42)
  const incoming = acceptedUtilities(local, 1)
  stored = incoming.document
  jest.mocked(fetch).mockImplementation(async () => response())

  await controller.loadBaseline(key)

  expect(controller.get(key)!.mutation).not.toBe('conflict')
  expect(controller.get(key)!.baselineStatus).toBe('present')
  expect(controller.get(key)!.values[U]).toEqual(local)
  expect(
    sectionStatus(controller.get(key)!, controller.registration('utilities'))
      .dirty
  ).toBe(false)
})
it('adopts an untouched utilities observation after an outage', async () => {
  global.fetch = jest.fn(async () => new Response('{}', { status: 503 }))
  const { controller, key } = await setup()
  const incoming = acceptedUtilities(
    { water: { supplied_volume_m3: 15, calendar_year: 2021 } },
    1
  )
  stored = incoming.document
  jest.mocked(fetch).mockImplementation(async () => response())

  await controller.loadBaseline(key)

  expect(controller.get(key)!.mutation).not.toBe('conflict')
  expect(controller.get(key)!.baselineStatus).toBe('present')
  expect(controller.get(key)!.values[U]).toEqual(
    incoming.document.scenario_inputs.utilities
  )
})
it('protects invalid buffers, including a coincidentally matching parsed value, and retains other invalid controls', async () => {
  const { controller, key } = await setup()
  const local = edit(controller, key)
  const control = utilityControl(UTILITY_FIELDS[0])
  controller.editBuffer({
    key,
    section: 'utilities',
    path: U,
    control,
    raw: '1e',
  })
  controller.editBuffer({
    key,
    section: 'utilities',
    path: U,
    control: utilityControl(UTILITY_FIELDS[2]),
    raw: '-',
    value: undefined,
  })
  edit(controller, key, 0)
  expect(
    controller.get(key)!.buffers?.[utilityControl(UTILITY_FIELDS[2])]?.invalid
  ).toBe(true)
  controller.editBuffer({
    key,
    section: 'utilities',
    path: U,
    control,
    raw: '1e',
  })
  stored = utilityDocument(local, 2)
  await controller.loadBaseline(key)
  expect(controller.get(key)!.mutation).toBe('conflict')
  expect(controller.get(key)!.buffers?.[control]?.raw).toBe('1e')
})
it.each(['sibling', 'matching', 'untouched'])(
  'safely adopts %s owner observation and preserves local intent',
  async (kind) => {
    const { controller, key } = await setup()
    const local = kind === 'untouched' ? initial : edit(controller, key)
    const incoming = acceptedUtilities(kind === 'sibling' ? initial : local, 2)
    incoming.document.display_name = 'New sibling name'
    stored = incoming.document
    await controller.loadBaseline(key)
    expect(controller.get(key)!.baseline!.etag).toBe(incoming.etag)
    expect(controller.get(key)!.mutation).not.toBe('conflict')
    expect(controller.get(key)!.values[U]).toEqual(local)
    expect(
      sectionStatus(controller.get(key)!, controller.registration('utilities'))
        .dirty
    ).toBe(kind === 'sibling')
  }
)
it.each([undefined, null, {}])(
  'protects presence-aware atomic change to %j',
  async (incoming) => {
    const { controller, key } = await setup()
    edit(controller, key)
    stored = utilityDocument(incoming, 2)
    await controller.loadBaseline(key)
    expect(controller.get(key)!.mutation).toBe('conflict')
  }
)
it('also retains systems overlap protection', async () => {
  const { controller, key } = await setup()
  controller.editSection({
    key,
    section: 'systems',
    intent: { set: { 'scenario_inputs.systems': null } },
  })
  const incoming = acceptedUtilities(initial, 2)
  if (incoming.document.schema_version !== 5) throw new Error()
  incoming.document.scenario_inputs.systems = {
    ...incoming.document.scenario_inputs.systems,
    heated_quantities: {
      ...incoming.document.scenario_inputs.systems?.heated_quantities,
      total_area_m2: 1,
    },
  }
  incoming.document.effective.scenario_inputs.systems =
    incoming.document.scenario_inputs.systems
  stored = incoming.document
  await controller.loadBaseline(key)
  expect(controller.get(key)!.mutation).toBe('conflict')
})
it('preserves dirty siblings and later/reset edits after an accepted dispatch', async () => {
  const { controller, key } = await setup()
  const local = edit(controller, key)
  controller.editSection({
    key,
    section: 'property',
    intent: { set: { display_name: 'Unsaved sibling' } },
  })
  let finish!: (r: Response) => void
  jest.mocked(fetch).mockImplementationOnce(
    async () =>
      new Promise((done) => {
        finish = done
      })
  )
  const pending = controller.saveSection({ key, section: 'utilities' })
  while (!finish) await new Promise<void>((resolve) => setImmediate(resolve))
  controller.resetSection({ key, section: 'utilities' })
  stored = utilityDocument(local, 2)
  finish(response())
  await pending
  expect(controller.get(key)!.values).toMatchObject({
    display_name: 'Unsaved sibling',
  })
  expect(controller.get(key)!.values).not.toHaveProperty(U)
  expect(
    sectionStatus(controller.get(key)!, controller.registration('utilities'))
      .dirty
  ).toBe(true)
  const before = controller.get(key)!.baseline!.document
  stored = utilityDocument(undefined, 3)
  await controller.saveSection({ key, section: 'utilities' })
  const body = JSON.parse(
    String(jest.mocked(fetch).mock.calls.at(-1)![1]?.body)
  )
  expect(body).toEqual({ schema_version: 5, unset: [U] })
  expect(controller.get(key)!.baseline!.document.overrides).toEqual(
    before.overrides
  )
  expect(controller.get(key)!.baseline!.document.scenario_inputs).toEqual(
    stored.scenario_inputs
  )
})
it('first explicit Save alone conditionally creates an optional empty draft', async () => {
  global.fetch = jest.fn(async () => absent())
  const { controller, key } = await setup()
  expect(
    jest
      .mocked(fetch)
      .mock.calls.every(([, init]) => !init?.method || init.method === 'GET')
  ).toBe(true)
  jest.mocked(fetch).mockResolvedValueOnce(new Response('{}', { status: 503 }))
  await controller.saveSection({ key, section: 'utilities' })
  const [, init] = jest
    .mocked(fetch)
    .mock.calls.find(([, init]) => init?.method === 'PUT')!
  expect(init?.method).toBe('PUT')
  expect(init?.headers).toMatchObject({ 'If-None-Match': '*' })
  expect(JSON.parse(String(init?.body))).toEqual({ schema_version: 5 })
})
it('reports utilities saved only for persisted utilities or a confirmed section reset', async () => {
  stored = utilityDocument(undefined)
  const { controller, key } = await setup()
  const registration = controller.registration('utilities')
  expect(sectionStatus(controller.get(key)!, registration)).toMatchObject({
    saved: false,
    complete: false,
  })

  edit(controller, key, 12)
  stored = utilityDocument({ electricity: { grid_import_kwh: 12 } }, 2)
  await controller.saveSection({ key, section: 'utilities' })
  expect(sectionStatus(controller.get(key)!, registration)).toMatchObject({
    saved: true,
    complete: true,
  })

  controller.resetSection({ key, section: 'utilities' })
  stored = utilityDocument(undefined, 3)
  await controller.saveSection({ key, section: 'utilities' })
  expect(controller.get(key)!.values).not.toHaveProperty(U)
  expect(sectionStatus(controller.get(key)!, registration)).toMatchObject({
    saved: true,
    complete: true,
  })
})
it('sends an exact large integer when it is the untouched utility sibling', async () => {
  const exact = Number('1000000000000000128')
  stored = utilityDocument({ electricity: { grid_import_kwh: exact } })
  const { controller, key } = await setup()
  const water = UTILITY_FIELDS[2]
  const utilities = changeUtility({
    utilities: controller.get(key)!.values[U],
    field: water,
    value: 1.5,
  })
  controller.editBuffer({
    key,
    section: 'utilities',
    path: U,
    control: utilityControl(water),
    raw: '1.5',
    value: utilities,
  })
  stored = utilityDocument(utilities, 2)

  await controller.saveSection({ key, section: 'utilities' })

  const body = String(jest.mocked(fetch).mock.calls.at(-1)![1]?.body)
  expect(body).toContain('"grid_import_kwh":1000000000000000128')
  expect(body).toContain('"supplied_volume_m3":1.5')
})
it('sends exact utility integers in the initial conditional PUT', async () => {
  jest.mocked(fetch).mockImplementation(async () => absent())
  const { controller, key } = await setup()
  const utilities = edit(controller, key, Number('1000000000000000128'))
  stored = freshRow(utilities, 1)
  jest.mocked(fetch)
    .mockImplementation(async () => response())
    .mockResolvedValueOnce(response(201))

  await controller.saveSection({ key, section: 'utilities' })

  const [, request] = jest.mocked(fetch).mock.calls.find(
    ([, request]) => request?.method === 'PUT'
  )!
  expect(request?.headers).toMatchObject({ 'If-None-Match': '*' })
  expect(request?.body).toBe(
    '{"schema_version":5,"scenario_inputs":{"utilities":{"electricity":{"grid_import_kwh":1000000000000000128}}}}'
  )
  expect(controller.get(key)?.mutation).toBe('accepted')
})
it('keeps the parent JSON.stringify bytes for an HVAC PATCH', async () => {
  const { controller, key } = await setup()
  const systems = {
    defaults_version: systemsExamples.catalog.defaults_version,
    heated_quantities: { total_area_m2: Number('1000000000000000128') },
  }
  controller.editSection({
    key,
    section: 'systems',
    intent: { set: { 'scenario_inputs.systems': systems } },
  })
  jest.mocked(fetch).mockResolvedValueOnce(errorResponse(422, 'invalid'))

  await controller.saveSection({ key, section: 'systems' })

  const [, request] = jest.mocked(fetch).mock.calls.find(
    ([, request]) => request?.method === 'PATCH'
  )!
  expect(request?.body).toBe(
    JSON.stringify({
      schema_version: 5,
      set: { scenario_inputs: { systems } },
      unset: [],
    })
  )
})
it.each([
  ['clear', false, false],
  ['keep edits with a corrected year', true, true],
  ['keep edits with the rejected year', true, false],
  ['use current with a corrected year', false, true],
  ['use current with the rejected year', false, false],
] as const)(
  'applies a carried-year 422 to the visible value when the owner chooses %s',
  async (action, keepEdits, corrected) => {
    const { controller, key } = await setup()
    const registration = controller.registration('utilities')
    const control = utilityControl(UTILITY_FIELDS[3])
    const canSave = () =>
      sectionStatus(controller.get(key)!, registration).canSave
    edit(controller, key)
    jest.mocked(fetch).mockResolvedValueOnce(rejectedWaterYear())
    await controller.saveSection({ key, section: 'utilities' })
    expect(controller.get(key)!.error).toMatchObject({
      fields: [U],
      controls: [control],
    })
    expect(controller.get(key)!.values[U]?.water?.calendar_year).toBe(
      initial.water.calendar_year
    )
    expect(controller.get(key)!.utilityErrors?.[control]).toBe(
      initial.water.calendar_year
    )
    expect(canSave()).toBe(false)
    edit(controller, key, 123)
    expect(canSave()).toBe(false)
    if (action === 'clear') {
      editField(controller, key, 3, null)
      expect(canSave()).toBe(true)
      return
    }

    const year = corrected ? 2022 : initial.water.calendar_year
    stored = utilityDocument(
      { ...initial, water: { supplied_volume_m3: 120, calendar_year: year } },
      2
    )
    const latestTag = response().headers.get('etag')
    await controller.loadBaseline(key)
    expect(controller.get(key)?.mutation).toBe('conflict')
    await controller.reloadForReconciliation(key)
    await controller.reconcile({ key, keepEdits: keepEdits ? [U] : [] })
    const draft = controller.get(key)!
    expect(draft.baseline?.etag).toBe(latestTag)
    expect(draft.values[U]?.water?.calendar_year).toBe(year)
    expect(draft.values[U]?.electricity?.grid_import_kwh).toBe(
      keepEdits ? 123 : initial.electricity.grid_import_kwh
    )
    expect(draft.utilityErrors?.[control]).toBe(corrected ? undefined : year)

    const utilities = edit(controller, key, 124)
    expect(controller.get(key)?.utilityErrors?.[control]).toBe(
      corrected ? undefined : year
    )
    expect(canSave()).toBe(corrected)
    if (!corrected) return
    stored = utilityDocument(utilities, 3)
    await controller.saveSection({ key, section: 'utilities' })
    const [, request] = jest.mocked(fetch).mock.calls.at(-1)!
    expect(request?.headers).toMatchObject({ 'If-Match': latestTag })
    expect(controller.get(key)?.mutation).toBe('accepted')
  }
)

it.each([true, false])(
  'matches a carried-year 422 to the ordinary refresh (corrected year: %s)',
  async (corrected) => {
    const { controller, key } = await setup()
    const control = utilityControl(UTILITY_FIELDS[3])
    const canSave = () =>
      sectionStatus(controller.get(key)!, controller.registration('utilities'))
        .canSave
    edit(controller, key)
    jest.mocked(fetch).mockResolvedValueOnce(rejectedWaterYear())
    await controller.saveSection({ key, section: 'utilities' })
    expect(controller.get(key)?.utilityErrors?.[control]).toBe(
      initial.water.calendar_year
    )

    edit(controller, key, initial.electricity.grid_import_kwh)
    expect(
      sectionStatus(controller.get(key)!, controller.registration('utilities'))
        .dirty
    ).toBe(false)
    const year = corrected ? 2022 : initial.water.calendar_year
    stored = utilityDocument(
      { ...initial, water: { supplied_volume_m3: 120, calendar_year: year } },
      2
    )
    const latestTag = response().headers.get('etag')
    await controller.loadBaseline(key)
    expect(controller.get(key)).toMatchObject({
      mutation: 'idle',
      baseline: { etag: latestTag },
      values: { [U]: { water: { calendar_year: year } } },
    })
    expect(controller.get(key)?.utilityErrors?.[control]).toBe(
      corrected ? undefined : year
    )

    const utilities = edit(controller, key, 123)
    expect(canSave()).toBe(corrected)
    if (!corrected) return
    stored = utilityDocument(utilities, 3)
    await controller.saveSection({ key, section: 'utilities' })
    const [, request] = jest.mocked(fetch).mock.calls.at(-1)!
    expect(request?.headers).toMatchObject({ 'If-Match': latestTag })
    expect(
      JSON.parse(String(request?.body)).set.scenario_inputs.utilities.water
    ).toEqual({ supplied_volume_m3: 120, calendar_year: year })
    expect(controller.get(key)?.mutation).toBe('accepted')
  }
)

it.each(['correct', 'clear', 'reset'])(
  'blocks equivalent 422 input and unrelated edits until the owner can %s it',
  async (action) => {
    const { controller, key } = await setup()
    editField(controller, key, 0, 44.5, '44.5')
    const control = utilityControl(UTILITY_FIELDS[0])
    const canSave = () =>
      sectionStatus(controller.get(key)!, controller.registration('utilities'))
        .canSave
    jest.mocked(fetch).mockResolvedValueOnce(
      Response.json(
        {
          detail: [
            {
              loc: [
                'body',
                'set',
                'scenario_inputs',
                'utilities',
                'electricity',
                'grid_import_kwh',
              ],
              msg: 'redacted',
              type: 'value_error',
            },
          ],
        },
        { status: 422, headers: { 'Cache-Control': 'no-store' } }
      )
    )
    await controller.saveSection({ key, section: 'utilities' })
    expect(controller.get(key)!.utilityErrors?.[control]).toBe(44.5)
    editField(controller, key, 0, 44.5, '44.50')
    expect(controller.get(key)!.buffers?.[control]?.raw).toBe('44.50')
    expect(canSave()).toBe(false)
    editField(controller, key, 2, 123)
    expect(canSave()).toBe(false)
    if (action === 'reset')
      controller.resetSection({ key, section: 'utilities' })
    else editField(controller, key, 0, action === 'clear' ? null : 44.6)
    expect(controller.get(key)!.utilityErrors?.[control]).toBeUndefined()
    expect(canSave()).toBe(true)
  }
)
it('observes a lost accepted response without replay and explicitly adopts matching outcome', async () => {
  const { controller, key } = await setup()
  const local = edit(controller, key)
  jest.mocked(fetch).mockImplementationOnce(async () => {
    stored = utilityDocument(local, 2)
    throw new Error('response loss simulation')
  })
  await controller.saveSection({ key, section: 'utilities' })
  expect(controller.get(key)!.mutation).toBe('conflict')
  expect(controller.reconciliationStatus(key)).toBe('matching')
  expect(
    jest.mocked(fetch).mock.calls.filter(([, init]) => init?.method === 'PATCH')
  ).toHaveLength(1)
  await controller.reloadForReconciliation(key)
  await controller.reconcile({ key, keepEdits: [] })
  expect(controller.get(key)!.mutation).toBe('idle')
})
it.each([false, true])(
  'releases a superseded Read current lock wait (newer recovery pending: %s)',
  async (newerRecovery) => {
    const { controller, key, scope } = await setup()
    const origin = controller.origin
    const operationKey = controller.get(key)!.observation!.fence!.key
    edit(controller, key, 12)
    jest.mocked(fetch).mockRejectedValueOnce(new Error('response lost'))
    await controller.saveSection({ key, section: 'utilities' })
    const marker = readOperation(operationKey)
    expect(marker.operation?.method).toBe('PATCH')
    expect(controller.get(key)?.mutation).toBe('outcome-unknown')
    const values = controller.get(key)!.values
    jest.mocked(fetch).mockImplementation(async () => absent())

    const lockWaiters: (() => void)[] = []
    Object.defineProperty(navigator, 'locks', {
      configurable: true,
      value: {
        request: (_key: string, run: () => unknown) =>
          new Promise((resolve) => {
            lockWaiters.push(() => resolve(Promise.resolve().then(run)))
          }),
      },
    })
    const attempts = [controller.reloadForReconciliation(key)]
    try {
      await waitForDispatch(() => lockWaiters.length === 1)
      expect(controller.get(key)?.ownerReadPending).toBe(true)
      if (newerRecovery) {
        attempts.push(controller.reloadForReconciliation(key))
        await waitForDispatch(() => lockWaiters.length === 2)
      } else {
        await scope.observe({ origin, key })
      }
      lockWaiters.shift()!()
      await attempts[0]
      expect(readOperation(operationKey)).toEqual(marker)
      expect(controller.get(key)).toMatchObject({
        values,
        mutation: 'outcome-unknown',
        reconciliation: null,
        ownerReadPending: newerRecovery,
      })
      expect(controller.canReconcile(key)).toBe(false)
      expect(
        sectionStatus(
          controller.get(key)!,
          controller.registration('utilities')
        ).canSave
      ).toBe(false)
      if (!newerRecovery) {
        attempts.push(controller.reloadForReconciliation(key))
        await waitForDispatch(() => lockWaiters.length === 1)
      }
      lockWaiters.shift()!()
      await attempts[1]
      expect(readOperation(operationKey).operation).toBeNull()
      expect(controller.get(key)).toMatchObject({
        values,
        reconciliation: 'absent',
        ownerReadPending: false,
      })
      expect(controller.canReconcile(key)).toBe(true)
      expect(
        jest
          .mocked(fetch)
          .mock.calls.filter(([, init]) => init?.method === 'PATCH')
      ).toHaveLength(1)
    } finally {
      for (const release of lockWaiters) release()
      await Promise.allSettled(attempts)
    }
  }
)
it('clears private utilities and fences delayed results on session destruction', async () => {
  const { controller, key, scope } = await setup()
  edit(controller, key)
  let finish!: (r: Response) => void
  jest.mocked(fetch).mockImplementationOnce(
    async () =>
      new Promise((done) => {
        finish = done
      })
  )
  const pending = controller.saveSection({ key, section: 'utilities' })
  while (!finish) await new Promise<void>((resolve) => setImmediate(resolve))
  scope.clear()
  finish(response())
  await pending
  expect(controller.get(key)).toBeUndefined()
})
it('sparse property PATCH neither resubmits nor revalidates saved utility years and retains renovations', async () => {
  stored = utilityDocument({
    electricity: null,
    water: { calendar_year: 9999 },
  })
  const { controller, key } = await setup()
  const utilities = stored.scenario_inputs.utilities
  const renovations = stored.scenario_inputs.renovations
  controller.editSection({
    key,
    section: 'property',
    intent: { set: { display_name: 'Changed name only' } },
  })
  stored = { ...stored, display_name: 'Changed name only', revision: 2 }
  await controller.saveSection({ key, section: 'property' })
  expect(controller.get(key)!.mutation).toBe('accepted')
  const body = JSON.parse(
    String(jest.mocked(fetch).mock.calls.at(-1)![1]?.body)
  )
  expect(body).toEqual({
    schema_version: 5,
    display_name: 'Changed name only',
    set: {},
    unset: [],
  })
  expect(controller.get(key)!.values[U]).toEqual(utilities)
  expect(controller.get(key)!.values['scenario_inputs.renovations']).toEqual(
    renovations
  )
})

it.each(['incompatible', 'unavailable'] as const)(
  'writes a fixed v5 utilities PATCH while the HVAC catalog is %s',
  async (catalogStatus) => {
    const { controller, key } = await setup()
    const copy = new SystemsCopySession(controller, key)
    const disconnect = copy.connect()
    try {
      jest.mocked(fetch).mockResolvedValueOnce(
        catalogStatus === 'incompatible'
          ? Response.json({
              ...systemsExamples.catalog,
              capability_version: 'incompatible-fixture',
            })
          : errorResponse(503, 'personal_state_unavailable')
      )
      await controller.loadHvacCatalog()
      expect(controller.representation.status).toBe(catalogStatus)
      expect(copy.canCopy()).toBe(catalogStatus === 'unavailable')
      controller.resetSection({ key, section: 'systems' })
      expect(
        sectionStatus(controller.get(key)!, controller.registration('systems'))
          .canSave
      ).toBe(catalogStatus === 'unavailable')
      const utilities = edit(controller, key, 12)
      expect(
        sectionStatus(
          controller.get(key)!,
          controller.registration('utilities')
        ).canSave
      ).toBe(true)
      stored = utilityDocument(utilities, 2)
      await controller.saveSection({ key, section: 'utilities' })
      expect(controller.get(key)!.mutation).toBe('accepted')
      const writes = jest
        .mocked(fetch)
        .mock.calls.filter(([, init]) => init?.method === 'PATCH')
      expect(writes).toHaveLength(1)
      const [url, init] = writes[0]
      expect(url).toBe(
        'http://api.test/energy-data/user/buildings/' +
          encodeURIComponent(key) +
          '?personal_schema_version=5'
      )
      expect(JSON.parse(String(init?.body))).toEqual({
        schema_version: 5,
        set: { scenario_inputs: { utilities } },
        unset: [],
      })
      expect(
        controller.get(key)!.baseline!.document.scenario_inputs.systems
      ).toEqual(stored.scenario_inputs.systems)
    } finally {
      disconnect()
    }
  }
)

it('keeps a concurrent water answer instead of a reverted local buffer', async () => {
  stored = utilityDocument({
    water: { supplied_volume_m3: 100, calendar_year: 2022 },
  })
  const { controller, key } = await setup()
  editField(controller, key, 2, 101)
  editField(controller, key, 2, 100)
  edit(controller, key, 12)
  const water = { supplied_volume_m3: 120, calendar_year: 2022 }
  stored = utilityDocument({ water }, 2)
  await controller.loadBaseline(key)
  await controller.reloadForReconciliation(key)
  await controller.reconcile({ key, keepEdits: [U] })
  expect(
    controller.get(key)!.buffers?.[utilityControl(UTILITY_FIELDS[2])]
  ).toBeUndefined()
  const utilities = { water, electricity: { grid_import_kwh: 12 } }
  stored = utilityDocument(utilities, 3)
  await controller.saveSection({ key, section: 'utilities' })
  const [, request] = jest.mocked(fetch).mock.calls.at(-1)!
  expect(request?.headers).toMatchObject({
    'If-Match': acceptedUtilities({ water }, 2).etag,
  })
  expect(
    JSON.parse(String(request?.body)).set.scenario_inputs.utilities
  ).toEqual(utilities)
})

it('keeps section replacement intent across a conflict and a subsequent save', async () => {
  const { controller, key } = await setup()
  controller.resetSection({ key, section: 'utilities' })
  const replacement = edit(controller, key, 15)
  stored = utilityDocument(
    {
      electricity: { grid_import_kwh: 80, calendar_year: 2024 },
      water: { supplied_volume_m3: 120, calendar_year: 2023 },
    },
    2
  )
  await controller.loadBaseline(key)
  await controller.reloadForReconciliation(key)
  await controller.reconcile({ key, keepEdits: [U] })
  expect(controller.get(key)!.values[U]).toEqual({
    electricity: { grid_import_kwh: 15 },
  })
  stored = utilityDocument(replacement, 3)
  await controller.saveSection({ key, section: 'utilities' })
  const [, request] = jest.mocked(fetch).mock.calls.at(-1)!
  expect(
    JSON.parse(String(request?.body)).set.scenario_inputs.utilities
  ).toEqual(replacement)
  expect(controller.get(key)!.utilityReset).toBeUndefined()
})

it('preserves reset intent across an ordinary read of omission and a later concurrent entry', async () => {
  stored = utilityDocument()
  const { controller, key } = await setup()
  controller.resetSection({ key, section: 'utilities' })
  const generation = controller.get(key)!.utilityReset
  expect(generation).toBeDefined()
  await controller.loadBaseline(key)
  expect(controller.get(key)!.utilityReset).toBe(generation)
  stored = utilityDocument({ water: { supplied_volume_m3: 120 } }, 2)
  await controller.loadBaseline(key)
  expect(controller.get(key)).toMatchObject({
    mutation: 'conflict',
    recoverySection: 'utilities',
    utilityReset: generation,
  })
  await controller.reloadForReconciliation(key)
  await controller.reconcile({ key, keepEdits: [U] })
  expect(controller.get(key)!.utilityReset).toBe(generation)
  stored = utilityDocument(undefined, 3)
  await controller.saveSection({ key, section: 'utilities' })
  const [, request] = jest.mocked(fetch).mock.calls.at(-1)!
  expect(JSON.parse(String(request?.body))).toMatchObject({ unset: [U] })
})

it.each(['newer revision', 'deletion'])(
  'keeps reset acknowledgement at the exact receipt and expires it on %s or fresh reopen',
  async (next) => {
    const { controller, key } = await setup()
    const saved = (current: CreationController) =>
      sectionStatus(current.get(key)!, current.registration('utilities')).saved
    controller.resetSection({ key, section: 'utilities' })
    stored = utilityDocument(undefined, 2)
    await controller.saveSection({ key, section: 'utilities' })
    expect(controller.get(key)!.utilityAcknowledgment).toBe(
      acceptedUtilities(undefined, 2).etag
    )
    await controller.loadBaseline(key)
    expect(saved(controller)).toBe(true)
    const reopened = await setup()
    expect(reopened.controller.get(key)!.utilityAcknowledgment).toBeUndefined()
    expect(saved(reopened.controller)).toBe(false)
    if (next === 'deletion') jest.mocked(fetch).mockResolvedValueOnce(absent())
    else stored = utilityDocument(undefined, 3)
    await controller.loadBaseline(key)
    expect(controller.get(key)!.utilityAcknowledgment).toBeUndefined()
    expect(saved(controller)).toBe(false)
  }
)

it('keeps a null group intact when the user types and clears a leaf', async () => {
  stored = utilityDocument({ water: null })
  const { controller, key } = await setup()
  editField(controller, key, 2, 100)
  editField(controller, key, 2, null)
  expect(controller.get(key)!.values[U]).toEqual({ water: null })
  expect(
    sectionStatus(controller.get(key)!, controller.registration('utilities'))
      .dirty
  ).toBe(false)
  const utilities = edit(controller, key, 13)
  stored = utilityDocument(utilities, 2)
  await controller.saveSection({ key, section: 'utilities' })
  expect(
    controller.get(key)!.baseline!.document.scenario_inputs
  ).toHaveProperty('utilities.water', null)
})

it.each([
  { method: 'PATCH', row: 'deleted', receiptFirst: false },
  { method: 'PATCH', row: 'deleted', receiptFirst: true },
  { method: 'PATCH', row: 'replaced', receiptFirst: false },
  { method: 'PATCH', row: 'replaced', receiptFirst: true },
  { method: 'PUT', row: 'deleted', receiptFirst: true },
  { method: 'PUT', row: 'replaced', receiptFirst: false },
  { method: 'PUT', row: 'deleted', receiptFirst: false, loseSession: true },
])(
  'gates later edits after $method when the row is $row (receipt first: $receiptFirst, session loss: $loseSession)',
  async ({ method, row, receiptFirst, loseSession }) => {
    let current = true
    if (method === 'PUT') jest.mocked(fetch).mockResolvedValueOnce(absent())
    const { controller, key, scope } = await setup(() => current)
    const { origin } = controller
    const old = controller.get(key)!.baseline
    const cacheKey = scope.detailKey(origin, key)
    let releaseReceipt!: (reply: Response) => void
    let releaseRead!: (reply: Response) => void
    const local = edit(controller, key, 12)
    stored = method === 'PUT' ? freshRow(local, 1) : utilityDocument(local, 2)
    const receipt = response(method === 'PUT' ? 201 : 200)
    stored = {
      ...utilityDocument({ water: { supplied_volume_m3: 120 } }, 1),
      saved_id: '22222222-2222-4222-8222-222222222222',
    }
    const newest = () => (row === 'deleted' ? absent() : response())
    let holdRead = true
    jest.mocked(fetch).mockImplementation(async (_url, request) => {
      if (request?.method === method)
        return new Promise((resolve) => {
          releaseReceipt = resolve
        })
      if (holdRead) {
        holdRead = false
        return new Promise((resolve) => {
          releaseRead = resolve
        })
      }
      return newest()
    })
    const inFlight = controller.saveSection({ key, section: 'utilities' })
    await waitForDispatch(() => releaseReceipt)
    edit(controller, key, 13)
    const visibleTags: (string | undefined)[] = []
    const collect = () => {
      visibleTags.push(controller.get(key)?.baseline?.etag)
      const result =
        scope.queryClient.getQueryData<OwnerObservation>(cacheKey)?.result
      visibleTags.push(result === 'absent' ? undefined : result?.etag)
    }
    const stopDraft = controller.subscribe(collect)
    const stopCache = scope.queryClient.getQueryCache().subscribe(collect)
    try {
      const read = scope.observe({ origin, key }).catch((error) => error)
      await waitForDispatch(() => releaseRead)
      if (receiptFirst) {
        releaseReceipt(receipt)
        await inFlight
        releaseRead(newest())
        expect(await read).toMatchObject({ name: 'AbortError' })
      } else {
        releaseRead(newest())
        await read
        expect(controller.get(key)!.baseline?.etag).toBe(old?.etag)
        releaseReceipt(receipt)
        await inFlight
      }
      expect(visibleTags).not.toContain(receipt.headers.get('etag'))
      const latest = scope.queryClient.getQueryData<OwnerObservation>(cacheKey)!
      expect(
        latest.result === 'absent' ? 'deleted' : latest.result.document.saved_id
      ).toBe(row === 'deleted' ? 'deleted' : stored.saved_id)
      const state = () =>
        sectionStatus(
          controller.get(key)!,
          controller.registration('utilities')
        )
      expect(controller.get(key)).toMatchObject({
        mutation: 'conflict',
        recoverySection: 'utilities',
        recoveryObservation: latest,
        values: { [U]: { electricity: { grid_import_kwh: 13 } } },
      })
      expect(state().canSave).toBe(false)
      expect(controller.canReconcile(key)).toBeTruthy()
      if (loseSession) {
        let enterLock!: () => void
        Object.defineProperty(navigator, 'locks', {
          configurable: true,
          value: {
            request: (_key: string, run: () => void) =>
              new Promise<void>((resolve) => {
                enterLock = () => {
                  run()
                  resolve()
                }
              }),
          },
        })
        const draft = controller.get(key)
        const choice = controller.reconcile({ key, keepEdits: [] })
        current = false
        enterLock()
        await choice
        expect(controller.get(key)).toBe(draft)
        expect(state().canSave).toBe(false)
        scope.clear()
        expect(controller.get(key)).toBeUndefined()
        expect(scope.queryClient.getQueryData(cacheKey)).toBeUndefined()
        expect(visibleTags).not.toContain(receipt.headers.get('etag'))
        return
      }
      await controller.reconcile({ key, keepEdits: [U] })
      expect(controller.get(key)!.values[U]).toEqual(
        row === 'deleted'
          ? { electricity: { grid_import_kwh: 13 } }
          : {
              electricity: { grid_import_kwh: 13 },
              water: { supplied_volume_m3: 120 },
            }
      )
      expect(state().canSave).toBe(true)
    } finally {
      stopDraft()
      stopCache()
    }
  }
)

it.each([503, 200])(
  'fences delayed create r1 behind a published r2 and a %s settlement reread',
  async (rereadStatus) => {
    let finish!: (value: Response) => void
    let readback: Response | undefined
    stored = freshRow({ electricity: { grid_import_kwh: 12 } }, 1)
    const create = response(201)
    let present = false
    jest.mocked(fetch).mockImplementation(async (_url, request) => {
      if (request?.method === 'PUT')
        return new Promise((resolve) => {
          finish = resolve
        })
      const next = readback
      readback = undefined
      return next ?? (present ? response() : absent())
    })
    const { controller, key, scope } = await setup()
    const origin = controller.origin
    edit(controller, key, 12)
    const pending = controller.saveSection({ key, section: 'utilities' })
    while (!finish) await new Promise<void>((resolve) => setImmediate(resolve))
    editField(controller, key, 0, 13)
    const newest = {
      electricity: { grid_import_kwh: 12 },
      water: { supplied_volume_m3: 120 },
    }
    stored = freshRow(newest, 2)
    present = true
    const cacheKey = scope.detailKey(origin, key)
    await scope.observe({ origin, key })
    expect(scope.queryClient.getQueryData(cacheKey)).toMatchObject({
      result: { document: { revision: 2 } },
    })
    const observedTags: (string | undefined)[] = []
    const checkPublication = () => {
      observedTags.push(controller.get(key)?.baseline?.etag)
      const value = scope.queryClient.getQueryData<OwnerObservation>(cacheKey)
      observedTags.push(
        value?.result === 'absent' ? undefined : value?.result.etag
      )
    }
    const stopDraft = controller.subscribe(checkPublication)
    const stopCache = scope.queryClient
      .getQueryCache()
      .subscribe(checkPublication)

    readback =
      rereadStatus === 503
        ? errorResponse(503, 'personal_state_unavailable')
        : new Response(await create.clone().text(), {
            status: 200,
            headers: create.headers,
          })
    finish(create)
    try {
      await pending
    } finally {
      stopDraft()
      stopCache()
    }
    expect(observedTags).not.toContain(create.headers.get('etag'))
    expect(scope.queryClient.getQueryData(cacheKey)).toMatchObject({
      result: { document: { revision: 2 } },
    })
    expect(controller.get(key)!.baseline?.document.revision).not.toBe(1)
    expect(
      sectionStatus(controller.get(key)!, controller.registration('utilities'))
        .canSave
    ).toBe(false)

    await controller.loadBaseline(key)
    expect(controller.get(key)!.values[U]).toEqual({
      ...newest,
      electricity: { grid_import_kwh: 13 },
    })
    expect(controller.get(key)!.baseline?.document.revision).toBe(2)
    expect(
      sectionStatus(controller.get(key)!, controller.registration('utilities'))
        .canSave
    ).toBe(true)
    stored = freshRow(controller.get(key)!.values[U], 3)
    await controller.saveSection({ key, section: 'utilities' })
    const [, request] = jest.mocked(fetch).mock.calls.at(-1)!
    expect(request?.headers).toMatchObject({
      'If-Match': acceptedUtilities(newest, 2).etag,
    })
  }
)

it.each(['retired marker', 'new marker on replacement'])(
  'withholds a delayed PATCH from draft and cache after a second tab has a %s',
  async (scenario) => {
    const writer = await setup()
    const reader = await setup()
    const { controller, key, scope } = writer
    const origin = controller.origin
    const baselineTag = controller.get(key)!.baseline!.etag
    const operationKey = controller.get(key)!.observation!.fence!.key
    controller.resetSection({ key, section: 'utilities' })
    let finish!: (response: Response) => void
    let finishReplacement!: (response: Response) => void
    let deleted = false
    jest.mocked(fetch).mockImplementation(async (_url, init) => {
      if (init?.method !== 'PATCH') return deleted ? absent() : response()
      return new Promise((resolve) => {
        if (new Headers(init.headers).get('If-Match') === baselineTag)
          finish = resolve
        else finishReplacement = resolve
      })
    })
    const pending = controller.saveSection({ key, section: 'utilities' })
    while (!finish) await new Promise<void>((resolve) => setImmediate(resolve))
    const oldMarker = readOperation(operationKey)
    stored = utilityDocument(undefined, 2)
    const delayedReceipt = response()
    const delayedTag = delayedReceipt.headers.get('etag')
    const later = edit(controller, key, 77)
    deleted = scenario === 'retired marker'
    if (!deleted) {
      stored = utilityDocument({ water: { supplied_volume_m3: 120 } })
      stored.saved_id = '22222222-2222-4222-8222-222222222222'
    }
    await reader.controller.loadBaseline(key)
    await reader.controller.reloadForReconciliation(key)
    const retired = readOperation(operationKey)
    expect(retired.operation).toBeNull()
    expect(retired.stamp).not.toBe(oldMarker.stamp)
    let replacement: Promise<void> | undefined
    if (!deleted) {
      await reader.controller.reconcile({ key, keepEdits: [] })
      edit(reader.controller, key, 88)
      replacement = reader.controller.saveSection({ key, section: 'utilities' })
      while (!finishReplacement)
        await new Promise<void>((resolve) => setImmediate(resolve))
    }
    const currentMarker = readOperation(operationKey)
    const cacheKey = scope.detailKey(origin, key)
    const exposed: (string | undefined)[] = []
    const checkPublication = () => {
      const entry = controller.get(key)
      const cached = scope.queryClient.getQueryData<OwnerObservation>(cacheKey)
      exposed.push(
        entry?.baseline?.etag,
        entry?.utilityAcknowledgment,
        cached?.result === 'absent' ? undefined : cached?.result.etag
      )
    }
    const stopDraft = controller.subscribe(checkPublication)
    const stopCache = scope.queryClient
      .getQueryCache()
      .subscribe(checkPublication)
    try {
      finish(delayedReceipt)
      await pending
      expect(exposed).not.toContain(delayedTag)
      expect(readOperation(operationKey)).toEqual(currentMarker)
      expect(controller.get(key)?.values[U]).toEqual(later)
      expect(controller.get(key)?.utilityReset).toBeDefined()
      expect(controller.get(key)?.utilityAcknowledgment).toBeUndefined()
      expect(
        sectionStatus(
          controller.get(key)!,
          controller.registration('utilities')
        ).canSave
      ).toBe(false)
      if (deleted) {
        expect(controller.canReconcile(key)).toBe(true)
        expect(scope.queryClient.getQueryData(cacheKey)).toMatchObject({
          generation: expect.any(Number),
          result: 'absent',
        })
      } else {
        expect(currentMarker.operation).toMatchObject({ method: 'PATCH' })
        expect(controller.canReconcile(key)).toBe(false)
        expect(scope.queryClient.getQueryData(cacheKey)).toMatchObject({
          result: { document: { saved_id: stored.saved_id, revision: 1 } },
        })
      }
    } finally {
      stopDraft()
      stopCache()
      finishReplacement?.(errorResponse(503, 'personal_state_unavailable'))
      await replacement
    }
  }
)

it('typed PATCH deletion requires a fresh choice and a reset-only draft cannot recreate the row', async () => {
  const { controller, key } = await setup()
  controller.resetSection({ key, section: 'utilities' })
  jest
    .mocked(fetch)
    .mockResolvedValueOnce(absent())
    .mockResolvedValueOnce(absent())
  await controller.saveSection({ key, section: 'utilities' })
  expect(controller.get(key)?.mutation).toBe('conflict')
  expect(controller.canReconcile(key)).toBe(true)
  await controller.reconcile({ key, keepEdits: [U] })
  expect(controller.get(key)?.baselineStatus).toBe('absent')
  expect(
    sectionStatus(controller.get(key)!, controller.registration('utilities'))
  ).toMatchObject({
    dirty: false,
    canSave: false,
  })
  edit(controller, key, 5)
  expect(
    sectionStatus(controller.get(key)!, controller.registration('utilities'))
      .canSave
  ).toBe(true)
})

it('a pending create stays fenced when another session reads an absent or competing row', async () => {
  jest.mocked(fetch).mockImplementation(async () => absent())
  const writer = await setup()
  const reader = await setup()
  edit(writer.controller, writer.key, 22)
  let finish!: (response: Response) => void
  const pending = writer.controller.saveSection({
    key: writer.key,
    section: 'utilities',
  })
  jest.mocked(fetch).mockImplementationOnce(
    async () =>
      new Promise((resolve) => {
        finish = resolve
      })
  )
  while (!finish) await new Promise<void>((resolve) => setImmediate(resolve))
  stored = utilityDocument({ electricity: { grid_import_kwh: 22 } })
  jest.mocked(fetch).mockImplementation(async () => response())
  await reader.controller.loadBaseline(reader.key)
  expect(reader.controller.get(reader.key)?.mutation).toBe('outcome-unknown')
  expect(reader.controller.canReconcile(reader.key)).toBe(false)
  jest.mocked(fetch).mockImplementation(async () => absent())
  await reader.controller.reloadForReconciliation(reader.key)
  expect(reader.controller.get(reader.key)?.reconciliation).toBe('absent')
  expect(reader.controller.canReconcile(reader.key)).toBe(false)
  finish(errorResponse(503, 'personal_state_unavailable'))
  await pending
  expect(writer.controller.get(writer.key)?.mutation).toBe('outcome-unknown')
  expect(
    jest.mocked(fetch).mock.calls.filter(([, init]) => init?.method === 'PUT')
  ).toHaveLength(1)
})

it.each(['old absence', 'old positive'])(
  'ignores a superseded %s in draft and private cache',
  async (previous) => {
    const { controller, key, scope } = await setup()
    let finish!: (response: Response) => void
    jest.mocked(fetch).mockImplementationOnce(
      async () =>
        new Promise((resolve) => {
          finish = resolve
        })
    )
    const older = scope
      .observe({ origin: controller.origin, key })
      .catch((error) => error)
    while (!finish) await new Promise<void>((resolve) => setImmediate(resolve))
    const old = previous === 'old absence' ? absent() : response()
    if (previous === 'old absence') {
      stored = utilityDocument({ water: { supplied_volume_m3: 300 } })
      stored.saved_id = '22222222-2222-4222-8222-222222222222'
    } else jest.mocked(fetch).mockResolvedValueOnce(absent())
    const latest = await scope.observe({ origin: controller.origin, key })
    finish(old)
    expect(await older).toMatchObject({ name: 'AbortError' })
    expect(
      scope.queryClient.getQueryData(scope.detailKey(controller.origin, key))
    ).toEqual(latest)
    expect(controller.get(key)?.baseline?.document.saved_id).toBe(
      previous === 'old absence' ? stored.saved_id : undefined
    )
  }
)
