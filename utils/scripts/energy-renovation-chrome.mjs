import { once } from 'node:events'
import { randomUUID } from 'node:crypto'
import { connectDevChrome } from '/workspace/codex-orch/browser/client.mjs'
// Use the WebSocket implementation shipped by the pinned Playwright toolchain.
import bundle from 'playwright-core/lib/utilsBundle'

const { ws: WebSocket, wsServer: WebSocketServer } = bundle
const endpoint = () =>
  process.env.CODEX_ORCH_DEV_CHROME_CDP ||
  (process.env.CODEX_ORCH_IN_CONTAINER === '1'
    ? 'http://172.17.0.1:9223'
    : 'http://127.0.0.1:9223')

export const bounded = async (promise, ms, label) => {
  let timer
  try {
    return await Promise.race([
      promise,
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error(`${label} timed out`)), ms)
      }),
    ])
  } finally {
    clearTimeout(timer)
  }
}

const raceSignal = async (promise, signal) => {
  let cancel
  try {
    return await Promise.race([
      promise,
      new Promise((_, reject) => {
        cancel = () => reject(signal.reason)
        if (signal.aborted) cancel()
        else signal.addEventListener('abort', cancel, { once: true })
      }),
    ])
  } finally {
    signal.removeEventListener('abort', cancel)
  }
}

const discover = async (httpEndpoint) => {
  const base = new URL(httpEndpoint)
  const response = await fetch(new URL('/json/version', base), {
    redirect: 'error',
    signal: AbortSignal.timeout(5000),
  })
  if (!response.ok) throw new Error('Development Chrome discovery failed')
  const discovery = await response.json()
  const socket = new URL(discovery.webSocketDebuggerUrl)
  if (
    !/^Chrome\//.test(discovery.Browser) ||
    socket.protocol !== 'ws:' ||
    socket.host !== base.host ||
    socket.username ||
    socket.password ||
    socket.search ||
    socket.hash ||
    !/^\/devtools\/browser\/[\da-f-]+$/i.test(socket.pathname)
  )
    throw new Error(
      'Unexpected development Chrome discovery authority or generation'
    )
  return socket.href
}

const closeSocket = async (socket, closed, ms) => {
  socket.close(1000)
  try {
    await bounded(closed, ms, 'WebSocket disconnect')
  } catch (error) {
    socket.terminate()
    await closed
    throw error
  }
}

class Cdp {
  nextId = 0
  pending = new Map()

  constructor(url, onEvent = () => {}) {
    this.socket = new WebSocket(url, {
      handshakeTimeout: 5000,
      followRedirects: false,
    })
    this.open = once(this.socket, 'open')
    this.open.catch(() => {})
    this.socket.on('error', () => {}) // Await open/close and commands separately.
    this.closed = new Promise((resolve) => {
      this.socket.once('close', (code) => {
        for (const { reject } of this.pending.values())
          reject(
            new Error(
              'Development Chrome transport closed before the CDP reply'
            )
          )
        this.pending.clear()
        resolve(code)
      })
    })
    this.socket.on('message', (data) => {
      const message = JSON.parse(data)
      if (message.id === undefined) {
        onEvent(message)
        return
      }
      const reply = this.pending.get(message.id)
      this.pending.delete(message.id)
      reply?.resolve(message)
    })
  }

  send(command) {
    if (this.socket.readyState !== WebSocket.OPEN)
      return Promise.reject(
        new Error('Development Chrome transport is unavailable')
      )
    const id = ++this.nextId
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject })
      this.socket.send(JSON.stringify({ ...command, id }), (error) => {
        if (!error) return
        this.pending.delete(id)
        reject(error)
      })
    })
  }

  async request(method, params) {
    const reply = await this.send({ method, params })
    if (reply.error) throw new Error(`${method}: ${reply.error.message}`)
    return reply.result
  }
}

const pageDomains = new Set([
  'Debugger',
  'DOM',
  'Emulation',
  'Fetch',
  'Input',
  'Log',
  'Network',
  'Page',
  'Performance',
  'Runtime',
])
const globalNetworkCommands = new Set([
  'Network.clearBrowserCache',
  'Network.clearBrowserCookies',
  'Network.setCookie',
  'Network.setCookies',
  'Network.deleteCookies',
])

