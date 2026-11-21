/** @jest-environment node */
import {
  installOwnerTestRuntime,
  ownerReply,
  waitForDispatch,
} from 'applets/energy/common/savedBuildings/__fixtures__/ownerRuntime'
import { webcrypto } from 'node:crypto'
Object.defineProperty(globalThis, 'crypto', {
  value: webcrypto,
  configurable: true,
})
import { CreationController, dirtyPaths, sectionStatus } from '../controller'
import { SavedBuildingsScope } from '../../savedBuildings/lifecycle'
import examples from '../../savedBuildings/__fixtures__/personal-v3.json'
import { SYSTEMS_PATH, type Systems } from '../../savedBuildings/hvac'
import { SYSTEMS_PATHS, invalidSystemsControls, validateSystems } from './model'
import { projectSystemsCopy } from './copy'
import { SavedBuildingV3Schema } from '../../savedBuildings/schema'
import { shareControl } from './controls'
import { getAuthAccessTokenForSession } from '#/common/auth/client'
import { SystemsCopySession } from './copySession'
jest.mock('#/common/auth/client', () => ({
  getAuthAccessTokenForSession: jest.fn(),
  verifyAuthProviderBinding: jest.fn(async () => ({
    status: 200,
    issuer: 'https://issuer.test',
    subject: 'owner',
  })),
}))
let stored = structuredClone(examples.owner_read)
// Keep this existing transport regression suite pinned to its frozen v3 service.
// Production v5 selection/catalog independence is covered by representation/utilities tests.
jest.mock('../../savedBuildings/representation', () => {
  const actual = jest.requireActual('../../savedBuildings/representation')
  return {
    ...actual,
    PERSONAL_SCHEMA_VERSION: 3,
  }
})
const scopes: SavedBuildingsScope[] = []
const response = () =>
  ownerReply(JSON.stringify(stored), {
    headers: { etag: `"ub1:${stored.saved_id}:${stored.revision}"` },
  })
const native = async (input: RequestInfo | URL) =>
  String(input).endsWith('/building-hvac-choices')
    ? ownerReply(JSON.stringify(examples.catalog))
    : response()
const setup = async () => {
  const scope = new SavedBuildingsScope({
    identity: 'synthetic-v3',
    isCurrent: () => true,
    invalidateAuth: () => {},
  })
  scopes.push(scope)
  const controller = new CreationController(scope, 'http://api.test')
  controller.registerSection({
    id: 'systems',
    paths: SYSTEMS_PATHS,
    available: true,
    validate: (values, entry) =>
      validateSystems({ values, entry, catalog: controller.hvacCatalog }),
    render: () => null,
  })
  controller.registerSection({
    id: 'property',
    paths: ['display_name'],
    available: true,
    validate: () => [],
    render: () => null,
  })
  await controller.loadHvacCatalog()
  controller.confirm(stored.base!)
  await controller.loadBaseline(stored.building_key)
  return { controller, key: stored.building_key }
}
let restoreOwnerRuntime: () => void
beforeEach(() => {
  restoreOwnerRuntime = installOwnerTestRuntime()
  stored = structuredClone(examples.owner_read)
  global.fetch = jest.fn(native)
  jest.mocked(getAuthAccessTokenForSession).mockResolvedValue({
    ok: true,
    accessToken: 'synthetic',
    accessTokenExpiresAt: null,
    scopes: [],
  })
})
afterEach(() => {
  restoreOwnerRuntime()
  scopes.splice(0).forEach((scope) => scope.clear())
  jest.restoreAllMocks()
})
test('several raw controls remain private/dirty across other systems edits and discard together', async () => {
  const { controller, key } = await setup(),
    systems = controller.get(key)!.values[SYSTEMS_PATH]!
  const a = shareControl(systems.heating!.sources[0].source_id),
    b = shareControl(systems.heating!.sources[1].source_id)
  controller.editBuffer({
    key,
    section: 'systems',
    path: SYSTEMS_PATH,
    control: a,
    raw: '-',
  })
  controller.editBuffer({
    key,
    section: 'systems',
    path: SYSTEMS_PATH,
    control: b,
    raw: '1e',
  })
  controller.editSection({
    key,
    section: 'systems',
    preserveControls: true,
    intent: {
      set: {
        [SYSTEMS_PATH]: {
          ...systems,
          equipment: { geothermal_installed: false },
        },
      },
    },
  })
  const draft = controller.get(key)!
  expect(Object.keys(draft.buffers!)).toEqual([a, b])
  expect(dirtyPaths(draft)).toContain(SYSTEMS_PATH)
  expect(sectionStatus(draft, controller.registration('systems')).canSave).toBe(
    false
  )
  controller.discardSectionEdits({ key, section: 'systems' })
  expect(controller.get(key)!.buffers).toEqual({})
  expect(dirtyPaths(controller.get(key)!)).not.toContain(SYSTEMS_PATH)
})

