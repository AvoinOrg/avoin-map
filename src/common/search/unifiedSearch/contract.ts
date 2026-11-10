import Ajv2020 from 'ajv/dist/2020'
import { isEqual as same } from 'lodash-es'
import type { ValidateFunction } from 'ajv'
import unified from './unified-search-v1.schema.json'
import canonical from './canonical-search-v1.schema.json'
import type {
  BuildingProbe,
  CategoryState,
  SearchPage,
  SearchQuery,
  SearchRequest,
} from './types'

export class SearchError extends Error {
  constructor(
    readonly code: string,
    readonly categories: CategoryState[] = []
  ) {
    super(`Building search: ${code}`)
  }
}
export const validText = (
  rules: { minBytes: number; maxBytes: number; nonblank: boolean },
  text: string
) => {
  const bytes = new TextEncoder().encode(text).length
  return (
    bytes >= rules.minBytes &&
    bytes <= rules.maxBytes &&
    !/[\p{Cc}\p{Cs}]/u.test(text) &&
    (!rules.nonblank || /[^\p{White_Space}]/u.test(text))
  )
}
const ajv = new Ajv2020({
  strict: true,
  strictTypes: false,
  strictRequired: false,
})
ajv.addKeyword({
  keyword: 'x-text',
  type: 'string',
  schemaType: 'object',
  validate: validText,
})
ajv.addSchema(canonical)
ajv.addSchema(unified)
const schema = <T>(name: string) =>
  ajv.getSchema<T>(`${unified.$id}#/$defs/${name}`)! as ValidateFunction<T>
const requestSchema = schema<SearchRequest>('Request')
const pageSchema = schema<SearchPage>('Page')
const errorSchema = schema<{
  error: { code: string }
  categories: CategoryState[]
}>('Error')
const requireContract = (condition: boolean) => {
  if (!condition) throw new SearchError('contract')
}
const registry = {
  category: 'buildings',
  dataset: 'energy-buildings',
  source: 'energy',
  layer: 'building',
} as const
const eligible = (value: typeof registry) =>
  Object.entries(registry).every(
    ([k, v]) => value[k as keyof typeof registry] === v
  )
