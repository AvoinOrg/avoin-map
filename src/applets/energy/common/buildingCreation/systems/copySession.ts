import {
  CreationController,
  type DraftEntry,
} from 'applets/energy/common/buildingCreation/controller'
import type { PersonalValues } from 'applets/energy/common/buildingCreation/fields'
import { fetchSavedBuilding } from 'applets/energy/common/savedBuildings/client'
import {
  SavedBuildingError,
  type SavedBuildingErrorKind,
} from 'applets/energy/common/savedBuildings/errors'
import type { SavedBuildingSummary } from 'applets/energy/common/savedBuildings/schema'
import { PERSONAL_SCHEMA_VERSION } from 'applets/energy/common/savedBuildings/representation'
import { copyReplacesAnswers, projectSystemsCopy } from './copy'

type Ticket = {
  entry: DraftEntry
  source: SavedBuildingSummary
  abort: AbortController
}
export type CopyState =
  | { kind: 'idle' | 'stale' }
  | { kind: 'loading' | 'empty'; source: SavedBuildingSummary }
  | {
      kind: 'error'
      source: SavedBuildingSummary
      error: SavedBuildingErrorKind
    }
  | { kind: 'confirm'; source: SavedBuildingSummary; set: PersonalValues }
  | { kind: 'applied'; source: SavedBuildingSummary; entry: DraftEntry }

// One mounted optional shortcut, no source draft or write transport. Immutable
// entry identity fences edits (even edit/revert), baseline/recovery and saves.
export class SystemsCopySession {
  private state: CopyState = { kind: 'idle' }
  private ticket: Ticket | null = null
  private listeners = new Set<() => void>()
  private active = false
  constructor(
    readonly controller: CreationController,
    readonly key: string
  ) {}
  subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }
  getSnapshot = () => this.state
  private publish = (state: CopyState) => {
    this.state = state
    this.listeners.forEach((listener) => listener())
  }
  private available = () => {
    try {
      this.controller.scope.lease().assertCurrent()
      const entry = this.controller.get(this.key)
      return (
        !!entry &&
        ['absent', 'present'].includes(entry.baselineStatus) &&
        !['pending', 'conflict', 'outcome-unknown'].includes(entry.mutation) &&
        !!this.controller.registration('systems')?.available &&
        !this.controller.representation.blocked
      )
    } catch {
      return false
    }
  }
  canCopy = () => this.active && this.available()
  private current = (ticket: Ticket) =>
    this.canCopy() &&
    this.ticket === ticket &&
    !ticket.abort.signal.aborted &&
    this.controller.get(this.key) === ticket.entry
  connect = () => {
    this.active = true
    this.publish({ kind: 'idle' })
    const unsubscribe = this.controller.subscribe(() => {
      if (this.ticket && !this.current(this.ticket)) this.cancel('stale')
      else if (
        this.state.kind === 'applied' &&
        (!this.available() ||
          this.controller.get(this.key) !== this.state.entry)
      )
        this.cancel()
    })
    return () => {
      this.active = false
      unsubscribe()
      this.cancel()
    }
  }
  cancel = (kind: 'idle' | 'stale' = 'idle') => {
    this.ticket?.abort.abort()
    this.ticket = null
    this.publish({ kind })
  }
  choose = async (source: SavedBuildingSummary) => {
    this.cancel()
    if (!this.canCopy()) return
    const entry = this.controller.get(this.key)!
    if (
      source.building_key === this.key ||
      source.saved_id === entry.baseline?.document.saved_id
    )
      return
    const ticket: Ticket = { entry, source, abort: new AbortController() }
    this.ticket = ticket
    this.publish({ kind: 'loading', source })
    const timer = setTimeout(() => {
      if (this.ticket !== ticket) return
      const current = this.current(ticket)
      ticket.abort.abort()
      this.ticket = null
      this.publish(
        current
          ? { kind: 'error', source, error: 'unavailable' }
          : { kind: 'stale' }
      )
    }, 15000)
    try {
      const result = await this.controller.scope.read({
        id: `systems-copy:${crypto.randomUUID()}`,
        signal: ticket.abort.signal,
        run: (options) =>
          fetchSavedBuilding({
            ...options,
            origin: this.controller.origin,
            personalSchemaVersion: PERSONAL_SCHEMA_VERSION,
            buildingKey: source.building_key,
          }),
      })
      if (!this.current(ticket)) return
      if (
        result.document.building_key !== source.building_key ||
        result.document.saved_id !== source.saved_id ||
        result.document.revision < source.revision
      )
        throw new SavedBuildingError('contract')
      const set = projectSystemsCopy({
        document: result.document,
        destination: entry,
      })
      if (!Object.keys(set).length) {
        this.ticket = null
        this.publish({ kind: 'empty', source })
      } else if (copyReplacesAnswers({ entry, set }))
        this.publish({ kind: 'confirm', source, set })
      else this.apply(set)
    } catch (error) {
      // A deadline is a retryable read failure; cancellation/supersession never
      // publishes old errors, dialogs or success.
      if (
        this.ticket !== ticket ||
        !this.active ||
        this.controller.get(this.key) !== entry ||
        !this.available()
      )
        return
      this.ticket = null
      this.publish({
        kind: 'error',
        source,
        error: error instanceof SavedBuildingError ? error.kind : 'unavailable',
      })
    } finally {
      clearTimeout(timer)
    }
  }
  replace = () => {
    if (this.state.kind === 'confirm') this.apply(this.state.set)
  }
  private apply = (set: PersonalValues) => {
    const ticket = this.ticket
    if (!ticket || !this.current(ticket)) {
      this.cancel('stale')
      return
    }
    // Clear ticket before synchronous edit notification, then bind receipt to
    // the resulting destination entry. No await between guard and edit.
    this.ticket = null
    this.controller.editSection({
      key: this.key,
      section: 'systems',
      intent: { set },
    })
    this.publish({
      kind: 'applied',
      source: ticket.source,
      entry: this.controller.get(this.key)!,
    })
  }
}
