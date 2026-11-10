import {
  createSearchRequest,
  decodeSearchError,
  decodeSearchPage,
  SearchError,
} from './contract'
import type { SearchPage, SearchQuery } from './types'

export const BUILDING_SEARCH_ENDPOINT = 'https://geosearch.avoin.org/v1/search'
const MAX_BYTES = 512 * 1024
// Bound the stream before parsing; provider errors never escape as raw bodies/URLs.
const readJson = async (response: Response) => {
  if (!response.body) throw new SearchError('contract')
  const reader = response.body.getReader()
  const chunks: Uint8Array[] = []
  let size = 0
  try {
    while (true) {
      const { value, done } = await reader.read()
      if (done) break
      size += value.byteLength
      if (size > MAX_BYTES) throw new SearchError('response_bound')
      chunks.push(value)
    }
    const bytes = new Uint8Array(size)
    let offset = 0
    for (const chunk of chunks) {
      bytes.set(chunk, offset)
      offset += chunk.byteLength
    }
    return JSON.parse(
      new TextDecoder('utf-8', { fatal: true }).decode(bytes)
    ) as unknown
  } finally {
    await reader.cancel().catch(() => {})
  }
}
export const searchBuildings = async ({
  query,
  previous,
  signal,
}: {
  query: SearchQuery
  previous?: SearchPage
  signal: AbortSignal
}) => {
  const request = createSearchRequest(
    query,
    previous?.pagination.next_cursor ?? null
  )
  if (previous && !previous.pagination.has_more)
    throw new SearchError('cursor_invalid')
  const params = new URLSearchParams({
    contract: request.contract_version,
    text: request.text,
    categories: 'buildings',
    datasets: 'energy-buildings',
    probes: query.probe,
    lang: 'fi',
    limit: String(request.effective.limit),
  })
  if (request.cursor !== null) params.set('cursor', request.cursor)
  const abort = new AbortController()
  const cancel = () => abort.abort()
  signal.addEventListener('abort', cancel, { once: true })
  if (signal.aborted) cancel()
  const timeout = setTimeout(cancel, 15_000)
  try {
    const response = await fetch(`${BUILDING_SEARCH_ENDPOINT}?${params}`, {
      method: 'GET',
      signal: abort.signal,
      credentials: 'omit',
      cache: 'no-store',
      redirect: 'error',
      referrerPolicy: 'no-referrer',
      headers: { Accept: 'application/json' },
    })
    const value = await readJson(response)
    if (response.status !== 200) throw decodeSearchError(value)
    return decodeSearchPage({ value, request, previous })
  } catch (error) {
    if (error instanceof SearchError) throw error
    throw new SearchError(abort.signal.aborted ? 'deadline' : 'network')
  } finally {
    clearTimeout(timeout)
    signal.removeEventListener('abort', cancel)
  }
}
