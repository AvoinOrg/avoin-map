import assert from 'node:assert/strict'
import {
  mkdir,
  writeFile,
  mkdtemp,
  open,
  readFile,
  readdir,
  rm,
  symlink,
} from 'node:fs/promises'
import { constants, lstatSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import {
  AcceptanceWrites,
  bindReservationDirectory,
  singleHopContextGet,
} from './admission.mjs'
import { servedModules } from './run.mjs'

const app = 'http://localhost:6900'
const browserApi = 'http://localhost:6903'
const api = 'http://172.17.0.1:6903'
const issuer = 'https://issuer.test'
const key = 'fixture/opaque'
const subject = 'designated'
const context = {}
const creation = {
  schema_version: 5,
  scenario_inputs: { utilities: { water: { supplied_volume_m3: 0 } } },
}
const saved = {
  ...creation,
  building_key: key,
  document_schema_version: 5,
  saved_id: '11111111-1111-4111-8111-111111111111',
  created_at: '2026-01-01T00:00:00Z',
  revision: 1,
  overrides: {},
  display_name: null,
  share_enabled: false,
}
const tag = (revision = 1) => `"ub1:${saved.saved_id}:${revision}"`
const absent = () =>
  Response.json(
    { detail: { code: 'saved_building_not_found' } },
    {
      status: 404,
      headers: { 'Cache-Control': 'no-store' },
    }
  )
const fixture = async (t, options = {}) => {
  const claimDir = await mkdtemp(join(tmpdir(), 'energy-guard-'))
  t.after(() => rm(claimDir, { recursive: true, force: true }))
  const calls = []
  let row = null
  let override
  const fetcher = async (url, request) => {
    assert.equal(request.redirect, 'error')
    assert.equal(request.credentials, 'omit')
    const headers = new Headers(request.headers)
    assert(!headers.has('cookie'))
    if (url === issuer + '/oidc/v1/userinfo')
      return Response.json({
        sub:
          headers.get('authorization') === 'Bearer primary'
            ? subject
            : 'secondary',
      })
    const method = request.method ?? 'GET'
    calls.push(method)
    const forced = override?.(method, url)
    if (forced) return forced
    if (method === 'DELETE') {
      assert.equal(headers.get('If-Match'), tag(row.revision))
      row = null
      return new Response(null, {
        status: 204,
        headers: { 'Cache-Control': 'no-store' },
      })
    }
    let status = 200
    if (method === 'PUT') {
      status = 201
      assert.equal(headers.get('if-none-match'), '*')
      row = saved
    }
    if (method === 'PATCH') {
      assert.equal(headers.get('if-match'), tag(row.revision))
      const patch = JSON.parse(request.body).set
      row = {
        ...row,
        revision: row.revision + 1,
        scenario_inputs: { ...row.scenario_inputs, ...patch.scenario_inputs },
      }
    }
    return row
      ? Response.json(row, {
          status,
          headers: { Etag: tag(row.revision), 'Cache-Control': 'no-store' },
        })
      : absent()
  }
  const setup = {
    claimDir,
    app,
    api,
    browserApi,
    issuer,
    subject,
    key,
    fetcher,
    onError: () => {},
    ...options,
  }
  const guard = new AcceptanceWrites(setup)
  guard.setOwner(context, subject)
  return {
    setup,
    guard,
    calls,
    force: (handler) => {
      override = handler
    },
  }
}
const request = (guard, changes = {}) => ({
  url: browserApi + guard.path,
  method: 'PUT',
  headers: {
    Authorization: 'Bearer primary',
    'If-None-Match': '*',
    Cookie: 'discarded',
  },
  postData: JSON.stringify(creation),
  ...changes,
})

test('rejects all mismatched and duplicate writes before reaching the API', async (t) => {
  const { guard, calls } = await fixture(t)
  await guard.claim('primary')
  guard.arm({ context, method: 'PUT', body: creation })
  for (const [target, changes] of [
    [context, { url: api + guard.path }],
    [context, { url: browserApi + guard.path.replace('opaque', 'other') }],
    [
      context,
      { url: browserApi + guard.path.replace('version=5', 'version=1') },
    ],
    [context, { url: app + '/api/energy/saved-building' }],
    [context, { url: browserApi + guard.path + '/share', method: 'POST' }],
    [{}, {}],
    [
      context,
      { headers: { Authorization: 'Bearer second', 'If-None-Match': '*' } },
    ],
    [
      context,
      {
        headers: { Authorization: 'Bearer primary', 'If-None-Match': 'other' },
      },
    ],
    [context, { postData: JSON.stringify({ schema_version: 5 }) }],
  ])
    assert.equal(await guard.browser(target, request(guard, changes)), 'block')
  assert.deepEqual(calls, ['GET'])
  assert.equal((await guard.browser(context, request(guard))).status, 201)
  assert.equal(await guard.browser(context, request(guard)), 'block')
  guard.stop()
  await guard.drain()
  await guard.cleanup()
  assert.deepEqual(calls, ['GET', 'PUT', 'GET', 'DELETE', 'GET'])
})

test('a durable uncertain POST-free create suppresses removal and blocks another writer', async (t) => {
  const { guard, setup, force, calls } = await fixture(t)
  await guard.claim('primary')
  force((method) =>
    method === 'PUT' ? Response.json({}, { status: 503 }) : null
  )
  await assert.rejects(guard.direct({ method: 'PUT', body: creation }))
  const readback = await guard.read()
  assert.equal(readback.status, 404)
  assert.equal(readback.noStore, true)
  assert.equal(readback.document.detail.code, 'saved_building_not_found')
  guard.stop()
  await guard.drain()
  await assert.rejects(guard.cleanup(), /Unsettled/)
  const [reservation] = await readdir(setup.claimDir)
  assert.match(
    await readFile(join(setup.claimDir, reservation), 'utf8'),
    /"event":"pending"/
  )
  const restarted = new AcceptanceWrites(setup)
  await assert.rejects(restarted.claim('primary'), { code: 'EEXIST' })
  assert.deepEqual(calls, ['GET', 'PUT', 'GET'])
})

test('both runner entries refuse a second checkout after an unresolved forwarded create', async (t) => {
  const directory = await mkdtemp(join(tmpdir(), 'energy-cross-checkout-'))
  t.after(() => rm(directory, { recursive: true, force: true }))
  const primary = join(directory, 'map-primary')
  const alternate = join(directory, 'map-review')
  const mount = join(directory, 'configured-host')
  const control = join(directory, 'control')
  const claimDir = join(primary, '.tmp', 'energy-owner-fixture-reservations')
  const runners = [
    [
      'prepareUtilitiesEntry',
      'F107.7-electricity-water-form',
      '434b6dbf37483f25898d923ad41ecc22ad7ed743',
    ],
    [
      'prepareSourceSessionEntry',
      'F107.3.2-live-auth-and-owner-collection-acceptance',
      '95e24d757fef470103b2037576641e79f294e497',
    ],
  ]
  for (const [, feature, base] of runners) {
    const folder = join(control, 'features', feature)
    await mkdir(folder, { recursive: true })
    await writeFile(
      join(folder, 'branch-selection.md'),
      '- Selected branch: `energiakartta`\n- Initial base commit: `' +
        base +
        '`\n'
    )
  }
  const entry = new URL('./run.mjs', import.meta.url)
  const server = join(directory, 'map-serving')
  const changedDependency = 'src/runtime/auth/providerBinding.ts'
  for (const checkout of [primary, alternate, server]) {
    await mkdir(checkout, { mode: 0o700 })
    const git = (...args) => execFileSync('git', args, { cwd: checkout })
    git('init', '-q', '-b', 'energiakartta')
    for (const path of [...servedModules, changedDependency]) {
      await mkdir(join(checkout, path, '..'), { recursive: true })
      await writeFile(join(checkout, path), 'export {}\n')
    }
    git('add', '.')
    git(
      '-c',
      'user.name=Fixture',
      '-c',
      'user.email=fixture@example.test',
      'commit',
      '-qm',
      'Fixture checkout'
    )
  }
  await mkdir(claimDir, { recursive: true, mode: 0o700 })
  await symlink(primary, mount, 'dir')
  const hostClaim = join(mount, '.tmp', 'energy-owner-fixture-reservations')
  const helper = new URL('./admission.mjs', import.meta.url).href
  const tree = new URL('../../config/startServingTree.mjs', import.meta.url)
  const run = (cwd, target, runner, output, serving = cwd) =>
    JSON.parse(
      execFileSync(
        process.execPath,
        [
          '--input-type=module',
          '-e',
          `
        import * as runners from ${JSON.stringify(entry.href)}
        import { bindReservationDirectory } from ${JSON.stringify(helper)}
        import { readServingTree } from ${JSON.stringify(tree.href)}
        import { createHash } from 'node:crypto'
        import { readFile } from 'node:fs/promises'
        import { join } from 'node:path'
        const [primary, host, api, runner, output, control, serving] = process.argv.slice(1)
        const { checkout, admit, createGuard } = await runners[runner]({
          values: { 'output-dir': output }, control,
        }, {
          readSources: async (_page, paths) => Object.fromEntries(await Promise.all(
            paths.map(async path => [path, createHash('sha256').update(await readFile(join(serving, path))).digest('hex')])
          )),
          readTree: () => readServingTree(serving),
          reservation: bindReservationDirectory(primary, host),
        })
        const calls = []
        const guard = createGuard({
          app: 'http://localhost:6900', api, browserApi: 'http://localhost:6903',
          issuer: 'https://issuer.test', subject: 'designated', key: 'fixture/opaque',
          onError: () => {},
          fetcher: async (url, init) => {
            if (url === 'https://issuer.test/oidc/v1/userinfo')
              return Response.json({ sub: 'designated' })
            if (new URL(url).origin !== api) throw Error('Wrong API alias')
            calls.push(init.method ?? 'GET')
            return init.method === 'PUT' ? Response.json({}, { status: 503 }) :
              Response.json({ detail: { code: 'saved_building_not_found' } },
                { status: 404, headers: { 'Cache-Control': 'no-store' } })
          },
        })
        const readback = await guard.read({ token: 'primary' })
        let refusal
        try {
          await admit({ guard, app: 'http://localhost:6900', token: 'primary',
            page: { url: () => 'http://localhost:6900/en/energy' } })
          await guard.direct({ method: 'PUT', body: { schema_version: 5 } })
        } catch (error) {
          refusal = error.code === 'EEXIST' ? error.code :
            error.message.startsWith('Serving checkout tree differs') ? 'served-mismatch' : 'uncertain'
        }
        guard.stop()
        await guard.drain()
        console.log(JSON.stringify({
          cwd: process.cwd(), base: checkout.recorded_base,
          readback: readback.document.detail.code, noStore: readback.noStore,
          refusal, calls,
        }))
      `,
          claimDir,
          hostClaim,
          target,
          runner,
          output,
          control,
          serving,
        ],
        { cwd, encoding: 'utf8', timeout: 5000 }
      )
    )
  const expectRun = (cwd, [, , base], refusal, calls) => ({
    cwd,
    base,
    refusal,
    calls,
    readback: 'saved_building_not_found',
    noStore: true,
  })
  // Verify a server-only dependency can differ while all Vite probes and
  // both Git pins still match.
  const git = (cwd, ...args) =>
    execFileSync('git', args, { cwd, encoding: 'utf8' }).trim()
  git(server, 'fetch', '-q', primary, 'HEAD')
  git(server, 'checkout', '-q', '--detach', 'FETCH_HEAD')
  assert.equal(git(server, 'rev-parse', 'HEAD'), git(primary, 'rev-parse', 'HEAD'))
  await writeFile(join(server, changedDependency), 'export const changed = true\n')
  for (const runner of runners)
    assert.deepEqual(
      run(primary, browserApi, runner[0], runner[0] + '-mismatch', server),
      expectRun(primary, runner, 'served-mismatch', ['GET'])
    )
  assert.deepEqual(await readdir(claimDir), [])
  assert.deepEqual(
    run(primary, browserApi, runners[0][0], 'utilities-output'),
    expectRun(primary, runners[0], 'uncertain', ['GET', 'GET', 'PUT'])
  )
  const [claim] = await readdir(claimDir)
  const original = await readFile(join(claimDir, claim), 'utf8')
  assert.match(original, /"event":"pending"/)
  assert.deepEqual(
    run(alternate, api, runners[1][0], 'source-output'),
    expectRun(alternate, runners[1], 'EEXIST', ['GET'])
  )
  assert.deepEqual(await readdir(claimDir), [claim])
  assert.equal(await readFile(join(claimDir, claim), 'utf8'), original)
})

test('reservation admission requires one unchanged owner-only directory', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'energy-binding-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const primary = join(root, 'primary')
  const host = join(root, 'different-directory')
  await mkdir(primary, { mode: 0o700 })
  await mkdir(host, { mode: 0o700 })
  assert.throws(() => bindReservationDirectory(primary, host), /mount differs/)
  const wrongOwner = (path) => {
    const info = lstatSync(path)
    info.uid += 1
    return info
  }
  assert.throws(
    () => bindReservationDirectory(primary, primary, wrongOwner),
    /owner-only/
  )
  const verify = bindReservationDirectory(primary, primary)
  await rm(primary, { recursive: true })
  await mkdir(primary, { mode: 0o755 })
  assert.throws(verify, /owner-only/)
})