test.each(['numeric', 'unknown', 'reset'])(
  'incompatible HVAC blocks copy and structured save, while an outage permits %s work',
  async (intent) => {
    const { controller, key } = await setup()
    expect(controller.representation.status).toBe('available')
    const copy = new SystemsCopySession(controller, key)
    const disconnect = copy.connect()
    try {
      expect(copy.canCopy()).toBe(true)
      const systems = controller.get(key)!.values[SYSTEMS_PATH]!
      if (intent === 'reset')
        controller.resetSection({ key, section: 'systems' })
      else
        controller.editSection({
          key,
          section: 'systems',
          intent: {
            set: {
              [SYSTEMS_PATH]: {
                ...systems,
                heated_quantities: {
                  total_area_m2: intent === 'unknown' ? null : 17,
                },
              },
            },
          },
        })
      const canSave = () =>
        sectionStatus(controller.get(key)!, controller.registration('systems'))
          .canSave
      expect(canSave()).toBe(true)
      jest.mocked(fetch).mockResolvedValueOnce(
        ownerReply(
          JSON.stringify({
            ...examples.catalog,
            capability_version: 'incompatible-fixture',
          })
        )
      )
      await controller.loadHvacCatalog()
      expect(controller.representation.status).toBe('incompatible')
      expect(copy.canCopy()).toBe(false)
      expect(canSave()).toBe(false)
      await expect(
        controller.saveSection({ key, section: 'systems' })
      ).rejects.toThrow('Draft is not saveable')
      expect(
        jest
          .mocked(fetch)
          .mock.calls.some(([, init]) => init?.method === 'PATCH')
      ).toBe(false)
      await controller.loadHvacCatalog()
      expect(controller.representation.status).toBe('available')
      jest
        .mocked(fetch)
        .mockResolvedValueOnce(ownerReply('{}', { status: 503 }))
      await controller.loadHvacCatalog()
      expect(controller.representation.status).toBe('unavailable')
      expect(copy.canCopy()).toBe(true)
      expect(canSave()).toBe(true)
      jest
        .mocked(fetch)
        .mockResolvedValueOnce(ownerReply('{}', { status: 412 }))
      await controller.saveSection({ key, section: 'systems' })
      const patch = jest
        .mocked(fetch)
        .mock.calls.find(([, init]) => init?.method === 'PATCH')?.[1]
      expect(JSON.parse(String(patch?.body))).toMatchObject(
        intent === 'reset'
          ? { unset: expect.arrayContaining([SYSTEMS_PATH]) }
          : {
              set: {
                scenario_inputs: {
                  systems: {
                    heated_quantities: {
                      total_area_m2: intent === 'unknown' ? null : 17,
                    },
                  },
                },
              },
            }
      )
    } finally {
      disconnect()
    }
  }
)
test('atomic PATCH preserves newer nested buffers and sibling edits after accepted response', async () => {
  const { controller, key } = await setup(),
    systems = controller.get(key)!.values[SYSTEMS_PATH]!
  const sources = systems.heating!.sources.map((source, index) =>
    index ? source : { ...source, share_percent: 0 }
  )
  const updated: Systems = {
    ...systems,
    heating: { ...systems.heating!, sources },
  }
  controller.editSection({
    key,
    section: 'systems',
    intent: { set: { [SYSTEMS_PATH]: updated } },
  })
  let deliver!: (response: Response) => void,
    body: unknown,
    headers: HeadersInit | undefined
  global.fetch = jest.fn(async (input, init) => {
    if (init?.method === 'PATCH') {
      body = JSON.parse(String(init.body))
      headers = init.headers
      return new Promise<Response>((done) => {
        deliver = done
      })
    }
    return native(input)
  })
  const pending = controller.saveSection({ key, section: 'systems' })
  await waitForDispatch(() => deliver)
  controller.editBuffer({
    key,
    section: 'systems',
    path: SYSTEMS_PATH,
    control: shareControl(sources[1].source_id),
    raw: '-',
  })
  controller.editSection({
    key,
    section: 'property',
    intent: { set: { display_name: 'Newer local sibling' } },
  })
  stored.revision++
  Object.assign(stored.scenario_inputs, { systems: updated })
  Object.assign(stored.effective.scenario_inputs, { systems: updated })
  deliver(response())
  await pending
  expect(body).toEqual({
    schema_version: 3,
    set: { scenario_inputs: { systems: updated } },
    unset: [],
  })
  expect(headers).toMatchObject({
    'If-Match': `"ub1:${stored.saved_id}:${stored.revision - 1}"`,
  })
  expect(controller.get(key)?.mutation).toBe('accepted')
  expect(
    controller.get(key)?.buffers?.[shareControl(sources[1].source_id)]?.raw
  ).toBe('-')
  expect(controller.get(key)?.values.display_name).toBe('Newer local sibling')
})
test('submitted source index becomes UUID error and a later reorder fences stale errors', async () => {
  const { controller, key } = await setup(),
    systems = controller.get(key)!.values[SYSTEMS_PATH]!
  const write = () =>
    controller.editSection({
      key,
      section: 'systems',
      intent: {
        set: {
          [SYSTEMS_PATH]: {
            ...systems,
            equipment: { geothermal_installed: false },
          },
        },
      },
    })
  const error = () =>
    ownerReply(
      JSON.stringify({
        detail: [
          {
            loc: [
              'body',
              'set',
              'scenario_inputs',
              'systems',
              'heating',
              'sources',
              1,
              'share_percent',
            ],
            type: 'invalid',
            msg: 'must never be reflected',
          },
        ],
      }),
      { status: 422 }
    )
  write()
  global.fetch = jest.fn(async (_url, init) =>
    init?.method === 'PATCH' ? error() : response()
  )
  await controller.saveSection({ key, section: 'systems' })
  expect(controller.get(key)?.error?.controls).toEqual([
    shareControl(systems.heating!.sources[1].source_id),
  ])
  expect(controller.get(key)?.error?.message).not.toContain('reflected')
  write()
  let deliver!: (response: Response) => void
  global.fetch = jest.fn((_url, init) =>
    init?.method === 'PATCH'
      ? new Promise<Response>((done) => {
          deliver = done
        })
      : Promise.resolve(response())
  )
  const pending = controller.saveSection({ key, section: 'systems' })
  await waitForDispatch(() => deliver)
  controller.editSection({
    key,
    section: 'systems',
    preserveControls: true,
    intent: {
      set: {
        [SYSTEMS_PATH]: {
          ...systems,
          heating: {
            ...systems.heating!,
            sources: [...systems.heating!.sources].reverse(),
          },
        },
      },
    },
  })
  deliver(error())
  await pending
  expect(controller.get(key)?.error?.controls).toEqual([])
  expect(controller.get(key)?.error?.fields).toEqual([])
})
test('catalog outage allows retained numeric changes and clear, and blocks new choices', async () => {
  const { controller, key } = await setup(),
    systems = controller.get(key)!.values[SYSTEMS_PATH]!
  global.fetch = jest.fn(async () => ownerReply('{}', { status: 503 }))
  await controller.loadHvacCatalog()
  const next = {
    ...systems,
    heating: {
      ...systems.heating!,
      sources: systems.heating!.sources.map((source) => ({
        ...source,
        share_percent: -1,
      })),
    },
  }
  controller.editSection({
    key,
    section: 'systems',
    intent: { set: { [SYSTEMS_PATH]: next } },
  })
  expect(
    sectionStatus(controller.get(key)!, controller.registration('systems'))
      .canSave
  ).toBe(true)
  const changed = {
    ...next,
    heating: {
      sources: [
        {
          source_id: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
          source_code: 'ryhti:heating_energy_source:99',
        },
      ],
    },
  }
  controller.editSection({
    key,
    section: 'systems',
    intent: { set: { [SYSTEMS_PATH]: changed } },
  })
  expect(
    sectionStatus(controller.get(key)!, controller.registration('systems'))
      .canSave
  ).toBe(false)
  controller.editSection({
    key,
    section: 'systems',
    intent: { unset: [SYSTEMS_PATH] },
  })
  expect(
    sectionStatus(controller.get(key)!, controller.registration('systems'))
      .canSave
  ).toBe(true)
})

