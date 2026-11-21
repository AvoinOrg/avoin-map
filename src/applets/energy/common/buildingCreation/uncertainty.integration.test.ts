/** @jest-environment node */
// Delayed delivery/response loss is a test-client seam; persisted reads use the
// real doctor-managed disposable backend. Run separately from the ordinary
// integration test; both checks clean their exact synthetic owner/key rows.
import fs from 'node:fs'
import { deleteFixtureBuilding } from './deleteBuilding.fixture'
import { CreationController } from './controller'
import { fetchCanonicalBuilding } from './client'
import { SavedBuildingsScope } from '../savedBuildings/lifecycle'
import { fetchSavedBuilding } from '../savedBuildings/client'
import { getAuthAccessTokenForSession } from '#/common/auth/client'
import { installOwnerTestRuntime } from '../savedBuildings/__fixtures__/ownerRuntime'
jest.mock('#/common/auth/client', () => ({
  getAuthAccessTokenForSession: jest.fn(),
  verifyAuthProviderBinding: jest.fn(async () => ({
    status: 200,
    issuer: 'https://disposable-fixture.test',
    subject: 'synthetic-delayed-owner',
  })),
}))
// This response-loss probe shares the frozen v2 fixture and cleanup contract.
jest.mock('../savedBuildings/representation', () => {
  const actual = jest.requireActual('../savedBuildings/representation')
  return {
    ...actual,
    PERSONAL_SCHEMA_VERSION: 2,
  }
})
const integrationTest =
  process.argv.includes('--runTestsByPath') &&
  process.argv.some((arg) =>
    arg.endsWith('buildingCreation/uncertainty.integration.test.ts')
  )
    ? test
    : test.skip

integrationTest(
  'a 404 after lost initial response does not permit retry before a delayed real commit',
  async () => {
    const runtime = JSON.parse(
      fs.readFileSync('.dev/energy-creation-runtime.json', 'utf8')
    ) as { origin: string; tokens: string[] }
    if (
      !/^http:\/\/(127\.0\.0\.1|localhost|172\.(17|18)\.[0-9.]+):[0-9]+$/.test(
        runtime.origin
      ) ||
      new URL(runtime.origin).port === '6903'
    )
      throw new Error('Isolated runtime required')
    const nativeFetch = global.fetch
    jest.mocked(getAuthAccessTokenForSession).mockResolvedValue({
      ok: true,
      accessToken: runtime.tokens[1],
      accessTokenExpiresAt: null,
      scopes: [],
    })
    const scope = new SavedBuildingsScope({
      identity: 'synthetic-delayed-owner',
      isCurrent: () => true,
      invalidateAuth: () => {},
    })
    const key = 'delayed-building'
    const controller = new CreationController(scope, runtime.origin)
    controller.registerSection({
      id: 'property',
      paths: ['overrides.floor_area'],
      available: true,
      validate: () => [],
      render: () => null,
    })
    const read = () =>
      fetchSavedBuilding({
        origin: runtime.origin,
        buildingKey: key,
        personalSchemaVersion: 2,
        signal: new AbortController().signal,
        fetch: nativeFetch,
        ...scope.lease(),
      })
    const cleanup = async () => {
      let existing: Awaited<ReturnType<typeof read>>
      try {
        existing = await read()
      } catch (error) {
        if ((error as { status?: number }).status === 404) return
        throw error
      }
      expect(
        await deleteFixtureBuilding({
          origin: runtime.origin,
          buildingKey: key,
          token: runtime.tokens[1],
          etag: existing.etag,
        })
      ).toBe(204)
      await expect(read()).rejects.toMatchObject({ status: 404 })
    }
    let release!: () => void
    const gate = new Promise<void>((done) => {
      release = done
    })
    let commit: Promise<Response> | null = null
    const restoreRuntime = installOwnerTestRuntime()
    try {
      await cleanup()
      const canonical = await fetchCanonicalBuilding({
        origin: runtime.origin,
        buildingKey: key,
        signal: new AbortController().signal,
      })
      expect(canonical.schema_version).toBe(1)
      controller.confirm(canonical)
      await controller.loadBaseline(key)
      expect(controller.get(key)!.baselineStatus).toBe('absent')
      global.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
        if (init?.method === 'PUT') {
          commit = gate.then(() => nativeFetch(input, init))
          throw new Error(
            'Controlled response loss with delivery still pending'
          )
        }
        return nativeFetch(input, init)
      }) as typeof fetch
      controller.editSection({
        key,
        section: 'property',
        intent: { set: { 'overrides.floor_area': 77 } },
      })
      await controller.saveSection({ key, section: 'property' })
      expect(controller.get(key)!.mutation).toBe('outcome-unknown')
      expect(controller.get(key)!.reconciliation).toBe('absent')
      await expect(
        controller.reconcile({ key, keepEdits: [] })
      ).rejects.toThrow('unknown')
      await expect(
        controller.saveSection({ key, section: 'property' })
      ).rejects.toThrow()
      release()
      expect((await commit!)!.status).toBe(201)
      global.fetch = nativeFetch
      const persisted = await read()
      expect(persisted.document.schema_version).toBe(2)
      expect(persisted.document).toHaveProperty('document_schema_version', 2)
      expect(persisted.document.overrides.floor_area).toBe(77)
      expect(controller.get(key)!.mutation).toBe('outcome-unknown')
      await controller.reloadForReconciliation(key)
      await expect(
        controller.reconcile({ key, keepEdits: [] })
      ).rejects.toThrow('unknown')
      expect(controller.get(key)!.mutation).toBe('outcome-unknown')
    } finally {
      release?.()
      if (commit) await commit.catch(() => {})
      global.fetch = nativeFetch
      try {
        await cleanup()
      } finally {
        scope.clear()
        restoreRuntime()
      }
    }
  },
  30_000
)
