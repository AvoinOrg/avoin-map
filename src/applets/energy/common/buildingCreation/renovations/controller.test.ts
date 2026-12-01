/** @jest-environment node */
import { getAuthAccessTokenForSession } from '#/common/auth/client'
import { CreationController, sectionStatus } from '../controller'
import { SavedBuildingsScope } from '../../savedBuildings/lifecycle'
import {
  acceptedRenovations,
  renovationDocument,
} from '../../savedBuildings/__fixtures__/renovations'
import { waitForDispatch } from '../../savedBuildings/__fixtures__/ownerRuntime'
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
const setup = async () => {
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
  controller.confirm(stored.base!)
  await controller.loadBaseline(stored.building_key)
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
