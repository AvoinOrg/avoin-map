import {
  RENOVATIONS_PATH,
  UTILITIES_PATH,
  UTILITY_FIELDS,
  changeUtility,
  submittedRenovationControl,
  utilityControl,
  utilityValue,
  type Utilities,
  type UtilitiesControl,
} from 'applets/energy/common/savedBuildings/utilities'
import {
  PERSONAL_SCHEMA_VERSION,
  personalRepresentation,
} from '../savedBuildings/representation'
import { SYSTEMS_PATH } from '../savedBuildings/hvac'
import {
  controlOwner,
  submittedControl,
  type ControlKey,
} from './systems/controls'
import { submittedUtilityControl } from './utilities/model'
import { fetchPurposeCatalog, type PurposeCatalog } from './property/catalog'
import type { AuthAccessTokenResult } from '#/common/auth/types'
import type { ComponentType } from 'react'
import type {
  OwnerObservation,
  SavedBuildingsScope,
} from '../savedBuildings/lifecycle'
import {
  ownerDigest,
  readOperation,
  withOperationLock,
  writeOperation,
  type OperationFence,
} from '../savedBuildings/operations'
import { ownerBuildingUrl, validateOwnerResult } from '../savedBuildings/client'
import {
  SavedBuildingError,
  hasUpstreamNoStore,
  ownerErrorCode,
  personalServiceFailure,
} from '../savedBuildings/errors'
import {
  CanonicalBuildingV1Schema,
  type CanonicalBuildingV1,
  type FieldProvenanceV1,
  type SavedBuilding,
} from '../savedBuildings/schema'
import {
  CreationError,
  statusKind,
  type AcceptedBuilding,
  type MutationRequest,
} from './client'
import {
  SECTION_IDS,
  encodeWriteBody,
  isWritablePath,
  nestValues,
  sameValue,
  validateValues,
  snapshotValues,
  writeFields as writeFieldsForErrors,
  type PersonalValues,
  type SectionId,
  type SectionIntent,
  type WritablePath,
} from './fields'

export type SectionRegistration = {
  id: SectionId
  paths: readonly WritablePath[]
  available: boolean
  writeAllowed?: () => boolean
  validate: (
    values: Readonly<PersonalValues>,
    entry: DraftEntry
  ) => readonly WritablePath[]
  completion?: (entry: DraftEntry) => {
    completeness: 'complete' | 'incomplete' | 'unavailable'
    missing_paths: readonly string[]
    unavailable_paths: readonly string[]
  }
  render: ComponentType<{
    buildingKey: string
    sectionId: SectionId
    onBack: () => void
    onCancel: () => void
    focusResidents?: boolean
  }>
}
export type DraftEntry = {
  buildingKey: string
  canonical: CanonicalBuildingV1 | null
  baselineStatus: 'loading' | 'absent' | 'present' | 'unavailable'
  baseline: AcceptedBuilding | null
  values: PersonalValues
  buffers?: Partial<Record<ControlKey, { raw: string; invalid: boolean }>>
  touched: Partial<Record<SectionId, boolean>>
  acceptedSections: Partial<Record<SectionId, boolean>>
  // Generation fences also identify explicit edits before the first owner read.
  // Once authoritative, dirty state follows value/presence and invalid buffers.
  edits: Partial<Record<WritablePath, number>>
  utilityEdits?: Partial<Record<UtilitiesControl, number>>
  utilityReset?: number
  utilityErrors?: Partial<Record<UtilitiesControl, number | null>>
  utilityAcknowledgment?: string
  observation?: OwnerObservation
  ownerReadPending?: boolean
  recoverySection?: SectionId
  recoveryObservation?: OwnerObservation
  recoveryPrevious?: PersonalValues
  recoveredAbsence?: boolean
  mutation:
    | 'idle'
    | 'pending'
    | 'accepted'
    | 'failed'
    | 'conflict'
    | 'outcome-unknown'
  error: CreationError | null
  reconciliation: AcceptedBuilding | 'absent' | null
}
type Operation = {
  section: SectionId
  request: MutationRequest
  intended: PersonalValues
  generations: DraftEntry['edits']
  utilityEdits: DraftEntry['utilityEdits']
  utilityReset: DraftEntry['utilityReset']
  dispatched: boolean
  fence?: OperationFence
  readGeneration?: number
  credentialVersion?: number
  receipt?: AcceptedBuilding
}
const personal = (document: SavedBuilding): PersonalValues =>
  snapshotValues({
    display_name: document.display_name,
    ...Object.fromEntries(
      Object.entries(document.overrides).map(([key, value]) => [
        `overrides.${key}`,
        value,
      ])
    ),
    ...Object.fromEntries(
      Object.entries(document.scenario_inputs).map(([key, value]) => [
        `scenario_inputs.${key}`,
        value,
      ])
    ),
  })
const baselineValues = (entry: DraftEntry) =>
  entry.baseline ? personal(entry.baseline.document) : { display_name: null }
const retainedUtilityErrors = (
  errors: DraftEntry['utilityErrors'],
  utilities: PersonalValues[typeof UTILITIES_PATH]
): DraftEntry['utilityErrors'] =>
  errors &&
  Object.fromEntries(
    UTILITY_FIELDS.flatMap((field) => {
      const control = utilityControl(field)
      const rejected = errors[control]
      return rejected !== undefined &&
        utilityValue(utilities, field) === rejected
        ? [[control, rejected]]
        : []
    })
  )
const mergeUtilityControlEdits = ({
  entry,
  current,
  buffers,
  operation,
  accepted = false,
}: {
  entry: DraftEntry
  current: Utilities | null | undefined
  buffers: NonNullable<DraftEntry['buffers']>
  operation?: Operation | null
  accepted?: boolean
}) => {
  const submitted = operation?.section === 'utilities' ? operation : null
  const duringWrite = (control: UtilitiesControl) =>
    !!submitted &&
    entry.utilityEdits?.[control] !== submitted.utilityEdits?.[control]
  const reset =
    !!entry.utilityReset &&
    (!accepted || entry.utilityReset !== submitted?.utilityReset)
  let utilities = current
  const draft = entry.values[UTILITIES_PATH]
  const previous = (entry.recoveryPrevious ?? baselineValues(entry))[
    UTILITIES_PATH
  ]
  if (reset) utilities = draft
  else if (
    !entry.utilityEdits &&
    (!accepted ||
      entry.edits[UTILITIES_PATH] !== submitted?.generations[UTILITIES_PATH])
  )
    utilities = draft
  for (const field of UTILITY_FIELDS) {
    const control = utilityControl(field)
    const buffer = buffers[control]
    if (!buffer || buffer.invalid) continue
    const value = utilityValue(draft, field)
    const reference =
      accepted || duringWrite(control)
        ? submitted?.intended[UTILITIES_PATH]
        : previous
    if (
      !reset &&
      ((accepted && !duringWrite(control)) ||
        value === utilityValue(reference, field) ||
        value === utilityValue(current, field))
    ) {
      delete buffers[control]
    } else if (!reset && value !== undefined) {
      utilities = changeUtility({ utilities, field, value })
    }
  }
  return {
    utilities,
    utilityReset:
      reset &&
      (accepted ||
        !sameValue({
          a: { [UTILITIES_PATH]: utilities },
          b: { [UTILITIES_PATH]: current },
          path: UTILITIES_PATH,
        }))
        ? entry.utilityReset
        : undefined,
  }
}
export const dirtyPaths = (
  entry: DraftEntry,
  paths: readonly WritablePath[] = Object.keys({
    ...entry.values,
    ...baselineValues(entry),
    ...entry.buffers,
    ...entry.edits,
  }) as WritablePath[]
) => {
  const baseline = baselineValues(entry)
  return [
    ...new Set(paths.map((path) => controlOwner(path as ControlKey))),
  ].filter(
    (path) =>
      (path === UTILITIES_PATH && entry.utilityReset !== undefined) ||
      Object.entries(entry.buffers ?? {}).some(
        ([key, buffer]) =>
          controlOwner(key as ControlKey) === path && buffer?.invalid
      ) ||
      // Until the first authoritative read, equality to provisional null/absence
      // does not mean untouched: a user may have explicitly cleared the field.
      (!entry.baseline &&
        entry.baselineStatus !== 'absent' &&
        Object.hasOwn(entry.edits, path)) ||
      !sameValue({ a: entry.values, b: baseline, path })
  )
}
const dirtyGenerations = (entry: DraftEntry): DraftEntry['edits'] =>
  Object.fromEntries(
    dirtyPaths(entry)
      .filter((path) => Object.hasOwn(entry.edits, path))
      .map((path) => [path, entry.edits[path]])
  )
