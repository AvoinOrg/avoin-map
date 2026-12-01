import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { lstat, mkdir, open, unlink } from 'node:fs/promises'
import { constants, lstatSync } from 'node:fs'
import { get } from 'node:http'
import { join } from 'node:path'
import { Readable } from 'node:stream'
import { isDeepStrictEqual } from 'node:util'

const version = '?personal_schema_version=5'
const methods = new Set(['GET', 'HEAD', 'OPTIONS'])
const aliases = new Set([
  'http://localhost:6903',
  'http://127.0.0.1:6903',
  'http://172.17.0.1:6903',
])
const primaryReservation =
  '/workspace/project/.tmp/energy-owner-fixture-reservations'
const hostReservation =
  '/host/home/xbexbex/git/avoin-map/.tmp/energy-owner-fixture-reservations'

export const bindReservationDirectory = (primary, host, stat = lstatSync) => {
  const inspect = (path) => {
    const info = stat(path)
    assert(
      info.isDirectory() &&
        (info.mode & 0o7777) === 0o700 &&
        info.uid === process.getuid(),
      'Fixture reservation directory is not owner-only'
    )
    return [info.dev, info.ino]
  }
  const identity = inspect(primary)
  const verify = () => {
    assert.deepEqual(
      inspect(primary),
      identity,
      'Primary fixture reservation moved'
    )
    assert.deepEqual(
      inspect(host),
      identity,
      'Fixture reservation mount differs'
    )
    return primary
  }
  verify()
  return verify
}

export const normalAcceptanceWrites = (
  options,
  reservation = bindReservationDirectory(primaryReservation, hostReservation)
) =>
  new AcceptanceWrites({
    ...options,
    reservation,
  })
const noStore = (headers) =>
  headers
    .get('cache-control')
    ?.split(',')
    .some((directive) => directive.trim().toLowerCase() === 'no-store') === true
const copy = (value) => structuredClone(value)
const storedValues = (row) => ({
  display_name: row?.display_name ?? null,
  overrides: row?.overrides ?? {},
  scenario_inputs: row?.scenario_inputs ?? {},
})
const personal = (row) => ({
  ...storedValues(row),
  saved_id: row.saved_id,
  created_at: row.created_at,
  share_enabled: row.share_enabled,
})
const expectSaved = (row, method, body) => {
  const next = copy(storedValues(method === 'PUT' ? null : row))
  if (Object.hasOwn(body, 'display_name')) next.display_name = body.display_name
  const fields = method === 'PUT' ? body : (body.set ?? {})
  for (const name of ['overrides', 'scenario_inputs'])
    Object.assign(next[name], fields[name])
  for (const path of body.unset ?? []) {
    const [group, leaf] = path.split('.')
    assert(['overrides', 'scenario_inputs'].includes(group) && leaf)
    delete next[group][leaf]
  }
  return next
}
const privatePath = (path) =>
  /^\/(?:api\/energy\/saved-building|energy-data\/(?:user\/buildings|shared-buildings))(?:\/|$)/.test(
    path
  )
const interpreted = (value) => {
  try {
    return JSON.parse(value)
  } catch {
    return null
  }
}
const reply = async (response) => ({
  status: response.status,
  tag: response.headers.get('etag'),
  noStore: noStore(response.headers),
  document: response.status === 204 ? null : await response.json(),
})
const absent = (result) =>
  result.status === 404 &&
  result.noStore &&
  result.document?.detail?.code === 'saved_building_not_found'

// Node fetch replaces an explicit Host header with the transport endpoint.
// This one-hop HTTP GET preserves the app origin and never follows a redirect.
const coreGet = (endpoint, { headers, signal }) =>
  new Promise((done, fail) => {
    get(endpoint, { headers, signal }, (response) => {
      const body = [204, 205, 304].includes(response.statusCode)
        ? null
        : Readable.toWeb(response)
      done(
        new Response(body, { status: response.statusCode, headers: response.headers })
      )
    }).on('error', fail)
  })

export const singleHopContextGet = async ({
  context,
  app,
  url,
  appUpstream = 'http://172.17.0.1:6900',
  fetcher = coreGet,
}) => {
  assert(
    appUpstream === 'http://172.17.0.1:6900' ||
      /^http:\/\/127\.0\.0\.1:\d+$/.test(appUpstream),
    'Unqualified core probe upstream'
  )
  const target = new URL(url)
  assert.equal(target.origin, app, 'Unexpected credentialled probe origin')
  assert.equal(app, 'http://localhost:6900', 'Unqualified core probe target')
  const cookies = await context.cookies(target.href)
  const endpoint = appUpstream + target.pathname + target.search
  const response = await fetcher(endpoint, {
    headers: {
      Host: target.host,
      Cookie: cookies.map(({ name, value }) => name + '=' + value).join('; '),
    },
    redirect: 'error',
    credentials: 'omit',
    cache: 'no-store',
    signal: AbortSignal.timeout(15_000),
  })
  if (response.status >= 300 && response.status < 400) {
    await response.body?.cancel()
    throw new Error('Credentialled probe redirected')
  }
  return response
}

