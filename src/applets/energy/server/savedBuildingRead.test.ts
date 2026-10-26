/** @jest-environment node */
import http from 'node:http'
import { handleDotKeySavedBuildingRead } from './savedBuildingRead'

it.each(['.', '..'])(
  'preserves the raw upstream %s key, quoted ETag, no-store and Bearer without cookies',
  async (key) => {
    let received = ''
    let cookie: string | undefined
    let authorization: string | undefined
    const server = http.createServer((req, res) => {
      received = req.url!
      cookie = req.headers.cookie
      authorization = req.headers.authorization
      res.writeHead(200, { ETag: '"quoted-tag"', 'Cache-Control': 'no-store' })
      res.end('{"ok":true}')
    })
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
    const address = server.address() as { port: number }
    const oldPublicOrigin = process.env.PUBLIC_ENERGY_BUILDING_API_ORIGIN
    if (key === '.')
      process.env.ENERGY_BUILDING_API_ORIGIN = `http://127.0.0.1:${address.port}`
    else {
      process.env.ENERGY_BUILDING_API_ORIGIN = ''
      process.env.PUBLIC_ENERGY_BUILDING_API_ORIGIN = `http://127.0.0.1:${address.port}`
    }
    try {
      const request = new Request(
        'http://app.test/api/energy/saved-building?' +
          new URLSearchParams({ building_key: key }),
        {
          headers: {
            Authorization: 'Bearer opaque-token',
            Cookie: 'core-cookie-secret',
          },
        }
      )
      const result = await handleDotKeySavedBuildingRead({ request })
      expect(result.status).toBe(200)
      expect(result.headers.get('ETag')).toBe('"quoted-tag"')
      expect(result.headers.get('Cache-Control')).toBe('no-store')
      expect(received).toBe(
        '/energy-data/user/buildings/' + encodeURIComponent(key)
      )
      expect(cookie).toBeUndefined()
      expect(authorization).toBe('Bearer opaque-token')
    } finally {
      delete process.env.ENERGY_BUILDING_API_ORIGIN
      if (oldPublicOrigin === undefined)
        delete process.env.PUBLIC_ENERGY_BUILDING_API_ORIGIN
      else process.env.PUBLIC_ENERGY_BUILDING_API_ORIGIN = oldPublicOrigin
      await new Promise<void>((resolve) => server.close(() => resolve()))
    }
  }
)
it('accepts no other keys, query options, mutations or cookie-only authorization', async () => {
  for (const [method, search, headers, status] of [
    ['GET', 'building_key=ordinary', {}, 422],
    ['GET', 'building_key=.&owner=A', {}, 422],
    ['GET', 'building_key=.', { Cookie: 'session=present' }, 401],
    ['POST', 'building_key=.', {}, 405],
  ] as const) {
    const result = await handleDotKeySavedBuildingRead({
      request: new Request(
        'http://app.test/api/energy/saved-building?' + search,
        { method, headers }
      ),
    })
    expect(result.status).toBe(status)
    expect(result.headers.get('Cache-Control')).toBe('no-store')
  }
})
