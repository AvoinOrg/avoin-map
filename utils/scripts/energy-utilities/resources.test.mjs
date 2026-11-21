import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { EventEmitter } from 'node:events'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { UtilitiesResources, acquireUtilitiesResources } from './resources.mjs'
import { acceptanceRun, verifyAcceptanceCheckout } from './run.mjs'

test('both runners reject detached pin mismatches before creating output or touching runtime inputs', async (t) => {
  const cwd = await mkdtemp(join(tmpdir(), 'energy-runner-pins-'))
  t.after(() => rm(cwd, { recursive: true, force: true }))
  const git = (...args) =>
    execFileSync('git', args, { cwd, encoding: 'utf8' }).trim()
  git('init', '-q', '-b', 'energiakartta')
  git(
    '-c',
    'user.name=Test',
    '-c',
    'user.email=test@example.invalid',
    'commit',
    '--allow-empty',
    '-qm',
    'Fixture'
  )
  const commit = git('rev-parse', 'HEAD')
  const tree = git('rev-parse', 'HEAD^{tree}')
  const control = join(cwd, '.git', 'fixture-control')
  const feature = 'test-feature'
  const history = join(control, 'features', feature)
  await mkdir(history, { recursive: true })
  await writeFile(
    join(history, 'branch-selection.md'),
    '- Selected branch: `energiakartta`\n- Initial base commit: `' +
      commit +
      '`\n'
  )
  const verify = (values) =>
    verifyAcceptanceCheckout({ cwd, control, feature, base: commit, values })
  assert.equal((await verify({})).branch, 'energiakartta')
  git('checkout', '-q', '--detach', commit)
  await assert.rejects(verify({}), /Branch mismatch/)
  const pins = { 'candidate-commit': commit, 'candidate-tree': tree }
  assert.deepEqual(await verify(pins), {
    branch: 'detached',
    destination_branch: 'energiakartta',
    frontend_commit: commit,
    frontend_tree: tree,
    recorded_base: commit,
  })
  for (const runner of ['energy-utilities', 'energy-source-and-session']) {
    const entry = fileURLToPath(
      new URL('../' + runner + '-acceptance.mjs', import.meta.url)
    )
    const output = join(cwd, runner + '-output')
    assert.throws(
      () =>
        execFileSync(
          process.execPath,
          [
            entry,
            '--candidate-commit',
            commit,
            '--candidate-tree',
            '1'.repeat(40),
            '--runtime-dir',
            join(cwd, 'absent'),
            '--output-dir',
            output,
            '--browser-client',
            join(cwd, 'absent-browser.mjs'),
          ],
          { cwd, timeout: 5000, stdio: 'pipe' }
        ),
      ({ stderr }) => stderr.toString().includes('Candidate tree mismatch')
    )
    await mkdir(output)
    await rm(output, { recursive: true })
  }
  await writeFile(join(cwd, 'untracked'), 'dirty')
  await assert.rejects(verify(pins), /Candidate checkout is dirty/)
})

const fixture = () => {
  const closed = []
  const resources = new UtilitiesResources({
    browser: { close: async () => closed.push('disconnect') },
    app: 'http://app.test',
    api: 'http://api.test',
    key: 'owned-key',
    users: {},
    guard: {
      stop: () => {},
      drain: async () => {},
      cleanup: async () => {},
      setOwner: () => {},
      verify: async () => {},
    },
  })
  resources.createContext = (options) => resources.browser.newContext(options)
  resources.contexts.add({ close: async () => closed.push('context') })
  return { resources, closed }
}

test('acquisition disconnects Chrome when resource setup fails', async () => {
  const events = []
  const browser = new EventEmitter()
  browser.close = async () => {
    events.push('disconnect')
    browser.emit('disconnected')
  }
  await assert.rejects(
    acquireUtilitiesResources({
      connectDevChrome: async () => browser,
      chromium: {},
      onUnexpectedDisconnect: () => events.push('unexpected disconnect'),
      app: 'http://app.test',
      api: 'http://api.test',
      key: '',
      users: {},
    }),
    { message: 'Incomplete utilities resources' }
  )
  assert.deepEqual(events, ['disconnect'])
})