export const validQuery = ({ text, probe }: SearchQuery) => {
  if (!validText({ minBytes: 1, maxBytes: 512, nonblank: true }, text))
    return false
  if (probe === 'property_identifier')
    return /^[0-9]{14}$/.test(text) && text !== '00000000000000'
  if (probe === 'permanent_building_identifier')
    return new TextEncoder().encode(text).length <= 256
  return (text.match(/[\p{L}\p{N}]/gu) ?? []).length >= 3
}
export const createSearchRequest = (
  query: SearchQuery,
  cursor: string | null = null
): SearchRequest => {
  if (!validQuery(query)) throw new SearchError('validation')
  const request: SearchRequest = {
    contract_version: 'unified-search-v1',
    text: query.text,
    cursor,
    effective: {
      selectors: {
        categories: ['buildings'],
        datasets: ['energy-buildings'],
        sources: null,
        layers: null,
      },
      eligible: [registry],
      intent: 'typeahead',
      lang: 'fi',
      limit: 20,
      bbox: null,
      countrycodes: '',
      focus: null,
      probes: [query.probe],
      filters: {},
    },
  }
  if (!requestSchema(request)) throw new SearchError('validation')
  return request
}
export const decodeSearchError = (value: unknown) => {
  if (
    !errorSchema(value) ||
    !value.categories.every(
      (category) =>
        category.category === 'buildings' &&
        same(category.datasets, ['energy-buildings'])
    )
  )
    return new SearchError('contract')
  return new SearchError(value.error.code, value.categories)
}
export const decodeSearchPage = ({
  value,
  request,
  previous,
}: {
  value: unknown
  request: SearchRequest
  previous?: SearchPage
}): SearchPage => {
  if (!pageSchema(value)) throw new SearchError('contract')
  const page = value
  const { pagination: p } = page
  requireContract(same(page.effective, request.effective))
  const registryRows = [
    registry,
    {
      category: 'places',
      dataset: 'mml-nimisto',
      source: 'nls',
      layer: 'venue',
    },
    {
      category: 'estates',
      dataset: 'mml-estates',
      source: 'mml',
      layer: 'estate',
    },
    {
      category: 'geographic',
      dataset: 'geographic',
      source: 'nominatim',
      layer: 'location',
    },
  ]
  requireContract(
    page.datasets.length === 4 &&
      page.datasets.every((row, i) =>
        Object.entries(registryRows[i]).every(
          ([k, v]) => row[k as keyof typeof row] === v
        )
      )
  )
  requireContract(page.categories.length === 1)
  const category = page.categories[0]
  requireContract(
    category.category === 'buildings' &&
      same(category.datasets, ['energy-buildings'])
  )
  requireContract(
    category.coverage.effective_bbox === null &&
      category.coverage.effective_countrycodes === ''
  )
  const coverage = category.coverage.building_coverage
  if (coverage)
    requireContract(
      new Set(coverage.sources.map((s) => s.source)).size ===
        coverage.sources.length &&
        ['main', 'building', 'address'].every((s) =>
          coverage.sources.some((v) => v.source === s)
        )
    )
  requireContract(
    page.results.every(
      (r) =>
        eligible(r) &&
        r.label.requested_language === 'fi' &&
        r.identity.namespace === 'energy-building-key' &&
        r.identity.id === r.building_key &&
        r.identity.part === null &&
        same(r.generation, category.coverage.generation)
    )
  )
  if (['ok', 'no_match'].includes(category.state)) {
    requireContract(coverage !== null)
    if (category.coverage.generation === null)
      requireContract(
        coverage?.scope === 'live_source' &&
          category.coverage.enumeration === 'bounded_window' &&
          category.coverage.national_completeness === 'unknown'
      )
    else requireContract(coverage?.scope !== 'live_source')
  }
  requireContract(
    new Set(page.results.map((r) => r.building_key)).size ===
      page.results.length
  )
  requireContract(page.attribution.every((a) => a.category === 'buildings'))
  requireContract(
    p.limit === request.effective.limit &&
      page.results.length <= p.limit &&
      p.offset + page.results.length <= p.total_retained
  )
  requireContract(
    p.has_more === p.offset + page.results.length < p.total_retained &&
      p.has_more === (p.next_cursor !== null)
  )
  requireContract(!p.has_more || page.results.length === p.limit)
  requireContract(
    page.outcome !== 'no_match_in_scope' ||
      (p.total_retained === 0 && category.state === 'no_match')
  )
  requireContract(
    page.results.length === 0 || ['results', 'partial'].includes(page.outcome)
  )
  requireContract(page.results.length === 0 || category.state === 'ok')
  const created = Date.parse(page.context.created_at),
    expires = Date.parse(page.context.expires_at)
  requireContract(
    Number.isFinite(created) &&
      Number.isFinite(expires) &&
      expires > created &&
      expires - created <= 300_000 &&
      expires > Date.now()
  )
  if (previous) {
    requireContract(
      request.cursor !== null &&
        request.cursor === previous.pagination.next_cursor
    )
    requireContract(
      same(page.context, previous.context) &&
        same(page.effective, previous.effective) &&
        same(page.categories, previous.categories) &&
        same(page.datasets, previous.datasets) &&
        same(page.attribution, previous.attribution) &&
        page.outcome === previous.outcome
    )
    requireContract(
      p.total_retained === previous.pagination.total_retained &&
        p.offset === previous.pagination.offset + previous.results.length
    )
    requireContract(
      !page.results.some((r) =>
        previous.results.some((old) => old.building_key === r.building_key)
      )
    )
  } else requireContract(request.cursor === null && p.offset === 0)
  return page
}
export type { BuildingProbe }