class ScopedRelay {
  targets = new Map()
  sessions = new Map()
  attached = new Map()
  trace = []
  errors = []
  stopping = false
  pendingCreation = null

  constructor(generation, state, save, { bootstrap, closeMs }) {
    this.state = state
    this.save = save
    this.bootstrap = bootstrap
    this.closeMs = closeMs
    this.upstream = new Cdp(generation, (message) => this.onEvent(message))
  }

  async listen() {
    await this.upstream.open
    if (this.stopping) throw new Error('Development Chrome scope is closing')
    const relayPath = '/' + randomUUID()
    this.server = new WebSocketServer({
      host: '127.0.0.1',
      port: 0,
      path: relayPath,
    })
    this.server.on('connection', (socket) => {
      socket.on('error', () => {})
      if (this.client || this.stopping) {
        socket.terminate()
        return
      }
      this.client = socket
      socket.on('message', (data) => {
        const command = JSON.parse(data)
        this.dispatch(command).then(
          (reply) =>
            this.deliver({
              ...reply,
              id: command.id,
              sessionId: command.sessionId,
            }),
          (error) =>
            this.deliver({
              id: command.id,
              sessionId: command.sessionId,
              error: { code: -32000, message: String(error) },
            })
        )
      })
    })
    await once(this.server, 'listening')
    return `ws://127.0.0.1:${this.server.address().port}${relayPath}`
  }

  deliver(message) {
    if (this.client?.readyState === WebSocket.OPEN)
      this.client.send(JSON.stringify(message))
  }

  audit(action, { method, sessionId, params }) {
    this.trace.push({
      action,
      method,
      sessionId,
      browserContextId: params?.browserContextId,
      targetId: params?.targetId,
    })
  }

  send(command) {
    this.audit('forwarded', command)
    return this.upstream.send(command)
  }

  async request(method, params) {
    const reply = await this.send({ method, params })
    if (reply.error) throw new Error(`${method}: ${reply.error.message}`)
    return reply.result
  }

  attach(targetId) {
    if (!this.attached.has(targetId)) {
      const promise = this.request('Target.attachToTarget', {
        targetId,
        flatten: true,
      }).then(({ sessionId }) => {
        if (!this.sessions.has(sessionId))
          throw new Error('Owned target attachment event was not delivered')
      })
      this.attached.set(targetId, promise)
    }
    return this.attached.get(targetId)
  }

  onEvent(message) {
    const { method, params, sessionId } = message
    if (sessionId && !this.sessions.has(sessionId)) return
    if (method === 'Target.targetCreated') {
      const target = params.targetInfo
      if (
        this.stopping ||
        !this.state.contexts.includes(target.browserContextId)
      )
        return
      this.targets.set(target.targetId, target.browserContextId)
      this.attach(target.targetId).catch((error) => this.errors.push(error))
      return
    }
    if (method === 'Target.attachedToTarget') {
      const { targetInfo } = params
      const context = sessionId
        ? this.sessions.get(sessionId).context
        : this.targets.get(targetInfo.targetId)
      if (
        !context ||
        !this.state.contexts.includes(context) ||
        (targetInfo.browserContextId && targetInfo.browserContextId !== context)
      )
        return
      this.sessions.set(params.sessionId, { context, parent: sessionId })
      this.deliver(message)
      return
    }
    if (method === 'Target.detachedFromTarget') {
      if (!this.sessions.delete(params.sessionId)) return
      this.deliver(message)
      return
    }
    if (sessionId) this.deliver(message)
  }

  async createContext(command) {
    if (this.stopping || this.state.pending || this.state.contexts.length)
      throw new Error('Development Chrome scope cannot create another context')
    this.state.pending = command.id
    this.save()
    this.pendingCreation = this.send({
      method: command.method,
      params: { ...command.params, disposeOnDetach: true },
    }).then((reply) => {
      const id = reply.result?.browserContextId
      if (!id && !reply.error)
        throw new Error('Chrome returned no context identity')
      if (id) this.state.contexts.push(id)
      this.state.pending = null
      this.save()
      return reply
    })
    return this.pendingCreation
  }

