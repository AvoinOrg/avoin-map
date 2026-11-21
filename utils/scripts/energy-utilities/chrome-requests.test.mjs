import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createServer, request } from 'node:http'
import { readFile } from 'node:fs/promises'
import { chromium } from '@playwright/test'
import { proxyAddress, startChromeRequestGate } from './chrome-requests.mjs'
import { UtilitiesResources } from './resources.mjs'

for (const detachedCandidate of [false, true]) {
  const mode = detachedCandidate ? 'detached' : 'shared-branch'
  test(`${mode} context keeps the request gate and uses its configured basemap`, async (t) => {
    const app = 'http://localhost:6900'
    const routes = []
    const guarded = []
    let proxy
    const statusThroughProxy = (path) =>
      new Promise((resolve, reject) => {
        const authorization = Buffer.from(
          proxy.username + ':' + proxy.password
        ).toString('base64')
        const pending = request(
          proxy.server,
          {
            path,
            headers: { 'Proxy-Authorization': 'Basic ' + authorization },
            signal: AbortSignal.timeout(4000),
          },
          (response) => {
            response.resume()
            resolve(response.statusCode)
          }
        )
        pending.on('error', reject)
        pending.end()
      })
    const context = {
      route: (...route) => routes.push(route),
      setDefaultTimeout() {},
      setDefaultNavigationTimeout() {},
      close: async () => {},
      newPage: async () => ({
        goto: async (url) => {
          const status = await statusThroughProxy(url)
          return { status: () => status }
        },
        close: async () => {},
      }),
    }
    const resources = new UtilitiesResources({
      browser: {
        newContext: async (options) => {
          assert.equal(options.serviceWorkers, 'block')
          proxy = options.proxy
          return context
        },
        close: async () => {},
      },
      app,
      api: 'http://localhost:6903',
      appUpstream: 'http://127.0.0.1:1',
      key: 'synthetic-key',
      users: {},
      detachedCandidate,
      guard: {
        issuer: 'https://issuer.test',
        browser: (ownedContext, { url }) => {
          assert.equal(ownedContext, context)
          guarded.push(url)
          return 'block'
        },
        stop() {},
        drain: async () => {},
        cleanup: async () => {},
        onError: (error) => assert.fail(error),
      },
    })
    t.after(async () => assert.deepEqual(await resources.cleanup(), []))
    // The probe and a blocked request traverse the same proxy in both modes.
    assert.equal(await resources.context({}), context)
    const blocked = app + '/guarded'
    assert.equal(await statusThroughProxy(blocked), 403)
    assert.deepEqual(guarded, [blocked])
    assert.equal(routes.length, detachedCandidate ? 1 : 0)
    if (!detachedCandidate) return
    const [[matcher, handler]] = routes
    assert(matcher.test('https://tile.openstreetmap.org/8/150/72.png'))
    for (const other of [
      'http://tile.openstreetmap.org/8/150/72.png',
      'https://a.tile.openstreetmap.org/8/150/72.png',
      'https://tile.openstreetmap.org/8/150/72.png?key=test',
      'https://tile.openstreetmap.org/users',
      'https://geosearch.avoin.org/8/150/72.png',
    ])
      assert(!matcher.test(other))
    let file
    const get = {
      request: () => ({ method: () => 'GET' }),
      fulfill: (reply) => {
        file = reply.path
        assert.equal(reply.contentType, 'image/png')
      },
    }
    await handler(get)
    const png = await readFile(file)
    assert.equal(png.subarray(0, 8).toString('hex'), '89504e470d0a1a0a')
    assert.equal(png.readUInt32BE(16), 256)
    assert.equal(png.readUInt32BE(20), 256)
    await handler({
      request: () => ({ method: () => 'POST' }),
      abort: (reason) => assert.equal(reason, 'blockedbyclient'),
    })
  })
}

