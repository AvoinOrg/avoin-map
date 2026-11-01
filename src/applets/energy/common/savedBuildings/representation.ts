import {
  fetchHvacCatalog,
  HvacCatalogContractError,
  type HvacCatalog,
} from './hvacCatalog'
import type { SavedBuildingsScope } from './lifecycle'

// Shared by owner queries and the creation controller; lifetime is fenced by
// the private session scope + API. Never downgrade an observed v3 capability.
export class PersonalRepresentation {
  version: 2 | 3 | null = null
  catalog: HvacCatalog | null = null
  blocked = false
  status: 'loading' | 'available' | 'legacy' | 'unavailable' = 'loading'
  private pending: Promise<2 | 3> | null = null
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
  observeV3 = () => {
    this.version = 3
    this.emit()
  }
  resolve = (retry = false): Promise<2 | 3> => {
    if (this.pending) return this.pending
    if (!retry && this.version !== null && !this.blocked)
      return Promise.resolve(this.version)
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
        if (!catalog && this.version === 3)
          throw new HvacCatalogContractError('Incompatible HVAC capability')
        this.blocked = false
        this.catalog = catalog
        this.version = catalog ? 3 : 2
        this.status = catalog ? 'available' : 'legacy'
        return this.version
      } catch (error) {
        lease.assertCurrent()
        this.catalog = null
        this.status = 'unavailable'
        this.blocked = error instanceof HvacCatalogContractError
        // A transient catalog outage cannot block known v3 numerical/clear edits.
        if (this.version === 3 && !this.blocked) return 3
        throw new Error('Personal representation unavailable')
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
