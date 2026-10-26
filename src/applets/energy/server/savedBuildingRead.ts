import http from 'node:http'
import https from 'node:https'
import { resolveBuildingApiOrigin } from 'applets/energy/common/savedBuildings/config'

// Browser URL parsers normalize the valid opaque keys "." and "..", including
// percent-encoded spellings. Only those two keys need a raw-path GET bridge.
// The browser still acquires its Bearer token through core; this bridge neither
// authenticates with core cookies nor obtains a possibly different account token.
export const handleDotKeySavedBuildingRead = async ({
  request,
}: {
  request: Request
}) => {
  const headers = new Headers({
    'Cache-Control': 'no-store',
    'Content-Type': 'application/json',
  })
  const failure = (status: number) => new Response('{}', { status, headers })
  const search = new URL(request.url).searchParams
  const key = search.get('building_key')
  if (request.method !== 'GET') return failure(405)
  if (
    (key !== '.' && key !== '..') ||
    search.getAll('building_key').length !== 1 ||
    [...search.keys()].some((name) => name !== 'building_key')
  )
    return failure(422)
  const bearer = request.headers.get('Authorization')
  if (
    !bearer ||
    bearer.length > 16_384 ||
    !/^Bearer [A-Za-z0-9._~+/-]+=*$/i.test(bearer)
  ) {
    headers.set('WWW-Authenticate', 'Bearer')
    return failure(401)
  }
  let origin: string
  try {
    origin = resolveBuildingApiOrigin(
      process.env.ENERGY_BUILDING_API_ORIGIN?.trim() ||
        process.env.PUBLIC_ENERGY_BUILDING_API_ORIGIN
    )
  } catch {
    return failure(503)
  }
  try {
    return await new Promise<Response>((resolve, reject) => {
      const upstream = (origin.startsWith('https:') ? https : http).request(
        origin,
        {
          method: 'GET',
          path: '/energy-data/user/buildings/' + encodeURIComponent(key),
          headers: { Authorization: bearer, Accept: 'application/json' },
          signal: request.signal,
        },
        (response) => {
          response.setEncoding('utf8')
          const chunks: string[] = []
          let length = 0
          response.on('data', (chunk: string) => {
            length += Buffer.byteLength(chunk)
            if (length > 8 * 1024 * 1024) {
              upstream.destroy()
              reject(new Error('Response limit'))
              return
            }
            chunks.push(chunk)
          })
          response.on('error', reject)
          response.on('end', () => {
            const status = response.statusCode ?? 503
            if (status >= 300 && status < 400) {
              resolve(failure(503))
              return
            }
            for (const name of ['etag', 'www-authenticate']) {
              const value = response.headers[name]
              if (typeof value === 'string') headers.set(name, value)
            }
            resolve(new Response(chunks.join(''), { status, headers }))
          })
        }
      )
      upstream.setTimeout(15_000, () =>
        upstream.destroy(new Error('Read timeout'))
      )
      upstream.on('error', reject)
      upstream.end()
    })
  } catch {
    return failure(503)
  }
}
