/** @jest-environment node */
// Explicit-only, mutation-bearing proof against a marked disposable actual API.
import fs from 'node:fs'
import { CreationController } from '../controller'
import { fetchCanonicalBuilding, buildingUrl } from '../client'
import { SystemsCopySession } from './copySession'
import { SYSTEMS_PATHS, validateSystems } from './model'
import { SavedBuildingsScope } from '../../savedBuildings/lifecycle'
import { installOwnerTestRuntime } from '../../savedBuildings/__fixtures__/ownerRuntime'
import {
  fetchSavedBuilding,
  fetchSavedBuildingsPage,
} from '../../savedBuildings/client'
import { HVAC_CAPABILITY, SYSTEMS_PATH } from '../../savedBuildings/hvac'
import { getAuthAccessTokenForSession } from '#/common/auth/client'
jest.mock('#/common/auth/client', () => ({
  getAuthAccessTokenForSession: jest.fn(),
  verifyAuthProviderBinding: jest.fn(async () => ({
    status: 200,
    issuer: 'https://disposable-fixture.test',
    subject: 'copy-fixture-owner-0',
  })),
}))
// Keep this immutable historical fixture and every controller/copy read on v3.
jest.mock('../../savedBuildings/representation', () => {
  const actual = jest.requireActual('../../savedBuildings/representation')
  return {
    ...actual,
    PERSONAL_SCHEMA_VERSION: 3,
  }
})
const run =
  process.argv.includes('--runTestsByPath') &&
  process.argv.some((arg) => arg.endsWith('systems/copy.integration.test.ts'))
    ? test
    : test.skip
