/** @jest-environment node */
// Explicit opt-in runtime proof. Doctor owns the private fixture manifest/server.
import fs from 'node:fs'
import { deleteFixtureBuilding } from './deleteBuilding.fixture'
import {
  fetchCanonicalBuilding,
  buildingUrl,
  CreationError,
  type MutationRequest,
} from './client'
import { fetchSavedBuilding, validateOwnerResult } from '../savedBuildings/client'
import { handleDotKeySavedBuildingRead } from 'applets/energy/server/savedBuildingRead'
import {
  CreationController,
  createPreview,
  dirtyPaths,
  sectionStatus,
} from './controller'
import { SavedBuildingsScope } from '../savedBuildings/lifecycle'
import { installOwnerTestRuntime } from '../savedBuildings/__fixtures__/ownerRuntime'
import { getAuthAccessTokenForSession } from '#/common/auth/client'
jest.mock('#/common/auth/client', () => ({
  getAuthAccessTokenForSession: jest.fn(),
  verifyAuthProviderBinding: jest.fn(async () => ({
    status: 200,
    issuer: 'https://disposable-fixture.test',
    subject: 'synthetic-owner-0',
  })),
}))
// This disposable integration probe remains pinned to its frozen v2 backend.
// Production selects v5; the controller pin keeps reads, writes and cleanup aligned.
jest.mock('../savedBuildings/representation', () => {
  const actual = jest.requireActual('../savedBuildings/representation')
  return {
    ...actual,
    PERSONAL_SCHEMA_VERSION: 2,
  }
})

type Runtime = {
  origin: string
  browserOrigin: string
  tokens: string[]
  keys: string[]
}
const manifest = '.dev/energy-creation-runtime.json'
const nativeFetch = global.fetch
// Never mutate an integration fixture from an ordinary Jest discovery run.
const integrationTest =
  process.argv.includes('--runTestsByPath') &&
  process.argv.some((arg) =>
    arg.endsWith('buildingCreation/integration.test.ts')
  )
    ? test
    : test.skip
let runtime: Runtime
const options = (owner = 0) => ({
  origin: runtime.origin,
  signal: new AbortController().signal,
  getAccessToken: async () => ({
    ok: true as const,
    accessToken: runtime.tokens[owner],
    expiresAt: null,
  }),
  assertCurrent: () => {},
})
const read = (key: string, owner = 0) =>
  fetchSavedBuilding({
    ...options(owner),
    buildingKey: key,
    personalSchemaVersion: 2,
  })
const cleanup = async (key: string, owner: number) => {
  let existing: Awaited<ReturnType<typeof read>>
  try {
    existing = await read(key, owner)
  } catch (error) {
    if ((error as { status?: number }).status === 404) return
    throw error
  }
  expect(
    await deleteFixtureBuilding({
      origin: runtime.origin,
      buildingKey: key,
      token: runtime.tokens[owner],
      etag: existing.etag,
    })
  ).toBe(204)
  await expect(read(key, owner)).rejects.toMatchObject({ status: 404 })
}
// Independent conditional HTTP probes, alongside the production-controller saves below.
const write = async (key: string, request: MutationRequest, owner = 0) => {
  const response = await fetch(
    buildingUrl({ origin: runtime.origin, buildingKey: key }),
    {
      method: request.method,
      body: JSON.stringify(request.body),
      headers: {
        Authorization: `Bearer ${runtime.tokens[owner]}`,
        'Content-Type': 'application/json',
        ...(request.etag
          ? { 'If-Match': request.etag }
          : { 'If-None-Match': '*' }),
      },
    }
  )
  if (response.status === 412) throw new CreationError('conflict', 412)
  expect(response.status).toBe(request.method === 'PUT' ? 201 : 200)
  return validateOwnerResult({
    value: await response.json(),
    etag: response.headers.get('etag'),
    buildingKey: key,
  })
}

