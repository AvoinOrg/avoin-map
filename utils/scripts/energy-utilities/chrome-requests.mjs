import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { createServer, request as upstreamRequest } from 'node:http'
import { connect } from 'node:net'
import { networkInterfaces } from 'node:os'
import { pipeline } from 'node:stream/promises'
import { fileURLToPath } from 'node:url'

const writeMethods = new Set(['POST', 'PUT', 'PATCH', 'DELETE'])
const loopback = /^127\./

const publicOsmTile = /^https:\/\/tile\.openstreetmap\.org\/\d+\/\d+\/\d+\.png$/
const fixtureTile = fileURLToPath(
  new URL('./fixtures/raster-tile.png', import.meta.url)
)

// Keep Energy's visible raster layer rendering behind the offline browser proxy.
export const installBasemapFixture = (context) =>
  context.route(publicOsmTile, (route) => {
    if (route.request().method() !== 'GET')
      return route.abort('blockedbyclient')
    return route.fulfill({
      path: fixtureTile,
      contentType: 'image/png',
      headers: { 'Access-Control-Allow-Origin': '*' },
    })
  })

export const proxyAddress = () => {
  const address = Object.values(networkInterfaces())
    .flat()
    .find((entry) => entry?.family === 'IPv4' && !entry.internal)?.address
  assert(address, 'No dedicated Chrome fixture bridge address')
  return address
}

// Chrome applies the proxy to the whole isolated context: popups, workers and
// cross-origin frames use the same gate before reaching either HTTP service.
export const startChromeRequestGate = async ({
  app,
  appUpstream,
  tunnels,
  handle,
  onError,
  address = proxyAddress(),
}) => {
  assert(!loopback.test(address), 'Chrome fixture requires a bridged proxy')
  const destination = new URL(appUpstream)
  const open = new Set()
  const requests = new Set()
  const probe = 'http://acceptance-fixture.invalid/' + randomUUID()
  const username = 'acceptance'
  const password = randomUUID()
  const authorization =
    'Basic ' + Buffer.from(username + ':' + password).toString('base64')
  let context
  let finalizing = false
  let closing
  const record = (operation) => {
    requests.add(operation)
    void operation.finally(() => requests.delete(operation)).catch(() => {})
  }
  const forward = (incoming, response, url) => {
    const headers = { ...incoming.headers }
    delete headers['proxy-authorization']
    delete headers['proxy-connection']
    // Preserve the actual same-origin cookie and auth routing contract.
    return new Promise((resolve, reject) => {
      const upstream = upstreamRequest(
        destination,
        {
          method: incoming.method,
          path: url.pathname + url.search,
          headers,
          signal: AbortSignal.timeout(45_000),
        },
        (received) => {
          response.writeHead(received.statusCode, received.headers)
          void pipeline(received, response).then(resolve, reject)
        }
      )
      upstream.on('error', reject)
      void pipeline(incoming, upstream).catch(reject)
    })
  }
  const serve = async (incoming, response) => {
    if (incoming.headers['proxy-authorization'] !== authorization)
      return response
        .writeHead(407, { 'Proxy-Authenticate': 'Basic realm="Acceptance"' })
        .end()
    if (!context || finalizing) return response.writeHead(403).end()
    if (incoming.url === probe) return response.writeHead(200).end('guarded')
    const url = new URL(incoming.url)
    if (url.protocol !== 'http:' || url.username || url.password)
      return response.writeHead(403).end()
    let raw
    if (writeMethods.has(incoming.method) && url.origin !== app) {
      const parts = []
      let length = 0
      for await (const chunk of incoming) {
        length += chunk.length
        if (length > 32 * 1024) {
          onError('Unexpected oversized fixture request')
          return response.writeHead(413).end()
        }
        parts.push(chunk)
      }
      raw = Buffer.concat(parts).toString('utf8')
    }
    const result = await handle(context, {
      url: incoming.url,
      method: incoming.method,
      headers: incoming.headers,
      postData: raw,
    })
    if (finalizing || result === 'block') return response.writeHead(403).end()
    if (result instanceof Response) {
      response.writeHead(result.status, Object.fromEntries(result.headers))
      return response.end(Buffer.from(await result.arrayBuffer()))
    }
    if (url.origin === app) return forward(incoming, response, url)
    response.writeHead(403).end()
  }
  const server = createServer((incoming, response) => {
    record(
      serve(incoming, response).catch(() => {
        const canceled = incoming.aborted || response.destroyed
        if (!response.headersSent) response.writeHead(502)
        response.end()
        if (!finalizing && !canceled)
          onError('Chrome request forwarding failed')
      })
    )
  })
  const track = (socket) => {
    open.add(socket)
    socket.on('close', () => open.delete(socket))
    socket.on('error', () => socket.destroy())
  }
  server.on('connection', track)
  server.on('connect', (incoming, socket, head) => {
    // The only HTTPS tunnels are the pinned provider and public lookup service.
    // All app and Energy traffic uses HTTP through the inspected request gate.
    const hostname = tunnels.get(incoming.url)
    if (incoming.headers['proxy-authorization'] !== authorization)
      return socket.end(
        'HTTP/1.1 407 Proxy Authentication Required\r\nProxy-Authenticate: Basic realm="Acceptance"\r\nContent-Length: 0\r\n\r\n'
      )
    if (!context || finalizing || !hostname)
      return socket.end('HTTP/1.1 403 Forbidden\r\n\r\n')
    const peer = connect(443, hostname)
    track(peer)
    peer.on('error', () => socket.destroy())
    socket.on('close', () => peer.destroy())
    peer.on('connect', () => {
      socket.write('HTTP/1.1 200 Connection Established\r\n\r\n')
      if (head.length) peer.write(head)
      socket.pipe(peer).pipe(socket)
    })
  })
  await new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, address, resolve)
  })
  return {
    probe,
    proxy: {
      username,
      password,
      server: 'http://' + address + ':' + server.address().port,
      bypass: '<-loopback>',
    },
    bind: (owner) => {
      context = owner
    },
    stop: () => {
      finalizing = true
    },
    close: () => {
      finalizing = true
      closing ??= new Promise((resolve, reject) => {
        for (const socket of open) socket.destroy()
        server.close((error) => (error ? reject(error) : resolve()))
      })
      return closing
    },
    drain: async () => {
      while (requests.size) await Promise.allSettled([...requests])
    },
  }
}
