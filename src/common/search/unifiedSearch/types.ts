// Wire values are accepted only after the pinned closed schema validates them.
export type BuildingProbe =
  | 'address'
  | 'property_identifier'
  | 'permanent_building_identifier'
export type SearchQuery = { text: string; probe: BuildingProbe }
type RegistryEntry = {
  category: 'buildings'
  dataset: 'energy-buildings'
  source: 'energy'
  layer: 'building'
}
export type Effective = {
  selectors: {
    categories: ['buildings']
    datasets: ['energy-buildings']
    sources: null
    layers: null
  }
  eligible: RegistryEntry[]
  intent: 'typeahead'
  lang: 'fi'
  limit: number
  bbox: null
  countrycodes: ''
  focus: null
  probes: BuildingProbe[]
  filters: Record<string, never>
}
type Fact = { status: string; value: string | null }
export type BuildingResult = RegistryEntry & {
  identity: { namespace: string; id: string; part: number | null }
  building_key: string
  label: {
    text: string
    requested_language: 'fi'
    language: string | null
    availability: string
    fallback: boolean
  }
  geometry: GeoJSON.Point | GeoJSON.Polygon | GeoJSON.MultiPolygon | null
  bbox: [number, number, number, number] | null
  geometry_state: string
  ranking: {
    match_class: string
    token_overlap: number
    language_match: boolean
    spatial_relevance: number
  }
  provenance: {
    samples: { source: string; namespace: string }[]
    total: number
    omitted: number
  }
  requires_explicit_choice: true
  requires_canonical_confirmation: true
  generation: unknown
  building: {
    anchors: string[]
    permanent: Fact
    property: Fact
    identity_conflict: boolean
    identity_facts: unknown[]
    identity_fact_count: number
    identity_facts_omitted: number
    matches: { class: string }[]
    match_count: number
    matches_omitted: number
    relationship_conflict: boolean
    match_classes: string[]
  }
}
export type CategoryState = {
  category: 'buildings'
  datasets: ['energy-buildings']
  state: string
  code: string
  retry_after_ms: number | null
  coverage: {
    enumeration: string
    national_completeness: string
    effective_countrycodes: string
    effective_bbox: unknown
    generation: unknown
    building_coverage: {
      scope: string
      sources: {
        source: string
        modes: Record<BuildingProbe, string>
        omissions: string[]
      }[]
      omissions: string[]
    } | null
  }
}
export type SearchPage = {
  contract_version: 'unified-search-v1'
  ranking_policy: 'unified-rank-v1'
  effective: Effective
  datasets: {
    category: string
    dataset: string
    source: string
    layer: string
    availability: string
  }[]
  outcome: string
  results: BuildingResult[]
  categories: CategoryState[]
  attribution: {
    category: string
    text: string | null
    url: string | null
    license_references: string[]
  }[]
  context: {
    id: string
    created_at: string
    expires_at: string
    registry_version: string
  }
  pagination: {
    limit: number
    offset: number
    total_retained: number
    has_more: boolean
    next_cursor: string | null
  }
}
export type SearchRequest = {
  contract_version: 'unified-search-v1'
  text: string
  effective: Effective
  cursor: string | null
}
