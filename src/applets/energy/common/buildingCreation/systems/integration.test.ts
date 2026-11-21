/** @jest-environment node */
// Mutation-bearing proof: exclusively a doctor-owned disposable v3 manifest.
import fs from 'node:fs'
import {
  fetchSavedBuilding,
  fetchSavedBuildingsPage,
} from '../../savedBuildings/client'
import { SavedBuildingsScope } from '../../savedBuildings/lifecycle'
import { installOwnerTestRuntime } from '../../savedBuildings/__fixtures__/ownerRuntime'
import { HVAC_CAPABILITY, SYSTEMS_PATH } from '../../savedBuildings/hvac'
import { CreationController, sectionStatus } from '../controller'
import { fetchCanonicalBuilding, buildingUrl } from '../client'
import { SYSTEMS_PATHS, systemsCompletion, validateSystems } from './model'
import { shareControl } from './controls'
import { getAuthAccessTokenForSession } from '#/common/auth/client'
jest.mock('#/common/auth/client', () => ({
  getAuthAccessTokenForSession: jest.fn(),
  verifyAuthProviderBinding: jest.fn(async () => ({
    status: 200,
    issuer: 'https://disposable-fixture.test',
    subject: 'synthetic-hvac-owner-0',
  })),
}))
// Keep the reviewed disposable HVAC probe internally on personal v3.
jest.mock('../../savedBuildings/representation', () => {
  const actual = jest.requireActual('../../savedBuildings/representation')
  return {
    ...actual,
    PERSONAL_SCHEMA_VERSION: 3,
  }
})
const run =
  process.argv.includes('--runTestsByPath') &&
  process.argv.some((arg) => arg.endsWith('systems/integration.test.ts'))
    ? test
    : test.skip
