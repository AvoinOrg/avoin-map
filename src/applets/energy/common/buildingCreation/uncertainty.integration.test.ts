/** @jest-environment node */
// Delayed delivery/response loss is a test-client seam; persisted reads use the
// real doctor-managed backend. Run once after the ordinary integration test.
import fs from 'node:fs'
import { CreationController } from './controller'
import { fetchCanonicalBuilding } from './client'
import { SavedBuildingsScope } from '../savedBuildings/lifecycle'
import { fetchSavedBuilding } from '../savedBuildings/client'
import { getAuthAccessTokenForSession } from '#/common/auth/client'
jest.mock('#/common/auth/client', () => ({
  getAuthAccessTokenForSession: jest.fn(),
}))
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
    if (!/^http:\/\/(127\.0\.0\.1|localhost):[0-9]+$/.test(runtime.origin))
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
    let release!: () => void
    const gate = new Promise<void>((done) => {
      release = done
    })
    let commit: Promise<Response> | null = null
    try {
      const canonical = await fetchCanonicalBuilding({
        origin: runtime.origin,
        buildingKey: key,
        signal: new AbortController().signal,
      })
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
      expect(() => controller.reconcile({ key, keepEdits: [] })).toThrow(
        'unknown'
      )
      await expect(
        controller.saveSection({ key, section: 'property' })
      ).rejects.toThrow()
      release()
      expect((await commit!)!.status).toBe(201)
      global.fetch = nativeFetch
      const persisted = await fetchSavedBuilding({
        origin: runtime.origin,
        buildingKey: key,
        signal: new AbortController().signal,
        ...scope.lease(),
      })
      expect(persisted.document.overrides.floor_area).toBe(77)
      expect(controller.get(key)!.mutation).toBe('outcome-unknown')
      await controller.reloadForReconciliation(key)
      controller.reconcile({ key, keepEdits: [] })
      expect(controller.get(key)!.mutation).toBe('accepted')
    } finally {
      release?.()
      if (commit) await commit.catch(() => {})
      global.fetch = nativeFetch
      scope.clear()
    }
  },
  30_000
)