test('retained historical destination choices remain valid; copied heating UUIDs require supported new choices', async () => {
  const historical = 'historical:unsupported:heat'
  stored.scenario_inputs.systems!.heating!.sources[0].source_code = historical
  const { controller, key } = await setup()
  const entry = controller.get(key)!
  expect(
    invalidSystemsControls({
      values: entry.values,
      entry,
      catalog: controller.hvacCatalog,
    })
  ).toEqual([])
  const copied = projectSystemsCopy({
    document: SavedBuildingV3Schema.parse(stored),
    destination: entry,
  })
  controller.editSection({ key, section: 'systems', intent: { set: copied } })
  const changed = controller.get(key)!
  expect(
    invalidSystemsControls({
      values: changed.values,
      entry: changed,
      catalog: controller.hvacCatalog,
    })
  ).toEqual([
    `scenario_inputs.systems:source:${copied[SYSTEMS_PATH]!.heating!.sources[0].source_id}`,
  ])
  expect(
    sectionStatus(changed, controller.registration('systems')).canSave
  ).toBe(false)
})

test('catalog loss retains the owner baseline and existing structured answers', async () => {
  const { controller, key } = await setup()
  global.fetch = jest.fn(async () => ownerReply('{}', { status: 404 }))
  await controller.loadHvacCatalog()
  expect(controller.get(key)?.baselineStatus).toBe('present')
  expect(
    sectionStatus(controller.get(key)!, controller.registration('systems'))
      .canSave
  ).toBe(false)
  expect(controller.get(key)?.values[SYSTEMS_PATH]).toBeDefined()
})

