import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import fs from 'node:fs/promises'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'
import bundle from 'playwright-core/lib/utilsBundle'
import { acquireAdmission } from './energy-renovation-admission.mjs'
import { chromeProjects, reconcileChrome } from './energy-renovation-chrome.mjs'

const { ws: WebSocket, wsServer: WebSocketServer } = bundle
const filename = fileURLToPath(import.meta.url)

const runFixture = async (mode) => {
  const stop = new AbortController()
  const onTerm = () => stop.abort(new Error('fixture SIGTERM'))
  process.on('SIGTERM', onTerm)
  const admission = acquireAdmission()
  try {
    if (mode === 'check') return
    const runProject = chromeProjects({
      admission,
      locale: 'en',
      trace: [],
      closeMs: 800,
    })
    const chromium = {
      async connectOverCDP(url) {
        const socket = new WebSocket(url)
        await once(socket, 'open')
        let id = 0
        const send = async (method, params) => {
          socket.send(JSON.stringify({ id: ++id, method, params }))
          const [reply] = await once(socket, 'message')
          const response = JSON.parse(reply)
          if (response.error) throw new Error(response.error.message)
          return response.result
        }
        return {
          async newContext() {
            const { browserContextId } = await send(
              'Target.createBrowserContext'
            )
            return {
              close: () =>
                send('Target.disposeBrowserContext', { browserContextId }),
            }
          },
          async close() {
            const closed = once(socket, 'close')
            socket.close(1000)
            await closed
          },
        }
      },
    }
    await runProject({
      chromium,
      signal: stop.signal,
      project: mode,
      viewport: { width: 100, height: 100 },
      use() {},
    })
  } finally {
    admission.close()
    process.removeListener('SIGTERM', onTerm)
    await fs.writeFile('english-finalized', '')
  }
}