for (const unexpected of [true, false]) {
  test(`distinguishes page close and browser disconnect during ${unexpected ? 'lost transport' : 'owned teardown'}`, async (t) => {
    const browser = new EventEmitter()
    const page = new EventEmitter()
    const events = []
    let evidence
    browser.close = async () => browser.emit('disconnected')
    const run = acceptanceRun({
      prepare: (signal) =>
        acquireUtilitiesResources({
          connectDevChrome: async () => browser,
          onUnexpectedDisconnect: () => {
            events.push('disconnect')
            run.fail('Unexpected test-client disconnect')
          },
          signal,
          app: 'http://app.test',
          api: 'http://api.test',
          key: 'owned-key',
          users: {},
          guard: { stop() {}, drain: async () => {}, cleanup: async () => {} },
        }),
      writeEvidence: async () => {
        evidence = [...events]
      },
    })
    t.after(async () => {
      try {
        await run.finish()
      } finally {
        run.unregister()
      }
    })
    const resources = await run.start()
    page.on('close', () => {
      if (resources.finalizing) return
      events.push('page close')
      run.fail('Unexpected owned page close')
    })
    resources.contexts.add({ close: async () => page.emit('close') })
    if (unexpected) {
      // Chromium closes pages before emitting the browser disconnect.
      page.emit('close')
      assert.equal(resources.finalizing, true)
      browser.emit('disconnected')
    }

    const result = await run.finish()
    assert.deepEqual(result.errors, [])
    assert.equal(
      result.failure,
      unexpected ? 'Unexpected owned page close' : undefined
    )
    assert.deepEqual(evidence, unexpected ? ['page close', 'disconnect'] : [])
  })
}

test('finalization awaits an in-flight context and closes it before disconnect', async () => {
  const { resources, closed } = fixture()
  let resolveContext
  resources.browser.newContext = () =>
    new Promise((resolve) => {
      resolveContext = resolve
    })
  const pending = assert.rejects(resources.context({}), /finalizing/)
  await Promise.resolve()
  const cleanup = resources.cleanup()
  await assert.rejects(resources.context({}), /finalizing/)
  assert.deepEqual(closed, ['context'])
  resolveContext({ close: async () => closed.push('late context') })
  await pending
  assert.deepEqual(await cleanup, [])
  assert.deepEqual(closed, ['context', 'late context', 'disconnect'])
})

// Only the provider/app UI boundary is simulated; exercise the same login helper
// used by the actual-app runner, without a live identity or browser service.
const loginFixture = ({
  flow,
  wrongOwner = false,
  token = 'provider-token',
  credentialError = false,
}) => {
  const { resources } = fixture()
  resources.users = {
    empty: {
      id: 'designated-owner',
      login: 'owner@example.test',
      password: 'test-password',
    },
  }
  const actions = []
  let phase =
    flow === 'credentials'
      ? 'login'
      : flow === 'chooser'
        ? 'account'
        : 'returning'
  let closed = flow === 'sso'
  let profileChecks = 0
  const control = (name) => ({
    isVisible: async () => !closed && phase === name,
    fill: async (value) => {
      if (credentialError) throw new Error('Credential interaction failed')
      assert.equal(phase, name)
      assert.equal(
        value,
        name === 'login'
          ? resources.users.empty.login
          : resources.users.empty.password
      )
      actions.push(name)
    },
    click: async () => {
      assert.equal(phase, name)
      actions.push(name)
      phase = name === 'login' ? 'password' : 'returning'
    },
    first() {
      return this
    },
  })
  const popup = {
    isClosed: () => closed,
    close: async () => {
      closed = true
      actions.push('close')
    },
    locator: (selector) => {
      if (selector === '#loginName') return control('login')
      if (selector === 'input[type=password]') return control('password')
      assert.equal(selector, 'button[type=submit]')
      return control('password')
    },
    getByRole: (_role, options) => {
      assert.equal(options.name, 'Next')
      return control('login')
    },
    getByText: (text) => {
      assert.equal(text, resources.users.empty.login)
      return control('account')
    },
  }
  const profile = {
    filter() {
      return this
    },
    last() {
      return this
    },
    isVisible: async () => {
      // The popup may close before the application observes its new session.
      if (phase === 'returning' && ++profileChecks >= 2) phase = 'authenticated'
      return phase === 'authenticated'
    },
  }
  let evaluations = 0
  const page = {
    context: () => ({}),
    goto: async (url) => assert.equal(url, resources.app + '/en/energy'),
    waitForEvent: async (event) => {
      assert.equal(event, 'popup')
      return popup
    },
    getByRole: (_role, options) => {
      if (options.name === 'My profile') return profile
      if (options.name === 'Close onboarding')
        return { isVisible: async () => false }
      return {
        last() {
          return this
        },
        click: async () => actions.push('sign-in'),
      }
    },
    evaluate: async () => {
      assert.equal(phase, 'authenticated', 'Wait for the application session')
      evaluations++
      return evaluations === 1
        ? { sub: wrongOwner ? 'other-owner' : resources.users.empty.id }
        : token
    },
  }
  return {
    resources,
    page,
    actions,
    isClosed: () => closed,
    evaluations: () => evaluations,
  }
}

