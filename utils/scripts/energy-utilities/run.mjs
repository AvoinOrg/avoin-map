import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdir, readFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { readServingTree, servingTreePath } from '../../config/startServingTree.mjs'
import { normalAcceptanceWrites } from './admission.mjs'
import { privateJson } from './resources.mjs'

export const candidateOptions = {
  'candidate-commit': { type: 'string' },
  'candidate-tree': { type: 'string' },
}

export const verifyAcceptanceCheckout = async ({
  values,
  feature,
  base,
  cwd = process.cwd(),
  control = '/workspace/project/.codex-orch',
}) => {
  const git = (...args) =>
    execFileSync('git', args, { cwd, encoding: 'utf8' }).trim()
  const branch = git('branch', '--show-current')
  const commit = git('rev-parse', 'HEAD')
  const tree = git('rev-parse', 'HEAD^{tree}')
  const expectedCommit = values['candidate-commit']
  const expectedTree = values['candidate-tree']
  if (expectedCommit !== undefined || expectedTree !== undefined) {
    assert.match(expectedCommit ?? '', /^[0-9a-f]{40}$/)
    assert.match(expectedTree ?? '', /^[0-9a-f]{40}$/)
    assert.equal(branch, '', 'Exact review requires a detached checkout')
    assert.equal(commit, expectedCommit, 'Candidate commit mismatch')
    assert.equal(tree, expectedTree, 'Candidate tree mismatch')
    assert.equal(
      git('status', '--porcelain', '--untracked-files=all'),
      '',
      'Candidate checkout is dirty'
    )
  } else {
    assert.equal(branch, 'energiakartta', 'Branch mismatch')
  }
  const record = await readFile(
    join(control, 'features', feature, 'branch-selection.md'),
    'utf8'
  )
  assert(
    record.includes('- Selected branch: `energiakartta`'),
    'Recorded branch mismatch'
  )
  assert(
    record.includes('- Initial base commit: `' + base + '`'),
    'Historical branch base mismatch'
  )
  return {
    branch: branch || 'detached',
    destination_branch: 'energiakartta',
    frontend_commit: commit,
    frontend_tree: tree,
    recorded_base: base,
  }
}

export const servedModules = [
  'src/applets/energy/pages/EnergyBuildingCreationPage.tsx',
  'src/applets/energy/pages/EnergySavedBuildingPage.tsx',
  'src/applets/energy/components/buildingCreation/UtilitiesForm.tsx',
  'src/applets/energy/common/buildingCreation/client.ts',
  'src/applets/energy/common/buildingCreation/config.ts',
  'src/applets/energy/common/buildingCreation/controller.ts',
  'src/applets/energy/common/buildingCreation/utilities/model.ts',
  'src/applets/energy/common/savedBuildings/SavedBuildingsProvider.tsx',
  'src/applets/energy/common/savedBuildings/client.ts',
  'src/applets/energy/common/savedBuildings/lifecycle.ts',
  'src/applets/energy/common/savedBuildings/queries.ts',
  'src/applets/energy/common/savedBuildings/representation.ts',
  'src/applets/energy/components/renovation/useEffectiveRenovationInput.ts',
  'src/common/auth/client.tsx',
]

const readServedSources = (page, paths) =>
  page.evaluate(async (modules) => {
    return Object.fromEntries(
      await Promise.all(
        modules.map(async (path) => {
          const response = await fetch('/' + path, {
            credentials: 'omit',
            redirect: 'error',
            cache: 'no-store',
            signal: AbortSignal.timeout(15_000),
          })
          if (!response.ok) throw new Error('Served module unavailable')
          const code = await response.text()
          const map = code.match(
            /sourceMappingURL=data:application\/json[^,]*;base64,([\w+/=]+)\s*$/
          )
          if (!map) throw new Error('Served module has no Vite source map')
          const { sources, sourcesContent } = JSON.parse(
            new TextDecoder().decode(
              Uint8Array.from(atob(map[1]), (c) => c.charCodeAt(0))
            )
          )
          const index = sources.indexOf(path.split('/').at(-1))
          if (typeof sourcesContent?.[index] !== 'string')
            throw new Error('Served module source unavailable')
          const hash = await crypto.subtle.digest(
            'SHA-256',
            new TextEncoder().encode(sourcesContent[index])
          )
          return [
            path,
            Array.from(new Uint8Array(hash), (byte) =>
              byte.toString(16).padStart(2, '0')
            ).join(''),
          ]
        })
      )
    )
  }, paths)

const readServedTree = (page) =>
  page.evaluate(async (path) => {
    const response = await fetch(path, {
      credentials: 'omit',
      redirect: 'error',
      cache: 'no-store',
      signal: AbortSignal.timeout(15_000),
    })
    if (response.status !== 200 || response.headers.get('cache-control') !== 'no-store')
      throw new Error('Serving checkout identity unavailable')
    return response.json()
  }, servingTreePath)

export const prepareAcceptanceEntry = async (
  options,
  { readSources = readServedSources, readTree = readServedTree, reservation } = {}
) => {
  const { values, cwd = process.cwd() } = options
  const checkout = await verifyAcceptanceCheckout(options)
  const expectedTree = await readServingTree(cwd)
  assert.equal(expectedTree.commit, checkout.frontend_commit)
  assert.equal(expectedTree.tree, checkout.frontend_tree)
  const expected = Object.fromEntries(
    await Promise.all(
      servedModules.map(async (path) => [
        path,
        createHash('sha256')
          .update(await readFile(join(cwd, path)))
          .digest('hex'),
      ])
    )
  )
  await mkdir(resolve(cwd, values['output-dir']), { mode: 0o700 })
  const admit = async ({ guard, page, app, token }) => {
    assert.equal(new URL(page.url()).origin, app)
    const served = await readSources(page, servedModules)
    for (const path of servedModules)
      assert(
        served[path] === expected[path],
        'Served frontend differs at ' + path
      )
    assert.deepEqual(
      await readTree(page),
      expectedTree,
      'Serving checkout tree differs from runner checkout'
    )
    await guard.claim(token)
    return { ...expectedTree, modules: expected }
  }
  return {
    checkout,
    admit,
    createGuard: (options) => normalAcceptanceWrites(options, reservation),
  }
}