export const sectionStatus = (
  entry: DraftEntry,
  registration?: SectionRegistration
) => {
  const paths = registration?.paths ?? []
  const changed = dirtyPaths(entry, paths)
  const dirty = changed.length > 0
  // Only new input is revalidated; inherited historical answers remain readable
  // and cannot block an unrelated sparse update.
  const fields = Object.fromEntries(
    paths
      .filter(
        (path) =>
          Object.hasOwn(entry.values, path) &&
          (entry.baselineStatus === 'absent' || changed.includes(path))
      )
      .map((path) => [path, entry.values[path]])
  ) as PersonalValues
  const errors = [
    ...validateValues(fields),
    ...paths.filter(
      (path) =>
        path === UTILITIES_PATH && Object.keys(entry.utilityErrors ?? {}).length
    ),
    ...paths.filter((path) =>
      Object.entries(entry.buffers ?? {}).some(
        ([key, buffer]) =>
          controlOwner(key as ControlKey) === path && buffer?.invalid
      )
    ),
    ...(registration?.validate(fields, entry) ?? []),
  ]
  const saved =
    entry.baselineStatus === 'present' &&
    !!entry.baseline &&
    !!registration &&
    (registration.id !== 'utilities' ||
      Object.hasOwn(baselineValues(entry), UTILITIES_PATH) ||
      entry.utilityAcknowledgment === entry.baseline.etag) &&
    !['pending', 'conflict', 'outcome-unknown'].includes(entry.mutation) &&
    !dirty
  const completion = registration?.completion?.(entry)
  const valid = !!registration?.available && errors.length === 0
  const canSave =
    valid &&
    (registration?.writeAllowed?.() ?? true) &&
    (dirty || (entry.baselineStatus === 'absent' && !entry.recoveredAbsence)) &&
    !entry.ownerReadPending &&
    ['absent', 'present'].includes(entry.baselineStatus) &&
    !!entry.observation?.fence &&
    !['pending', 'conflict', 'outcome-unknown'].includes(entry.mutation)
  return {
    canSave,
    completion,
    available: registration?.available ?? false,
    touched: registration ? !!entry.touched[registration.id] : false,
    dirty,
    valid,
    errors,
    saved,
    complete: completion
      ? completion.completeness === 'complete'
      : saved && errors.length === 0,
  }
}
export const draftNeedsGuard = (entry: DraftEntry) =>
  entry.mutation === 'pending' ||
  entry.mutation === 'outcome-unknown' ||
  entry.mutation === 'conflict' ||
  dirtyPaths(entry).length > 0

export const createPreview = (entry: DraftEntry) => {
  // Current canonical fallback only. A historical summary is never a preview base.
  const details = { ...entry.canonical?.details }
  const provenance: Record<string, FieldProvenanceV1> = {
    ...entry.canonical?.field_provenance,
  }
  const codeLabels = { ...entry.canonical?.code_labels }
  const invalid = validateValues(entry.values)
  const accepted = baselineValues(entry)
  for (const [path, value] of Object.entries(entry.values)) {
    if (!path.startsWith('overrides.')) continue
    const leaf = path.slice(10)
    Object.assign(details, { [leaf]: value })
    provenance[`details.${leaf}`] = (sameValue({
      a: entry.values,
      b: accepted,
      path: path as WritablePath,
    }) &&
      entry.baseline?.document.field_provenance[`details.${leaf}`]) || {
      origin: 'user',
      source: path,
      status:
        value === null
          ? 'user_unknown'
          : invalid.includes(path as WritablePath)
            ? 'invalid'
            : 'available',
      is_override: true,
    }
    if (
      leaf === 'main_purpose' ||
      leaf === 'heating_method' ||
      leaf === 'heating_energy_source'
    ) {
      if (value !== entry.canonical?.details[leaf]) delete codeLabels[leaf]
    }
  }
  // Pinned ventilation_policy_v1: no_info is a known category with an available
  // base; null distinguishes loss of that base. Invalid local input is neither.
  const ventPaths = [
    'overrides.ventilation_type_id',
    'overrides.ventilation_description',
  ] as const
  const changedVent = ventPaths.some((path) =>
    Object.hasOwn(entry.values, path)
  )
  const invalidVent = dirtyPaths(entry, ventPaths).some((path) =>
    invalid.includes(path)
  )
  const type = details.ventilation_type_id
  const note = details.ventilation_description
  details.ventilation_category =
    invalidVent || (!entry.canonical && type == null && note == null)
      ? null
      : type === '0'
        ? 'gravity'
        : type && ['1', '2', '3', '7', '8'].includes(type)
          ? 'mechanical'
          : type || note
            ? 'other'
            : 'no_info'
  provenance['details.ventilation_category'] = {
    origin: 'derived',
    source: 'ventilation_policy_v1',
    status: invalidVent
      ? 'invalid'
      : details.ventilation_category !== null
        ? 'available'
        : changedVent
          ? 'user_unknown'
          : 'source_unavailable',
    is_override: changedVent,
    dependencies: [
      'details.ventilation_type_id',
      'details.ventilation_description',
    ],
  }
  const residentPath = 'scenario_inputs.resident_count'
  const residentPresent = Object.hasOwn(entry.values, residentPath)
  provenance[residentPath] = (sameValue({
    a: entry.values,
    b: accepted,
    path: residentPath,
  }) &&
    entry.baseline?.document.field_provenance[residentPath]) || {
    origin: residentPresent ? 'user' : 'unavailable',
    source: residentPresent ? residentPath : 'frontend_default',
    status: !residentPresent
      ? 'missing'
      : entry.values[residentPath] === null
        ? 'user_unknown'
        : invalid.includes(residentPath)
          ? 'invalid'
          : 'available',
    reason: residentPresent ? null : 'frontend_default_not_computed',
    is_override: residentPresent,
  }
  return {
    details,
    codeLabels,
    provenance,
    scenarioInputs: nestValues(entry.values).scenario_inputs ?? {},
    certificate: entry.canonical?.certificate,
    publishedCertificate: entry.canonical?.published_certificate,
    model: entry.canonical?.model,
    unsaved: draftNeedsGuard(entry),
  }
}

