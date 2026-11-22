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
          new URLSearchParams({
            building_key: key,
            expected_origin: `http://127.0.0.1:${address.port}`,
          }),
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
        '/energy-data/user/buildings/' +
          encodeURIComponent(key) +
          '?personal_schema_version=5'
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
    [
      'GET',
      'building_key=.&expected_origin=https%3A%2F%2Fapi.test',
      { Cookie: 'session=present' },
      401,
    ],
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
it.each(['PUT', 'PATCH'])(
  'forwards conditional %s, UTF-8 bodies and exact upstream status/ETag without cookies',
  async (method) => {
    const body = JSON.stringify({ schema_version: 5, display_name: 'åäö' })
    const tag = '"ub1:00000000-0000-0000-0000-000000000001:2"'
    let observed: {
      path?: string
      method?: string
      headers?: http.IncomingHttpHeaders
      body?: string
    } = {}
    const server = http.createServer((req, res) => {
      const chunks: Buffer[] = []
      req.on('data', (chunk) => chunks.push(chunk))
      req.on('end', () => {
        observed = {
          path: req.url,
          method: req.method,
          headers: req.headers,
          body: chunks.map((chunk) => chunk.toString()).join(''),
        }
        res.writeHead(method === 'PUT' ? 201 : 200, {
          ETag: tag,
          'Cache-Control': 'no-store',
        })
        res.end('{}')
      })
    })
    await new Promise<void>((done) => server.listen(0, '127.0.0.1', done))
    const previous = process.env.ENERGY_BUILDING_API_ORIGIN
    process.env.ENERGY_BUILDING_API_ORIGIN = `http://127.0.0.1:${(server.address() as { port: number }).port}`
    try {
      const conditional =
        method === 'PUT' ? { 'If-None-Match': '*' } : { 'If-Match': tag }
      const result = await handleDotKeySavedBuildingRead({
        request: new Request(
          'http://app/api/energy/saved-building?building_key=..&expected_origin=' +
            encodeURIComponent(process.env.ENERGY_BUILDING_API_ORIGIN!),
          {
            method,
            body,
            headers: {
              Authorization: 'Bearer synthetic-token',
              Cookie: 'secret',
              'Content-Type': 'application/json',
              ...conditional,
            },
          }
        ),
      })
      expect(result.status).toBe(method === 'PUT' ? 201 : 200)
      expect(result.headers.get('etag')).toBe(tag)
      expect(result.headers.get('cache-control')).toBe('no-store')
      expect(observed).toMatchObject({
        path: '/energy-data/user/buildings/..?personal_schema_version=5',
        method,
        body,
      })
      expect(observed.headers?.cookie).toBeUndefined()
      expect(
        observed.headers?.[method === 'PUT' ? 'if-none-match' : 'if-match']
      ).toBe(method === 'PUT' ? '*' : tag)
    } finally {
      if (previous === undefined) delete process.env.ENERGY_BUILDING_API_ORIGIN
      else process.env.ENERGY_BUILDING_API_ORIGIN = previous
      await new Promise<void>((done) => server.close(() => done()))
    }
  }
)
it('canonical dot GET is anonymous, no-cache, and uses only the allowlisted canonical path', async () => {
  let auth: string | undefined
  let path: string | undefined
  const server = http.createServer((req, res) => {
    auth = req.headers.authorization
    path = req.url
    res.writeHead(409)
    res.end('{}')
  })
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done))
  const previous = process.env.ENERGY_BUILDING_API_ORIGIN
  process.env.ENERGY_BUILDING_API_ORIGIN = `http://127.0.0.1:${(server.address() as { port: number }).port}`
  try {
    const result = await handleDotKeySavedBuildingRead({
      request: new Request(
        'http://app/api/energy/saved-building?building_key=.&kind=canonical',
        { headers: { Authorization: 'Bearer ignored', Cookie: 'secret' } }
      ),
    })
    expect(result.status).toBe(409)
    expect(result.headers.get('cache-control')).toBe('no-cache')
    expect(path).toBe('/energy-data/buildings/.')
    expect(auth).toBeUndefined()
  } finally {
    if (previous === undefined) delete process.env.ENERGY_BUILDING_API_ORIGIN
    else process.env.ENERGY_BUILDING_API_ORIGIN = previous
    await new Promise<void>((done) => server.close(() => done()))
  }
})
it('rejects missing/conflicting/weak preconditions, unsupported queries, oversized and malformed UTF-8 bodies before upstream', async () => {
  for (const [headers, body, status] of [
    [{}, '{}', 428],
    [{ 'If-Match': 'W/"weak"' }, '{}', 400],
    [{ 'If-Match': '"tag"', 'If-None-Match': '*' }, '{}', 400],
    [{ 'If-None-Match': '*' }, 'x'.repeat(32 * 1024 + 1), 413],
    [{ 'If-None-Match': '*' }, new Uint8Array([0xff]), 400],
  ] as const) {
    const result = await handleDotKeySavedBuildingRead({
      request: new Request(
        'http://app/api/energy/saved-building?building_key=.&expected_origin=' +
          encodeURIComponent(
            process.env.ENERGY_BUILDING_API_ORIGIN || 'http://api.test'
          ),
        {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            Authorization: 'Bearer synthetic',
            ...headers,
          },
          body,
        }
      ),
    })
    expect(result.status).toBe(status)
  }
})
it('marks bridge transport failure after write dispatch as uncertain rather than a rejected write', async () => {
  const server = http.createServer((req) => req.socket.destroy())
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done))
  const previous = process.env.ENERGY_BUILDING_API_ORIGIN
  process.env.ENERGY_BUILDING_API_ORIGIN = `http://127.0.0.1:${(server.address() as { port: number }).port}`
  try {
    const result = await handleDotKeySavedBuildingRead({
      request: new Request(
        'http://app/api/energy/saved-building?building_key=.&expected_origin=' +
          encodeURIComponent(
            process.env.ENERGY_BUILDING_API_ORIGIN || 'http://api.test'
          ),
        {
          method: 'PUT',
          body: '{}',
          headers: {
            Authorization: 'Bearer synthetic',
            'Content-Type': 'application/json',
            'If-None-Match': '*',
          },
        }
      ),
    })
    expect(result.status).toBe(503)
    expect(result.headers.get('X-Energy-Write-Outcome')).toBe('unknown')
  } finally {
    if (previous === undefined) delete process.env.ENERGY_BUILDING_API_ORIGIN
    else process.env.ENERGY_BUILDING_API_ORIGIN = previous
    await new Promise<void>((done) => server.close(() => done()))
  }
})
it.each([5])(
  'forwards selected personal v%s without widening canonical queries',
  async (version) => {
    let observed = ''
    const server = http.createServer((req, res) => {
      observed = req.url!
      res.writeHead(200, { 'Cache-Control': 'no-store' })
      res.end('{}')
    })
    await new Promise<void>((done) => server.listen(0, '127.0.0.1', done))
    const prior = process.env.ENERGY_BUILDING_API_ORIGIN
    process.env.ENERGY_BUILDING_API_ORIGIN = `http://127.0.0.1:${(server.address() as { port: number }).port}`
    try {
      const result = await handleDotKeySavedBuildingRead({
        request: new Request(
          'http://app/api/energy/saved-building?building_key=..&personal_schema_version=' +
            version +
            '&expected_origin=' +
            encodeURIComponent(process.env.ENERGY_BUILDING_API_ORIGIN!),
          { headers: { Authorization: 'Bearer opaque' } }
        ),
      })
      expect(result.status).toBe(200)
      expect(observed).toBe(
        '/energy-data/user/buildings/..?personal_schema_version=' + version
      )
      for (const query of [
        'building_key=.&personal_schema_version=2&personal_schema_version=2',
        'building_key=.&personal_schema_version=4',
        'building_key=.&personal_schema_version=02',
        'building_key=.&kind=canonical&personal_schema_version=2',
      ]) {
        const rejected = await handleDotKeySavedBuildingRead({
          request: new Request(
            'http://app/api/energy/saved-building?' + query,
            {
              headers: { Authorization: 'Bearer opaque' },
            }
          ),
        })
        expect(rejected.status).toBe(422)
      }
    } finally {
      if (prior === undefined) delete process.env.ENERGY_BUILDING_API_ORIGIN
      else process.env.ENERGY_BUILDING_API_ORIGIN = prior
      await new Promise<void>((done) => server.close(() => done()))
    }
  }
)