for (const stage of ['bearer verification', 'durable admission']) {
  test(
    'finalization during ' +
      stage +
      ' prevents forwarding and releases pending admission',
    async (t) => {
      const { promise: reached, resolve: atBarrier } = Promise.withResolvers()
      const { promise: released, resolve: release } = Promise.withResolvers()
      t.after(release)
      let intercept = false
      const { guard, calls } = await fixture(t, {
        openFile: async (path, flags, mode) => {
          const file = await open(path, flags, mode)
          if (
            stage === 'durable admission' &&
            intercept &&
            flags & constants.O_APPEND
          ) {
            intercept = false
            const sync = file.sync.bind(file)
            file.sync = async () => {
              atBarrier()
              await released
              await sync()
            }
          }
          return file
        },
      })
      await guard.claim('primary')
      let headers
      if (stage === 'bearer verification') {
        const fetcher = guard.fetcher
        guard.fetcher = async (url, init) => {
          if (
            url === issuer + '/oidc/v1/userinfo' &&
            new Headers(init.headers).get('Authorization') ===
              'Bearer newly-verified'
          ) {
            atBarrier()
            await released
            return Response.json({ sub: subject })
          }
          return fetcher(url, init)
        }
        headers = {
          Authorization: 'Bearer newly-verified',
          'If-None-Match': '*',
        }
      }
      intercept = true
      guard.arm({ context, method: 'PUT', body: creation })
      const waiting = guard.browser(
        context,
        request(guard, headers ? { headers } : {})
      )
      await reached
      guard.stop()
      release()
      assert.equal(await waiting, 'block')
      await guard.drain()
      assert.equal(guard.pending, false)
      await guard.cleanup()
      assert.deepEqual(calls, ['GET'])
    }
  )
}

