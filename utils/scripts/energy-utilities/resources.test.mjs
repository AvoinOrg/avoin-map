import { test } from 'node:test'
import assert from 'node:assert/strict'
import { UtilitiesResources } from './resources.mjs'
const row = (revision = 1) => ({
  status: 200,
  noStore: true,
  tag: `"ub1:synthetic-id:${revision}"`,
  document: {
    schema_version: 5,
    building_key: 'owned-key',
    saved_id: 'synthetic-id',
    created_at: 'fixed',
    revision,
    display_name: null,
    overrides: {},
    scenario_inputs: {},
    share_enabled: false,
  },
})
const fixture = () => {
  const closed = []
  const resources = new UtilitiesResources({
    browser: { close: async () => closed.push('disconnect') },
    app: 'http://app.test',
    api: 'http://api.test',
    key: 'owned-key',
    users: {},
  })
  resources.contexts.add({ close: async () => closed.push('context') })
  return { resources, closed }
}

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

test('occupied setup refuses without any mutation', async () => {
  const { resources, closed } = fixture()
  let calls = 0
  resources.request = async ({ method = 'GET' } = {}) => {
    calls++
    assert.equal(method, 'GET')
    return row()
  }
  await assert.rejects(resources.checkAbsent())
  assert.deepEqual(await resources.cleanup(), [])
  assert.equal(calls, 1)
  assert.deepEqual(closed, ['context', 'disconnect'])
})
test('cleanup uses the exact owned incarnation/latest tag, then proves absence', async () => {
  const { resources, closed } = fixture()
  resources.absent = true
  resources.accept({ ...row(), status: 201 })
  resources.accept(row(2))
  const requests = []
  resources.request = async (request = {}) => {
    requests.push(request)
    return requests.length === 1
      ? row(2)
      : requests.length === 2
        ? { status: 204 }
        : { status: 404 }
  }
  assert.deepEqual(await resources.cleanup(), [])
  assert.deepEqual(requests[1], {
    method: 'DELETE',
    headers: { 'If-Match': row(2).tag },
  })
  assert.deepEqual(closed, ['context', 'disconnect'])
})
test('cleanup is idempotent while finalizers race', async () => {
  const { resources, closed } = fixture()
  resources.absent = true
  resources.accept({ ...row(), status: 201 })
  let calls = 0
  resources.request = async () => {
    calls++
    closed.push('request-' + calls)
    return calls === 1 ? row() : calls === 2 ? { status: 204 } : { status: 404 }
  }
  const [first, second] = await Promise.all([
    resources.cleanup(),
    resources.cleanup(),
  ])
  assert.deepEqual(first, [])
  assert.deepEqual(second, [])
  assert.equal(calls, 3)
  assert.deepEqual(closed, [
    'context',
    'request-1',
    'request-2',
    'request-3',
    'disconnect',
  ])
})
for (const reason of ['revision', 'incarnation', 'state', 'unknown-create'])
  test(
    'preserves unresolved ' + reason + ' and still closes resources',
    async () => {
      const { resources, closed } = fixture()
      resources.absent = true
      if (reason === 'unknown-create') resources.uncertain = true
      else resources.accept({ ...row(), status: 201 })
      resources.request = async ({ method = 'GET' } = {}) => {
        assert.equal(method, 'GET', 'Never delete unexpected state')
        const value = row(reason === 'revision' ? 2 : 1)
        if (reason === 'incarnation') value.document.saved_id = 'someone-else'
        if (reason === 'state')
          value.document.display_name = 'Changed elsewhere'
        return value
      }
      assert.equal((await resources.cleanup()).length, 1)
      assert.deepEqual(closed, ['context', 'disconnect'])
    }
  )