it.each([200, 307, 404])(
  'withholds nonqualifying upstream %s and sends no write to an unmatched origin',
  async (status) => {
    let dispatches = 0
    const server = http.createServer((_request, response) => {
      dispatches++
      response.writeHead(
        status,
        status === 307 ? { Location: '/unexpected' } : {}
      )
      response.end('{}')
    })
    await new Promise<void>((done) => server.listen(0, '127.0.0.1', done))
    const previous = process.env.ENERGY_BUILDING_API_ORIGIN
    const origin = `http://127.0.0.1:${(server.address() as { port: number }).port}`
    process.env.ENERGY_BUILDING_API_ORIGIN = origin
    const request = (expected: string) =>
      new Request(
        'http://app/api/energy/saved-building?' +
          new URLSearchParams({
            building_key: '..',
            personal_schema_version: '5',
            expected_origin: expected,
          }),
        {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Authorization: 'Bearer test',
            'If-Match': '"ub1:00000000-0000-0000-0000-000000000001:2"',
          },
          body: '{"schema_version":5}',
        }
      )
    try {
      expect(
        (
          await handleDotKeySavedBuildingRead({
            request: request('https://wrong.test'),
          })
        ).status
      ).toBe(503)
      expect(dispatches).toBe(0)
      const result = await handleDotKeySavedBuildingRead({
        request: request(origin),
      })
      expect(result.status).toBe(503)
      expect(result.headers.get('X-Energy-Write-Outcome')).toBe('unknown')
      expect(dispatches).toBe(1)
    } finally {
      if (previous === undefined) delete process.env.ENERGY_BUILDING_API_ORIGIN
      else process.env.ENERGY_BUILDING_API_ORIGIN = previous
      await new Promise<void>((done) => server.close(() => done()))
    }
  }
)
