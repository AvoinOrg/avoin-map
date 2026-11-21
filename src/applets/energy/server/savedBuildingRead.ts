import http from 'node:http'
import https from 'node:https'
import {
  buildingApiRowSpace,
  resolveBuildingApiOrigin,
} from 'applets/energy/common/savedBuildings/config'
import { hasUpstreamNoStore } from 'applets/energy/common/savedBuildings/errors'

const joinChunks = (chunks: Uint8Array[], length: number) => {
  const bytes = new Uint8Array(length)
  let offset = 0
  for (const chunk of chunks) {
    bytes.set(chunk, offset)
    offset += chunk.byteLength
  }
  return bytes
}

// Fixed upstream origin + two opaque dot keys only. Never an arbitrary URL,
// collection, share, cookie-authenticated or method proxy.
export const handleDotKeySavedBuildingRead = async ({
  request,
}: {
  request: Request
}) => {
  const search = new URL(request.url).searchParams
  const canonical = search.get('kind') === 'canonical'
  const headers = new Headers({
    'Cache-Control': canonical ? 'no-cache' : 'no-store',
    'Content-Type': 'application/json',
  })
  const failure = (status: number, uncertain = false) => {
    if (uncertain && request.method !== 'GET')
      headers.set('X-Energy-Write-Outcome', 'unknown')
    return new Response('{}', { status, headers })
  }
  const key = search.get('building_key')
  const version = search.get('personal_schema_version')
  const expectedOrigin = search.get('expected_origin')
  if (
    !['GET', 'PUT', 'PATCH'].includes(request.method) ||
    (canonical && request.method !== 'GET')
  )
    return failure(405)
  if (
    (canonical
      ? version !== null || expectedOrigin !== null
      : !expectedOrigin) ||
    search.getAll('expected_origin').length > 1 ||
    search.getAll('personal_schema_version').length > 1 ||
    (version !== null && !['1', '2', '3', '5'].includes(version)) ||
    (key !== '.' && key !== '..') ||
    search.getAll('building_key').length !== 1 ||
    search.getAll('kind').length > 1 ||
    (search.has('kind') && !canonical) ||
    [...search.keys()].some(
      (name) =>
        ![
          'building_key',
          'kind',
          'personal_schema_version',
          'expected_origin',
        ].includes(name)
    )
  )
    return failure(422)
  const forwarded: Record<string, string> = { Accept: 'application/json' }
  if (!canonical) {
    const bearer = request.headers.get('Authorization')
    if (
      !bearer ||
      bearer.length > 16_384 ||
      !/^Bearer [A-Za-z0-9._~+/-]+=*$/i.test(bearer)
    ) {
      headers.set('WWW-Authenticate', 'Bearer')
      return failure(401)
    }
    forwarded.Authorization = bearer
  }
  let body: Uint8Array | undefined
  if (request.method !== 'GET') {
    if (
      request.headers
        .get('Content-Type')
        ?.split(';')[0]
        .trim()
        .toLowerCase() !== 'application/json'
    )
      return failure(400)
    const match = request.headers.get('If-Match')
    const none = request.headers.get('If-None-Match')
    if (!match && !none) return failure(428)
    if (
      (match && none) ||
      (none && (none !== '*' || request.method !== 'PUT')) ||
      (match && !/^"ub1:[0-9a-fA-F-]{36}:[1-9][0-9]*"$/.test(match))
    )
      return failure(400)
    if (match) forwarded['If-Match'] = match
    if (none) forwarded['If-None-Match'] = none
    forwarded['Content-Type'] = 'application/json'
    const reader = request.body?.getReader()
    const chunks: Uint8Array[] = []
    let length = 0
    try {
      if (reader)
        while (true) {
          const { done, value } = await reader.read()
          if (done) break
          length += value.byteLength
          if (length > 32 * 1024) {
            await reader.cancel()
            return failure(413)
          }
          chunks.push(value)
        }
      body = joinChunks(chunks, length)
      // Reject malformed UTF-8 before forwarding. Do not inspect or log personal JSON.
      new TextDecoder('utf-8', { fatal: true }).decode(body)
    } catch {
      return failure(400)
    } finally {
      reader?.releaseLock()
    }
    forwarded['Content-Length'] = String(length)
  }
  let origin: string
  try {
    origin = resolveBuildingApiOrigin(
      process.env.ENERGY_BUILDING_API_ORIGIN?.trim() ||
        process.env.PUBLIC_ENERGY_BUILDING_API_ORIGIN
    )
    if (
      !canonical &&
      buildingApiRowSpace(origin) !== buildingApiRowSpace(expectedOrigin!)
    )
      return failure(503)
  } catch {
    return failure(503)
  }
  try {
    return await new Promise<Response>((resolve, reject) => {
      const upstream = (origin.startsWith('https:') ? https : http).request(
        origin,
        {
          method: request.method,
          path:
            '/energy-data/' +
            (canonical ? 'buildings/' : 'user/buildings/') +
            encodeURIComponent(key) +
            (version ? '?personal_schema_version=' + version : ''),
          headers: forwarded,
          signal: request.signal,
        },
        (response) => {
          const chunks: Uint8Array[] = []
          let length = 0
          response.on('data', (chunk: Buffer) => {
            length += chunk.length
            if (length > 8 * 1024 * 1024) {
              upstream.destroy()
              reject(new Error('Response limit'))
              return
            }
            chunks.push(new Uint8Array(chunk))
          })
          response.on('error', reject)
          response.on('aborted', () => reject(new Error('Upstream aborted')))
          response.on('end', () => {
            const status = response.statusCode ?? 503
            const upstreamHeaders = new Headers()
            const cache = response.headers['cache-control']
            if (cache) upstreamHeaders.set('Cache-Control', String(cache))
            if (
              (status >= 300 && status < 400) ||
              (!canonical && !hasUpstreamNoStore(upstreamHeaders))
            ) {
              resolve(failure(503, true))
              return
            }
            if (!canonical)
              headers.set(
                'Cache-Control',
                upstreamHeaders.get('Cache-Control')!
              )
            for (const name of ['etag', 'www-authenticate']) {
              const value = response.headers[name]
              if (typeof value === 'string') headers.set(name, value)
            }
            try {
              resolve(
                new Response(
                  [204, 205, 304].includes(status)
                    ? null
                    : new TextDecoder('utf-8', { fatal: true }).decode(
                        joinChunks(chunks, length)
                      ),
                  { status, headers }
                )
              )
            } catch {
              reject(new Error('Invalid upstream response'))
            }
          })
        }
      )
      upstream.setTimeout(15_000, () =>
        upstream.destroy(new Error('Upstream timeout'))
      )
      upstream.on('error', reject)
      upstream.end(body)
    })
  } catch {
    return failure(503, true)
  }
}
