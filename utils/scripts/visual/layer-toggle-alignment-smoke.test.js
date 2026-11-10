/** @jest-environment node */
const { withBrowser, withPage, TeardownError } = require('./layer-toggle-alignment-smoke')

const resources = () => {
  const events = []
  const page = { setDefaultTimeout: jest.fn(), setDefaultNavigationTimeout: jest.fn() }
  const context = {
    newPage: jest.fn(async () => { events.push('page'); return page }),
    close: jest.fn(async () => { events.push('context-close') }),
  }
  const browser = {
    newContext: jest.fn(async () => context),
    close: jest.fn(async () => { events.push('disconnect') }),
  }
  const run = (callback) => withBrowser({
    connect: async () => browser,
    run: (connected) => withPage({ browser: connected, viewport: { width: 390, height: 844 }, run: callback }),
  })
  return { events, page, context, browser, run }
}

test('success closes the owned context before disconnecting', async () => {
  const fixture = resources()
  await expect(fixture.run(async (page) => {
    expect(page).toBe(fixture.page)
    fixture.events.push('operation')
    return 'done'
  })).resolves.toBe('done')
  expect(fixture.events).toEqual(['page', 'operation', 'context-close', 'disconnect'])
})

test.each(['page creation', 'navigation/assertion', 'timeout'])('%s failure still awaits exact context cleanup', async (kind) => {
  const fixture = resources()
  const error = new Error(kind === 'timeout' ? 'Timeout 15000ms exceeded' : kind)
  if (kind === 'page creation') fixture.context.newPage.mockRejectedValue(error)
  let finishClose
  let closeStarted
  const closing = new Promise((resolve) => { closeStarted = resolve })
  fixture.context.close.mockImplementation(() => {
    closeStarted()
    return new Promise((resolve) => { finishClose = resolve })
  })
  let completed = false
  const outcome = fixture.run(async () => { throw error }).finally(() => { completed = true })
  // Attach the rejection handler before allowing the asynchronous close to settle.
  const assertion = expect(outcome).rejects.toBe(error)
  await closing
  expect(completed).toBe(false)
  expect(fixture.browser.close).not.toHaveBeenCalled()
  finishClose()
  await assertion
  expect(fixture.context.close).toHaveBeenCalledTimes(1)
  expect(fixture.browser.close).toHaveBeenCalledTimes(1)
})

test('context creation failure disconnects without closing borrowed contexts', async () => {
  const fixture = resources()
  fixture.browser.newContext.mockRejectedValue(new Error('context creation'))
  await expect(fixture.run(jest.fn())).rejects.toThrow('context creation')
  expect(fixture.context.close).not.toHaveBeenCalled()
  expect(fixture.browser.close).toHaveBeenCalledTimes(1)
})

test('uncertain context close preserves the operation error and still disconnects', async () => {
  const fixture = resources()
  const operation = new Error('assertion failed')
  const closure = new Error('close rejected')
  fixture.context.close.mockRejectedValue(closure)
  const error = await fixture.run(async () => { throw operation }).catch((error) => error)
  expect(error).toBeInstanceOf(TeardownError)
  expect(error.errors).toEqual([operation, closure])
  expect(fixture.browser.close).toHaveBeenCalledTimes(1)
})

test('disconnect failure fails the outcome', async () => {
  const fixture = resources()
  fixture.browser.close.mockRejectedValue(new Error('disconnect rejected'))
  await expect(fixture.run(async () => {})).rejects.toThrow('Browser disconnect failed')
  expect(fixture.context.close).toHaveBeenCalledTimes(1)
})

test('overlapping invocations close only their own contexts and preserve an unrelated context', async () => {
  const first = resources()
  const second = resources()
  const unrelated = { close: jest.fn() }
  const browser = {
    newContext: jest.fn().mockResolvedValueOnce(first.context).mockResolvedValueOnce(second.context),
    contexts: jest.fn(() => [unrelated, first.context, second.context]),
  }
  let releaseFirst
  let firstStarted
  const started = new Promise((resolve) => { firstStarted = resolve })
  const firstRun = withPage({ browser, run: async () => {
    firstStarted()
    await new Promise((resolve) => { releaseFirst = resolve })
  } })
  await started
  await withPage({ browser, run: async () => {} })
  expect(second.context.close).toHaveBeenCalledTimes(1)
  expect(first.context.close).not.toHaveBeenCalled()
  releaseFirst()
  await firstRun
  expect(first.context.close).toHaveBeenCalledTimes(1)
  expect(unrelated.close).not.toHaveBeenCalled()
  expect(browser.contexts).not.toHaveBeenCalled()
})
