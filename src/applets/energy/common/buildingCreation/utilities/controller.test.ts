/** @jest-environment node */
import { CreationController, sectionStatus } from '../controller'
import { SavedBuildingsScope } from '../../savedBuildings/lifecycle'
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
import { getAuthAccessTokenForSession } from '#/common/auth/client'
import { changeUtility } from './model'
jest.mock('#/common/auth/client', () => ({
  getAuthAccessTokenForSession: jest.fn(),
}))
const initial = examples.owner_read.scenario_inputs.utilities
let stored = utilityDocument(initial)
const scopes: SavedBuildingsScope[] = []
const response = (status = 200) =>
  new Response(JSON.stringify(stored), {
    status,
    headers: { etag: `"ub1:${stored.saved_id}:${stored.revision}"` },
  })
const setup = async () => {
  const scope = new SavedBuildingsScope({
    identity: 'synthetic-v5-owner',
    isCurrent: () => true,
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
const edit = (controller: CreationController, key: string, value = 0) => {
  const utilities = changeUtility({
    utilities: controller.get(key)!.values[U],
    field: UTILITY_FIELDS[0],
    value,
  })
  controller.editBuffer({
    key,
    section: 'utilities',
    path: U,
    control: utilityControl(UTILITY_FIELDS[0]),
    raw: String(value),
    value: utilities,
  })
  return utilities
}
beforeEach(() => {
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
})
it.each([false, true])(
  'blocks owner-read-before-save overlap; deliberate keep=%s adopts only the chosen whole U',
  async (keep) => {
    const { controller, key } = await setup()
    const local = edit(controller, key)
    const baseline = controller.get(key)!.baseline
    const incoming = acceptedUtilities(
      { ...initial, water: { supplied_volume_m3: 999, calendar_year: 2023 } },
      2
    )
    controller.rebaseBaseline({ key, result: incoming })
    expect(controller.get(key)).toMatchObject({
      mutation: 'conflict',
      baseline,
      reconciliation: incoming,
      values: { [U]: local },
    })
    expect(controller.get(key)!.baseline).toBe(baseline)
    const requests = jest.mocked(fetch).mock.calls.length
    await expect(
      controller.saveSection({ key, section: 'utilities' })
    ).rejects.toThrow()
    expect(fetch).toHaveBeenCalledTimes(requests)
    controller.reconcile({ key, keepEdits: keep ? [U] : [] })
    expect(controller.get(key)!.baseline!.etag).toBe(incoming.etag)
    expect(controller.get(key)!.values[U]).toEqual(
      keep ? local : incoming.document.scenario_inputs.utilities
    )
    if (keep) {
      stored = utilityDocument(local, 3)
      await controller.saveSection({ key, section: 'utilities' })
      const [, init] = jest.mocked(fetch).mock.calls.at(-1)!
      expect(init?.headers).toMatchObject({ 'If-Match': incoming.etag })
      expect(JSON.parse(String(init?.body))).toEqual({
        schema_version: 5,
        set: { scenario_inputs: { utilities: local } },
        unset: [],
      })
      expect(controller.get(key)!.mutation).toBe('accepted')
    }
  }
)
it('requires reconciliation when a record appears after an authoritative absence', async () => {
  global.fetch = jest.fn(async () => new Response('{}', { status: 404 }))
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
  expect(controller.get(key)!.reconciliation).toMatchObject({
    document: { scenario_inputs: incoming.document.scenario_inputs },
  })
  const requests = jest.mocked(fetch).mock.calls.length
  await expect(
    controller.saveSection({ key, section: 'utilities' })
  ).rejects.toThrow()
  expect(fetch).toHaveBeenCalledTimes(requests)

  controller.reconcile({ key, keepEdits: [] })
  expect(controller.get(key)!.values[U]).toEqual(
    incoming.document.scenario_inputs.utilities
  )
  const combined = edit(controller, key, 321)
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
  expect(controller.get(key)!.reconciliation).toMatchObject({
    document: { scenario_inputs: incoming.document.scenario_inputs },
  })
  const requests = jest.mocked(fetch).mock.calls.length
  await expect(
    controller.saveSection({ key, section: 'utilities' })
  ).rejects.toThrow()
  expect(fetch).toHaveBeenCalledTimes(requests)
  controller.reconcile({ key, keepEdits: [] })
  expect(controller.get(key)!.values[U]).toEqual(
    incoming.document.scenario_inputs.utilities
  )
})
it('adopts a genuinely matching utilities observation after absence', async () => {
  global.fetch = jest.fn(async () => new Response('{}', { status: 404 }))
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
  controller.rebaseBaseline({ key, result: acceptedUtilities(local, 2) })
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
    controller.rebaseBaseline({ key, result: incoming })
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
    controller.rebaseBaseline({ key, result: acceptedUtilities(incoming, 2) })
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
    defaults_version: 'hvac-inputs-2026-10-31.1',
  }
  controller.rebaseBaseline({ key, result: incoming })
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
  while (!finish) await Promise.resolve()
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
  expect(body).toEqual({ schema_version: 5, set: {}, unset: [U] })
  expect(controller.get(key)!.baseline!.document.overrides).toEqual(
    before.overrides
  )
  expect(controller.get(key)!.baseline!.document.scenario_inputs).toEqual(
    stored.scenario_inputs
  )
})
it('first explicit Save alone conditionally creates an optional empty draft', async () => {
  global.fetch = jest.fn(async () => new Response('{}', { status: 404 }))
  const { controller, key } = await setup()
  expect(
    jest
      .mocked(fetch)
      .mock.calls.every(([, init]) => !init?.method || init.method === 'GET')
  ).toBe(true)
  jest.mocked(fetch).mockResolvedValueOnce(new Response('{}', { status: 503 }))
  await controller.saveSection({ key, section: 'utilities' })
  const [, init] = jest.mocked(fetch).mock.calls.at(-1)!
  expect(init?.method).toBe('PUT')
  expect(init?.headers).toMatchObject({ 'If-None-Match': '*' })
  expect(JSON.parse(String(init?.body))).toEqual({ schema_version: 5 })
})
it('maps sanitized 422 leaves to their controls and requires explicit retry after 412', async () => {
  const { controller, key } = await setup()
  edit(controller, key)
  jest.mocked(fetch).mockResolvedValueOnce(
    new Response(
      JSON.stringify({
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
      }),
      { status: 422 }
    )
  )
  await controller.saveSection({ key, section: 'utilities' })
  expect(controller.get(key)!.error).toMatchObject({
    fields: [U],
    controls: [utilityControl(UTILITY_FIELDS[3])],
  })
  jest.mocked(fetch).mockResolvedValueOnce(new Response('{}', { status: 412 }))
  await controller.saveSection({ key, section: 'utilities' })
  expect(controller.get(key)!.mutation).toBe('conflict')
})
it('observes a lost accepted response without replay and explicitly adopts matching outcome', async () => {
  const { controller, key } = await setup()
  const local = edit(controller, key)
  jest.mocked(fetch).mockImplementationOnce(async () => {
    stored = utilityDocument(local, 2)
    throw new Error('response loss simulation')
  })
  await controller.saveSection({ key, section: 'utilities' })
  expect(controller.get(key)!.mutation).toBe('outcome-unknown')
  expect(controller.reconciliationStatus(key)).toBe('matching')
  expect(
    jest.mocked(fetch).mock.calls.filter(([, init]) => init?.method === 'PATCH')
  ).toHaveLength(1)
  controller.reconcile({ key, keepEdits: [] })
  expect(controller.get(key)!.mutation).toBe('accepted')
})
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
  while (!finish) await Promise.resolve()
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