const enabled = process.env.CODEX_ORCH_IN_CONTAINER === '1'
test(
  'development Chrome gates both redirect statuses, the initial popup, a worker and an OOPIF',
  {
    skip: !enabled,
    timeout: 30_000,
  },
  async (t) => {
    const { connectDevChrome } =
      await import('/workspace/codex-orch/browser/client.mjs')
    const blocked = new Map()
    const reached = []
    const errors = []
    const server = createServer((request, response) => {
      reached.push(request.url)
      if (request.url === '/redirect-307' || request.url === '/redirect-308') {
        const status = Number(request.url.slice(-3))
        response.writeHead(status, {
          Location: '/blocked-redirect-' + status,
        })
        return response.end()
      }
      if (request.url === '/worker') {
        response.writeHead(200, { 'Content-Type': 'text/javascript' })
        return response.end("fetch('/blocked-worker').catch(() => {})")
      }
      response.writeHead(200, { 'Content-Type': 'text/html' })
      response.end(
        '<button id="popup" onclick="window.open(\'/blocked-popup\')">Popup</button>'
      )
    })
    let browser, context, gate, acquired, cleanup
    let stopping = false
    const closeOwned = () => {
      stopping = true
      cleanup ??= (async () => {
        await acquired?.catch(() => {})
        try {
          await context?.close()
        } finally {
          try {
            try {
              await gate?.close()
            } finally {
              await browser?.close()
            }
          } finally {
            if (server.listening) {
              server.closeAllConnections()
              await new Promise((resolve) => server.close(resolve))
            }
          }
        }
      })()
      return cleanup
    }
    const signals = Object.entries({ SIGINT: 130, SIGTERM: 143 }).map(
      ([signal, code]) => {
        const stop = () => void closeOwned().finally(() => process.exit(code))
        process.once(signal, stop)
        return [signal, stop]
      }
    )
    const abort = () => void closeOwned().catch(() => {})
    t.signal.addEventListener('abort', abort, { once: true })
    try {
      acquired = new Promise((resolve, reject) => {
        server.once('error', reject)
        server.listen(0, '0.0.0.0', resolve)
      })
      await acquired
      assert(!stopping)
      const upstream = 'http://' + proxyAddress() + ':' + server.address().port
      const app = 'http://localhost:' + server.address().port
      const childOrigin = 'http://127.0.0.1:' + server.address().port
      acquired = connectDevChrome(chromium).then((value) => {
        browser = value
      })
      await acquired
      assert(!stopping)
      acquired = startChromeRequestGate({
        app,
        appUpstream: upstream,
        tunnels: new Map(),
        onError: (error) => errors.push(error),
        handle: async (_context, request) => {
          const url = new URL(request.url)
          if (url.origin === childOrigin && url.pathname === '/child')
            return new Response(
              "<script>fetch('/blocked-frame').catch(() => {})</script>",
              {
                headers: { 'Content-Type': 'text/html' },
              }
            )
          if (
            [app, childOrigin].includes(url.origin) &&
            url.pathname.startsWith('/blocked-')
          ) {
            blocked.set(url.pathname, request.headers['sec-fetch-dest'])
            return 'block'
          }
        },
      }).then((value) => {
        gate = value
      })
      await acquired
      assert(!stopping)
      acquired = browser
        .newContext({
          proxy: gate.proxy,
          serviceWorkers: 'block',
        })
        .then((value) => {
          context = value
        })
      await acquired
      assert(!stopping)
      gate.bind(context)
      const page = await context.newPage()
      const cdp = await context.newCDPSession(page)
      const childTargets = []
      cdp.on('Target.attachedToTarget', ({ targetInfo }) => {
        if (targetInfo.type === 'iframe') childTargets.push(targetInfo)
      })
      try {
        await cdp.send('Target.setAutoAttach', {
          autoAttach: true,
          waitForDebuggerOnStart: false,
          flatten: true,
          filter: [{ type: 'iframe', exclude: false }, { exclude: true }],
        })
        assert.equal(
          (await page.goto(gate.probe, { timeout: 5000 })).status(),
          200
        )
        await page.goto(app, { timeout: 5000 })
        const popup = page
          .waitForEvent('popup', { timeout: 5000 })
          .catch(() => null)
        await page.locator('#popup').click()
        const redirects = await page.evaluate(async (child) => {
          const frame = document.createElement('iframe')
          frame.src = child + '/child'
          document.body.append(frame)
          new Worker('/worker')
          return Promise.all(
            ['/redirect-307', '/redirect-308'].map((path) =>
              fetch(path).then((response) => response.status)
            )
          )
        }, childOrigin)
        assert.deepEqual(redirects, [403, 403])
        const opened = await popup
        assert(opened, 'Popup did not open')
        assert.equal(blocked.get('/blocked-popup'), 'document')
        if (!opened.isClosed()) await opened.close()
        const end = Date.now() + 5_000
        while ((blocked.size < 5 || !childTargets.length) && Date.now() < end)
          await new Promise((resolve) => setTimeout(resolve, 50))
        assert.deepEqual([...blocked.keys()].sort(), [
          '/blocked-frame',
          '/blocked-popup',
          '/blocked-redirect-307',
          '/blocked-redirect-308',
          '/blocked-worker',
        ])
        assert(
          childTargets.length > 0,
          'Cross-site child never became its own iframe target'
        )
        assert(reached.includes('/worker'))
        assert(reached.includes('/redirect-307'))
        assert(reached.includes('/redirect-308'))
        assert.equal(
          reached.some((path) => path.startsWith('/blocked-')),
          false
        )
        const authorityLikePath = '//127.0.0.1:1/authority-check'
        await page.evaluate((url) => fetch(url), app + authorityLikePath)
        assert(
          reached.includes(authorityLikePath),
          'App request escaped its pinned upstream'
        )
      } finally {
        try {
          await cdp.detach()
        } finally {
          await page.close()
        }
      }
    } finally {
      try {
        await closeOwned()
      } finally {
        t.signal.removeEventListener('abort', abort)
        for (const [signal, stop] of signals)
          process.removeListener(signal, stop)
      }
    }
    assert.deepEqual(errors, [])
  }
)
