const { captureScreenshot } = require('./run')

test('capture closes its owned context when page creation fails', async () => {
  const events = []
  const failure = new Error('forced page creation failure')
  const context = {
    newPage: jest.fn(async () => {
      events.push('page')
      throw failure
    }),
    close: jest.fn(async () => {
      events.push('context-close')
    }),
  }
  const browser = {
    newContext: jest.fn(async () => {
      events.push('context')
      return context
    }),
    close: jest.fn(async () => {
      events.push('browser-close')
    }),
  }

  try {
    await expect(
      captureScreenshot({
        browser,
        scenario: { id: 'forced-page-failure', url: 'http://example.test' },
        viewport: { id: 'desktop', width: 1024, height: 768 },
        currentPath: '/tmp/unused-forced-page-failure.png',
        storageStatePath: null,
      })
    ).rejects.toBe(failure)
  } finally {
    await browser.close()
  }

  expect(events).toEqual([
    'context',
    'page',
    'context-close',
    'browser-close',
  ])
  expect(context.close).toHaveBeenCalledTimes(1)
  expect(browser.close).toHaveBeenCalledTimes(1)
})
