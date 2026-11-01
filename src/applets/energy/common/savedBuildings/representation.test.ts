/** @jest-environment node */
import { webcrypto } from 'node:crypto'
Object.defineProperty(globalThis, 'crypto', {
  value: webcrypto,
  configurable: true,
})
import { PersonalRepresentation } from './representation'
import { SavedBuildingsScope } from './lifecycle'
import examples from './__fixtures__/personal-v3.json'
const scope = () =>
  new SavedBuildingsScope({
    identity: 'synthetic',
    isCurrent: () => true,
    invalidateAuth: () => {},
  })
afterEach(() => jest.restoreAllMocks())
test('positive older-service absence retains v2; transient discovery is unavailable and retried explicitly', async () => {
  global.fetch = jest.fn(async () => new Response('{}', { status: 503 }))
  const policy = new PersonalRepresentation(scope(), 'http://api.test')
  await expect(policy.resolve()).rejects.toThrow()
  expect(policy.version).toBeNull()
  expect(policy.status).toBe('unavailable')
  global.fetch = jest.fn(async () => new Response('{}', { status: 404 }))
  await expect(policy.resolve(true)).resolves.toBe(2)
  expect(policy.status).toBe('legacy')
})
test('known v3 survives a catalog outage, but incompatible responses fail closed', async () => {
  global.fetch = jest.fn(
    async () => new Response(JSON.stringify(examples.catalog))
  )
  const policy = new PersonalRepresentation(scope(), 'http://api.test')
  await expect(policy.resolve()).resolves.toBe(3)
  global.fetch = jest.fn(async () => new Response('{}', { status: 503 }))
  await expect(policy.resolve(true)).resolves.toBe(3)
  expect(policy.catalog).toBeNull()
  global.fetch = jest.fn(async () => new Response('{}', { status: 404 }))
  await expect(policy.resolve(true)).rejects.toThrow()
  expect(policy.version).toBe(3)
  expect(policy.blocked).toBe(true)
  await expect(policy.resolve()).rejects.toThrow()
})
test('pending catalog observations cannot cross session destruction', async () => {
  let deliver!: (response: Response) => void
  global.fetch = jest.fn(
    () =>
      new Promise<Response>((done) => {
        deliver = done
      })
  )
  const owner = scope(),
    policy = new PersonalRepresentation(owner, 'http://api.test')
  const pending = policy.resolve()
  owner.clear()
  deliver(new Response(JSON.stringify(examples.catalog)))
  await expect(pending).rejects.toThrow()
  expect(policy.version).toBeNull()
})
