import assert from 'node:assert/strict'
import { fork } from 'node:child_process'
import { once } from 'node:events'
import {
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  realpath,
  rm,
  symlink,
  writeFile,
} from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { singleHopContextGet } from './admission.mjs'
import { startCandidateApp } from './candidate-app.mjs'

const app = 'http://localhost:6900'
const makeCheckout = async (t) => {
  const cwd = await mkdtemp(join(tmpdir(), 'energy-acceptance-vite-'))
  t.after(() => rm(cwd, { recursive: true, force: true }))
  await symlink(
    await realpath(
      fileURLToPath(new URL('../../../node_modules', import.meta.url))
    ),
    join(cwd, 'node_modules')
  )
  await writeFile(join(cwd, '.env'), 'PUBLIC_ENERGY_CANONICAL_API_ORIGIN=\n')
  return cwd
}

test('detached app serves the checkout on loopback and preserves the browser origin through session probes', async (t) => {
  const cwd = await makeCheckout(t)
  await writeFile(
    join(cwd, 'vite.config.mts'),
    `
    export default { plugins: [{ name: 'observe-origin', configureServer(server) {
      server.middlewares.use('/api/origin', (req, res) => res.end(req.headers.host))
      server.middlewares.use('/api/canonical', (req, res) => res.end(process.env.PUBLIC_ENERGY_CANONICAL_API_ORIGIN))
    } }] }
  `
  )
  await mkdir(join(cwd, 'public'))
  await writeFile(join(cwd, 'public', 'candidate.txt'), 'candidate checkout')
  const fixture = await startCandidateApp({ cwd })
  t.after(() => fixture.close())
  assert.match(fixture.origin, /^http:\/\/127\.0\.0\.1:\d+$/)
  const probe = (path) =>
    singleHopContextGet({
      context: { cookies: async () => [] },
      app,
      url: app + path,
      appUpstream: fixture.origin,
    })
  assert.equal(await (await probe('/api/origin')).text(), 'localhost:6900')
  assert.equal(
    await (await probe('/api/canonical')).text(),
    'http://localhost:6903'
  )
  assert.equal(
    await readFile(join(cwd, '.env'), 'utf8'),
    'PUBLIC_ENERGY_CANONICAL_API_ORIGIN=\n'
  )
  assert.equal(
    await (await probe('/candidate.txt')).text(),
    'candidate checkout'
  )
  await fixture.close()
  await assert.rejects(fetch(fixture.origin))
  assert.deepEqual(await readdir(join(cwd, '.tmp')), [])
})

test('failed Vite setup releases its private cache and child', async (t) => {
  const cwd = await makeCheckout(t)
  await writeFile(
    join(cwd, 'vite.config.mts'),
    'throw new Error("Test startup failure")'
  )
  await assert.rejects(startCandidateApp({ cwd }), /exited before listening/)
  assert.deepEqual(await readdir(join(cwd, '.tmp')), [])
})

for (const interrupted of [true, false]) {
  test(`runner reaps a stalled candidate before exiting on ${interrupted ? 'SIGTERM' : 'startup timeout'}`, async (t) => {
    const cwd = await makeCheckout(t)
    await writeFile(
      join(cwd, 'vite.config.mts'),
      `
      import { once } from 'node:events'
      import { writeFileSync } from 'node:fs'
      export default { plugins: [{ name: 'stall-before-listening', async configureServer() {
        const keepAlive = setInterval(() => {}, 1000)
        writeFileSync('candidate.pid', String(process.pid))
        await once(process, 'disconnect')
        clearInterval(keepAlive)
      } }] }
    `
    )
    const runnerPath = join(cwd, 'runner.mjs')
    const module = (name) =>
      JSON.stringify(new URL(name, import.meta.url).href)
    await writeFile(
      runnerPath,
      `
      import { writeFile } from 'node:fs/promises'
      import { setTimeout } from 'node:timers/promises'
      import { acceptanceRun } from ${module('./run.mjs')}
      import { acquireUtilitiesResources } from ${module('./resources.mjs')}
      import { startCandidateApp } from ${module('./candidate-app.mjs')}
      let disconnected = false
      const run = acceptanceRun({
        prepare: (signal) => acquireUtilitiesResources({
          signal,
          detachedCandidate: true,
          connectDevChrome: async () => ({
            close: async () => {
              await setTimeout(25)
              disconnected = true
            },
          }),
          startApp: ({ signal }) => startCandidateApp({
            signal, startupTimeout: ${interrupted ? 45_000 : 4_000}, shutdownTimeout: 100,
          }),
        }),
        writeEvidence: async ({ failure }) => {
          await writeFile('result.json', JSON.stringify({ disconnected, failure }))
        },
      })
      try {
        await run.start()
      } catch (error) {
        run.fail(error.name)
      } finally {
        try {
          if ((await run.finish()).failure) process.exitCode = 1
        } finally {
          run.unregister()
        }
      }
    `
    )
    const runner = fork(runnerPath, {
      cwd,
      execArgv: [],
      stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
    })
    const exited = once(runner, 'exit')
    try {
      const pid = await t.waitFor(
        async () => {
          const pid = Number(await readFile(join(cwd, 'candidate.pid'), 'utf8'))
          assert(Number.isInteger(pid) && pid > 0)
          return pid
        },
        { timeout: 3000 }
      )
      assert.equal((await readdir(join(cwd, '.tmp'))).length, 1)
      if (interrupted) runner.kill('SIGTERM')
      await t.waitFor(
        () => {
          assert(runner.exitCode !== null || runner.signalCode !== null)
        },
        { timeout: 6500 }
      )
      assert.deepEqual(await exited, [interrupted ? 143 : 1, null])
      assert.throws(() => process.kill(pid, 0), { code: 'ESRCH' })
      assert.deepEqual(await readdir(join(cwd, '.tmp')), [])
      assert.deepEqual(
        JSON.parse(await readFile(join(cwd, 'result.json'), 'utf8')),
        { disconnected: true, failure: interrupted ? 'SIGTERM' : 'AbortError' }
      )
    } finally {
      const force = setTimeout(() => runner.kill('SIGKILL'), 2000)
      try {
        if (runner.exitCode === null && runner.signalCode === null)
          runner.kill('SIGTERM')
        await exited
      } finally {
        clearTimeout(force)
      }
    }
  })
}

test('candidate app exits and releases its cache when its runner disappears', async (t) => {
  const cwd = await makeCheckout(t)
  await writeFile(join(cwd, 'vite.config.mts'), 'export default {}')
  const module = new URL('./candidate-app.mjs', import.meta.url).href
  const runnerPath = join(cwd, 'runner.mjs')
  await writeFile(
    runnerPath,
    `
    import { startCandidateApp } from ${JSON.stringify(module)}
    const fixture = await startCandidateApp()
    process.send(fixture.origin)
    process.on('message', () => process.exit(0))
  `
  )
  const runner = fork(runnerPath, {
    cwd,
    execArgv: [],
    stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
  })
  const exited = once(runner, 'exit')
  t.after(async () => {
    if (runner.exitCode === null && runner.signalCode === null) runner.kill()
    await exited
  })
  const [origin] = await once(runner, 'message', {
    signal: AbortSignal.timeout(15_000),
  })
  runner.send('exit')
  await exited
  await t.waitFor(async () => (await readdir(join(cwd, '.tmp'))).length === 0, {
    timeout: 12_000,
  })
  await assert.rejects(fetch(origin))
})