  async dispatch(command) {
    const { method, sessionId, params = {} } = command
    const ownsContext = this.state.contexts.includes(params.browserContextId)
    const suppress =
      (!sessionId && method === 'Target.setAutoAttach') ||
      (!sessionId &&
        method === 'Browser.setDownloadBehavior' &&
        !params.browserContextId) ||
      (this.sessions.has(sessionId) && method === 'Browser.setWindowBounds')
    if (suppress) {
      this.audit('suppressed', command)
      return { result: {} }
    }
    if (sessionId && this.sessions.has(sessionId)) {
      const domain = method.split('.')[0]
      if (
        (pageDomains.has(domain) && !globalNetworkCommands.has(method)) ||
        (method === 'Browser.getWindowForTarget' && !params.targetId) ||
        method === 'Target.setAutoAttach' ||
        (method === 'Target.detachFromTarget' &&
          this.sessions.get(params.sessionId)?.parent === sessionId)
      )
        return this.send(command)
    }
    if (!sessionId) {
      switch (method) {
        case 'Browser.getVersion':
          await this.bootstrap?.()
          return this.send(command)
        case 'Target.getTargetInfo':
          if (params.targetId) break
          return this.send(command)
        case 'Target.createBrowserContext':
          return this.createContext(command)
        case 'Target.createTarget': {
          if (!ownsContext || this.stopping || params.url !== 'about:blank')
            break
          const reply = await this.send(command)
          if (reply.error) return reply
          const { targetId } = reply.result
          this.targets.set(targetId, params.browserContextId)
          await this.attach(targetId)
          return reply
        }
        case 'Target.closeTarget':
          if (this.targets.has(params.targetId)) return this.send(command)
          break
        case 'Target.detachFromTarget':
          if (
            this.sessions.has(params.sessionId) &&
            this.sessions.get(params.sessionId).parent === undefined
          )
            return this.send(command)
          break
        case 'Browser.setDownloadBehavior':
          if (ownsContext && params.behavior === 'deny')
            return this.send(command)
          break
        case 'Target.disposeBrowserContext':
          if (ownsContext) return this.send(command)
          break
      }
    }
    this.audit('blocked', command)
    throw new Error(`Out-of-scope development Chrome command: ${method}`)
  }

  async close() {
    const errors = []
    if (this.server) {
      for (const socket of this.server.clients) socket.terminate()
      try {
        await bounded(
          new Promise((resolve, reject) => {
            this.server.close((error) => (error ? reject(error) : resolve()))
          }),
          this.closeMs,
          'Local relay shutdown'
        )
      } catch (error) {
        errors.push(error)
      }
    }
    try {
      await closeSocket(
        this.upstream.socket,
        this.upstream.closed,
        this.closeMs
      )
    } catch (error) {
      errors.push(error)
    }
    if (errors.length) throw new AggregateError(errors, 'Relay teardown failed')
  }
}

