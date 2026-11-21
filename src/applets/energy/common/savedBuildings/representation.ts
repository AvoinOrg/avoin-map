import {
  fetchHvacCatalog,
  HvacCatalogContractError,
  type HvacCatalog,
} from './hvacCatalog'
import type { SavedBuildingsScope } from './lifecycle'

export const PERSONAL_SCHEMA_VERSION = 5 as const

// Shared catalog state for the creation controller; lifetime is fenced by the
// private session scope + API. Catalog discovery never selects the envelope.
export class PersonalRepresentation {
  catalog: HvacCatalog | null = null
  blocked = false
  status: 'loading' | 'available' | 'legacy' | 'incompatible' | 'unavailable' =
    'loading'
  private pending: Promise<void> | null = null
  private listeners = new Set<() => void>()
  private generation = 0
  constructor(
    private scope: SavedBuildingsScope,
    private origin: string
  ) {}
  subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }
  getVersion = () => this.generation
  private emit = () => {
    this.generation++
    this.listeners.forEach((listener) => listener())
  }
  loadCatalog = (retry = false): Promise<void> => {
    if (this.pending) return this.pending
    if (!retry && this.status !== 'loading') return Promise.resolve()
    const lease = this.scope.lease(),
      abort = new AbortController()
    const off = this.scope.onClear(() => abort.abort())
    const timer = setTimeout(() => abort.abort(), 15000)
    this.status = 'loading'
    this.emit()
    this.pending = (async () => {
      try {
        const catalog = await fetchHvacCatalog({
          origin: this.origin,
          signal: abort.signal,
        })
        lease.assertCurrent()
        this.catalog = catalog
        this.blocked = catalog === null
        this.status = catalog ? 'available' : 'legacy'
      } catch (error) {
        lease.assertCurrent()
        this.catalog = null
        if (error instanceof HvacCatalogContractError) this.blocked = true
        this.status = this.blocked ? 'incompatible' : 'unavailable'
      } finally {
        clearTimeout(timer)
        off()
        this.pending = null
        this.emit()
      }
    })()
    return this.pending
  }
}
const policies = new WeakMap<
  SavedBuildingsScope,
  Map<string, PersonalRepresentation>
>()
export const personalRepresentation = (
  scope: SavedBuildingsScope,
  origin: string
) => {
  let origins = policies.get(scope)
  if (!origins) {
    origins = new Map()
    policies.set(scope, origins)
  }
  let policy = origins.get(origin)
  if (!policy) {
    policy = new PersonalRepresentation(scope, origin)
    origins.set(origin, policy)
  }
  return policy
}