test('expired-session attempt has no permit, write or pending admission', async (t) => {
  const { guard, calls } = await fixture(t)
  await guard.claim('primary')
  assert.equal(await guard.browser(context, request(guard)), 'block')
  assert.equal(guard.pending, false)
  assert.deepEqual(calls, ['GET'])
  guard.stop()
  await guard.cleanup()
})
test('withheld PATCH is recorded as settled before returning the failure to the browser', async (t) => {
  const { guard, calls } = await fixture(t)
  await guard.claim('primary')
  await guard.direct({ method: 'PUT', body: creation })
  const body = { schema_version: 5, set: { scenario_inputs: {} }, unset: [] }
  guard.arm({ context, method: 'PATCH', body, mode: 'withhold' })
  assert.equal(
    await guard.browser(
      context,
      request(guard, {
        method: 'PATCH',
        headers: { Authorization: 'Bearer primary', 'If-Match': tag() },
        postData: JSON.stringify(body),
      })
    ),
    'block'
  )
  assert.equal(guard.latest.tag, tag(2))
  guard.arm({ context, method: 'PATCH', body })
  assert.equal(
    await guard.browser(
      context,
      request(guard, {
        method: 'PATCH',
        headers: { Authorization: 'Bearer primary', 'If-Match': tag() },
        postData: JSON.stringify(body),
      })
    ),
    'block'
  )
  assert.equal(guard.pending, false)
  guard.stop()
  await guard.drain()
  await guard.cleanup()
  assert.deepEqual(calls, ['GET', 'PUT', 'PATCH', 'GET', 'DELETE', 'GET'])
})

