/** @jest-environment node */
import { creationCandidate } from './selection'
const feature = (key?: unknown, id?: unknown) =>
  ({
    source: 'energymap_building_polygons',
    sourceLayer: 'energymap_building_polygons',
    properties: key === undefined ? {} : { building_key: key },
    id,
    layer: { id: 'rendered' },
  }) as never

test('requires an exact string property, never tile ID, numeric or address substitution', () => {
  for (const item of [
    feature(undefined, 'key'),
    feature(123),
    feature(''),
    feature('\u0000'),
    feature('x'.repeat(257)),
  ])
    expect(creationCandidate([item]).kind).toBe('invalid')
  for (const key of ['.', '..', 'a/b', 'a/share', '%?#', 'åäö', '00001'])
    expect(creationCandidate([feature(key, 999)])).toEqual({
      kind: 'candidate',
      key,
    })
  expect(creationCandidate([feature('a'), feature('b')]).kind).toBe('ambiguous')
  expect(creationCandidate([feature('a'), feature('a')])).toEqual({
    kind: 'candidate',
    key: 'a',
  })
  expect(creationCandidate([]).kind).toBe('empty')
})

test('the shared canonical lane fences both late success and late error after a newer selection', async () => {
  const { CanonicalSelectionLane } = await import('./selection')
  const { sourceBackedSavedBuilding } =
    await import('../savedBuildings/__fixtures__/documents')
  const canonical = sourceBackedSavedBuilding().base!
  let releaseA!: (response: Response) => void
  const original = global.fetch
  global.fetch = jest
    .fn()
    .mockImplementationOnce(
      () =>
        new Promise((done) => {
          releaseA = done
        })
    )
    .mockResolvedValueOnce(
      new Response(JSON.stringify({ ...canonical, building_key: 'B' }))
    )
  try {
    const lane = new CanonicalSelectionLane()
    const a = lane.select({ origin: 'http://local.test', buildingKey: 'A' })
    const b = lane.select({ origin: 'http://local.test', buildingKey: 'B' })
    expect(await b).toMatchObject({
      status: 'confirmed',
      canonical: { building_key: 'B' },
    })
    releaseA(new Response(JSON.stringify({ ...canonical, building_key: 'A' })))
    expect(await a).toEqual({ status: 'stale' })
    lane.clear()
  } finally {
    global.fetch = original
  }
})