export class CreationController {
  readonly representation: ReturnType<typeof personalRepresentation>
  get hvacCatalog() {
    return this.representation.catalog
  }
  loadHvacCatalog = async () => {
    try {
      await this.representation.loadCatalog(true)
    } catch {
      /* readable unavailable state */
    }
    this.emit()
  }
  purposeCatalog: PurposeCatalog | null = null
  catalogStatus: 'loading' | 'available' | 'unavailable' = 'loading'
  loadPurposeCatalog = async () => {
    const lease = this.scope.lease()
    const abort = new AbortController()
    this.controllers.add(abort)
    const timer = setTimeout(() => abort.abort(), 15000)
    this.catalogStatus = 'loading'
    this.emit()
    try {
      const catalog = await fetchPurposeCatalog({
        origin: this.origin,
        signal: abort.signal,
      })
      lease.assertCurrent()
      this.purposeCatalog = catalog
      this.catalogStatus = 'available'
    } catch {
      this.purposeCatalog = null
      this.catalogStatus = 'unavailable'
    } finally {
      clearTimeout(timer)
      this.controllers.delete(abort)
      this.emit()
    }
  }
  private entries = new Map<string, DraftEntry>()
  private operations = new Map<string, Operation>()
  private reads = new Map<string, number>()
  private baselineReads = new Map<string, number>()
  private recoveryReads = new Map<string, number>()
  private controllers = new Set<AbortController>()
  private registrations = new Map<SectionId, SectionRegistration>()
  private listeners = new Set<() => void>()
  private sequence = 0
  private version = 0
  constructor(
    readonly scope: SavedBuildingsScope,
    readonly origin: string
  ) {
    this.representation = personalRepresentation(scope, origin)
    this.representation.subscribe(() => {
      this.emit()
    })
    this.scope.subscribeDetail(() => {
      for (const [key, entry] of this.entries) {
        const read = this.scope.detail(this.origin, key)
        if (!read) continue
        const result = read.observation?.result
        if (
          entry.utilityAcknowledgment &&
          result &&
          (result === 'absent' || result.etag !== entry.utilityAcknowledgment)
        )
          this.replace(key, { utilityAcknowledgment: undefined })
        const operation = this.operations.get(key)
        if (
          operation?.receipt &&
          entry.mutation !== 'outcome-unknown' &&
          entry.mutation !== 'conflict'
        ) {
          if (read.observation && !read.observation.fence?.operation) {
            this.adopt({
              key,
              result: read.observation.result,
              observation: read.observation,
              operation,
              section: operation.section,
            })
          }
          continue
        }
        if (['pending', 'outcome-unknown', 'conflict'].includes(entry.mutation))
          continue
        if (read.observation) {
          this.rebaseBaseline(key, read.observation)
        } else if (read.error) {
          this.replace(key, {
            baselineStatus: 'unavailable',
            ownerReadPending: false,
            observation: undefined,
            error: this.baselineError(read.error),
          })
        } else if (!entry.ownerReadPending) {
          this.replace(key, { ownerReadPending: true })
        }
      }
    })
    if (typeof window !== 'undefined') {
      const onStorage = (event: StorageEvent) => {
        for (const [key, entry] of this.entries) {
          const fence =
            this.scope.detail(this.origin, key)?.observation?.fence ??
            entry.observation?.fence
          if (fence && (event.key === fence.key || event.key === null)) {
            if (
              entry.mutation === 'outcome-unknown' ||
              entry.mutation === 'conflict'
            )
              void this.reloadForReconciliation(key)
            else if (entry.mutation !== 'pending') void this.loadBaseline(key)
          }
        }
      }
      window.addEventListener('storage', onStorage)
      scope.onClear(() => window.removeEventListener('storage', onStorage))
    }
    scope.onClear(() => {
      this.controllers.forEach((controller) => controller.abort())
      this.controllers.clear()
      this.entries.clear()
      this.operations.clear()
      this.reads.clear()
      this.baselineReads.clear()
      this.recoveryReads.clear()
      this.emit()
    })
  }
  subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }
  getVersion = () => this.version
  private emit = () => {
    this.version++
    this.listeners.forEach((listener) => listener())
  }
  get = (key: string) => this.entries.get(key)
  registration = (id: SectionId) => this.registrations.get(id)
  registerSection = (registration: SectionRegistration) => {
    if (
      !SECTION_IDS.includes(registration.id) ||
      this.registrations.has(registration.id) ||
      !registration.paths.length ||
      new Set(registration.paths).size !== registration.paths.length
    )
      throw new Error('Invalid section registration')
    for (const path of registration.paths) {
      if (
        !isWritablePath(path) ||
        [...this.registrations.values()].some((section) =>
          section.paths.includes(path)
        )
      )
        throw new Error('Invalid field ownership')
    }
    const registered =
      registration.id === 'systems'
        ? { ...registration, writeAllowed: () => !this.representation.blocked }
        : registration
    this.registrations.set(registration.id, registered)
    this.emit()
    // Registration owns domain fields; removing a mounted renderer never discards values.
    return () => {
      if (this.registrations.get(registration.id) === registered) {
        this.registrations.delete(registration.id)
        this.emit()
      }
    }
  }
  confirm = (canonical: CanonicalBuildingV1) => {
    this.scope.lease().assertCurrent()
    const base = CanonicalBuildingV1Schema.parse(canonical)
    let entry = this.entries.get(base.building_key)
    if (entry) {
      entry = { ...entry, canonical: base }
      this.entries.set(base.building_key, entry)
      this.emit()
      // Core loading hides this controller without destroying its incarnation.
      // A read that finished while unverified was fenced, not proof of absence.
      if (
        !this.scope.detail(this.origin, base.building_key) ||
        (entry.baselineStatus === 'loading' &&
          !this.baselineReads.has(base.building_key))
      )
        void this.loadBaseline(base.building_key)
      return entry
    }
    entry = this.initialize(base.building_key, base)
    this.emit()
    void this.loadBaseline(base.building_key)
    return entry
  }
  private initialize = (key: string, canonical: CanonicalBuildingV1 | null) => {
    const entry: DraftEntry = {
      buildingKey: key,
      canonical,
      baselineStatus: 'loading',
      baseline: null,
      values: { display_name: null },
      touched: {},
      acceptedSections: {},
      edits: {},
      mutation: 'idle',
      error: null,
      reconciliation: null,
    }
    this.entries.set(key, entry)
    return entry
  }
  openSaved = (key: string, observation: OwnerObservation) => {
    if (
      this.scope.detail(this.origin, key)?.observation !== observation ||
      observation.result === 'absent' ||
      observation.result.document.building_key !== key
    )
      return
    try {
      this.scope.lease()
    } catch {
      return
    }
    if (!this.entries.has(key))
      this.initialize(key, observation.result.document.base)
    this.rebaseBaseline(key, observation)
  }
  private replace = (key: string, changes: Partial<DraftEntry>) => {
    const entry = this.requireEntry(key)
    this.entries.set(key, { ...entry, ...changes })
    this.emit()
  }
  private requireEntry = (key: string) => {
    this.scope.lease().assertCurrent()
    const entry = this.entries.get(key)
    if (!entry) throw new Error('Confirm canonical building first')
    return entry
  }
  private requireSection = (id: SectionId) => {
    const registration = this.registrations.get(id)
    if (!registration?.available) throw new Error('Section unavailable')
    return registration
  }
  private read = async (key: string) => {
    const controller = new AbortController()
    this.controllers.add(controller)
    try {
      return await this.scope.observe({
        origin: this.origin,
        key,
        signal: controller.signal,
      })
    } finally {
      this.controllers.delete(controller)
    }
  }
  private baselineError = (error: unknown) => {
    if (!(error instanceof SavedBuildingError))
      return new CreationError('unavailable')
    switch (error.kind) {
      case 'forbidden':
      case 'unauthenticated':
      case 'personal-document-version-conflict':
      case 'personal-schema-upgrade-required':
      case 'purpose-catalog-unavailable':
      case 'contract':
        return new CreationError(error.kind)
      default:
        return new CreationError('unavailable')
    }
  }
  loadBaseline = async (key: string) => {
    const entry = this.requireEntry(key)
    if (
      (entry.mutation === 'pending' && !this.operations.get(key)?.receipt) ||
      entry.mutation === 'outcome-unknown' ||
      entry.mutation === 'conflict'
    )
      return
    const generation = ++this.sequence
    this.reads.set(key, generation)
    this.baselineReads.set(key, generation)
    if (entry.baselineStatus === 'unavailable')
      this.replace(key, { baselineStatus: 'loading', error: null })
    const lease = this.scope.lease()
    try {
      const observation = await this.read(key)
      lease.assertCurrent()
      if (this.scope.detail(this.origin, key)?.observation !== observation)
        return
      const operation = this.operations.get(key)
      if (operation?.receipt && !observation.fence?.operation) {
        this.adopt({
          key,
          result: observation.result,
          observation,
          operation,
          section: operation.section,
        })
      } else if (operation?.receipt) {
        this.replace(key, {
          mutation: 'outcome-unknown',
          error: new CreationError('outcome-unknown'),
          recoverySection: observation.fence!.operation!.section,
          reconciliation: observation.result,
          recoveryObservation: observation,
          ownerReadPending: false,
        })
      } else this.rebaseBaseline(key, observation)
    } catch (error) {
      try {
        lease.assertCurrent()
        if (
          this.reads.get(key) === generation &&
          !(error instanceof DOMException && error.name === 'AbortError')
        )
          this.replace(key, {
            baselineStatus: 'unavailable',
            ownerReadPending: false,
            ...(this.operations.get(key)?.receipt
              ? { mutation: 'failed' as const }
              : {}),
            error: this.baselineError(error),
          })
      } catch {
        /* hidden during core loading, or outgoing identity */
      }
    } finally {
      if (this.baselineReads.get(key) === generation)
        this.baselineReads.delete(key)
    }
  }
  // Adopt a validated owner-query observation through the same baseline rebase
  // as editor reads. Opening another route must not make a retained draft the
  // authority over a newer saved document or a definitive absence.
  private rebaseBaseline = (key: string, observation: OwnerObservation) => {
    const { result } = observation
    const current = this.requireEntry(key)
    if (
      ['pending', 'outcome-unknown', 'conflict'].includes(current.mutation) ||
      this.scope.detail(this.origin, key)?.observation !== observation ||
      (result !== 'absent' && result.document.building_key !== key) ||
      (current.observation === observation &&
        (result === 'absent'
          ? current.baselineStatus === 'absent'
          : current.baselineStatus === 'present' &&
            current.baseline === result))
    )
      return
    if (observation.fence?.operation) {
      this.replace(key, {
        mutation: 'outcome-unknown',
        recoverySection: observation.fence.operation.section,
        error: new CreationError('outcome-unknown'),
        recoveryObservation: observation,
        reconciliation: result,
        ownerReadPending: false,
      })
      return
    }
    if (
      result !== 'absent' &&
      current.baseline &&
      result.document.saved_id === current.baseline.document.saved_id &&
      result.document.revision < current.baseline.document.revision
    )
      return
    // Fence an older in-flight editor read before publishing this observation.
    this.reads.set(key, ++this.sequence)
    // Rebase the parsed value and its display buffer together. Dirty/invalid
    // fields, including explicit edits during the first read, remain local.
    const next =
      result === 'absent' ? { display_name: null } : personal(result.document)
    const previous = baselineValues(current)
    const values = { ...current.values }
    const buffers = { ...current.buffers }
    const changed = dirtyPaths(current)
    // An atomic section replacement cannot silently rebase across another
    // writer's different subtree. Use the same deliberate recovery lane as 412.
    const replacement =
      !!current.baseline &&
      (result === 'absent' ||
        result.document.saved_id !== current.baseline.document.saved_id)
    const overlap = (
      [UTILITIES_PATH, SYSTEMS_PATH, RENOVATIONS_PATH] as const
    ).find(
      (path) =>
        changed.includes(path) &&
        !sameValue({ a: previous, b: next, path }) &&
        (!sameValue({ a: current.values, b: next, path }) ||
          (path === UTILITIES_PATH && current.utilityReset) ||
          Object.entries(current.buffers ?? {}).some(
            ([control, buffer]) =>
              controlOwner(control as ControlKey) === path && buffer?.invalid
          ))
    )
    if (overlap || (replacement && changed.length)) {
      const registration = [...this.registrations.values()].find((section) =>
        section.paths.some((path) =>
          overlap ? overlap === path : changed.includes(path)
        )
      )
      this.replace(key, {
        mutation: 'conflict',
        error: new CreationError('conflict'),
        recoverySection: registration?.id,
        reconciliation: null,
        recoveryObservation: undefined,
        ownerReadPending: false,
      })
      return
    }
    for (const path of Object.keys({
      ...previous,
      ...next,
      ...Object.fromEntries(
        Object.keys(buffers).map((key) => [
          controlOwner(key as ControlKey),
          true,
        ])
      ),
    }) as WritablePath[])
      if (!changed.includes(path)) {
        delete values[path]
        if (Object.hasOwn(next, path))
          Object.assign(values, { [path]: next[path] })
        for (const control of Object.keys(buffers) as ControlKey[])
          if (controlOwner(control) === path) delete buffers[control]
      }
    this.replace(key, {
      baselineStatus: result === 'absent' ? 'absent' : 'present',
      baseline: result === 'absent' ? null : result,
      observation,
      ownerReadPending: false,
      values,
      buffers,
      utilityErrors: retainedUtilityErrors(
        current.utilityErrors,
        values[UTILITIES_PATH]
      ),
      error: !observation.fence
        ? new CreationError('unavailable')
        : current.mutation === 'failed'
          ? current.error
          : null,
      ...(result === 'absent'
        ? { acceptedSections: {} }
        : { canonical: result.document.base }),
    })
  }
  editSection = ({
    key,
    section,
    intent,
    preserveControls = false,
  }: {
    key: string
    section: SectionId
    intent: SectionIntent
    preserveControls?: boolean
  }) => {
    const registration = this.requireSection(section)
    const entry = this.requireEntry(key)
    const set = intent.set ?? {}
    const unset = intent.unset ?? []
    const paths = [...Object.keys(set), ...unset]
    if (
      new Set(paths).size !== paths.length ||
      paths.some(
        (path) => !isWritablePath(path) || !registration.paths.includes(path)
      ) ||
      Object.values(set).some((value) => value === undefined)
    )
      throw new Error('Cross-section or invalid edit')
    const values = snapshotValues({ ...entry.values, ...set })
    const buffers = { ...entry.buffers }
    for (const control of Object.keys(buffers) as ControlKey[]) {
      if (!paths.includes(controlOwner(control))) continue
      const sourceId = control.match(/:(?:share|source):(.+)$/)?.[1]
      if (
        !preserveControls ||
        (sourceId &&
          !values[SYSTEMS_PATH]?.heating?.sources.some(
            (source) => source.source_id === sourceId
          ))
      )
        delete buffers[control]
    }
    const edits = { ...entry.edits }
    for (const path of unset) {
      if (path === 'display_name') values.display_name = null
      else delete values[path]
    }
    for (const path of paths as WritablePath[]) edits[path] = ++this.sequence
    this.replace(key, {
      values,
      buffers,
      edits,
      ...(paths.includes(UTILITIES_PATH) && !preserveControls
        ? { utilityEdits: undefined, utilityErrors: undefined }
        : {}),
      touched: { ...entry.touched, [section]: true },
      ...(entry.mutation === 'failed'
        ? { mutation: 'idle' as const, error: null }
        : {}),
    })
  }
  // Raw invalid/partial input lives with the draft, never in a second form store.
  editBuffer = ({
    key,
    section,
    path,
    raw,
    value,
    control = path,
  }: {
    key: string
    section: SectionId
    path: WritablePath
    raw: string
    control?: ControlKey
    value?: PersonalValues[WritablePath]
  }) => {
    if (
      controlOwner(control) !== path ||
      !this.requireSection(section).paths.includes(path)
    )
      throw new Error('Cross-section buffer')
    const utilityField = UTILITY_FIELDS.find(
      (field) => utilityControl(field) === control
    )
    const prior = this.requireEntry(key)
    if (utilityField && value !== undefined) {
      const input = value as Utilities
      const base = prior.utilityReset
        ? undefined
        : baselineValues(prior)[UTILITIES_PATH]
      let normalized = base
      for (const field of UTILITY_FIELDS) {
        const leaf = utilityValue(input, field)
        if (leaf !== undefined && leaf !== utilityValue(base, field))
          normalized = changeUtility({
            utilities: normalized,
            field,
            value: leaf,
          })
      }
      this.editSection({
        key,
        section,
        intent:
          normalized === undefined
            ? { unset: [UTILITIES_PATH] }
            : { set: { [UTILITIES_PATH]: normalized } },
        preserveControls: true,
      })
    } else if (value !== undefined)
      this.editSection({
        key,
        section,
        intent: { set: { [path]: value } },
        preserveControls: control !== path,
      })
    const entry = this.requireEntry(key)
    const utilityErrors = { ...entry.utilityErrors }
    if (
      utilityField &&
      value !== undefined &&
      utilityValue(entry.values[UTILITIES_PATH], utilityField) !==
        utilityErrors[utilityControl(utilityField)]
    )
      delete utilityErrors[utilityControl(utilityField)]
    this.replace(key, {
      buffers: {
        ...entry.buffers,
        [control]: { raw, invalid: value === undefined },
      },
      edits: { ...entry.edits, [path]: ++this.sequence },
      ...(utilityField
        ? {
            utilityEdits: {
              ...entry.utilityEdits,
              [utilityControl(utilityField)]: this.sequence,
            },
            utilityErrors,
          }
        : {}),
      touched: { ...entry.touched, [section]: true },
    })
  }
  clearControl = ({
    key,
    section,
    control,
  }: {
    key: string
    section: SectionId
    control: ControlKey
  }) => {
    const path = controlOwner(control)
    if (!this.requireSection(section).paths.includes(path))
      throw new Error('Cross-section control')
    const entry = this.requireEntry(key),
      buffers = { ...entry.buffers }
    delete buffers[control]
    this.replace(key, {
      buffers,
      edits: { ...entry.edits, [path]: ++this.sequence },
    })
  }
  discardSectionEdits = ({
    key,
    section,
  }: {
    key: string
    section: SectionId
  }) => {
    const entry = this.requireEntry(key)
    const registration = this.requireSection(section)
    const baseline = baselineValues(entry)
    this.editSection({
      key,
      section,
      intent: {
        set: Object.fromEntries(
          registration.paths
            .filter((path) => Object.hasOwn(baseline, path))
            .map((path) => [path, baseline[path]])
        ) as PersonalValues,
        unset: registration.paths.filter(
          (path) => !Object.hasOwn(baseline, path)
        ),
      },
    })
    if (section === 'utilities') this.replace(key, { utilityReset: undefined })
  }
  resetSection = ({ key, section }: { key: string; section: SectionId }) => {
    const paths = this.requireSection(section).paths
    this.editSection({
      key,
      section,
      intent: { unset: [...paths] },
    })
    if (paths.includes(UTILITIES_PATH))
      this.replace(key, { utilityReset: ++this.sequence })
  }
  discardDraftEdits = (key: string) => {
    const entry = this.requireEntry(key)
    if (['pending', 'outcome-unknown', 'conflict'].includes(entry.mutation))
      throw new Error('Resolve operation before discarding')
    this.replace(key, {
      values: baselineValues(entry),
      edits: {},
      buffers: {},
      utilityReset: undefined,
      utilityEdits: undefined,
      utilityErrors: undefined,
      touched: {},
      error: null,
    })
  }
  saveSection = async ({
    key,
    section,
  }: {
    key: string
    section: SectionId
  }) => {
    const entry = this.requireEntry(key)
    const registration = this.requireSection(section)
    const observed = entry.observation
    const status = sectionStatus(entry, registration)
    if (
      !status.canSave ||
      !observed?.fence ||
      this.scope.detail(this.origin, key)?.observation !== observed ||
      !['absent', 'present'].includes(entry.baselineStatus) ||
      ['pending', 'conflict', 'outcome-unknown'].includes(entry.mutation) ||
      (!entry.baseline && !entry.canonical)
    )
      throw new Error('Draft is not saveable')
    const personalSchemaVersion = PERSONAL_SCHEMA_VERSION
    const initial = entry.baselineStatus === 'absent'
    const changed = dirtyPaths(entry, registration.paths)
    const supplied = Object.fromEntries(
      changed
        .filter((path) => Object.hasOwn(entry.values, path))
        .map((path) => [path, entry.values[path]])
    ) as PersonalValues
    const nested = nestValues(supplied)
    const pureAtomicReset =
      ((section === 'utilities' && changed.includes(UTILITIES_PATH)) ||
        (section === 'renovations' && changed.includes(RENOVATIONS_PATH))) &&
      !Object.keys(supplied).length
    const request: MutationRequest = {
      method: initial ? 'PUT' : 'PATCH',
      etag: entry.baseline?.etag ?? null,
      body: initial
        ? { schema_version: personalSchemaVersion, ...nested }
        : {
            schema_version: personalSchemaVersion,
            ...(Object.hasOwn(nested, 'display_name')
              ? { display_name: nested.display_name }
              : {}),
            ...(!pureAtomicReset && {
              set: {
                ...(nested.overrides ? { overrides: nested.overrides } : {}),
                ...(nested.scenario_inputs
                  ? { scenario_inputs: nested.scenario_inputs }
                  : {}),
              },
            }),
            unset: changed.filter(
              (path) =>
                path !== 'display_name' && !Object.hasOwn(entry.values, path)
            ),
          },
    }
    const body = encodeWriteBody(request)
    const operation: Operation = {
      section,
      request,
      intended: snapshotValues(baselineValues(entry)),
      generations: { ...entry.edits },
      utilityEdits: entry.utilityEdits,
      utilityReset: entry.utilityReset,
      dispatched: false,
      readGeneration: observed.generation,
    }
    for (const path of changed) {
      delete operation.intended[path]
      if (Object.hasOwn(entry.values, path))
        Object.assign(operation.intended, { [path]: entry.values[path] })
    }
    this.operations.set(key, operation)
    this.reads.set(key, ++this.sequence)
    this.replace(key, {
      mutation: 'pending',
      error: null,
      reconciliation: null,
    })
    const lease = this.scope.lease()
    const controller = new AbortController()
    this.controllers.add(controller)
    const timeout = setTimeout(() => controller.abort(), 15_000)
    const recoverSuperseded = () => {
      this.scope.invalidateDetail(this.origin, key)
      this.replace(key, {
        mutation: 'outcome-unknown',
        error: new CreationError('outcome-unknown'),
        recoverySection: section,
        observation: undefined,
        ownerReadPending: true,
      })
    }
    try {
      const result = await sendCreationMutation({
        origin: this.origin,
        buildingKey: key,
        request,
        body,
        signal: controller.signal,
        ...lease,
        dispatch: async ({ send, accessToken }) => {
          const fence = observed.fence!
          const saved =
            entry.baseline &&
            (await ownerDigest(entry.baseline.document.saved_id))
          const tag = entry.baseline && (await ownerDigest(entry.baseline.etag))
          return withOperationLock(fence.key, () => {
            lease.assertCurrent()
            const latest = this.requireEntry(key)
            const stored = readOperation(fence.key)
            const credentialVersion = this.scope.credentialVersion(accessToken)
            if (
              credentialVersion === undefined ||
              controller.signal.aborted ||
              this.operations.get(key) !== operation ||
              this.registration(section) !== registration ||
              latest.baseline !== entry.baseline ||
              latest.observation !== observed ||
              this.scope.detail(this.origin, key)?.observation !== observed ||
              stored.stamp !== fence.stamp ||
              stored.operation ||
              registration.paths.some(
                (path) => latest.edits[path] !== entry.edits[path]
              ) ||
              !sectionStatus({ ...latest, mutation: 'idle' }, registration)
                .canSave
            )
              throw new CreationError('unavailable')
            const id = crypto.randomUUID()
            operation.fence = writeOperation(
              fence.key,
              entry.baseline && saved && tag
                ? {
                    id,
                    section,
                    method: 'PATCH',
                    saved,
                    tag,
                    revision: entry.baseline.document.revision,
                  }
                : { id, section, method: 'PUT' }
            )
            operation.dispatched = true
            operation.credentialVersion = credentialVersion
            const response = send()
            void response.catch(() => {})
            return { response }
          })
        },
      })
      lease.assertCurrent()
      if (
        entry.baseline &&
        (result.document.saved_id !== entry.baseline.document.saved_id ||
          result.document.created_at !== entry.baseline.document.created_at ||
          result.document.share_enabled !==
            entry.baseline.document.share_enabled ||
          result.document.revision !== entry.baseline.document.revision + 1)
      )
        throw new CreationError('outcome-unknown')
      const expected = { display_name: null, ...operation.intended }
      const savedValues = personal(result.document)
      if (
        (!entry.baseline && result.document.revision !== 1) ||
        (Object.keys({ ...expected, ...savedValues }) as WritablePath[]).some(
          (path) => !sameValue({ a: expected, b: savedValues, path })
        )
      )
        throw new CreationError('outcome-unknown')
      const settled = await withOperationLock(operation.fence!.key, () => {
        lease.assertCurrent()
        const fence = readOperation(operation.fence!.key)
        const read = this.scope.detail(this.origin, key)
        const matching =
          fence.stamp === operation.fence!.stamp &&
          fence.operation?.id === operation.fence!.operation?.id
        if (!matching) {
          recoverSuperseded()
          return 'reconcile'
        }
        const latestReceipt = this.scope.revisionFloor(this.origin, key, result)
        const settled = writeOperation(fence.key, null)
        if (
          initial ||
          !latestReceipt ||
          read?.generation !== operation.readGeneration
        ) {
          operation.receipt = result
          this.scope.invalidateDetail(this.origin, key)
          this.replace(key, { observation: undefined, ownerReadPending: true })
          return 'reread'
        }
        const observation = this.scope.publishSettledObservation(
          this.origin,
          key,
          result,
          settled
        )
        this.adopt({ key, result, observation, operation, section })
        return 'accepted'
      })
      if (settled === 'reconcile') {
        await this.reloadForReconciliation(key, false)
        return
      }
      if (settled === 'reread') await this.loadBaseline(key)
      void this.refreshOwner().catch(() => {})
    } catch (error) {
      try {
        lease.assertCurrent()
        const failure =
          error instanceof CreationError
            ? error
            : new CreationError(
                operation.dispatched ? 'outcome-unknown' : 'unavailable'
              )
        const fence = operation.fence
        if (fence) {
          const matched = await withOperationLock(fence.key, () => {
            lease.assertCurrent()
            const active = readOperation(fence.key)
            if (
              active.stamp !== fence.stamp ||
              active.operation?.id !== fence.operation?.id
            ) {
              recoverSuperseded()
              return false
            }
            if (failure.kind !== 'outcome-unknown') {
              writeOperation(fence.key, null)
              this.scope.invalidateDetail(this.origin, key)
            }
            return true
          })
          if (!matched) {
            await this.reloadForReconciliation(key, false)
            return
          }
        }
        lease.assertCurrent()
        const current = this.requireEntry(key)
        this.replace(key, {
          mutation:
            failure.kind === 'conflict'
              ? 'conflict'
              : failure.kind === 'outcome-unknown'
                ? 'outcome-unknown'
                : 'failed',
          recoverySection: section,
          recoveryObservation: undefined,
          ...(fence && failure.kind !== 'outcome-unknown'
            ? { observation: undefined }
            : {}),
          error: new CreationError(
            failure.kind,
            failure.status,
            failure.fields.filter(
              (path) =>
                registration.paths.includes(path) &&
                this.requireEntry(key).edits[path] ===
                  operation.generations[path]
            ),
            failure.controls.filter(
              (control) =>
                this.requireEntry(key).edits[controlOwner(control)] ===
                operation.generations[controlOwner(control)]
            )
          ),
          ...(failure.status === 422 && section === 'utilities'
            ? {
                utilityErrors: Object.fromEntries(
                  UTILITY_FIELDS.flatMap((field) => {
                    const control = utilityControl(field)
                    const submitted = utilityValue(
                      operation.intended[UTILITIES_PATH],
                      field
                    )
                    return submitted !== undefined &&
                      failure.controls.includes(control) &&
                      current.utilityReset === operation.utilityReset &&
                      utilityValue(current.values[UTILITIES_PATH], field) ===
                        submitted
                      ? [[control, submitted]]
                      : []
                  })
                ),
              }
            : {}),
        })
        if (failure.kind === 'outcome-unknown' || failure.kind === 'conflict') {
          // One bounded observation helps resolve a committed-but-lost response.
          // It never adopts state or retries the write automatically.
          await this.reloadForReconciliation(key)
        } else if (fence && failure.kind !== 'unauthenticated') {
          await this.loadBaseline(key)
        }
        if (
          failure.kind === 'unauthenticated' &&
          operation.credentialVersion !== undefined
        )
          this.scope.rejectCredential(operation.credentialVersion)
      } catch {
        // A temporarily unverified core session hides results but does not prove
        // a dispatched write failed. Destruction has already removed the entry.
        const retained = this.entries.get(key)
        if (retained && this.operations.get(key) === operation) {
          this.entries.set(key, {
            ...retained,
            mutation: operation.dispatched ? 'outcome-unknown' : 'failed',
            error: new CreationError(
              operation.dispatched ? 'outcome-unknown' : 'unauthenticated'
            ),
          })
          this.emit()
        }
      }
    } finally {
      clearTimeout(timeout)
      this.controllers.delete(controller)
    }
  }
  private adopt = ({
    key,
    result,
    observation,
    operation,
    section,
  }: {
    key: string
    result: AcceptedBuilding | 'absent'
    observation: OwnerObservation
    operation: Operation | null
    section?: SectionId
  }) => {
    const entry = this.requireEntry(key)
    const next =
      result === 'absent' ? { display_name: null } : personal(result.document)
    const values = snapshotValues(next)
    const buffers = { ...entry.buffers }
    const previous = baselineValues(entry)
    const changed = dirtyPaths(entry)
    const overlap = (
      [UTILITIES_PATH, SYSTEMS_PATH, RENOVATIONS_PATH] as const
    ).find((path) =>
      !operation || !this.requireSection(operation.section).paths.includes(path)
        ? changed.includes(path) && !sameValue({ a: previous, b: next, path })
        : false
    )
    for (const control of Object.keys(buffers) as ControlKey[])
      if (
        controlOwner(control) !== UTILITIES_PATH &&
        operation &&
        entry.edits[controlOwner(control)] ===
          operation.generations[controlOwner(control)] &&
        this.requireSection(operation.section).paths.includes(
          controlOwner(control)
        )
      )
        delete buffers[control]
    // Preserve every unsaved sibling field and all edits made after dispatch.
    for (const path of Object.keys({
      ...entry.values,
      ...baselineValues(entry),
    }) as WritablePath[]) {
      if (path === UTILITIES_PATH && operation?.section === 'utilities')
        continue
      const preserve = operation
        ? entry.edits[path] !== operation.generations[path] ||
          !sameValue({ a: entry.values, b: operation.intended, path: path })
        : !sameValue({ a: entry.values, b: baselineValues(entry), path: path })
      if (preserve) {
        delete values[path]
        if (Object.hasOwn(entry.values, path))
          Object.assign(values, { [path]: entry.values[path] })
      }
    }
    let utilityReset = entry.utilityReset
    if (operation?.section === 'utilities') {
      const merged = mergeUtilityControlEdits({
        entry,
        current: next[UTILITIES_PATH],
        buffers,
        operation,
        accepted: true,
      })
      utilityReset = merged.utilityReset
      if (merged.utilities === undefined) delete values[UTILITIES_PATH]
      else values[UTILITIES_PATH] = merged.utilities
    }
    const baseline = result === 'absent' ? null : result
    const baselineStatus = result === 'absent' ? 'absent' : 'present'
    const adopted = {
      ...entry,
      baseline,
      baselineStatus,
      values,
      buffers,
      utilityReset,
    } satisfies DraftEntry
    const replacement =
      operation?.receipt &&
      (result === 'absent' ||
        result.document.saved_id !== operation.receipt.document.saved_id)
    // A receipt confirms the dispatched values on its own incarnation. Later
    // edits still need a choice before they can be applied to a different row.
    const submitted = operation && this.requireSection(operation.section)
    const submittedConflict =
      replacement &&
      submitted &&
      dirtyPaths(adopted, submitted.paths).length > 0
    const recoverySection = submittedConflict
      ? submitted.id
      : overlap === UTILITIES_PATH
        ? 'utilities'
        : overlap === SYSTEMS_PATH
          ? 'systems'
          : overlap === RENOVATIONS_PATH
            ? 'renovations'
            : undefined
    const recoveryPrevious = submittedConflict ? { ...previous } : previous
    if (submittedConflict) {
      for (const path of submitted.paths) {
        delete recoveryPrevious[path]
        if (Object.hasOwn(next, path))
          Object.assign(recoveryPrevious, { [path]: next[path] })
      }
    }
    this.reads.set(key, ++this.sequence)
    this.replace(key, {
      buffers,
      baseline,
      baselineStatus,
      ...(result === 'absent'
        ? { recoveredAbsence: true }
        : { canonical: result.document.base }),
      observation,
      ownerReadPending: false,
      values,
      utilityReset,
      utilityErrors: retainedUtilityErrors(
        entry.utilityErrors,
        values[UTILITIES_PATH]
      ),
      utilityAcknowledgment:
        result !== 'absent' &&
        (!operation?.receipt || result.etag === operation.receipt.etag) &&
        section === 'utilities' &&
        operation?.utilityReset &&
        !Object.hasOwn(next, UTILITIES_PATH)
          ? result.etag
          : result !== 'absent' && entry.utilityAcknowledgment === result.etag
            ? entry.utilityAcknowledgment
            : undefined,
      // The operation is terminal; only current dirty generations remain useful.
      edits: dirtyGenerations(adopted),
      mutation: recoverySection ? 'conflict' : 'accepted',
      error: recoverySection ? new CreationError('conflict') : null,
      reconciliation: recoverySection ? result : null,
      recoverySection,
      recoveryObservation: recoverySection ? observation : undefined,
      recoveryPrevious: recoverySection ? recoveryPrevious : undefined,
      acceptedSections:
        result === 'absent' || replacement
          ? {}
          : {
              ...entry.acceptedSections,
              ...(section ? { [section]: true } : {}),
            },
    })
    this.operations.delete(key)
  }
  private refreshOwner = async () => {
    const lease = this.scope.lease()
    const client = this.scope.queryClient
    // Drop loaded cursors; the next observation is server-ordered page one, never an optimistic count.
    const predicate = (query: { queryKey: readonly unknown[] }) =>
      query.queryKey[0] === 'energy-owner-list' &&
      query.queryKey[1] === this.scope.identity &&
      query.queryKey[2] === this.origin
    await client.cancelQueries({ predicate })
    lease.assertCurrent()
    client.resetQueries({ predicate }).catch(() => {})
  }
  reloadForReconciliation = async (key: string, retireMarker = true) => {
    const lease = this.scope.lease()
    const generation = ++this.sequence
    this.reads.set(key, generation)
    this.recoveryReads.set(key, generation)
    this.replace(key, {
      recoveryObservation: undefined,
      reconciliation: null,
      ownerReadPending: true,
    })
    const isCurrentObservation = (observation: OwnerObservation) =>
      this.reads.get(key) === generation &&
      this.scope.detail(this.origin, key)?.observation === observation
    try {
      const observation = await this.read(key)
      lease.assertCurrent()
      if (!isCurrentObservation(observation)) return
      const { result, fence } = observation
      const marker = fence?.operation
      if (retireMarker && fence && marker?.method === 'PATCH') {
        const saved =
          result === 'absent'
            ? null
            : await ownerDigest(result.document.saved_id)
        lease.assertCurrent()
        if (!isCurrentObservation(observation)) return
        if (
          result === 'absent' ||
          saved !== marker.saved ||
          result.document.revision > marker.revision
        ) {
          await withOperationLock(fence.key, () => {
            lease.assertCurrent()
            const active = readOperation(fence.key)
            if (
              !isCurrentObservation(observation) ||
              active.stamp !== fence.stamp ||
              active.operation?.id !== marker.id
            )
              return
            const settled = writeOperation(fence.key, null)
            const adopted = this.scope.publishSettledObservation(
              this.origin,
              key,
              result,
              settled
            )
            this.replace(key, {
              mutation: 'conflict',
              error: new CreationError('conflict'),
              recoverySection: marker.section,
              reconciliation: result,
              recoveryObservation: adopted,
            })
          })
          return
        }
      }
      this.replace(key, {
        reconciliation: result,
        recoveryObservation: observation,
        ...(marker
          ? {
              mutation: 'outcome-unknown' as const,
              error: new CreationError('outcome-unknown'),
              recoverySection: marker.section,
            }
          : {
              mutation: 'conflict' as const,
              error: new CreationError('conflict'),
            }),
      })
    } catch {
      try {
        lease.assertCurrent()
        if (this.reads.get(key) === generation)
          this.replace(key, {
            error: new CreationError('unavailable'),
          })
      } catch {
        /* scope lost */
      }
    } finally {
      if (this.recoveryReads.get(key) === generation) {
        this.recoveryReads.delete(key)
        // Release only this attempt's pending state, including during suspension.
        const entry = this.entries.get(key)
        if (entry?.ownerReadPending) {
          this.entries.set(key, { ...entry, ownerReadPending: false })
          this.emit()
        }
      }
    }
  }
  reconciliationStatus = (
    key: string
  ): 'unread' | 'absent' | 'unchanged' | 'matching' | 'different' => {
    const entry = this.requireEntry(key)
    const observation = entry.reconciliation
    if (!observation) return 'unread'
    if (observation === 'absent') return 'absent'
    const operation = this.operations.get(key)
    if (!operation) return 'different'
    if (entry.baseline) {
      if (observation.document.saved_id !== entry.baseline.document.saved_id)
        return 'different'
      if (observation.document.revision <= entry.baseline.document.revision)
        return 'unchanged'
      if (
        observation.document.revision !==
        entry.baseline.document.revision + 1
      )
        return 'different'
    }
    if (
      operation.request.method === 'PUT' ||
      observation.document.schema_version !== PERSONAL_SCHEMA_VERSION ||
      observation.document.document_schema_version !== PERSONAL_SCHEMA_VERSION
    )
      return 'different'
    const observed = personal(observation.document)
    const intended = { display_name: null, ...operation.intended }
    return (Object.keys({ ...observed, ...intended }) as WritablePath[]).every(
      (path) => sameValue({ a: observed, b: intended, path: path })
    )
      ? 'matching'
      : 'different'
  }
  canReconcile = (key: string) => {
    const entry = this.get(key)
    const observation = entry?.recoveryObservation
    return (
      entry?.mutation === 'conflict' &&
      !entry.ownerReadPending &&
      observation?.fence &&
      !observation.fence.operation &&
      this.scope.detail(this.origin, key)?.observation === observation
    )
  }
  reconcile = async ({
    key,
    keepEdits,
  }: {
    key: string
    keepEdits: readonly WritablePath[]
  }) => {
    const entry = this.requireEntry(key)
    const observation = entry.reconciliation
    const qualified = entry.recoveryObservation
    const fence = qualified?.fence
    if (!observation || keepEdits.some((path) => !isWritablePath(path)))
      throw new Error('Read authoritative state first')
    if (!fence || !this.canReconcile(key))
      throw new Error('Write outcome remains unknown')
    const lease = this.scope.lease()
    await withOperationLock(fence.key, () => {
      try {
        lease.assertCurrent()
      } catch {
        return
      }
      const stored = readOperation(fence.key)
      if (
        this.get(key) !== entry ||
        !this.canReconcile(key) ||
        stored.stamp !== fence.stamp ||
        stored.operation
      )
        return
      this.reads.set(key, ++this.sequence)
      this.applyReconciliation({ key, keepEdits, entry, qualified })
    })
  }
  private applyReconciliation = ({
    key,
    keepEdits,
    entry,
    qualified,
  }: {
    key: string
    keepEdits: readonly WritablePath[]
    entry: DraftEntry
    qualified: OwnerObservation
  }) => {
    const observation = qualified.result
    const operation = this.operations.get(key)
    const affected = entry.recoverySection
      ? (this.registration(entry.recoverySection)?.paths ?? [])
      : keepEdits
    const dirty = dirtyPaths(entry)
    const retained = [
      ...new Set([
        ...dirty.filter((path) => !affected.includes(path)),
        ...keepEdits.filter((path) => affected.includes(path)),
      ]),
    ]
    const next =
      observation === 'absent'
        ? { display_name: null }
        : personal(observation.document)
    const values = { ...next }
    const buffers = Object.fromEntries(
      Object.entries(entry.buffers ?? {}).filter(([path]) =>
        retained.includes(controlOwner(path as ControlKey))
      )
    )
    let utilityReset: number | undefined
    const previous = entry.recoveryPrevious ?? baselineValues(entry)
    const overlaps = (
      [UTILITIES_PATH, SYSTEMS_PATH, RENOVATIONS_PATH] as const
    ).find(
      (path) =>
        dirty.includes(path) &&
        !affected.includes(path) &&
        !sameValue({ a: previous, b: next, path })
    )
    for (const path of retained) {
      if (
        !dirty.includes(path) &&
        !(path === UTILITIES_PATH && operation?.section === 'utilities')
      )
        continue
      delete values[path]
      if (path === UTILITIES_PATH && overlaps !== path) {
        const merged = mergeUtilityControlEdits({
          entry,
          current: next[UTILITIES_PATH],
          buffers,
          operation,
        })
        utilityReset = merged.utilityReset
        if (merged.utilities !== undefined)
          values[UTILITIES_PATH] = merged.utilities
      } else if (Object.hasOwn(entry.values, path))
        Object.assign(values, { [path]: entry.values[path] })
    }
    if (overlaps === UTILITIES_PATH) utilityReset = entry.utilityReset
    const nextSection =
      overlaps === UTILITIES_PATH
        ? 'utilities'
        : overlaps === SYSTEMS_PATH
          ? 'systems'
          : overlaps === RENOVATIONS_PATH
            ? 'renovations'
            : undefined
    this.operations.delete(key)
    this.replace(key, {
      baseline: observation === 'absent' ? null : observation,
      baselineStatus: observation === 'absent' ? 'absent' : 'present',
      observation: qualified,
      recoveredAbsence: observation === 'absent',
      ...(observation === 'absent'
        ? { acceptedSections: {} }
        : { canonical: observation.document.base }),
      values,
      utilityReset,
      utilityAcknowledgment:
        observation !== 'absent' &&
        observation.etag === entry.utilityAcknowledgment
          ? entry.utilityAcknowledgment
          : undefined,
      utilityErrors: retainedUtilityErrors(
        entry.utilityErrors,
        values[UTILITIES_PATH]
      ),
      edits: dirtyGenerations({
        ...entry,
        baseline: observation === 'absent' ? null : observation,
        values,
        buffers,
        utilityReset,
      }),
      buffers,
      mutation: nextSection ? 'conflict' : 'idle',
      error: nextSection ? new CreationError('conflict') : null,
      recoverySection: nextSection,
      recoveryPrevious: nextSection ? previous : undefined,
      reconciliation: nextSection ? observation : null,
      recoveryObservation: nextSection ? qualified : undefined,
    })
  }
}

