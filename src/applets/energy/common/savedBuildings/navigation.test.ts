import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  parseSearchWith,
  stringifySearchWith,
} from '@tanstack/react-router'
import {
  savedBuildingRouteOptions,
  validateSavedBuildingSearch,
} from './navigation'
import {
  collectAppRouteEntries,
  resolveAppRouteHref,
} from '#/common/navigation/appRouteLinks'
import {
  APP_ROUTE_KEYS,
  defineAppRouteStaticData,
} from '#/common/routing/routeMetadata'

it.each([
  '/\u0024locale/energy/saved-building',
  '/\u0024locale/saved-building',
])(
  'round-trips exact keys through real route metadata and router search serialization: %s',
  async (path) => {
    const root = createRootRoute()
    const route = createRoute({
      getParentRoute: () => root,
      path,
      validateSearch: validateSavedBuildingSearch,
      staticData: defineAppRouteStaticData({
        key: APP_ROUTE_KEYS.ENERGY_SAVED_BUILDING,
        appletNamespace: 'energy',
        variant: 'canonical',
      }),
    })
    const router = createRouter({
      routeTree: root.addChildren([route]),
      history: createMemoryHistory({ initialEntries: ['/fi/energy'] }),
    })
    const entries = collectAppRouteEntries(router.routesById)
    for (const locale of ['fi', 'en'])
      for (const key of [
        'a/b',
        'a/share',
        '%2F',
        'a?b#c+ d"',
        'Ää 🏠',
        '.',
        '..',
        '  spaced  ',
      ])
        for (const destination of [{}, { view: 'report' }] as const) {
          const options = savedBuildingRouteOptions({
            buildingKey: key,
            locale,
            ...destination,
          })
          const href = resolveAppRouteHref({
            router: router as never,
            entries,
            routeKey: options.routeKey,
            routeParams: { locale },
            search: options.search,
          })
          const expected = { building_key: key, ...destination }
          expect(href.startsWith('/' + locale + '/')).toBe(true)
          expect(
            validateSavedBuildingSearch(
              parseSearchWith(JSON.parse)(
                new URL(href, 'https://app.test').search
              )
            )
          ).toEqual(expected)
          expect(stringifySearchWith(JSON.stringify)(expected)).toBe(
            new URL(href, 'https://app.test').search
          )
        }
  }
)
it('rejects invalid/missing/non-string keys without echoing untrusted search', () => {
  for (const building_key of [
    undefined,
    null,
    12,
    [],
    {},
    '',
    'bad\nkey',
    'é'.repeat(129),
  ])
    expect(validateSavedBuildingSearch({ building_key })).toEqual({
      building_key: null,
    })
})

it('retains the existing Residents edit destination and discards incompatible search options', () => {
  const building_key = 'exact/key'
  expect(
    validateSavedBuildingSearch({
      building_key,
      section: 'property',
      focus: 'residents',
    })
  ).toEqual({ building_key, section: 'property', focus: 'residents' })
  expect(
    validateSavedBuildingSearch({
      building_key,
      section: 'systems',
      focus: 'residents',
    })
  ).toEqual({ building_key, section: 'systems' })
  expect(
    validateSavedBuildingSearch({
      building_key,
      view: ['report'],
      section: 'untrusted',
    })
  ).toEqual({ building_key })
  expect(
    validateSavedBuildingSearch({
      building_key,
      view: 'report',
      section: 'property',
    })
  ).toEqual({ building_key, view: 'report' })
})

it.each(['/$locale/energy/saved-buildings', '/$locale/saved-buildings'])(
  'builds the collection from route metadata in either build mode: %s',
  (path) => {
    const root = createRootRoute()
    const route = createRoute({
      getParentRoute: () => root,
      path,
      staticData: defineAppRouteStaticData({
        key: APP_ROUTE_KEYS.ENERGY_SAVED_BUILDINGS,
        appletNamespace: 'energy',
        variant: 'canonical',
      }),
    })
    const router = createRouter({
      routeTree: root.addChildren([route]),
      history: createMemoryHistory(),
    })
    for (const locale of ['fi', 'en']) {
      const href = resolveAppRouteHref({
        router: router as never,
        entries: collectAppRouteEntries(router.routesById),
        routeKey: APP_ROUTE_KEYS.ENERGY_SAVED_BUILDINGS,
        routeParams: { locale },
      })
      expect(href).toBe(path.replace('$locale', locale))
    }
  }
)
