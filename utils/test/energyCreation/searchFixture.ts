import template from './synthetic-search-page.json'
import { createSearchRequest } from '#/common/search/unifiedSearch/contract'
import type {
  SearchPage,
  SearchQuery,
} from '#/common/search/unifiedSearch/types'

// Producer's published synthetic example; no real query/key/source payload.
export const searchFixture = (
  query: SearchQuery = { probe: 'address', text: 'Koekatu 1' }
): SearchPage => {
  const page = JSON.parse(JSON.stringify(template)) as SearchPage
  page.effective = createSearchRequest(query).effective
  page.context.created_at = new Date().toISOString()
  page.context.expires_at = new Date(Date.now() + 240_000).toISOString()
  page.pagination = {
    limit: 20,
    offset: 0,
    total_retained: page.results.length,
    has_more: false,
    next_cursor: null,
  }
  return page
}
