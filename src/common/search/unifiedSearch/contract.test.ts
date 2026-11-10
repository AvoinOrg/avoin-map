/** @jest-environment node */
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { searchFixture } from '../../../../utils/test/energyCreation/searchFixture'
import {
  createSearchRequest,
  decodeSearchPage,
  validQuery,
  validText,
} from './contract'
import { searchBuildings } from './client'

const query = { probe: 'address' as const, text: 'Koekatu 1' }
const decode = (value: unknown) =>
  decodeSearchPage({ value, request: createSearchRequest(query) })
test('both exact provider schemas stay pinned', () => {
  for (const [name, hash] of [
    [
      'unified-search-v1',
      '569c0b948bcab61bac76f3ee035316b9c85f41e37b5e2111a04492ffc48b094c',
    ],
    [
      'canonical-search-v1',
      'c55afa529f335428b4f4f11d43b738be657450bf19075cd7586d6774238e1250',
    ],
  ])
    expect(
      createHash('sha256')
        .update(readFileSync(`${__dirname}/${name}.schema.json`))
        .digest('hex')
    ).toBe(hash)
})
test('exact identifiers, text byte/control/surrogate rules and separate validation', () => {
  expect(
    validQuery({ probe: 'property_identifier', text: '00123456789012' })
  ).toBe(true)
  for (const text of [
    '00000000000000',
    '123456789012',
    ' 00123456789012',
    '00123456789012 ',
  ])
    expect(validQuery({ probe: 'property_identifier', text })).toBe(false)
  expect(
    createSearchRequest({
      probe: 'permanent_building_identifier',
      text: ' 00Å/% ',
    }).text
  ).toBe(' 00Å/% ')
  for (const text of ['\u0000', '\ud800', '\n', 'å'.repeat(129), '  '])
    expect(
      validText({ minBytes: 1, maxBytes: 256, nonblank: true }, text)
    ).toBe(false)
  expect(validQuery({ probe: 'address', text: 'Å 12' })).toBe(true)
  expect(validQuery({ probe: 'address', text: '12' })).toBe(false)
})
test('keeps exact keys, rank/order, explicit choice and null/live-source coverage', () => {
  const page = searchFixture()
  page.categories[0].coverage.enumeration = 'bounded_window'
  page.categories[0].coverage.generation = null
  page.categories[0].coverage.building_coverage!.scope = 'live_source'
  // Live coverage has the same source shape and unknown completeness.
  for (const r of page.results) r.generation = null
  const result = decode(page)
  expect(result.results.map((r) => r.building_key)).toEqual(
    page.results.map((r) => r.building_key)
  )
  expect(new Set(result.results.map((r) => r.building_key)).size).toBe(
    page.results.length
  )
})
test.each([
  (p: ReturnType<typeof searchFixture>) => {
    Object.assign(p, { extra: true })
  },
  (p: ReturnType<typeof searchFixture>) => {
    p.effective.probes = ['property_identifier']
  },
  (p: ReturnType<typeof searchFixture>) => {
    p.effective.focus = { lat: 1, lon: 2 } as never
  },
  (p: ReturnType<typeof searchFixture>) => {
    p.results[0].requires_canonical_confirmation = false as true
  },
  (p: ReturnType<typeof searchFixture>) => {
    p.results[0].building_key = '\ud800'
  },
  (p: ReturnType<typeof searchFixture>) => {
    p.pagination.offset = 1
  },
  (p: ReturnType<typeof searchFixture>) => {
    p.results[0].label.requested_language = 'sv' as 'fi'
  },
  (p: ReturnType<typeof searchFixture>) => {
    p.results[0].building.property.value = '123'
  },
])('fails closed on schema or dispatched-scope mismatch %#', (change) => {
  const page = searchFixture()
  change(page)
  expect(() => decode(page)).toThrow('contract')
})
test('continuation repeats frozen context, options, coverage and offset', () => {
  const previous = searchFixture()
  previous.pagination = {
    limit: 20,
    offset: 0,
    total_retained: 21,
    has_more: true,
    next_cursor: 'opaque.cursor',
  }
  previous.results = Array.from({ length: 20 }, (_, i) => ({
    ...previous.results[0],
    building_key: `synthetic-${i}`,
    identity: {
      namespace: 'energy-building-key',
      id: `synthetic-${i}`,
      part: null,
    },
  }))
  const page = searchFixture()
  page.context = previous.context
  page.results = [
    {
      ...page.results[0],
      building_key: 'synthetic-last',
      identity: {
        namespace: 'energy-building-key',
        id: 'synthetic-last',
        part: null,
      },
    },
  ]
  page.pagination = {
    limit: 20,
    offset: 20,
    total_retained: 21,
    has_more: false,
    next_cursor: null,
  }
  const request = createSearchRequest(query, 'opaque.cursor')
  expect(decodeSearchPage({ value: page, request, previous })).toBe(page)
  page.context = { ...page.context, id: 'a'.repeat(32) }
  expect(() => decodeSearchPage({ value: page, request, previous })).toThrow(
    'contract'
  )
})
test('anonymous bounded GET encodes exact input once and never retries', async () => {
  const original = global.fetch
  const input = {
    probe: 'permanent_building_identifier' as const,
    text: ' 00Å/% ',
  }
  const page = searchFixture(input)
  global.fetch = jest.fn().mockResolvedValue(new Response(JSON.stringify(page)))
  try {
    await searchBuildings({
      query: input,
      signal: new AbortController().signal,
    })
    const [url, options] = jest.mocked(fetch).mock.calls[0]
    expect(new URL(String(url)).searchParams.get('text')).toBe(input.text)
    expect(options).toMatchObject({
      method: 'GET',
      credentials: 'omit',
      cache: 'no-store',
      redirect: 'error',
      referrerPolicy: 'no-referrer',
      headers: { Accept: 'application/json' },
    })
    jest
      .mocked(fetch)
      .mockResolvedValueOnce(new Response(' '.repeat(512 * 1024 + 1)))
    await expect(
      searchBuildings({ query, signal: new AbortController().signal })
    ).rejects.toMatchObject({ code: 'response_bound' })
    jest
      .mocked(fetch)
      .mockRejectedValueOnce(new Error('sensitive provider URL'))
    await expect(
      searchBuildings({ query, signal: new AbortController().signal })
    ).rejects.toThrow('Building search: network')
    expect(fetch).toHaveBeenCalledTimes(3)
  } finally {
    global.fetch = original
  }
})
