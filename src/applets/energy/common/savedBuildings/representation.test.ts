/** @jest-environment node */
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
it.each([404, 503, 200])(
  'selects v5 independently of catalog status %s',
  async (status) => {
    global.fetch = jest.fn(
      async () =>
        new Response(status === 200 ? JSON.stringify(examples.catalog) : '{}', {
          status,
        })
    )
    const owner = scope(),
      policy = new PersonalRepresentation(owner, 'http://api.test')
    try {
      expect(fetch).not.toHaveBeenCalled()
      await policy.loadCatalog()
      expect(policy.catalog !== null).toBe(status === 200)
    } finally {
      owner.clear()
    }
  }
)
it('fences pending catalog responses on session destruction', async () => {
  let deliver!: (response: Response) => void
  global.fetch = jest.fn(
    () =>
      new Promise<Response>((done) => {
        deliver = done
      })
  )
  const owner = scope(),
    policy = new PersonalRepresentation(owner, 'http://api.test')
  const pending = policy.loadCatalog()
  owner.clear()
  deliver(new Response(JSON.stringify(examples.catalog)))
  await expect(pending).rejects.toThrow()
  expect(policy.catalog).toBeNull()
})