export const prepareUtilitiesEntry = (options, io) =>
  prepareAcceptanceEntry(
    {
      ...options,
      feature: 'F107.7-electricity-water-form',
      base: '434b6dbf37483f25898d923ad41ecc22ad7ed743',
    },
    io
  )

export const prepareSourceSessionEntry = (options, io) =>
  prepareAcceptanceEntry(
    {
      ...options,
      feature: 'F107.3.2-live-auth-and-owner-collection-acceptance',
      base: '95e24d757fef470103b2037576641e79f294e497',
    },
    io
  )

const backend = 'e774c45a3e7326fd23072357259c08820ea01074'
export const qualifyNormalV5 = async ({ runtimeDir, api }) => {
  const activation = await privateJson(
    join(runtimeDir, '../f003-sandbox-state/local-v5-20261111/activation.json')
  )
  assert.equal(activation.commit, backend)
  assert.equal(activation.revision, 'es0005_utilities_v5')
  assert.equal(activation.runtime_verified, true)
  const raw = execFileSync(
    'docker',
    [
      'inspect',
      '--format',
      '{{json .State.Running}} {{json .Mounts}}',
      'avoin-energy-local-sandbox-api',
    ],
    { encoding: 'utf8', timeout: 5000, stdio: ['ignore', 'pipe', 'ignore'] }
  ).trim()
  assert(raw.startsWith('true '), 'Pinned backend is not running')
  const mounts = JSON.parse(raw.slice(5))
  const expected = resolve(
    runtimeDir,
    'source-' + backend.slice(0, 7),
    'src'
  ).replace(/^\/host(?=\/)/, '')
  assert(
    mounts.some(
      (mount) =>
        mount.Destination === '/app/src' &&
        mount.Source === expected &&
        !mount.RW
    ),
    'Running API does not mount the reviewed source'
  )
  const ready = await fetch(api + '/readyz/state?personal_schema_version=5', {
    redirect: 'error',
    credentials: 'omit',
    cache: 'no-store',
    signal: AbortSignal.timeout(12_000),
  })
  assert.equal(ready.status, 200)
  assert.deepEqual(await ready.json(), { status: 'ready' })
  return backend
}

export const qualifyBrowserV5 = async ({
  page,
  browserApi,
  app,
  token,
  subject,
}) => {
  assert.equal(new URL(page.url()).origin, app)
  const current = await page.evaluate(
    async ({ origin, bearer, expectedSubject }) => {
      const { getBuildingApiOrigin } =
        await import('/src/applets/energy/common/savedBuildings/config.ts')
      const ready = await fetch(
        origin + '/readyz/state?personal_schema_version=5',
        {
          redirect: 'error',
          credentials: 'omit',
          cache: 'no-store',
        }
      )
      const binding = await fetch('/api/auth/verify-provider-binding', {
        method: 'POST',
        headers: {
          Authorization: 'Bearer ' + bearer,
          'Content-Type': 'application/json',
        },
        body: '{}',
        redirect: 'error',
        cache: 'no-store',
      })
      return {
        status: ready.status,
        origin: getBuildingApiOrigin(),
        url: ready.url,
        body: await ready.json(),
        bound:
          binding.status === 200 &&
          (await binding.json()).subject === expectedSubject,
      }
    },
    { origin: browserApi, bearer: token, expectedSubject: subject }
  )
  assert.deepEqual(current, {
    status: 200,
    origin: browserApi,
    url: browserApi + '/readyz/state?personal_schema_version=5',
    body: { status: 'ready' },
    bound: true,
  })
}

export const acceptanceRun = ({
  prepare,
  writeEvidence,
  release = () => {},
}) => {
  const startup = new AbortController()
  let acquisition
  let resources
  let finalization
  let failure
  const finish = () => {
    if (finalization) return finalization
    startup.abort(new Error('Runner is finalizing'))
    release()
    finalization = (async () => {
      const errors = []
      if (acquisition && !resources)
        try {
          // Acquisition owns its deadlines and rejects only after teardown.
          resources = await acquisition
        } catch {
          errors.push('Browser acquisition interrupted or unconfirmed')
        }
      if (resources) errors.push(...(await resources.cleanup()))
      await writeEvidence({ resources, errors, failure })
      return { errors, failure }
    })()
    return finalization
  }
  const signalHandlers = Object.fromEntries(
    Object.entries({ SIGINT: 130, SIGTERM: 143 }).map(([signal, code]) => [
      signal,
      () => {
        if (startup.signal.aborted) return
        failure = signal
        void finish()
          .finally(() => process.exit(code))
          .catch(() => {})
      },
    ])
  )
  for (const [signal, handler] of Object.entries(signalHandlers))
    process.on(signal, handler)
  return {
    start: async () => {
      startup.signal.throwIfAborted()
      acquisition = Promise.resolve().then(() => prepare(startup.signal))
      resources = await acquisition
      startup.signal.throwIfAborted()
      return resources
    },
    fail: (reason) => {
      if (startup.signal.aborted) return
      failure ??= reason
      void finish().catch(() => {})
    },
    finish,
    unregister: () => {
      for (const [signal, handler] of Object.entries(signalHandlers))
        process.removeListener(signal, handler)
    },
  }
}
