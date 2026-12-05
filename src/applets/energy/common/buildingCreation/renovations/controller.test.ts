/** @jest-environment node */
import { getAuthAccessTokenForSession } from '#/common/auth/client'
import { CreationController, sectionStatus } from '../controller'
import { SavedBuildingsScope } from '../../savedBuildings/lifecycle'
import { isCreationReportReady } from '../reportReady'
import {
  acceptedRenovations,
  renovationDocument,
} from '../../savedBuildings/__fixtures__/renovations'
import { waitForDispatch } from '../../savedBuildings/__fixtures__/ownerRuntime'
import { utilityDocument } from '../../savedBuildings/__fixtures__/utilities'
import { UTILITIES_PROVENANCE_PATHS } from '../../savedBuildings/utilities'
import {
  RENOVATIONS_PATH as R,
  changeRenovationCompleted,
  changeRenovationDetail,
  renovationsCompletion,
} from './model'

jest.mock('#/common/auth/client', () => ({
  getAuthAccessTokenForSession: jest.fn(),
  verifyAuthProviderBinding: jest.fn(async () => ({
    status: 200,
    issuer: 'https://issuer.test',
    subject: 'owner',
  })),
}))

let stored = renovationDocument(undefined)
const scopes: SavedBuildingsScope[] = []
const response = () =>
  new Response(JSON.stringify(stored), {
    status: 200,
    headers: {
      'Cache-Control': 'no-store',
      etag: `"ub1:${stored.saved_id}:${stored.revision}"`,
    },
  })
const absent = () =>
  Response.json(
    { detail: { code: 'saved_building_not_found' } },
    { status: 404, headers: { 'Cache-Control': 'no-store' } }
  )
const applyWrite = (init?: RequestInit) => {
  const body = JSON.parse(String(init?.body))
  const current = stored.scenario_inputs.renovations
  const renovations = body.unset?.includes(R)
    ? undefined
    : (body.set?.scenario_inputs?.renovations ??
      body.scenario_inputs?.renovations ??
      current)
  stored = renovationDocument(renovations, stored.revision + 1)
}
const setup = async ({ reopen = false } = {}) => {
  const scope = new SavedBuildingsScope({
    identity: 'synthetic-renovations-owner',
    isCurrent: () => true,
    invalidateAuth: () => {},
  })
  scopes.push(scope)
  const controller = new CreationController(scope, 'http://api.test')
  controller.registerSection({
    id: 'renovations',
    paths: [R],
    available: true,
    validate: () => [],
    completion: renovationsCompletion,
    render: () => null,
  })
  if (reopen) {
    const observation = await scope.observe({
      key: stored.building_key,
      origin: controller.origin,
    })
    controller.openSaved(stored.building_key, observation)
  } else {
    controller.confirm(stored.base!)
    await controller.loadBaseline(stored.building_key)
  }
  return { controller, key: stored.building_key, scope }
}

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
  stored = renovationDocument(undefined)
  global.fetch = jest.fn(async (_input, init) => {
    if (init?.method === 'PATCH' || init?.method === 'PUT') applyWrite(init)
    return response()
  })
  jest.mocked(getAuthAccessTokenForSession).mockResolvedValue({
    ok: true,
    accessToken: 'synthetic',
    accessTokenExpiresAt: null,
    scopes: [],
  })
})

