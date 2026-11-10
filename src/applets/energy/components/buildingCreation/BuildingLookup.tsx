import {
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  type Ref,
} from 'react'
import { Input } from '@base-ui/react/input'
import { useTranslate } from '@tolgee/react'
import { Box } from '#/common/style/theme'
import { Button } from '#/components/common/Button'
import { Search } from '#/components/icons'
import TText from '#/components/common/TText'
import { searchBuildings } from '#/common/search/unifiedSearch/client'
import { SearchError, validQuery } from '#/common/search/unifiedSearch/contract'
import type {
  BuildingProbe,
  CategoryState,
  BuildingResult,
  SearchPage,
  SearchQuery,
} from '#/common/search/unifiedSearch/types'

const Copy = ({ name, count }: { name: string; count?: number }) => (
  <TText
    ns="energiakartta"
    keyName={`creation.lookup.${name}`}
    params={count === undefined ? undefined : { count }}
  />
)
const Coverage = ({
  categories,
  probe,
}: {
  categories: CategoryState[]
  probe?: BuildingProbe
}) => (
  <details>
    <summary>
      <Copy name="coverage" />
    </summary>
    {categories.map((category) => (
      <Box key={category.category}>
        <Box>
          {category.state} / {category.coverage.enumeration} /{' '}
          {category.coverage.building_coverage?.scope ?? 'unavailable'}
        </Box>
        {category.coverage.building_coverage?.sources.map((source) => (
          <Box key={source.source}>
            {source.source}: {probe ? source.modes[probe] : ''}
            {source.omissions.map((text, i) => (
              <Box key={i}>{text}</Box>
            ))}
          </Box>
        ))}
        {category.coverage.building_coverage?.omissions.map((text, i) => (
          <Box key={i}>{text}</Box>
        ))}
      </Box>
    ))}
  </details>
)
export const BuildingLookup = ({
  onChoose,
  onInvalidate,
  scope,
  ref,
}: {
  onChoose: (candidate: BuildingResult, current: () => boolean) => Promise<void>
  onInvalidate: () => void
  scope: unknown
  ref?: Ref<{ retire: () => void }>
}) => {
  const { t } = useTranslate('energiakartta')
  const [values, setValues] = useState<Record<BuildingProbe, string>>({
    address: '',
    property_identifier: '',
    permanent_building_identifier: '',
  })
  const [identifier, setIdentifier] = useState<BuildingProbe>(
    'property_identifier'
  )
  const [page, setPage] = useState<SearchPage | null>(null)
  const [query, setQuery] = useState<SearchQuery | null>(null)
  const [loading, setLoading] = useState(false)
  const [failedSources, setFailedSources] = useState<CategoryState[]>([])
  const [error, setError] = useState<string | null>(null)
  const generation = useRef(0)
  const request = useRef<AbortController | null>(null)
  const inputs = useRef<
    Partial<Record<BuildingProbe, HTMLInputElement | null>>
  >({})
  const retire = () => {
    generation.current++
    request.current?.abort()
    setLoading(false)
    setPage(null)
    setError(null)
    setFailedSources([])
  }
  useImperativeHandle(ref, () => ({ retire }))
  const invalidate = () => {
    retire()
    onInvalidate()
  }
  useEffect(() => {
    invalidate()
    return () => {
      invalidate()
    }
    // Scope is the session/controller incarnation, not the current draft version.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scope])
  const search = async (selected: SearchQuery, previous?: SearchPage) => {
    invalidate()
    setQuery(selected)
    if (!validQuery(selected)) {
      setError(`validation.${selected.probe}`)
      inputs.current[selected.probe]?.focus()
      return
    }
    const id = generation.current
    const abort = new AbortController()
    request.current = abort
    setLoading(true)
    try {
      const next = await searchBuildings({
        query: selected,
        previous,
        signal: abort.signal,
      })
      if (generation.current !== id) return
      setPage(next)
    } catch (failure) {
      if (generation.current !== id) return
      const code = failure instanceof SearchError ? failure.code : 'unavailable'
      if (failure instanceof SearchError) setFailedSources(failure.categories)
      setError(
        [
          'cursor_invalid',
          'cursor_expired',
          'cursor_query_changed',
          'context_stale',
        ].includes(code)
          ? 'cursor'
          : [
                'network',
                'deadline',
                'contract',
                'busy',
                'throttled',
                'unsupported_query',
              ].includes(code)
            ? code
            : 'unavailable'
      )
    } finally {
      if (generation.current === id) setLoading(false)
    }
  }
  const entry = (probe: BuildingProbe) => (
    <Box
      sx={{
        '& input': {
          width: '100%',
          minWidth: 0,
          boxSizing: 'border-box',
          border: 0,
          bgcolor: 'transparent',
          borderRadius: '10px',
          px: 1.5,
          py: 0,
          font: 'inherit',
          letterSpacing: '1.5px',
          height: 32,
          '&:focus-visible': { outline: '2px solid #0e6145', outlineOffset: 2 },
        },
      }}
    >
      <Box sx={{ minHeight: 32, display: 'flex', alignItems: 'center' }}>
        <Box
          sx={{
            display: 'flex',
            alignItems: 'center',
            width: '100%',
            height: 20,
            bgcolor: '#fff',
            border: '0.5px solid #a0a0a0',
            borderRadius: '10px',
            boxShadow: 'inset 0px 1px 2px rgba(214,214,214,0.3)',
          }}
        >
          <Input
            id={`energy-lookup-${probe}`}
            ref={(node: HTMLInputElement | null) => {
              inputs.current[probe] = node
            }}
            type="text"
            inputMode={probe === 'property_identifier' ? 'numeric' : 'text'}
            autoComplete="off"
            spellCheck={false}
            aria-label={t(`creation.lookup.${probe}`)}
            placeholder={t(`creation.lookup.${probe}`)}
            value={values[probe]}
            aria-describedby={`energy-lookup-hint-${probe}`}
            onChange={(event) => {
              invalidate()
              setValues({ ...values, [probe]: event.target.value })
            }}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault()
                void search({ probe, text: values[probe] })
              }
            }}
          />
          <Button
            onClick={() => void search({ probe, text: values[probe] })}
            aria-label={t(`creation.lookup.search.${probe}`)}
            sx={{ minWidth: 32, width: 32, minHeight: 32, p: 0, flexShrink: 0 }}
          >
            <Search aria-hidden sx={{ width: 14, height: 14 }} />
          </Button>
        </Box>
      </Box>
      <Box id={`energy-lookup-hint-${probe}`} sx={{ color: '#555' }}>
        <Copy name={`hint.${probe}`} />
      </Box>
    </Box>
  )
  return (
    <Box
      data-testid="building-lookup"
      sx={{
        overflowWrap: 'anywhere',
        '& button, & select': {
          font: 'inherit',
          letterSpacing: 'inherit',
          lineHeight: 'inherit',
          minHeight: 32,
        },
      }}
    >
      {entry('address')}
      <Box
        sx={{
          '&& select': {
            display: 'block',
            maxWidth: '100%',
            border: 0,
            p: 0,
            bgcolor: 'transparent',
            color: '#555',
            minHeight: 20,
            '&:focus-visible': { outline: '2px solid #0e6145', outlineOffset: 2 },
          },
        }}
      >
        <select
          id="energy-identifier-mode"
          aria-label={t('creation.lookup.identifier_type')}
          value={identifier}
          onChange={(e) => {
            invalidate()
            setIdentifier(e.target.value as BuildingProbe)
          }}
        >
          <option value="property_identifier">
            {t('creation.lookup.property_identifier')}
          </option>
          <option value="permanent_building_identifier">
            {t('creation.lookup.permanent_building_identifier')}
          </option>
        </select>
      </Box>
      {entry(identifier)}
      {loading && (
        <Box role="status">
          <Copy name="loading" />
        </Box>
      )}
      {error && (
        <Box role="alert">
          <Copy name={`error.${error}`} />
        </Box>
      )}
      {failedSources.length > 0 && (
        <Coverage categories={failedSources} probe={query?.probe} />
      )}
      {page && (
        <>
          <Box role="status">
            <Copy
              name={
                page.results.length
                  ? 'count'
                  : page.outcome === 'no_match_in_scope'
                    ? 'no_match'
                    : 'incomplete'
              }
              count={page.results.length}
            />
          </Box>
          <Box>
            <Copy name="bounded" />
          </Box>
          <Coverage categories={page.categories} probe={query?.probe} />
          <Box component="ul" sx={{ listStyle: 'none', p: 0, m: 0 }}>
            {page.results.map((candidate) => (
              <Box component="li" key={candidate.building_key} sx={{ my: 1 }}>
                <Button
                  sx={{
                    display: 'block',
                    textAlign: 'left',
                    width: '100%',
                    border: '0.5px solid #0e6145',
                    borderRadius: '10px',
                    p: 1,
                    overflowWrap: 'anywhere',
                  }}
                  onClick={() => {
                    const id = generation.current
                    void onChoose(candidate, () => id === generation.current)
                  }}
                >
                  <Box component="strong">{candidate.label.text}</Box>
                  <Box>{candidate.building_key}</Box>
                  <Box>
                    {candidate.source} / {candidate.building.anchors.join(', ')}{' '}
                    / {candidate.label.language ?? candidate.label.availability}
                  </Box>
                  <Copy name="choose" />
                </Button>
              </Box>
            ))}
          </Box>
          {page.attribution.map((a, index) => (
            <Box key={index}>
              {a.text}
              {a.license_references.length
                ? ` (${a.license_references.join(', ')})`
                : ''}
            </Box>
          ))}
          {page.pagination.has_more && (
            <Button onClick={() => query && void search(query, page)}>
              <Copy name="next" />
            </Button>
          )}
        </>
      )}
      {(page || loading || error) && (
        <Button
          onClick={() => {
            const probe = query?.probe
            invalidate()
            if (probe) inputs.current[probe]?.focus()
          }}
        >
          <Copy name="cancel" />
        </Button>
      )}
      {error && query && (
        <Button
          onClick={() => {
            inputs.current[query.probe]?.focus()
            invalidate()
          }}
        >
          <Copy name="refine" />
        </Button>
      )}
    </Box>
  )
}