test('an admitted PATCH response can be held and explicitly released', async (t) => {
  const { guard, calls } = await fixture(t)
  await guard.claim('primary')
  await guard.direct({ method: 'PUT', body: creation })
  const body = { schema_version: 5, set: { scenario_inputs: {} }, unset: [] }
  guard.arm({ context, method: 'PATCH', body, mode: 'hold' })
  const waiting = guard.browser(
    context,
    request(guard, {
      method: 'PATCH',
      headers: { Authorization: 'Bearer primary', 'If-Match': tag() },
      postData: JSON.stringify(body),
    })
  )
  while (!guard.responseHeld)
    await new Promise((resolve) => setImmediate(resolve))
  assert.equal(guard.pending, true)
  assert.equal(guard.latest.tag, tag(2))
  guard.releaseResponse()
  assert.equal((await waiting).status, 200)
  assert.equal(guard.pending, false)
  guard.stop()
  await guard.drain()
  await guard.cleanup()
  assert.deepEqual(calls, ['GET', 'PUT', 'PATCH', 'GET', 'DELETE', 'GET'])
})

test('finalization while an admitted PATCH is upstream does not install a late response hold', async (t) => {
  const { promise: upstreamReached, resolve: reachUpstream } =
    Promise.withResolvers()
  const { promise: releaseUpstream, resolve: replyUpstream } =
    Promise.withResolvers()
  t.after(replyUpstream)
  const { guard, calls } = await fixture(t)
  await guard.claim('primary')
  await guard.direct({ method: 'PUT', body: creation })
  const body = { schema_version: 5, set: { scenario_inputs: {} }, unset: [] }
  const fetcher = guard.fetcher
  guard.fetcher = async (url, init) => {
    if (init.method === 'PATCH') {
      reachUpstream()
      await releaseUpstream
    }
    return fetcher(url, init)
  }
  guard.arm({ context, method: 'PATCH', body, mode: 'hold' })
  const waiting = guard.browser(
    context,
    request(guard, {
      method: 'PATCH',
      headers: { Authorization: 'Bearer primary', 'If-Match': tag() },
      postData: JSON.stringify(body),
    })
  )
  await upstreamReached

  guard.stop()
  replyUpstream()

  assert.equal((await waiting).status, 200)
  await guard.drain()
  assert.equal(guard.pending, false)
  assert.equal(guard.responseHeld, false)
  await guard.cleanup()
  assert.deepEqual(calls, ['GET', 'PUT', 'PATCH', 'GET', 'DELETE', 'GET'])
})

