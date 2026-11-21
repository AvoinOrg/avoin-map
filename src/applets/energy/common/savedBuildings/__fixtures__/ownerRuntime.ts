import { webcrypto } from 'node:crypto'
import { TextEncoder as NodeTextEncoder } from 'node:util'

export const installOwnerTestRuntime = () => {
  const storage = new Map<string, string>()
  const descriptors = new Map<string, PropertyDescriptor | undefined>()
  const install = (name: string, value: unknown) => {
    descriptors.set(name, Object.getOwnPropertyDescriptor(globalThis, name))
    Object.defineProperty(globalThis, name, { configurable: true, value })
  }
  if (!globalThis.crypto?.subtle) install('crypto', webcrypto)
  if (!globalThis.TextEncoder) install('TextEncoder', NodeTextEncoder)
  const locks = Object.getOwnPropertyDescriptor(navigator, 'locks')
  const queue = new Map<string, Promise<unknown>>()
  Object.defineProperty(navigator, 'locks', {
    configurable: true,
    value: {
      request: (key: string, run: () => unknown) => {
        const pending = (queue.get(key) ?? Promise.resolve()).then(run)
        queue.set(
          key,
          pending.catch(() => {})
        )
        return pending
      },
    },
  })
  install('localStorage', {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => storage.set(key, value),
  })
  return () => {
    for (const [name, descriptor] of descriptors) {
      if (descriptor) Object.defineProperty(globalThis, name, descriptor)
      else Reflect.deleteProperty(globalThis, name)
    }
    if (locks) Object.defineProperty(navigator, 'locks', locks)
    else Reflect.deleteProperty(navigator, 'locks')
  }
}

export const ownerReply = (
  body: BodyInit | null = null,
  options: ResponseInit = {}
) => {
  const headers = new Headers(options.headers)
  headers.set('Cache-Control', 'no-store')
  const known =
    options.status === 404
      ? 'saved_building_not_found'
      : options.status === 412
        ? 'precondition_failed'
        : undefined
  return new Response(
    known && body === '{}' ? JSON.stringify({ detail: { code: known } }) : body,
    {
      ...options,
      headers,
    }
  )
}

export const waitForDispatch = async (dispatched: () => unknown) => {
  const deadline = Date.now() + 3000
  while (!dispatched()) {
    if (Date.now() >= deadline)
      throw new Error('Expected fixture request did not dispatch')
    await new Promise<void>((resolve) => setImmediate(resolve))
  }
}