test('report readiness follows the current accepted owner read and persisted required sections', async () => {
  const completed = { facade: { completed: false } }
  const eligible = renovationDocument(completed, 2)
  const withoutUtilities = utilityDocument()
  delete eligible.scenario_inputs.utilities
  delete eligible.effective.scenario_inputs.utilities
  for (const path of UTILITIES_PROVENANCE_PATHS) {
    eligible.field_provenance[path] = withoutUtilities.field_provenance[path]
    eligible.source_availability[path] =
      withoutUtilities.source_availability[path]
  }
  for (const section of ['property', 'systems']) {
    eligible.input_status[section].completeness = 'complete'
    eligible.input_status[section].missing_paths = []
    eligible.input_status[section].unavailable_paths = []
  }
  stored = renovationDocument(completed)
  const { controller, key, scope } = await setup({ reopen: true })
  expect(
    controller.get(key)!.baseline!.document.input_status.property.completeness
  ).toBe('incomplete')
  expect(isCreationReportReady(controller.get(key), controller)).toBe(false)
  controller.registerSection({
    id: 'property',
    paths: ['overrides.construction_year'],
    available: true,
    validate: () => [],
    completion: () => ({
      completeness: 'complete',
      missing_paths: [],
      unavailable_paths: [],
    }),
    render: () => null,
  })
  controller.editSection({
    key,
    section: 'property',
    intent: { set: { 'overrides.construction_year': 2001 } },
  })
  expect(
    sectionStatus(controller.get(key)!, controller.registration('property'))
      .complete
  ).toBe(true)
  expect(isCreationReportReady(controller.get(key), controller)).toBe(false)
  stored = eligible
  await controller.loadBaseline(key)
  const draft = controller.get(key)!
  expect(draft.baseline?.document.scenario_inputs.utilities).toBeUndefined()
  expect(isCreationReportReady(draft, controller)).toBe(true)
  for (const mutation of [
    'pending',
    'failed',
    'conflict',
    'outcome-unknown',
  ] as const)
    expect(isCreationReportReady({ ...draft, mutation }, controller)).toBe(
      false
    )
  const fresh = await setup({ reopen: true })
  expect(
    isCreationReportReady(fresh.controller.get(key), fresh.controller)
  ).toBe(true)
  controller.resetSection({ key, section: 'renovations' })
  expect(isCreationReportReady(controller.get(key), controller)).toBe(false)
  stored = renovationDocument(undefined, 3)
  stored.input_status = eligible.input_status
  await controller.loadBaseline(key)
  expect(isCreationReportReady(controller.get(key), controller)).toBe(false)
  scope.clear()
  expect(isCreationReportReady(draft, controller)).toBe(false)
})

afterEach(() => {
  scopes.splice(0).forEach((scope) => scope.clear())
  jest.restoreAllMocks()
  Reflect.deleteProperty(globalThis, 'localStorage')
  Reflect.deleteProperty(globalThis.navigator, 'locks')
})

test('accepted save, reopen and reset advance then remove section four with sparse v5 writes', async () => {
  const { controller, key } = await setup()
  const registration = controller.registration('renovations')
  expect(sectionStatus(controller.get(key)!, registration).complete).toBe(false)

  let renovations = changeRenovationCompleted({
    renovations: undefined,
    category: 'facade',
    value: false,
  })
  renovations = changeRenovationCompleted({
    renovations,
    category: 'top_floor_insulation',
    value: true,
  })
  renovations = changeRenovationDetail({
    renovations,
    detail: 'added_insulation_thickness_mm',
    value: 230.5,
  })
  renovations = changeRenovationDetail({
    renovations,
    detail: 'execution_year',
    value: new Date().getUTCFullYear(),
  })
  controller.editSection({
    key,
    section: 'renovations',
    intent: { set: { [R]: renovations } },
  })
  await controller.saveSection({ key, section: 'renovations' })

  const write = jest
    .mocked(fetch)
    .mock.calls.find(([, init]) => init?.method === 'PATCH')
  expect(JSON.parse(String(write?.[1]?.body))).toEqual({
    schema_version: 5,
    set: { scenario_inputs: { renovations } },
    unset: [],
  })
  expect(sectionStatus(controller.get(key)!, registration).complete).toBe(true)

  const reopened = await setup()
  expect(
    sectionStatus(
      reopened.controller.get(reopened.key)!,
      reopened.controller.registration('renovations')
    ).complete
  ).toBe(true)
  expect(reopened.controller.get(reopened.key)!.values[R]).toEqual(renovations)

  reopened.controller.resetSection({
    key: reopened.key,
    section: 'renovations',
  })
  await reopened.controller.saveSection({
    key: reopened.key,
    section: 'renovations',
  })
  const writes = jest
    .mocked(fetch)
    .mock.calls.filter(([, init]) => init?.method === 'PATCH')
  expect(JSON.parse(String(writes.at(-1)?.[1]?.body))).toEqual({
    schema_version: 5,
    unset: [R],
  })
  expect(
    sectionStatus(
      reopened.controller.get(reopened.key)!,
      reopened.controller.registration('renovations')
    ).complete
  ).toBe(false)
})