for (const status of [307, 308]) {
  test(
    'redirect from a withheld PATCH ' +
      status +
      ' remains pending and cannot authorize DELETE',
    async (t) => {
      const { guard, calls, force } = await fixture(t)
      await guard.claim('primary')
      await guard.direct({ method: 'PUT', body: creation })
      force((method, target) => {
        assert.equal(target, api + guard.path)
        if (method === 'PATCH')
          return new Response(null, {
            status,
            headers: { Location: api + '/unexpected' },
          })
      })
      const body = { schema_version: 5, set: { overrides: { floor_area: 13 } } }
      guard.arm({ context, method: 'PATCH', body, mode: 'withhold' })
      const attempt = (etag) =>
        guard.browser(
          context,
          request(guard, {
            method: 'PATCH',
            headers: { Authorization: 'Bearer primary', 'If-Match': etag },
            postData: JSON.stringify(body),
          })
        )
      assert.equal(
        await attempt(tag(2)),
        'block',
        'Unexpected precondition is denied'
      )
      assert.deepEqual(calls, ['GET', 'PUT'])
      assert.equal(await attempt(tag()), 'block')
      assert.equal(guard.pending, true)
      assert.equal(
        (await guard.read()).tag,
        tag(),
        'Readback still shows the old tag'
      )
      guard.stop()
      await guard.drain()
      await assert.rejects(guard.cleanup(), /Unsettled/)
      assert.deepEqual(calls, ['GET', 'PUT', 'PATCH', 'GET'])
    }
  )
}

test('credentials stay on the app origin, with redirect following disabled', async () => {
  const context = {
    cookies: async () => [{ name: 'test-session', value: 'cookie' }],
  }
  const fetcher = async (url, init) => {
    assert.equal(url, 'http://172.17.0.1:6900/api/auth/get-session')
    assert.equal(init.redirect, 'error')
    assert.equal(init.headers.Host, 'localhost:6900')
    assert.equal(init.headers.Cookie, 'test-session=cookie')
    return { status: 308 }
  }
  await assert.rejects(
    singleHopContextGet({ context, app, url: browserApi, fetcher }),
    /probe origin/
  )
  await assert.rejects(
    singleHopContextGet({
      context,
      app,
      url: app + '/api/auth/get-session',
      fetcher,
    }),
    /redirected/
  )
})