export class AcceptanceWrites {
  #owners = new WeakMap()
  #tokens = new Map()
  #operations = new Set()
  #permit
  #claim
  #claimIdentity
  #pending = false
  #heldResponse
  #sequence = 0
  #finalizing = false
  latest = null
  created = null
  violations = 0
  get pending() {
    return this.#pending
  }
  get responseHeld() {
    return !!this.#heldResponse
  }
  constructor({
    app,
    browserApi,
    api,
    issuer,
    subject,
    key,
    claimDir,
    reservation,
    onError,
    fetcher = fetch,
    openFile = open,
  }) {
    assert(
      key !== '.' && key !== '..',
      'Guarded fixture requires an ordinary exact key'
    )
    assert(
      aliases.has(browserApi) && aliases.has(api),
      'Unqualified database aliases'
    )
    const authority = new URL(issuer)
    assert(
      authority.protocol === 'https:' && authority.origin === issuer,
      'Unqualified sandbox issuer'
    )
    Object.assign(this, {
      app,
      browserApi,
      api,
      issuer,
      subject,
      key,
      claimDir: reservation ? reservation() : claimDir,
      reservation,
      onError,
      fetcher,
      openFile,
    })
    this.path =
      '/energy-data/user/buildings/' + encodeURIComponent(key) + version
  }
  setOwner = (context, subject) => this.#owners.set(context, subject)
  #fetch = (url, init = {}) =>
    this.fetcher(url, {
      ...init,
      redirect: 'error',
      cache: 'no-store',
      credentials: 'omit',
      signal: AbortSignal.timeout(15_000),
    })
  verify = async (token, subject, { fresh = false } = {}) => {
    assert(
      typeof token === 'string' &&
        /^[A-Za-z0-9._~+/-]+=*$/.test(token) &&
        subject,
      'Unverified bearer'
    )
    if (!fresh && this.#tokens.get(token) === subject) return
    const response = await this.#fetch(this.issuer + '/oidc/v1/userinfo', {
      headers: { Authorization: 'Bearer ' + token, Accept: 'application/json' },
    })
    assert.equal(response.status, 200, 'Sandbox bearer rejected')
    assert.equal(
      (await response.json()).sub,
      subject,
      'Unexpected sandbox owner'
    )
    this.#tokens.set(token, subject)
  }
  #syncDir = async () => {
    const directory = await this.openFile(this.claimDir, 'r')
    try {
      await directory.sync()
    } finally {
      await directory.close()
    }
  }
  #record = async (event) => {
    assert(this.#claim, 'Missing exclusive fixture reservation')
    this.reservation?.()
    const file = await this.openFile(
      this.#claim,
      constants.O_APPEND | constants.O_WRONLY | constants.O_NOFOLLOW
    )
    try {
      const info = await file.stat()
      assert.deepEqual(
        [info.dev, info.ino],
        this.#claimIdentity,
        'Reservation changed'
      )
      await file.writeFile(JSON.stringify(event) + '\n')
      await file.sync()
    } finally {
      await file.close()
    }
  }
  claim = (token) => this.#track(this.#reserve(token))
  #reserve = async (token) => {
    await this.verify(token, this.subject, { fresh: true })
    assert(!this.#finalizing && !this.#claim)
    if (!this.reservation)
      await mkdir(this.claimDir, { recursive: true, mode: 0o700 })
    else this.reservation()
    const details = await lstat(this.claimDir)
    assert(
      details.isDirectory() &&
        (details.mode & 0o077) === 0 &&
        details.uid === process.getuid()
    )
    const name = createHash('sha256')
      .update(
        JSON.stringify([
          'http://localhost:6903',
          this.issuer,
          this.subject,
          this.key,
        ])
      )
      .digest('hex')
    const path = join(this.claimDir, name)
    assert(!this.#finalizing)
    const file = await this.openFile(path, 'wx', 0o600)
    this.#claim = path
    this.token = token
    try {
      const info = await file.stat()
      this.#claimIdentity = [info.dev, info.ino]
      await file.writeFile('{"event":"claimed"}\n')
      await file.sync()
    } finally {
      await file.close()
    }
    await this.#syncDir()
    assert(!this.#finalizing)
    const result = await this.read({ token })
    assert(absent(result), 'Occupied or unqualified fixture row')
    this.initialAbsent = true
  }
  read = async ({
    token = this.token,
    subject = this.subject,
    path = this.path,
  } = {}) => {
    await this.verify(token, subject)
    assert(
      path === this.path || path.startsWith('/energy-data/user/buildings?'),
      'Unqualified direct private read'
    )
    return reply(
      await this.#fetch(this.api + path, {
        headers: { Authorization: 'Bearer ' + token },
      })
    )
  }
  arm = ({ context, method, body, mode, cleanup = false }) => {
    this.reservation?.()
    assert(
      cleanup ? this.#finalizing : !this.#finalizing,
      'Fixture is finalizing'
    )
    assert(
      !this.#permit && !this.#pending && this.#claim && this.initialAbsent,
      'Fixture cannot grant permission'
    )
    assert(['PUT', 'PATCH', 'DELETE'].includes(method))
    assert(
      method === 'DELETE'
        ? cleanup && body === undefined
        : body?.schema_version === 5
    )
    assert(
      method === 'PUT' ? this.latest === null : this.latest,
      'Precondition unavailable'
    )
    this.#permit = {
      context,
      method,
      body: copy(body),
      mode,
      cleanup,
      tag: this.latest?.tag,
    }
  }
  stop = () => {
    this.#finalizing = true
    this.#permit = undefined
    this.releaseResponse()
  }
  releaseResponse = () => {
    this.#heldResponse?.resolve()
    this.#heldResponse = undefined
  }
  #deny = () => {
    this.violations++
    this.onError('Unexpected private or external mutation denied')
    return 'block'
  }
  #track = (operation) => {
    this.#operations.add(operation)
    void operation
      .finally(() => this.#operations.delete(operation))
      .catch(() => {})
    return operation
  }
  drain = async () => {
    while (this.#operations.size)
      await Promise.allSettled([...this.#operations])
  }
  browser = async (context, request) => {
    const url = new URL(request.url)
    const headers = new Headers(request.headers)
    if (!methods.has(request.method)) {
      if (url.href === this.browserApi + this.path) {
        const token = headers.get('authorization')?.match(/^Bearer (.+)$/)?.[1]
        try {
          return await this.#track(
            this.#dispatch({
              context,
              method: request.method,
              token,
              headers,
              raw: request.postData,
            })
          )
        } catch {
          return this.#deny()
        }
      }
      if (
        aliases.has(url.origin) ||
        privatePath(decodeURIComponent(url.pathname))
      )
        return this.#deny()
      if (
        url.origin === this.issuer ||
        (url.origin === this.app && url.pathname.startsWith('/api/auth/'))
      )
        return
      return this.#deny()
    }
    if (
      url.origin === this.app &&
      privatePath(url.pathname) &&
      url.pathname.startsWith('/api/')
    )
      return 'block'
    if (aliases.has(url.origin)) {
      if (url.origin !== this.browserApi) return 'block'
      for (const name of [...headers.keys()]) {
        if (
          ![
            'accept',
            'authorization',
            'origin',
            'access-control-request-method',
            'access-control-request-headers',
            'content-type',
            'x-energy-building-key',
          ].includes(name)
        )
          headers.delete(name)
      }
      if (
        request.method === 'GET' &&
        privatePath(url.pathname) &&
        headers.has('authorization')
      ) {
        const token = headers.get('authorization').match(/^Bearer (.+)$/)?.[1]
        await this.verify(token, this.#owners.get(context))
      }
      const upstream = this.#browserResponse(
        await this.#fetch(this.api + url.pathname + url.search, {
          method: request.method,
          headers,
        })
      )
      const observe = this.observeRead
      return observe && request.method === 'GET'
        ? observe({ context, url, upstream })
        : upstream
    }
  }
  #browserResponse = (upstream) => {
    const headers = new Headers(upstream.headers)
    for (const name of [
      'set-cookie',
      'content-length',
      'content-encoding',
      'transfer-encoding',
    ])
      headers.delete(name)
    return new Response(upstream.body, { status: upstream.status, headers })
  }
  #dispatch = async ({ context, method, token, headers, raw }) => {
    const permit = this.#permit
    const subject = context ? this.#owners.get(context) : this.subject
    const current = () =>
      this.#permit === permit &&
      !this.#pending &&
      (permit.cleanup ? this.#finalizing : !this.#finalizing)
    assert(
      permit &&
        current() &&
        permit.context === context &&
        permit.method === method &&
        subject === this.subject &&
        isDeepStrictEqual(
          raw === undefined ? undefined : interpreted(raw),
          permit.body
        ),
      'No exact fixture write permit'
    )
    assert.equal(headers.get('if-match'), permit.tag ?? null)
    assert.equal(headers.get('if-none-match'), method === 'PUT' ? '*' : null)
    await this.verify(token, subject)
    assert(current(), 'Fixture permit expired before dispatch')
    this.#pending = true
    const sequence = ++this.#sequence
    try {
      await this.#record({ event: 'pending', sequence, method })
      if (this.#permit !== permit || (this.#finalizing && !permit.cleanup)) {
        await this.#record({ event: 'not-forwarded', sequence })
        this.#pending = false
        throw new Error('Fixture finalized before dispatch')
      }
      this.#permit = undefined
      if (permit.mode === 'validation' || permit.mode === 'unavailable') {
        await this.#record({ event: 'not-forwarded', sequence })
        this.#pending = false
        const status = permit.mode === 'validation' ? 422 : 503
        const detail =
          status === 422
            ? [
                {
                  loc: [
                    'body',
                    'set',
                    'scenario_inputs',
                    'utilities',
                    'electricity',
                    'grid_import_kwh',
                  ],
                  type: 'value_error',
                  msg: 'Simulated pre-write validation',
                },
              ]
            : { code: 'personal_state_unavailable' }
        return Response.json(
          { detail },
          {
            status,
            headers: {
              'Cache-Control': 'no-store',
              'Access-Control-Allow-Origin': this.app,
            },
          }
        )
      }
      this.reservation?.()
      const upstream = await this.#fetch(this.api + this.path, {
        method,
        body: raw,
        headers: {
          Authorization: 'Bearer ' + token,
          Origin: this.app,
          Accept: 'application/json',
          ...(raw === undefined ? {} : { 'Content-Type': 'application/json' }),
          ...(permit.tag
            ? { 'If-Match': permit.tag }
            : { 'If-None-Match': '*' }),
        },
      })
      assert(
        upstream.status < 300 || upstream.status >= 400,
        'Private write redirected'
      )
      const receipt = await reply(upstream.clone())
      assert(receipt.noStore, 'Upstream no-store missing')
      if (method === 'DELETE') assert.equal(receipt.status, 204)
      else {
        assert.equal(receipt.status, method === 'PUT' ? 201 : 200)
        const row = receipt.document
        assert.equal(row.schema_version, 5)
        assert.equal(row.document_schema_version, 5)
        assert.equal(row.building_key, this.key)
        assert.match(row.saved_id, /^[0-9a-f-]{36}$/)
        assert(Number.isFinite(Date.parse(row.created_at)))
        assert.equal(row.revision, (this.latest?.document.revision ?? 0) + 1)
        assert.equal(receipt.tag, `"ub1:${row.saved_id}:${row.revision}"`)
        assert.deepEqual(
          storedValues(row),
          expectSaved(this.latest?.document, method, permit.body)
        )
        if (method === 'PATCH') {
          assert.equal(row.saved_id, this.created.saved_id)
          assert.equal(row.created_at, this.created.created_at)
          assert.equal(row.share_enabled, this.latest.document.share_enabled)
        }
      }
      await this.#record({ event: 'settled', sequence, status: receipt.status })
      if (method !== 'DELETE') {
        this.latest = receipt
        if (method === 'PUT') this.created = receipt.document
      }
      if (permit.mode === 'hold' && !this.#finalizing) {
        assert(!this.#heldResponse, 'Fixture response already held')
        const gate = Promise.withResolvers()
        this.#heldResponse = gate
        await gate.promise
        if (this.#heldResponse === gate) this.#heldResponse = undefined
      }
      this.#pending = false
      return permit.mode === 'withhold'
        ? 'block'
        : this.#browserResponse(upstream)
    } catch (error) {
      // Keep the durable pending operation whenever forwarding cannot be excluded.
      throw error
    }
  }
  direct = async ({ method, body, token = this.token, cleanup = false }) => {
    this.arm({ method, body, cleanup })
    return reply(
      await this.#track(
        this.#dispatch({
          method,
          token,
          raw: body === undefined ? undefined : JSON.stringify(body),
          headers: new Headers(
            this.latest
              ? { 'If-Match': this.latest.tag }
              : { 'If-None-Match': '*' }
          ),
        })
      )
    )
  }
  cleanup = async () => {
    assert(
      this.#finalizing && !this.#pending && !this.#operations.size,
      'Unsettled fixture effects'
    )
    if (!this.#claim) return
    await this.#record({ event: 'cleanup-check' })
    if (this.created) {
      await this.verify(this.token, this.subject, { fresh: true })
      const current = await this.read()
      assert(
        current.status === 200 && current.noStore,
        'Owned cleanup read did not qualify'
      )
      assert.deepEqual(
        personal(current.document),
        personal(this.latest.document)
      )
      assert.equal(current.tag, this.latest.tag)
      await this.direct({ method: 'DELETE', cleanup: true })
      assert(absent(await this.read()), 'Owned cleanup absence did not qualify')
    } else assert(this.initialAbsent, 'Unqualified fixture absence')
    await unlink(this.#claim)
    await this.#syncDir()
    this.#claim = undefined
  }
}