beforeAll(() => {
  if (!fs.existsSync(manifest))
    throw new Error(
      'Doctor-managed creation runtime manifest missing; see feature runtime request'
    )
  runtime = JSON.parse(fs.readFileSync(manifest, 'utf8'))
  if (
    !/^http:\/\/(127\.0\.0\.1|localhost|172\.(17|18)\.[0-9.]+):[0-9]+$/.test(
      runtime.origin
    ) ||
    new URL(runtime.origin).port === '6903' ||
    runtime.tokens.length < 2 ||
    runtime.keys.length < 1
  )
    throw new Error('Invalid isolated integration manifest')
  process.env.ENERGY_BUILDING_API_ORIGIN = runtime.origin
  // Exercise the real raw Node bridge, not URL-normalized fetch for dot keys.
  global.fetch = (async (input: RequestInfo | URL, init?: RequestInit) =>
    typeof input === 'string' && input.startsWith('/api/energy/saved-building?')
      ? handleDotKeySavedBuildingRead({
          request: new Request('http://app.test' + input, init),
        })
      : nativeFetch(input, init)) as typeof fetch
})
afterAll(() => {
  global.fetch = nativeFetch
})

integrationTest(
  'production adapter and controller persist conditional section writes on the real isolated backend',
  async () => {
    for (const key of runtime.keys) {
      const canonical = await fetchCanonicalBuilding({
        origin: runtime.origin,
        buildingKey: key,
        signal: options().signal,
      })
      expect(canonical.building_key).toBe(key)
      expect(canonical.schema_version).toBe(1)
      // Fixtures are doctor-designated test-owned keys; cleanup only those exact owners/keys.
      for (const owner of [0, 1]) await cleanup(key, owner)
      jest.mocked(getAuthAccessTokenForSession).mockResolvedValue({
        ok: true,
        accessToken: runtime.tokens[0],
        expiresAt: null,
      } as never)
      const scope = new SavedBuildingsScope({
        identity: 'synthetic-owner-0',
        isCurrent: () => true,
        invalidateAuth: () => {},
      })
      const restoreRuntime = installOwnerTestRuntime()
      try {
        const controller = new CreationController(scope, runtime.origin)
        controller.registerSection({
          id: 'property',
          paths: ['overrides.floor_area'],
          available: true,
          validate: () => [],
          render: () => null,
        })
        controller.registerSection({
          id: 'systems',
          paths: ['overrides.ventilation_description'],
          available: true,
          validate: () => [],
          render: () => null,
        })
        controller.registerSection({
          id: 'utilities',
          paths: [
            'scenario_inputs.resident_count',
            'overrides.ventilation_type_id',
          ],
          available: true,
          validate: () => [],
          render: () => null,
        })
        controller.confirm(canonical)
        await controller.loadBaseline(key)
        expect(controller.get(key)!.baselineStatus).toBe('absent')
        controller.editSection({
          key,
          section: 'property',
          intent: { set: { 'overrides.floor_area': 0 } },
        })
        controller.editSection({
          key,
          section: 'systems',
          intent: {
            set: { 'overrides.ventilation_description': 'synthetic local note' },
          },
        })
        await controller.saveSection({ key, section: 'property' })
        expect(controller.get(key)!.mutation).toBe('accepted')
        const first = await read(key)
        expect(first.document.schema_version).toBe(2)
        expect(first.document).toHaveProperty('document_schema_version', 2)
        expect(first.document.overrides.floor_area).toBe(0)
        expect(first.document.overrides).not.toHaveProperty(
          'ventilation_description'
        )
        expect(first.etag).toBe(`"ub1:${first.document.saved_id}:1"`)
        await expect(read(key, 1)).rejects.toMatchObject({ status: 404 })
        await controller.saveSection({ key, section: 'systems' })
        const second = await read(key)
        expect(second.document.overrides).toMatchObject({
          floor_area: 0,
          ventilation_description: 'synthetic local note',
        })
        await expect(
          write(key, {
            method: 'PATCH',
            etag: first.etag,
            body: { schema_version: 2, set: { overrides: { floor_area: 42 } } },
          })
        ).rejects.toMatchObject({ kind: 'conflict', status: 412 })
        // A clean, previously saved sibling must adopt a concurrent writer's value.
        await write(key, {
          method: 'PATCH',
          etag: second.etag,
          body: { schema_version: 2, set: { overrides: { floor_area: 50 } } },
        })
        controller.editSection({
          key,
          section: 'systems',
          intent: {
            set: { 'overrides.ventilation_description': 'recovered local note' },
          },
        })
        await controller.saveSection({ key, section: 'systems' })
        expect(controller.get(key)!.mutation).toBe('conflict')
        await controller.reloadForReconciliation(key)
        await controller.reconcile({
          key,
          keepEdits: dirtyPaths(controller.get(key)!),
        })
        expect(controller.get(key)!.values['overrides.floor_area']).toBe(50)
        expect(
          sectionStatus(controller.get(key)!, controller.registration('property'))
            .dirty
        ).toBe(false)
        await controller.saveSection({ key, section: 'systems' })
        expect((await read(key)).document.overrides).toMatchObject({
          floor_area: 50,
          ventilation_description: 'recovered local note',
        })
        controller.editSection({
          key,
          section: 'property',
          intent: { set: { 'overrides.floor_area': null } },
        })
        await controller.saveSection({ key, section: 'property' })
        expect((await read(key)).document.overrides.floor_area).toBeNull()
        controller.resetSection({ key, section: 'property' })
        await controller.saveSection({ key, section: 'property' })
        const reset = await read(key)
        expect(reset.document.overrides).not.toHaveProperty('floor_area')
        expect(reset.document.overrides.ventilation_description).toBe(
          'recovered local note'
        )
        // Compare the production preview with pinned production projection rules.
        controller.editSection({
          key,
          section: 'systems',
          intent: { set: { 'overrides.ventilation_description': null } },
        })
        await controller.saveSection({ key, section: 'systems' })
        for (const residentCount of [2, null, undefined]) {
          controller.editSection({
            key,
            section: 'utilities',
            intent:
              residentCount === undefined
                ? {
                    unset: [
                      'scenario_inputs.resident_count',
                      'overrides.ventilation_type_id',
                    ],
                  }
                : {
                    set: {
                      'scenario_inputs.resident_count': residentCount,
                      'overrides.ventilation_type_id': null,
                    },
                  },
          })
          const preview = createPreview(controller.get(key)!)
          await controller.saveSection({ key, section: 'utilities' })
          const persisted = (await read(key)).document
          expect(persisted.effective.details.ventilation_category).toBe(
            preview.details.ventilation_category
          )
          expect(
            persisted.field_provenance['details.ventilation_category']
          ).toMatchObject(preview.provenance['details.ventilation_category'])
          expect(
            persisted.field_provenance['scenario_inputs.resident_count']
          ).toMatchObject(preview.provenance['scenario_inputs.resident_count'])
        }
        // Induce response loss only AFTER a real production-handler commit.
        const transport = global.fetch
        let loseResponse = true
        global.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
          const response = await transport(input, init)
          if (loseResponse && init?.method === 'PATCH') {
            loseResponse = false
            await response.arrayBuffer()
            throw new Error('Controlled loss after real commit')
          }
          return response
        }) as typeof fetch
        controller.editSection({
          key,
          section: 'property',
          intent: { set: { 'overrides.floor_area': 55 } },
        })
        try {
          await controller.saveSection({ key, section: 'property' })
        } finally {
          global.fetch = transport
        }
        expect(controller.get(key)!.mutation).toBe('conflict')
        expect((await read(key)).document.overrides.floor_area).toBe(55)
        await expect(
          controller.saveSection({ key, section: 'property' })
        ).rejects.toThrow()
        await controller.reloadForReconciliation(key)
        expect(controller.reconciliationStatus(key)).toBe('matching')
        await controller.reconcile({ key, keepEdits: [] })
        expect(controller.get(key)!.mutation).toBe('idle')
        const other = await write(
          key,
          {
            method: 'PUT',
            etag: null,
            body: { schema_version: 2, scenario_inputs: { resident_count: 2 } },
          },
          1
        )
        expect(other.document.saved_id).not.toBe(reset.document.saved_id)
        expect((await read(key)).document.scenario_inputs).toEqual({})
      } finally {
        scope.clear()
        restoreRuntime()
        for (const owner of [0, 1]) await cleanup(key, owner)
      }
    }
  },
  120_000
)
