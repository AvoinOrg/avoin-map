/** @jest-environment node */
import { webcrypto } from 'node:crypto'
import { SystemsCopySession } from './copySession'
import { CreationController } from '../controller'
import { SYSTEMS_PATHS } from './model'
import { SavedBuildingsScope } from '../../savedBuildings/lifecycle'
import { SYSTEMS_PATH } from '../../savedBuildings/hvac'
import { parseSavedBuilding } from '../../savedBuildings/contract'
import { SavedBuildingError } from '../../savedBuildings/errors'
import { fetchSavedBuilding } from '../../savedBuildings/client'
import examples from '../../savedBuildings/__fixtures__/personal-v3.json'
import type { SavedBuildingSummary } from '../../savedBuildings/schema'
Object.defineProperty(globalThis, 'crypto', {
  value: webcrypto,
  configurable: true,
})
jest.mock('../../savedBuildings/client', () => ({
  ...jest.requireActual('../../savedBuildings/client'),
  fetchSavedBuilding: jest.fn(),
}))
jest.mock('#/common/auth/client', () => ({
  getAuthAccessTokenForSession: jest.fn(),
}))
const source = (key = 'source') => {
  const raw = structuredClone(examples.owner_read)
  raw.building_key = key
  raw.base!.building_key = key
  raw.last_known_summary.building_key = key
  raw.saved_id = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee'
  return parseSavedBuilding({ value: raw, buildingKey: key })
}
const summary = (key = 'source'): SavedBuildingSummary =>
  ({ ...source(key), current_summary: null }) as unknown as SavedBuildingSummary
const detail = (key = 'source') => ({
  document: source(key),
  etag: '"source-etag"',
})
const scopes: SavedBuildingsScope[] = []
const setup = async (pristine = false) => {
  const scope = new SavedBuildingsScope({
    identity: 'copy-owner',
    isCurrent: () => true,
    invalidateAuth: () => {},
  })
  scopes.push(scope)
  const controller = new CreationController(scope, 'http://api.test')
  controller.registerSection({
    id: 'systems',
    paths: SYSTEMS_PATHS,
    available: true,
    validate: () => [],
    render: () => null,
  })
  controller.registerSection({
    id: 'property',
    paths: ['display_name'],
    available: true,
    validate: () => [],
    render: () => null,
  })
  jest.mocked(fetchSavedBuilding).mockResolvedValue({
    document: parseSavedBuilding({
      value: examples.owner_read,
      buildingKey: examples.owner_read.building_key,
    }),
    etag: `"ub1:${examples.owner_read.saved_id}:${examples.owner_read.revision}"`,
  })
  const key = examples.owner_read.building_key
  controller.confirm(examples.owner_read.base!)
  await controller.loadBaseline(key)
  if (pristine) controller.resetSection({ key, section: 'systems' })
  const session = new SystemsCopySession(controller, key),
    disconnect = session.connect()
  jest.mocked(fetchSavedBuilding).mockResolvedValue(detail())
  return { scope, controller, key, session, disconnect }
}
beforeEach(() => jest.mocked(fetchSavedBuilding).mockReset())
afterEach(() => {
  scopes.splice(0).forEach((scope) => scope.clear())
  jest.restoreAllMocks()
})
test('existing saved answers require deliberate replacement; cancel preserves exact entry, apply is atomic and unsaved', async () => {
  const { controller, key, session } = await setup(),
    initial = controller.get(key)!
  await session.choose(summary())
  expect(session.getSnapshot().kind).toBe('confirm')
  expect(controller.get(key)).toBe(initial)
  session.cancel()
  expect(controller.get(key)).toBe(initial)
  await session.choose(summary())
  session.replace()
  const imported = controller.get(key)!
  expect(imported.baseline).toBe(initial.baseline)
  expect(imported.canonical).toBe(initial.canonical)
  expect(imported.acceptedSections).toBe(initial.acceptedSections)
  expect(imported.values[SYSTEMS_PATH]?.heating?.sources[0].source_id).not.toBe(
    initial.values[SYSTEMS_PATH]?.heating?.sources[0].source_id
  )
  expect(imported.mutation).toBe(initial.mutation)
  expect(session.getSnapshot().kind).toBe('applied')
  controller.discardSectionEdits({ key, section: 'systems' })
  expect(session.getSnapshot().kind).toBe('idle')
  expect(controller.get(key)?.values).toEqual(initial.values)
})
test('pristine destination applies directly, no answers is a no-op and destination cannot be chosen', async () => {
  const { controller, key, session } = await setup(true)
  const empty = detail()
  Object.assign(empty.document, { overrides: {}, scenario_inputs: {} })
  jest.mocked(fetchSavedBuilding).mockResolvedValue(empty)
  const initial = controller.get(key)
  await session.choose(summary())
  expect(session.getSnapshot().kind).toBe('empty')
  expect(controller.get(key)).toBe(initial)
  await session.choose(summary(key))
  expect(session.getSnapshot().kind).toBe('idle')
  jest.mocked(fetchSavedBuilding).mockResolvedValue(detail())
  await session.choose(summary())
  expect(session.getSnapshot().kind).toBe('applied')
})
const deferredRead = () => {
  let resolve!: (value: ReturnType<typeof detail>) => void
  let reject!: (error: unknown) => void
  jest.mocked(fetchSavedBuilding).mockImplementationOnce(
    () =>
      new Promise((yes, no) => {
        resolve = yes
        reject = no
      })
  )
  return {
    resolve: (key = 'source') => resolve(detail(key)),
    reject: () => reject(new SavedBuildingError('forbidden')),
  }
}
test.each([
  'edit',
  'buffer',
  'revert',
  'sibling',
  'reset',
  'discard',
  'owner-refresh',
  'scope',
  'unmount',
  'cancel',
])('late detail cannot overwrite after %s', async (action) => {
  const { controller, key, session, scope, disconnect } = await setup()
  const delayed = deferredRead(),
    pending = session.choose(summary())
  await Promise.resolve()
  await Promise.resolve()
  if (action === 'edit' || action === 'revert')
    controller.editSection({
      key,
      section: 'systems',
      intent: { set: { 'overrides.floor_area': 12 } },
    })
  if (action === 'revert')
    controller.discardSectionEdits({ key, section: 'systems' })
  if (action === 'buffer')
    controller.editBuffer({
      key,
      section: 'systems',
      path: 'overrides.floor_area',
      raw: '-',
    })
  if (action === 'sibling')
    controller.editSection({
      key,
      section: 'property',
      intent: { set: { display_name: 'new' } },
    })
  if (action === 'reset') controller.resetSection({ key, section: 'systems' })
  if (action === 'discard')
    controller.discardSectionEdits({ key, section: 'systems' })
  if (action === 'owner-refresh') {
    const baseline = controller.get(key)!.baseline!
    jest
      .mocked(fetchSavedBuilding)
      .mockResolvedValueOnce(structuredClone(baseline))
    await controller.loadBaseline(key)
  }
  if (action === 'scope') scope.clear()
  if (action === 'unmount') disconnect()
  if (action === 'cancel') session.cancel()
  const before = controller.get(key)
  delayed.resolve()
  await pending
  expect(controller.get(key)).toBe(before)
  expect(['applied', 'confirm']).not.toContain(session.getSnapshot().kind)
})
test('newer source success cannot be replaced by old response or error; overwrite decision is rechecked', async () => {
  const { controller, key, session } = await setup()
  const old = deferredRead(),
    pending = session.choose(summary())
  await Promise.resolve()
  await Promise.resolve()
  jest.mocked(fetchSavedBuilding).mockResolvedValue(detail('new-source'))
  await session.choose(summary('new-source'))
  session.replace()
  const imported = controller.get(key)
  old.reject()
  await pending
  expect(controller.get(key)).toBe(imported)
  expect(session.getSnapshot()).toMatchObject({
    kind: 'applied',
    source: { building_key: 'new-source' },
  })
  await session.choose(summary('new-source'))
  controller.editBuffer({
    key,
    section: 'systems',
    path: 'overrides.floor_area',
    raw: '-',
  })
  const edited = controller.get(key)
  session.replace()
  expect(controller.get(key)).toBe(edited)
  expect(session.getSnapshot().kind).toBe('stale')
})
test.each(['saved_id', 'revision'])(
  'fresh detail rejects source %s drift',
  async (field) => {
    const { session } = await setup(),
      response = detail()
    if (field === 'saved_id')
      response.document.saved_id = 'ffffffff-ffff-4fff-8fff-ffffffffffff'
    else response.document.revision = 0
    jest.mocked(fetchSavedBuilding).mockResolvedValue(response)
    await session.choose(summary())
    expect(session.getSnapshot()).toMatchObject({
      kind: 'error',
      error: 'contract',
    })
  }
)