export const chromeProjects = ({
  admission,
  locale,
  trace,
  closeMs = 2500,
  deadlineMs = 135_000,
}) => {
  const sessions = new Set()
  const save = () => admission.write({ locale, sessions: [...sessions] })
  return async ({
    chromium,
    project,
    viewport,
    signal: caller,
    use,
    bootstrap,
  }) => {
    const signal = AbortSignal.any([caller, AbortSignal.timeout(deadlineMs)])
    const state = {
      project,
      stage: 'verifying',
      generation: null,
      pending: null,
      contexts: [],
    }
    let relay
    let browser
    let context
    let stopping = false
    const errors = []
    const work = (async () => {
      browser = await connectDevChrome(
        {
          async connectOverCDP(url, options) {
            state.generation = await discover(url)
            signal.throwIfAborted()
            if (stopping) throw new Error('Development Chrome scope is closing')
            sessions.add(state)
            state.stage = 'attaching'
            save()
            relay = new ScopedRelay(state.generation, state, save, {
              bootstrap,
              closeMs,
            })
            const localEndpoint = await relay.listen()
            const attached = await chromium.connectOverCDP(
              localEndpoint,
              options
            )
            // Expose the acquired client before any further asynchronous setup.
            browser = attached
            return attached
          },
        },
        endpoint()
      )
      signal.throwIfAborted()
      state.stage = 'creating'
      save()
      context = await browser.newContext({
        viewport,
        acceptDownloads: false,
        serviceWorkers: 'block',
      })
      signal.throwIfAborted()
      state.stage = 'checking'
      save()
      // Discovery is connection-local. Events are filtered before delivery.
      await relay.request('Target.setDiscoverTargets', {
        discover: true,
        filter: [{ type: 'page' }],
      })
      signal.throwIfAborted()
      return use(context, signal)
    })()
    let result
    try {
      result = await raceSignal(work, signal)
    } catch (error) {
      errors.push(error)
    } finally {
      stopping = true
      if (relay) {
        relay.stopping = true
        const cleanup = async (action) => {
          try {
            return await action()
          } catch (error) {
            errors.push(error)
          }
        }
        await cleanup(() => {
          state.stage = 'closing'
          save()
        })
        if (state.pending !== null)
          await cleanup(() =>
            bounded(relay.pendingCreation, closeMs, 'Pending context creation')
          )
        let disposed = false
        if (context) {
          disposed = await cleanup(async () => {
            await bounded(
              context.close(),
              closeMs,
              'Playwright context closure'
            )
            return true
          })
        }
        if (!disposed) {
          for (const browserContextId of state.contexts) {
            await cleanup(() =>
              bounded(
                relay.request('Target.disposeBrowserContext', {
                  browserContextId,
                }),
                closeMs,
                'Owned context disposal'
              )
            )
          }
        }
        const idsToConfirm = [...state.contexts]
        const confirmed =
          idsToConfirm.length === 0
            ? true
            : await cleanup(async () => {
                const { browserContextIds } = await bounded(
                  relay.request('Target.getBrowserContexts'),
                  closeMs,
                  'Owned context absence check'
                )
                if (idsToConfirm.some((id) => browserContextIds.includes(id)))
                  throw new Error('An owned context is still present')
                return true
              })
        if (browser)
          await cleanup(() =>
            bounded(browser.close(), closeMs, 'Playwright disconnect')
          )
        const disconnected = await cleanup(async () => {
          await relay.close()
          return true
        })
        trace.push({
          project,
          generation: state.generation,
          commands: relay.trace,
        })
        errors.push(...relay.errors)
        if (
          confirmed &&
          disconnected &&
          state.pending === null &&
          state.contexts.length === idsToConfirm.length
        ) {
          sessions.delete(state)
          await cleanup(save)
        } else {
          errors.push(
            new Error('Development Chrome ownership remains unresolved')
          )
        }
      }
    }
    if (errors.length) throw new AggregateError(errors, `${project} failed`)
    return result
  }
}

// Admission is the exclusive recovery claim. This observer sends only one
// read command on the exact original Chrome generation.
export const reconcileChrome = async (admission) => {
  if (!admission.unresolved) return
  for (const state of admission.unresolved.sessions) {
    if (state.pending !== null)
      throw new Error(
        'Unknown Chrome ownership requires authoritative retirement evidence'
      )
    if (!state.generation || !Array.isArray(state.contexts))
      throw new Error(
        'Cannot reconcile without the original Chrome ownership record'
      )
    await connectDevChrome(
      {
        async connectOverCDP(url) {
          const generation = await discover(url)
          if (generation !== state.generation)
            throw new Error(
              'Original development Chrome generation no longer matches'
            )
          const cdp = new Cdp(generation)
          const errors = []
          try {
            await cdp.open
            const { browserContextIds } = await bounded(
              cdp.request('Target.getBrowserContexts'),
              2500,
              'Read-only ownership probe'
            )
            if (state.contexts.some((id) => browserContextIds.includes(id)))
              throw new Error(
                'An original owned development Chrome context is still present'
              )
          } catch (error) {
            errors.push(error)
          } finally {
            try {
              await closeSocket(cdp.socket, cdp.closed, 2500)
              if ((await cdp.closed) !== 1000)
                errors.push(
                  new Error('Could not confirm read-only observer disconnect')
                )
            } catch (error) {
              errors.push(error)
            }
          }
          if (errors.length)
            throw new AggregateError(
              errors,
              'Read-only Chrome reconciliation failed'
            )
        },
      },
      endpoint()
    )
  }
  admission.write({ sessions: [] })
}