const manifest = '.dev/energy-hvac-v3-runtime.json'
run(
  'reviewed v3 backend persists controller inputs, updates, reopen, isolation and reset',
  async () => {
    if (!fs.existsSync(manifest))
      throw new Error(
        'Doctor-managed HVAC v3 runtime manifest missing; provision reviewed 3389e8ab fixture'
      )
    const runtime = JSON.parse(fs.readFileSync(manifest, 'utf8')) as {
      backendCommit: string
      disposable: boolean
      origin: string
      browserOrigin: string
      tokens: string[]
      keys: string[]
    }
    if (
      runtime.backendCommit !== '3389e8ab7f88f404a992ea5fbfcfcfdb6b717d0d' ||
      runtime.disposable !== true ||
      !/^http:\/\/(127\.0\.0\.1|localhost|172\.(17|18)\.[0-9.]+):[0-9]+$/.test(
        runtime.origin
      ) ||
      runtime.tokens.length < 2 ||
      !runtime.keys.length ||
      new URL(runtime.origin).port === '6903'
    )
      throw new Error('Guarded disposable reviewed fixture required')
    const key = runtime.keys[0],
      signal = new AbortController().signal
    const options = (owner = 0) => ({
      origin: runtime.origin,
      personalSchemaVersion: 3 as const,
      signal,
      assertCurrent: () => {},
      getAccessToken: async () => ({
        ok: true as const,
        accessToken: runtime.tokens[owner],
        expiresAt: null,
      }),
    })
    const read = (owner = 0) =>
      fetchSavedBuilding({ ...options(owner), buildingKey: key })
    const cleanup = async () => {
      try {
        const row = await read()
        expect(
          (
            await fetch(
              buildingUrl({
                origin: runtime.origin,
                buildingKey: key,
                personalSchemaVersion: 3,
              }),
              {
                method: 'DELETE',
                headers: {
                  Authorization: `Bearer ${runtime.tokens[0]}`,
                  'If-Match': row.etag,
                },
              }
            )
          ).status
        ).toBe(204)
      } catch (error) {
        if ((error as { status?: number }).status !== 404) throw error
      }
    }
    await cleanup()
    const scope = new SavedBuildingsScope({
      identity: 'synthetic-hvac-owner-0',
      isCurrent: () => true,
      invalidateAuth: () => {},
    })
    jest.mocked(getAuthAccessTokenForSession).mockResolvedValue({
      ok: true,
      accessToken: runtime.tokens[0],
      accessTokenExpiresAt: null,
      scopes: [],
    })
    const setup = async () => {
      const controller = new CreationController(scope, runtime.origin)
      controller.registerSection({
        id: 'systems',
        paths: SYSTEMS_PATHS,
        available: true,
        completion: systemsCompletion,
        validate: (values, entry) =>
          validateSystems({ values, entry, catalog: controller.hvacCatalog }),
        render: () => null,
      })
      controller.registerSection({
        id: 'property',
        paths: [
          'display_name',
          'overrides.main_purpose',
          'overrides.construction_year',
        ],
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
          signal,
        })
      )
      await controller.loadBaseline(key)
      return controller
    }
    const restoreRuntime = installOwnerTestRuntime()
    try {
      const controller = await setup()
      expect(controller.get(key)?.baselineStatus).toBe('absent')
      controller.editSection({
        key,
        section: 'property',
        intent: { set: { display_name: 'HVAC synthetic sibling' } },
      })
      await controller.saveSection({ key, section: 'property' })
      const source = {
        source_id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
        source_code: 'ryhti:heating_energy_source:01',
        share_percent: -12.5,
      }
      controller.editSection({
        key,
        section: 'systems',
        intent: {
          set: {
            'overrides.floor_area': 0,
            'overrides.heating_method': '01',
            [SYSTEMS_PATH]: {
              defaults_version: HVAC_CAPABILITY,
              heating: {
                sources: [source],
                primary_source_id: source.source_id,
              },
              heated_quantities: {
                total_area_m2: 0,
                total_volume_m3: null,
                residential_area_m2: 250.5,
                residential_volume_m3: -1,
              },
              cooling: { kind: 'none' },
              ventilation: { kind: 'multiple', codes: ['0', '4'] },
              equipment: {
                geothermal_installed: false,
                solar_panels_installed: true,
                energy_storage_ready: null,
              },
            },
          },
        },
      })
      expect(
        sectionStatus(controller.get(key)!, controller.registration('systems'))
          .canSave
      ).toBe(true)
      await controller.saveSection({ key, section: 'systems' })
      expect(controller.get(key)?.mutation).toBe('accepted')
      const persisted = await read()
      expect(persisted.document.schema_version).toBe(3)
      expect(persisted.document.display_name).toBe('HVAC synthetic sibling')
      expect(persisted.document.overrides.floor_area).toBe(0)
      if (persisted.document.schema_version !== 3)
        throw new Error('v3 required')
      expect(
        persisted.document.scenario_inputs.systems?.heating?.sources
      ).toEqual([source])
      expect(persisted.document.input_status.systems.completeness).toBe(
        'complete'
      )
      // Actual backend rejection must leave the accepted revision intact.
      for (const systems of [
        {
          ...persisted.document.scenario_inputs.systems,
          coefficients: { value: 1 },
        },
        {
          ...persisted.document.scenario_inputs.systems,
          heating: {
            sources: [
              { ...source, source_code: 'ryhti:heating_energy_source:04' },
            ],
          },
        },
      ]) {
        const rejected = await fetch(
          buildingUrl({
            origin: runtime.origin,
            buildingKey: key,
            personalSchemaVersion: 3,
          }),
          {
            method: 'PATCH',
            headers: {
              Authorization: `Bearer ${runtime.tokens[0]}`,
              'Content-Type': 'application/json',
              'If-Match': persisted.etag,
            },
            body: JSON.stringify({
              schema_version: 3,
              set: { scenario_inputs: { systems } },
            }),
          }
        )
        expect(rejected.status).toBe(422)
        expect((await read()).document.revision).toBe(
          persisted.document.revision
        )
      }
      await expect(read(1)).rejects.toMatchObject({ status: 404 })
      const listed = await fetchSavedBuildingsPage(options())
      expect(
        listed.items.some(
          (item) =>
            item.building_key === key && item.document_schema_version === 3
        )
      ).toBe(true)
      const reopened = await setup()
      expect(reopened.get(key)?.values[SYSTEMS_PATH]).toEqual(
        persisted.document.scenario_inputs.systems
      )
      const next = {
        ...reopened.get(key)!.values[SYSTEMS_PATH]!,
        heating: { sources: [{ ...source, share_percent: 0 }] },
      }
      reopened.editBuffer({
        key,
        section: 'systems',
        path: SYSTEMS_PATH,
        control: shareControl(source.source_id),
        raw: '0',
        value: next,
      })
      await reopened.saveSection({ key, section: 'systems' })
      expect(reopened.get(key)?.mutation).toBe('accepted')
      reopened.editSection({
        key,
        section: 'systems',
        intent: { set: { [SYSTEMS_PATH]: null } },
      })
      await reopened.saveSection({ key, section: 'systems' })
      expect((await read()).document.scenario_inputs).toHaveProperty(
        'systems',
        null
      )
      reopened.editSection({
        key,
        section: 'systems',
        intent: { unset: [SYSTEMS_PATH] },
      })
      await reopened.saveSection({ key, section: 'systems' })
      const reset = await read()
      expect(Object.hasOwn(reset.document.scenario_inputs, 'systems')).toBe(
        false
      )
      expect(reset.document.display_name).toBe('HVAC synthetic sibling')
    } finally {
      scope.clear()
      restoreRuntime()
      await cleanup()
    }
  },
  60000
)
