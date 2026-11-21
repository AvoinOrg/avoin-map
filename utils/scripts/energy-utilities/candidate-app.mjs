import assert from 'node:assert/strict'
import { fork } from 'node:child_process'
import { once } from 'node:events'
import { mkdir, mkdtemp, realpath, rm } from 'node:fs/promises'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const entry = fileURLToPath(import.meta.url)

export const startCandidateApp = async ({
  cwd = process.cwd(),
  signal,
  startupTimeout = 45_000,
  shutdownTimeout = 10_000,
} = {}) => {
  signal?.throwIfAborted()
  const tmp = resolve(cwd, '.tmp')
  await mkdir(tmp, { recursive: true })
  const cache = await mkdtemp(resolve(tmp, 'acceptance-vite-'))
  let stop
  try {
    signal?.throwIfAborted()
    // Keep private SSR/auth diagnostics out of the acceptance output.
    const child = fork(entry, [cache], {
      cwd,
      execArgv: ['--env-file=.env'],
      // The detached acceptance app confirms buildings against the local v5 API.
      env: {
        ...process.env,
        PUBLIC_ENERGY_CANONICAL_API_ORIGIN: 'http://localhost:6903',
      },
      stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
    })
    const exited = new Promise((done) => {
      child.once('close', done)
      // A spawn or IPC error must not replace the wait for child closure.
      child.on('error', () => {})
    })
    stop = async () => {
      if (child.connected) child.send('close', () => {})
      const deadline = setTimeout(() => child.kill('SIGKILL'), shutdownTimeout)
      try {
        return await exited
      } finally {
        clearTimeout(deadline)
        await rm(cache, { recursive: true, force: true })
      }
    }
    const timeout = AbortSignal.timeout(startupTimeout)
    const [port] = await Promise.race([
      once(child, 'message', {
        signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
      }),
      exited.then(() => {
        throw new Error('Candidate Vite exited before listening')
      }),
    ])
    assert(Number.isInteger(port) && port > 0 && port <= 65535)
    let closing
    const close = async () => {
      closing ??= stop()
      assert.equal(await closing, 0, 'Candidate Vite did not close cleanly')
    }
    return { origin: 'http://127.0.0.1:' + port, close }
  } catch (error) {
    if (stop) await stop()
    else await rm(cache, { recursive: true, force: true })
    throw error
  }
}

if (process.argv[1] === entry && process.send) {
  const stop = Promise.race([once(process, 'message'), once(process, 'disconnect')])
  const cache = process.argv[2]
  let server
  try {
    const { createServer } = await import('vite')
    server = await createServer({
      configFile: resolve('vite.config.mts'),
      logLevel: 'silent',
      cacheDir: cache,
      server: {
        host: '127.0.0.1',
        hmr: false,
        watch: null,
        fs: { allow: [process.cwd(), await realpath('node_modules')] },
      },
    })
    // Vite 6 maps server.listen(0) to its default port. Its HTTP listener
    // initializes the same full dev server and accepts an OS-assigned port.
    const listening = once(server.httpServer, 'listening')
    server.httpServer.listen(0, '127.0.0.1')
    await listening
    if (process.connected) process.send(server.httpServer.address().port, () => {})
    await stop
  } finally {
    try {
      await server?.close()
    } finally {
      if (process.connected) process.disconnect()
      // If the runner disappears, the child still owns best-effort cleanup.
      else await rm(cache, { recursive: true, force: true })
    }
  }
}