test('first renovation save after owner absence uses a sparse conditional PUT and excludes unsaved siblings', async () => {
  global.fetch = jest.fn(async () => absent())
  const { controller, key } = await setup()
  controller.registerSection({
    id: 'property',
    paths: ['display_name'],
    available: true,
    validate: () => [],
    render: () => null,
  })
  controller.editSection({
    key,
    section: 'property',
    intent: { set: { display_name: 'Unsaved sibling' } },
  })
  const renovations = changeRenovationCompleted({
    renovations: undefined,
    category: 'facade',
    value: false,
  })
  controller.editSection({
    key,
    section: 'renovations',
    intent: { set: { [R]: renovations } },
  })
  stored = renovationDocument(renovations)
  jest.mocked(fetch).mockImplementation(
    async () =>
      new Response(JSON.stringify(stored), {
        status: 201,
        headers: {
          'Cache-Control': 'no-store',
          etag: `"ub1:${stored.saved_id}:${stored.revision}"`,
        },
      })
  )

  await controller.saveSection({ key, section: 'renovations' })

  const [, request] = jest
    .mocked(fetch)
    .mock.calls.find(([, init]) => init?.method === 'PUT')!
  expect(request?.headers).toMatchObject({ 'If-None-Match': '*' })
  expect(JSON.parse(String(request?.body))).toEqual({
    schema_version: 5,
    scenario_inputs: { renovations },
  })
  expect(controller.get(key)!.values.display_name).toBe('Unsaved sibling')
  expect(
    sectionStatus(controller.get(key)!, controller.registration('property'))
      .dirty
  ).toBe(true)
})

test('a newer owner renovation subtree conflicts instead of rebasing over local edits', async () => {
  stored = renovationDocument({ facade: { completed: false } })
  const { controller, key, scope } = await setup()
  const local = changeRenovationCompleted({
    renovations: controller.get(key)!.values[R],
    category: 'windows',
    value: true,
  })
  controller.editSection({
    key,
    section: 'renovations',
    intent: { set: { [R]: local } },
  })
  const incoming = acceptedRenovations({ facade: { completed: true } }, 2)
  scope.publishSettledObservation(controller.origin, key, incoming, {
    key: 'synthetic-owner-operation',
    stamp: '',
    operation: null,
  })
  expect(controller.get(key)).toMatchObject({
    mutation: 'conflict',
    recoverySection: 'renovations',
  })
  expect(controller.get(key)!.values[R]).toEqual(local)
})

test('session expiry during an admitted save clears the private draft and fences the late response', async () => {
  const { controller, key, scope } = await setup()
  const renovations = changeRenovationCompleted({
    renovations: undefined,
    category: 'roof',
    value: true,
  })
  controller.editSection({
    key,
    section: 'renovations',
    intent: { set: { [R]: renovations } },
  })
  let release: (() => void) | undefined
  const held = new Promise<void>((resolve) => {
    release = resolve
  })
  jest.mocked(fetch).mockImplementation(async (_input, init) => {
    if (init?.method === 'PATCH') {
      applyWrite(init)
      await held
    }
    return response()
  })
  const saving = controller.saveSection({ key, section: 'renovations' })
  await waitForDispatch(() =>
    jest.mocked(fetch).mock.calls.some(([, init]) => init?.method === 'PATCH')
  )
  scope.clear()
  expect(controller.get(key)).toBeUndefined()
  release?.()
  await saving
  expect(controller.get(key)).toBeUndefined()
  expect(
    jest.mocked(fetch).mock.calls.filter(([, init]) => init?.method === 'PATCH')
  ).toHaveLength(1)
})