test('an owner refresh with overlapping atomic systems changes requires deliberate reconciliation', async () => {
  const { controller, key } = await setup(),
    initial = controller.get(key)!.values[SYSTEMS_PATH]!
  controller.editSection({
    key,
    section: 'systems',
    intent: {
      set: {
        [SYSTEMS_PATH]: {
          ...initial,
          equipment: { geothermal_installed: false },
        },
      },
    },
  })
  stored.revision++
  const incoming = {
    ...initial,
    heated_quantities: { ...initial.heated_quantities, total_area_m2: 999 },
  }
  Object.assign(stored.scenario_inputs, { systems: incoming })
  Object.assign(stored.effective.scenario_inputs, { systems: incoming })
  await controller.loadBaseline(key)
  expect(controller.get(key)?.mutation).toBe('conflict')
  expect(
    controller.get(key)?.values[SYSTEMS_PATH]?.heated_quantities?.total_area_m2
  ).toEqual(initial.heated_quantities?.total_area_m2)
  expect(
    sectionStatus(controller.get(key)!, controller.registration('systems'))
      .canSave
  ).toBe(false)
  await controller.reloadForReconciliation(key)
  await controller.reconcile({ key, keepEdits: [] })
  expect(
    controller.get(key)?.values[SYSTEMS_PATH]?.heated_quantities?.total_area_m2
  ).toBe(999)
  expect(controller.get(key)?.mutation).toBe('idle')
})