for (const flow of ['credentials', 'sso', 'chooser']) {
  test(
    'login accepts ' + flow + ' and validates the application owner/token',
    async () => {
      const { resources, page, actions, isClosed, evaluations } = loginFixture({
        flow,
      })
      assert.equal(await resources.login(page), 'provider-token')
      assert.equal(evaluations(), 2)
      assert(isClosed(), 'Owned popup closed')
      assert.deepEqual(
        actions,
        flow === 'credentials'
          ? ['sign-in', 'login', 'login', 'password', 'password', 'close']
          : flow === 'chooser'
            ? ['sign-in', 'account', 'close']
            : ['sign-in']
      )
    }
  )
  test('login rejects the wrong owner after ' + flow, async () => {
    const { resources, page, isClosed, evaluations } = loginFixture({
      flow,
      wrongOwner: true,
    })
    await assert.rejects(resources.login(page), {
      message: /Designated ordinary owner/,
    })
    assert.equal(evaluations(), 1, 'No token requested for the wrong owner')
    assert(isClosed(), 'Owned popup closed on refusal')
  })
}

test('login closes its popup when credential entry fails', async () => {
  const { resources, page, isClosed, evaluations } = loginFixture({
    flow: 'credentials',
    credentialError: true,
  })
  await assert.rejects(resources.login(page), {
    message: 'Credential interaction failed',
  })
  assert(isClosed())
  assert.equal(evaluations(), 0)
})

for (const token of [null, ''])
  test(
    'login rejects a missing/empty provider token: ' + String(token),
    async () => {
      const setup = loginFixture({ flow: 'sso', token })
      await assert.rejects(setup.resources.login(setup.page))
      assert(setup.isClosed())
    }
  )

test('cleanup is idempotent while finalizers race', async () => {
  const { resources, closed } = fixture()
  resources.guard.cleanup = async () => {
    closed.push('row')
  }
  const [first, second] = await Promise.all([
    resources.cleanup(),
    resources.cleanup(),
  ])
  assert.deepEqual(first, [])
  assert.deepEqual(second, [])
  assert.deepEqual(closed, ['context', 'row', 'disconnect'])
})

test('failed or stalled context closure prevents record cleanup', async () => {
  for (const close of [
    async () => {
      throw new Error('missing close receipt')
    },
    () => new Promise(() => {}),
  ]) {
    const { resources, closed } = fixture()
    resources.teardownTimeout = 10
    resources.contexts.add({ close })
    resources.guard.cleanup = async () => {
      closed.push('row')
    }
    assert.equal((await resources.cleanup()).length, 1)
    assert.deepEqual(closed, ['context', 'disconnect'])
  }
})

test('late Chrome attachment is disconnected without acquiring a context', async () => {
  let attach
  const startup = new AbortController()
  const effects = []
  const connecting = acquireUtilitiesResources({
    connectDevChrome: () =>
      new Promise((resolve) => {
        attach = resolve
      }),
    chromium: {},
    signal: startup.signal,
  })
  const rejected = assert.rejects(connecting, /finalizing/)
  startup.abort(new Error('Runner is finalizing'))
  attach({
    close: async () => effects.push('disconnect'),
    newContext: () => effects.push('context'),
  })
  await rejected
  assert.deepEqual(effects, ['disconnect'])
})

test('cleanup closes the owned candidate app after the browser even when row cleanup fails', async () => {
  const { resources, closed } = fixture()
  resources.guard.cleanup = async () => {
    throw new Error('Unresolved write')
  }
  resources.closeApp = async () => closed.push('candidate app')
  const errors = await resources.cleanup()
  assert.equal(errors.length, 1)
  assert.deepEqual(closed, ['context', 'disconnect', 'candidate app'])
  assert.deepEqual(await resources.cleanup(), errors)
  assert.deepEqual(closed, ['context', 'disconnect', 'candidate app'])
})