const fakeChrome = async (t, mode) => {
  const generation = '/devtools/browser/11111111-1111-4111-8111-111111111111'
  const requests = []
  const contexts = new Set()
  const server = http.createServer((request, response) => {
    response.setHeader('content-type', 'application/json')
    if (request.url === '/.well-known/codex-orch-dev-browser') {
      response.end(
        JSON.stringify({
          purpose: 'codex-orch-development-only',
          browser: 'Google Chrome fixture',
          freshContextsRequired: true,
        })
      )
    } else if (request.url === '/json/version') {
      response.end(
        JSON.stringify({
          Browser: 'Chrome/fixture',
          webSocketDebuggerUrl: `ws://127.0.0.1:${server.address().port}${generation}`,
        })
      )
    } else {
      response.writeHead(404).end()
    }
  })
  const sockets = new WebSocketServer({ server, path: generation })
  const timers = new Set()
  t.after(async () => {
    for (const timer of timers) clearTimeout(timer)
    for (const socket of sockets.clients) socket.terminate()
    await Promise.all([
      new Promise((resolve) => sockets.close(resolve)),
      new Promise((resolve) => server.close(resolve)),
    ])
  })
  sockets.on('connection', (socket) => {
    let created
    let disposals = 0
    socket.on('close', () => {
      // The fixture models Chrome disposeOnDetach for this connection only.
      if (created) contexts.delete(created)
    })
    socket.on('message', (body) => {
      const { id, method, params } = JSON.parse(body)
      requests.push(method)
      const reply = (result = {}) => {
        if (socket.readyState === WebSocket.OPEN)
          socket.send(JSON.stringify({ id, result }))
      }
      switch (method) {
        case 'Target.createBrowserContext':
          assert.equal(params.disposeOnDetach, true)
          created = 'owned-' + mode
          contexts.add(created)
          if (mode === 'lost') return
          if (mode === 'late') {
            const timer = setTimeout(() => {
              timers.delete(timer)
              reply({ browserContextId: created })
            }, 1250)
            timers.add(timer)
          } else reply({ browserContextId: created })
          break
        case 'Target.disposeBrowserContext':
          assert.equal(params.browserContextId, created)
          if (mode === 'uncertain' || (mode === 'stalled' && ++disposals === 1))
            return
          contexts.delete(created)
          reply()
          break
        case 'Target.getBrowserContexts':
          reply({ browserContextIds: [...contexts] })
          break
        default:
          assert.equal(method, 'Target.setDiscoverTargets')
          reply()
      }
    })
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const endpoint = `http://127.0.0.1:${server.address().port}`
  return { requests, endpoint, contexts }
}

const command = async (args, cwd, endpoint) => {
  const child = spawn(args[0], args.slice(1), {
    cwd,
    env: { ...process.env, CODEX_ORCH_DEV_CHROME_CDP: endpoint },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  let logs = ''
  child.stdout.on('data', (data) => {
    logs += data
  })
  child.stderr.on('data', (data) => {
    logs += data
  })
  const [code] = await once(child, 'close')
  return { code, logs }
}

const disposableRoot = async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'renovation-chrome-'))
  t.after(() => fs.rm(root, { recursive: true, force: true }))
  await fs.mkdir(path.join(root, '.dev'), { mode: 0o700 })
  return root
}

if (process.argv[2] === 'fixture') {
  await runFixture(process.argv[3])
} else {
  test('admission provisions one stable inode and rejects contention', async (t) => {
    const root = await disposableRoot(t)
    const lockRoot = path.join(root, '.dev')
    const admission = acquireAdmission({ root: lockRoot })
    const { identity } = admission
    try {
      assert.equal(
        (await fs.stat(path.dirname(identity.path))).mode & 0o777,
        0o700
      )
      assert.equal((await fs.stat(identity.path)).mode & 0o777, 0o600)
      const result = await command(
        [process.execPath, filename, 'fixture', 'check'],
        root,
        ''
      )
      assert.equal(result.code, 1)
      assert.match(result.logs, /admission is held/)
    } finally {
      admission.close()
    }
    const next = acquireAdmission({ root: lockRoot })
    try {
      assert.deepEqual(next.identity, identity)
    } finally {
      next.close()
    }
  })

  for (const mode of ['late', 'lost', 'stalled', 'uncertain']) {
    test(`English ${mode} teardown fences the bounded locale sequence`, async (t) => {
      const root = await disposableRoot(t)
      const chrome = await fakeChrome(t, mode)
      // Same bounded English && Finnish contract as the acceptance README.
      const deadline = mode === 'late' || mode === 'lost' ? '1s' : '5s'
      const result = await command(
        [
          'bash',
          '-c',
          'timeout --signal=TERM --kill-after=3s "$1" "$2" "$3" fixture "$4" && ' +
            'timeout --signal=TERM --kill-after=3s 1s touch finnish-started',
          '_',
          deadline,
          process.execPath,
          filename,
          mode,
        ],
        root,
        chrome.endpoint
      )
      assert.equal(result.code, deadline === '1s' ? 124 : 1, result.logs)
      if (deadline === '1s') assert.match(result.logs, /fixture SIGTERM/)
      else assert.match(result.logs, /Playwright context closure timed out/)
      assert.ok(chrome.requests.includes('Target.createBrowserContext'))
      await fs.access(path.join(root, 'english-finalized'))
      await assert.rejects(fs.access(path.join(root, 'finnish-started')), {
        code: 'ENOENT',
      })
      assert.equal(chrome.contexts.size, 0)
      assert.equal(
        chrome.requests.includes('Target.disposeBrowserContext'),
        mode !== 'lost'
      )
      const next = await command(
        [process.execPath, filename, 'fixture', 'check'],
        root,
        chrome.endpoint
      )
      const unresolved = mode === 'lost' || mode === 'uncertain'
      assert.equal(next.code, unresolved ? 1 : 0, next.logs)
      if (!unresolved) return
      assert.match(next.logs, /Unresolved development Chrome cleanup/)

      const claim = acquireAdmission({
        root: path.join(root, '.dev'),
        reconcile: true,
      })
      const previous = process.env.CODEX_ORCH_DEV_CHROME_CDP
      process.env.CODEX_ORCH_DEV_CHROME_CDP = chrome.endpoint
      try {
        if (mode === 'lost') {
          assert.equal(claim.unresolved.sessions[0].pending, 1)
          const before = chrome.requests.length
          await assert.rejects(
            reconcileChrome(claim),
            /authoritative retirement evidence/
          )
          assert.equal(chrome.requests.length, before)
        } else {
          assert.deepEqual(claim.unresolved.sessions[0].contexts, [
            'owned-uncertain',
          ])
          const before = chrome.requests.length
          await reconcileChrome(claim)
          assert.deepEqual(chrome.requests.slice(before), [
            'Target.getBrowserContexts',
          ])
        }
      } finally {
        if (previous === undefined) delete process.env.CODEX_ORCH_DEV_CHROME_CDP
        else process.env.CODEX_ORCH_DEV_CHROME_CDP = previous
        claim.close()
      }
    })
  }
}