test('destination A to B to A cannot revive the original mounted copy request', async () => {
  const { controller, key, session, disconnect } = await setup()
  const old = deferredRead(),
    pending = session.choose(summary())
  await Promise.resolve()
  await Promise.resolve()
  disconnect()
  const returned = new SystemsCopySession(controller, key),
    stop = returned.connect()
  jest.mocked(fetchSavedBuilding).mockResolvedValue(detail('new-source'))
  await returned.choose(summary('new-source'))
  returned.replace()
  const accepted = controller.get(key)
  old.resolve()
  await pending
  expect(controller.get(key)).toBe(accepted)
  expect(returned.getSnapshot()).toMatchObject({
    kind: 'applied',
    source: { building_key: 'new-source' },
  })
  stop()
})

test('read deadline is visible and late response cannot import', async () => {
  const { controller, key, session } = await setup()
  jest.useFakeTimers()
  try {
    const read = deferredRead(),
      pending = session.choose(summary())
    await Promise.resolve()
    await Promise.resolve()
    const initial = controller.get(key)
    jest.advanceTimersByTime(15001)
    expect(session.getSnapshot()).toMatchObject({
      kind: 'error',
      error: 'unavailable',
    })
    read.resolve()
    await pending
    expect(controller.get(key)).toBe(initial)
  } finally {
    jest.useRealTimers()
  }
})

test('atomic replacement clears only affected raw controls and preserves sibling edits', async () => {
  const { controller, key, session } = await setup()
  controller.editBuffer({
    key,
    section: 'systems',
    path: 'overrides.floor_area',
    raw: '-',
  })
  controller.editBuffer({
    key,
    section: 'systems',
    path: SYSTEMS_PATH,
    control: `${SYSTEMS_PATH}:quantity:total_area_m2`,
    raw: '-',
  })
  controller.editSection({
    key,
    section: 'property',
    intent: { set: { display_name: 'Keep local sibling' } },
  })
  const response = detail()
  Object.assign(response.document, {
    overrides: {},
    scenario_inputs: {
      systems: {
        defaults_version: 'hvac-inputs-2026-10-31.1',
        cooling: { kind: 'none' },
      },
    },
  })
  jest.mocked(fetchSavedBuilding).mockResolvedValue(response)
  await session.choose(summary())
  session.replace()
  expect(controller.get(key)?.values[SYSTEMS_PATH]).toEqual({
    defaults_version: 'hvac-inputs-2026-10-31.1',
    cooling: { kind: 'none' },
  })
  expect(controller.get(key)?.buffers).toEqual({
    'overrides.floor_area': { raw: '-', invalid: true },
  })
  expect(controller.get(key)?.values.display_name).toBe('Keep local sibling')
})