run(
  'actual local copy/edit/save/reload/reset preserves source and destination ownership',
  async () => {
    const runtime = JSON.parse(
      fs.readFileSync('.dev/energy-copy-v3-runtime.json', 'utf8')
    ) as {
      feature: string
      backendCommit: string
      disposable: boolean
      origin: string
      tokens: string[]
      keys: string[]
    }
    if (
      runtime.feature !== 'F107.6.2-copy-saved-building-inputs' ||
      runtime.disposable !== true ||
      runtime.backendCommit !== '3389e8ab7f88f404a992ea5fbfcfcfdb6b717d0d' ||
      !/^http:\/\/(127\.0\.0\.1|localhost|172\.(17|18)\.[0-9.]+):[0-9]+$/.test(
        runtime.origin
      ) ||
      new URL(runtime.origin).port === '6903' ||
      runtime.keys.length < 3 ||
      runtime.tokens.length < 2
    )
      throw new Error('Doctor-authorized disposable copy fixture required')
    const [sourceKey, destinationKey, absentKey] = runtime.keys
    const nativeFetch = global.fetch
    const methods: string[] = []
    const observer = jest
      .spyOn(global, 'fetch')
      .mockImplementation((input, init) => {
        if (init?.method && init.method !== 'GET') methods.push(init.method)
        return nativeFetch(input, init)
      })
    const options = (owner = 0) => ({
      origin: runtime.origin,
      personalSchemaVersion: 3 as const,
      signal: new AbortController().signal,
      assertCurrent: () => {},
      getAccessToken: async () => ({
        ok: true as const,
        accessToken: runtime.tokens[owner],
        accessTokenExpiresAt: null,
        scopes: [],
      }),
    })
    const read = (key: string, owner = 0) =>
      fetchSavedBuilding({ ...options(owner), buildingKey: key })
    const request = (key: string, init: RequestInit) => {
      if (!runtime.keys.includes(key)) throw new Error('Refuse unapproved key')
      return fetch(
        buildingUrl({
          origin: runtime.origin,
          buildingKey: key,
          personalSchemaVersion: 3,
        }),
        {
          ...init,
          headers: {
            Authorization: 'Bearer ' + runtime.tokens[0],
            'Content-Type': 'application/json',
            ...init.headers,
          },
        }
      )
    }
    const cleanup = async () => {
      for (const key of [sourceKey, destinationKey, absentKey]) {
        try {
          const row = await read(key)
          expect(
            (
              await request(key, {
                method: 'DELETE',
                headers: { 'If-Match': row.etag },
              })
            ).status
          ).toBe(204)
        } catch (error) {
          if ((error as { status?: number }).status !== 404) throw error
        }
      }
    }
    const scopes: SavedBuildingsScope[] = []
    const setup = async (key: string) => {
      const scope = new SavedBuildingsScope({
        identity: 'copy-fixture-owner-0',
        isCurrent: () => true,
        invalidateAuth: () => {},
      })
      scopes.push(scope)
      const controller = new CreationController(scope, runtime.origin)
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
        paths: ['display_name', 'overrides.construction_year'],
        available: true,
        validate: () => [],
        render: () => null,
      })
      await controller.loadHvacCatalog()
      expect(controller.hvacCatalog).not.toBeNull()
      controller.confirm(
        await fetchCanonicalBuilding({
          origin: runtime.origin,
          buildingKey: key,
          signal: new AbortController().signal,
        })
      )
      await controller.loadBaseline(key)
      return controller
    }
    jest.mocked(getAuthAccessTokenForSession).mockResolvedValue({
      ok: true,
      accessToken: runtime.tokens[0],
      accessTokenExpiresAt: null,
      scopes: [],
    })
    const persistent = (row: Awaited<ReturnType<typeof read>>) => ({
      etag: row.etag,
      saved_id: row.document.saved_id,
      revision: row.document.revision,
      created_at: row.document.created_at,
      updated_at: row.document.updated_at,
      overrides: row.document.overrides,
      scenario_inputs: row.document.scenario_inputs,
    })
    const restoreRuntime = installOwnerTestRuntime()
    try {
      await cleanup()
      expect(
        (
          await request(sourceKey, {
            method: 'PUT',
            headers: { 'If-None-Match': '*' },
            body: JSON.stringify({
              schema_version: 3,
              display_name: 'Synthetic copy source',
              overrides: { floor_area: 0, ventilation_type_id: '0' },
              scenario_inputs: {
                systems: {
                  defaults_version: HVAC_CAPABILITY,
                  heating: {
                    sources: [
                      {
                        source_id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
                        source_code: 'ryhti:heating_energy_source:01',
                        share_percent: 0,
                      },
                    ],
                    primary_source_id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
                  },
                  heated_quantities: {
                    total_area_m2: 0,
                    total_volume_m3: null,
                  },
                  cooling: { kind: 'none' },
                  ventilation: { kind: 'selected', code: '0' },
                  equipment: { geothermal_installed: false },
                },
              },
            }),
          })
        ).status
      ).toBe(201)
      const sourceBefore = await read(sourceKey)
      const controller = await setup(destinationKey)
      controller.editSection({
        key: destinationKey,
        section: 'property',
        intent: {
          set: {
            display_name: 'Destination kept',
            'overrides.construction_year': 1991,
          },
        },
      })
      await controller.saveSection({ key: destinationKey, section: 'property' })
      const initial = controller.get(destinationKey)!
      expect(initial.baselineStatus).toBe('present')
      const page = await fetchSavedBuildingsPage(options())
      const source = page.items.find((item) => item.building_key === sourceKey)!
      expect(source).toBeDefined()
      const session = new SystemsCopySession(controller, destinationKey),
        disconnect = session.connect()
      const count = methods.length
      await session.choose(source)
      expect(session.getSnapshot().kind).toBe('applied')
      expect(methods.length).toBe(count)
      expect(persistent(await read(sourceKey))).toEqual(
        persistent(sourceBefore)
      )
      const copied = controller.get(destinationKey)!
      expect(copied.baseline).toBe(initial.baseline)
      expect(copied.canonical).toBe(initial.canonical)
      expect(copied.values.display_name).toBe('Destination kept')
      expect(copied.values['overrides.construction_year']).toBe(1991)
      const systems = copied.values[SYSTEMS_PATH]!
      expect(systems.heating?.sources[0].source_id).not.toBe(
        'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
      )
      controller.editSection({
        key: destinationKey,
        section: 'systems',
        intent: {
          set: {
            [SYSTEMS_PATH]: {
              ...systems,
              equipment: {
                geothermal_installed: false,
                solar_panels_installed: true,
              },
            },
          },
        },
      })
      await controller.saveSection({ key: destinationKey, section: 'systems' })
      expect(controller.get(destinationKey)?.mutation).toBe('accepted')
      expect(controller.get(destinationKey)?.baseline?.document.saved_id).toBe(
        initial.baseline?.document.saved_id
      )
      const reopened = await setup(destinationKey),
        stored = await read(destinationKey)
      expect(reopened.get(destinationKey)?.values[SYSTEMS_PATH]).toEqual(
        stored.document.scenario_inputs.systems
      )
      expect(reopened.get(destinationKey)?.values['overrides.floor_area']).toBe(
        0
      )
      expect(stored.document.display_name).toBe('Destination kept')
      expect(stored.document.base?.building_key).toBe(destinationKey)
      expect(stored.document.base?.details).toEqual(
        initial.baseline?.document.base?.details
      )
      expect(
        stored.document.field_provenance['details.floor_area'].origin
      ).toBe('user')
      expect(stored.document.field_provenance[SYSTEMS_PATH].origin).toBe('user')
      expect(stored.document.overrides.construction_year).toBe(1991)
      const saved = persistent(stored)
      reopened.resetSection({ key: destinationKey, section: 'systems' })
      expect(persistent(await read(destinationKey))).toEqual(saved)
      reopened.discardSectionEdits({ key: destinationKey, section: 'systems' })
      expect(reopened.get(destinationKey)?.values[SYSTEMS_PATH]).toEqual(
        stored.document.scenario_inputs.systems
      )
      reopened.resetSection({ key: destinationKey, section: 'systems' })
      await reopened.saveSection({ key: destinationKey, section: 'systems' })
      expect(
        (await read(destinationKey)).document.scenario_inputs
      ).not.toHaveProperty('systems')
      expect(
        (await read(destinationKey)).document.overrides.construction_year
      ).toBe(1991)
      const absent = await setup(absentKey),
        first = new SystemsCopySession(absent, absentKey),
        end = first.connect()
      const noWrites = methods.length
      await first.choose(source)
      expect(first.getSnapshot().kind).toBe('applied')
      expect(absent.get(absentKey)?.baselineStatus).toBe('absent')
      expect(methods.length).toBe(noWrites)
      await absent.saveSection({ key: absentKey, section: 'systems' })
      expect(absent.get(absentKey)?.mutation).toBe('accepted')
      expect((await read(absentKey)).document.scenario_inputs.systems).toEqual(
        absent.get(absentKey)?.values[SYSTEMS_PATH]
      )
      for (const key of [sourceKey, destinationKey])
        await expect(read(key, 1)).rejects.toMatchObject({ kind: 'not-found' })
      expect((await fetchSavedBuildingsPage(options(1))).items).toHaveLength(0)
      expect(persistent(await read(sourceKey))).toEqual(
        persistent(sourceBefore)
      )
      end()
      disconnect()
    } finally {
      scopes.forEach((scope) => scope.clear())
      restoreRuntime()
      try {
        await cleanup()
      } finally {
        observer.mockRestore()
      }
    }
  },
  90000
)