// Internal transport: callers must use CreationController.saveSection. No refresh/retry loop.
const sendCreationMutation = async ({
  origin,
  buildingKey,
  request,
  body,
  signal,
  getAccessToken,
  assertCurrent,
  dispatch,
}: {
  origin: string
  buildingKey: string
  request: MutationRequest
  body: string
  signal: AbortSignal
  getAccessToken: (refresh?: boolean) => Promise<AuthAccessTokenResult>
  assertCurrent: () => void
  dispatch: (options: {
    send: () => Promise<Response>
    accessToken: string
  }) => Promise<{ response: Promise<Response> }>
}): Promise<AcceptedBuilding> => {
  const url = ownerBuildingUrl({
    origin,
    buildingKey,
    personalSchemaVersion: (request.body as { schema_version: 5 })
      .schema_version,
  })
  if (request.method === 'PATCH' && !request.etag)
    throw new CreationError('precondition')
  if (
    request.etag &&
    !/^"ub1:[0-9a-fA-F-]{36}:[1-9][0-9]*"$/.test(request.etag)
  )
    throw new CreationError('precondition')
  const token = await getAccessToken()
  assertCurrent()
  if (!token.ok) throw new CreationError('unauthenticated')
  if (signal.aborted) throw new CreationError('network')
  const sent = await dispatch({
    accessToken: token.accessToken,
    send: () =>
      fetch(url, {
        method: request.method,
        body,
        signal,
        cache: 'no-store',
        credentials: 'omit',
        redirect: 'error',
        referrerPolicy: 'no-referrer',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token.accessToken}`,
          ...(request.etag
            ? { 'If-Match': request.etag }
            : { 'If-None-Match': '*' }),
        },
      }),
  })
  let response: Response
  try {
    response = await sent.response
  } catch {
    throw new CreationError('outcome-unknown')
  }
  assertCurrent()
  if (
    response.headers.get('X-Energy-Write-Outcome') === 'unknown' ||
    !hasUpstreamNoStore(response.headers)
  )
    throw new CreationError('outcome-unknown')
  if (response.status !== (request.etag ? 200 : 201)) {
    if (response.status >= 200 && response.status < 400)
      throw new CreationError('outcome-unknown', response.status)
    if (response.status >= 500)
      throw new CreationError('outcome-unknown', response.status)
    const code = response.status === 422 ? null : await ownerErrorCode(response)
    const conflict =
      (response.status === 412 && code === 'precondition_failed') ||
      (response.status === 404 &&
        request.method === 'PATCH' &&
        code === 'saved_building_not_found')
    if (
      (response.status === 412 ||
        (response.status === 404 && request.method === 'PATCH')) &&
      !conflict
    )
      throw new CreationError('outcome-unknown', response.status)
    if (
      ![400, 401, 403, 404, 409, 412, 413, 422, 428].includes(response.status)
    )
      throw new CreationError('outcome-unknown', response.status)
    const kind = conflict
      ? 'conflict'
      : ((await personalServiceFailure(response)) ??
        statusKind(response.status))
    const fields: WritablePath[] = []
    const controls: ControlKey[] = []
    if (response.status === 422) {
      try {
        const value = await response.json()
        if (!Array.isArray(value?.detail))
          throw new Error('Invalid validation response')
        for (const item of value.detail) {
          if (!Array.isArray(item?.loc)) continue
          if (item.loc.includes('systems')) {
            const submitted = request.body as {
              scenario_inputs?: {
                systems?: PersonalValues[typeof SYSTEMS_PATH]
              }
              set?: {
                scenario_inputs?: {
                  systems?: PersonalValues[typeof SYSTEMS_PATH]
                }
              }
            }
            const control = submittedControl({
              location: item.loc,
              systems: (request.method === 'PUT'
                ? submitted.scenario_inputs
                : submitted.set?.scenario_inputs
              )?.systems,
            })
            if (control) controls.push(control)
          }
          const path = item.loc
            .filter(
              (part: unknown) =>
                typeof part === 'string' && part !== 'body' && part !== 'set'
            )
            .join('.')
          const utilityControl = submittedUtilityControl(path)
          if (utilityControl) controls.push(utilityControl)
          const renovationControl = submittedRenovationControl(path)
          if (renovationControl) controls.push(renovationControl)
          const owner = Object.keys(writeFieldsForErrors).find(
            (leaf) => path === leaf || path.startsWith(leaf + '.')
          )
          if (owner && isWritablePath(owner)) fields.push(owner)
          if (item.loc[1] === 'unset' && Number.isInteger(item.loc[2])) {
            const unset = (request.body as { unset?: WritablePath[] }).unset?.[
              item.loc[2]
            ]
            if (unset && isWritablePath(unset)) fields.push(unset)
          }
        }
      } catch {
        throw new CreationError('outcome-unknown', response.status)
      }
    }
    throw new CreationError(kind, response.status, fields, controls)
  }
  try {
    const result = validateOwnerResult({
      value: await response.json(),
      etag: response.headers.get('etag'),
      buildingKey,
    })
    assertCurrent()
    if (
      result.document.schema_version !== PERSONAL_SCHEMA_VERSION ||
      result.document.document_schema_version !== PERSONAL_SCHEMA_VERSION
    )
      throw new CreationError('contract')
    return result
  } catch {
    throw new CreationError('outcome-unknown')
  }
}
