import { personalRepresentation } from '../savedBuildings/representation'
import { SYSTEMS_PATH } from '../savedBuildings/hvac'
import {
  controlOwner,
  submittedControl,
  type ControlKey,
} from './systems/controls'
import { fetchPurposeCatalog, type PurposeCatalog } from './property/catalog'
import type { AuthAccessTokenResult } from '#/common/auth/types'
import type { ComponentType } from 'react'
import type { SavedBuildingsScope } from '../savedBuildings/lifecycle'
import { fetchSavedBuilding } from '../savedBuildings/client'
import {
  SavedBuildingError,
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
  buildingUrl,
  validateMutationResult,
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
  dispatched: boolean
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
    !['pending', 'conflict', 'outcome-unknown'].includes(entry.mutation) &&
    !dirty
  const completion = registration?.completion?.(entry)
  const valid = !!registration?.available && errors.length === 0
  const canSave =
    valid &&
    (dirty || entry.baselineStatus === 'absent') &&
    ['absent', 'present'].includes(entry.baselineStatus) &&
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
      await this.representation.resolve(true)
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
      if (this.representation.blocked)
        for (const [key, entry] of this.entries)
          this.entries.set(key, {
            ...entry,
            baselineStatus: 'unavailable',
            error: new CreationError('contract'),
          })
      this.emit()
    })
    scope.onClear(() => {
      this.controllers.forEach((controller) => controller.abort())
      this.controllers.clear()
      this.entries.clear()
      this.operations.clear()
      this.reads.clear()
      this.baselineReads.clear()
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
    this.registrations.set(registration.id, registration)
    this.emit()
    // Registration owns domain fields; removing a mounted renderer never discards values.
    return () => {
      if (this.registrations.get(registration.id) === registration) {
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
        entry.baselineStatus === 'loading' &&
        !this.baselineReads.has(base.building_key)
      )
        void this.loadBaseline(base.building_key)
      return entry
    }
    entry = {
      buildingKey: base.building_key,
      canonical: base,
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
    this.entries.set(base.building_key, entry)
    this.emit()
    void this.loadBaseline(base.building_key)
    return entry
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
    const timeout = setTimeout(() => controller.abort(), 15_000)
    const lease = this.scope.lease()
    try {
      const value = await fetchSavedBuilding({
        origin: this.origin,
        personalSchemaVersion: await this.representation.resolve(),
        buildingKey: key,
        signal: controller.signal,
        ...lease,
      })
      lease.assertCurrent()
      return validateMutationResult({
        value: value.document,
        etag: value.etag,
        buildingKey: key,
      })
    } catch (error) {
      lease.assertCurrent()
      if (error instanceof SavedBuildingError && error.kind === 'not-found')
        return 'absent' as const
      throw error
    } finally {
      clearTimeout(timeout)
      this.controllers.delete(controller)
    }
  }
  loadBaseline = async (key: string) => {
    const entry = this.requireEntry(key)
    if (
      entry.mutation === 'pending' ||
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
      const result = await this.read(key)
      lease.assertCurrent()
      if (this.reads.get(key) !== generation) return
      this.rebaseBaseline({ key, result })
    } catch (error) {
      try {
        lease.assertCurrent()
        if (this.reads.get(key) === generation)
          this.replace(key, {
            baselineStatus: 'unavailable',
            error: new CreationError(
              error instanceof SavedBuildingError
                ? error.kind === 'forbidden'
                  ? 'forbidden'
                  : error.kind === 'unauthenticated'
                    ? 'unauthenticated'
                    : error.kind === 'personal-document-version-conflict' ||
                        error.kind === 'personal-schema-upgrade-required' ||
                        error.kind === 'purpose-catalog-unavailable' ||
                        error.kind === 'contract'
                      ? error.kind
                      : 'unavailable'
                : 'unavailable'
            ),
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
  rebaseBaseline = ({
    key,
    result,
  }: {
    key: string
    result: AcceptedBuilding | 'absent'
  }) => {
    const current = this.requireEntry(key)
    if (
      ['pending', 'outcome-unknown', 'conflict'].includes(current.mutation) ||
      (result !== 'absent' && result.document.building_key !== key) ||
      (result === 'absent'
        ? current.baselineStatus === 'absent'
        : current.baselineStatus === 'present' && current.baseline === result)
    )
      return
    if (
      result !== 'absent' &&
      current.baseline &&
      (result.document.saved_id !== current.baseline.document.saved_id ||
        result.document.revision < current.baseline.document.revision)
    )
      return
    if (result !== 'absent' && result.document.schema_version === 3)
      this.representation.observeV3()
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
    // An atomic systems replacement cannot silently rebase across another
    // writer's different subtree. Use the same deliberate recovery lane as 412.
    if (
      current.baseline &&
      result !== 'absent' &&
      changed.includes(SYSTEMS_PATH) &&
      !sameValue({ a: previous, b: next, path: SYSTEMS_PATH }) &&
      !sameValue({ a: current.values, b: next, path: SYSTEMS_PATH })
    ) {
      this.replace(key, {
        mutation: 'conflict',
        error: new CreationError('conflict'),
        reconciliation: result,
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
      values,
      buffers,
      error: null,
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
    if (value !== undefined)
      this.editSection({
        key,
        section,
        intent: { set: { [path]: value } },
        preserveControls: control !== path,
      })
    const entry = this.requireEntry(key)
    this.replace(key, {
      buffers: {
        ...entry.buffers,
        [control]: { raw, invalid: value === undefined },
      },
      edits: { ...entry.edits, [path]: ++this.sequence },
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
  }
  resetSection = ({ key, section }: { key: string; section: SectionId }) =>
    this.editSection({
      key,
      section,
      intent: { unset: [...this.requireSection(section).paths] },
    })
  discardDraftEdits = (key: string) => {
    const entry = this.requireEntry(key)
    if (['pending', 'outcome-unknown', 'conflict'].includes(entry.mutation))
      throw new Error('Resolve operation before discarding')
    this.replace(key, {
      values: baselineValues(entry),
      edits: {},
      buffers: {},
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
    const status = sectionStatus(entry, registration)
    if (
      !status.canSave ||
      !['absent', 'present'].includes(entry.baselineStatus) ||
      ['pending', 'conflict', 'outcome-unknown'].includes(entry.mutation) ||
      (!entry.baseline && !entry.canonical)
    )
      throw new Error('Draft is not saveable')
    const personalSchemaVersion = this.representation.version ?? 2
    if (
      Object.hasOwn(entry.values, SYSTEMS_PATH) &&
      personalSchemaVersion !== 3
    )
      throw new Error('HVAC capability unavailable')
    if (this.representation.blocked)
      throw new Error('Incompatible HVAC capability')
    const initial = entry.baselineStatus === 'absent'
    const changed = dirtyPaths(entry, registration.paths)
    const supplied = Object.fromEntries(
      changed
        .filter((path) => Object.hasOwn(entry.values, path))
        .map((path) => [path, entry.values[path]])
    ) as PersonalValues
    const nested = nestValues(supplied)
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
            set: {
              ...(nested.overrides ? { overrides: nested.overrides } : {}),
              ...(nested.scenario_inputs
                ? { scenario_inputs: nested.scenario_inputs }
                : {}),
            },
            unset: changed.filter(
              (path) =>
                path !== 'display_name' && !Object.hasOwn(entry.values, path)
            ),
          },
    }
    encodeWriteBody(request.body)
    const operation: Operation = {
      section,
      request,
      intended: snapshotValues(baselineValues(entry)),
      generations: { ...entry.edits },
      dispatched: false,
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
    try {
      const result = await sendCreationMutation({
        origin: this.origin,
        buildingKey: key,
        request,
        signal: controller.signal,
        ...lease,
        onDispatch: () => {
          operation.dispatched = true
        },
      })
      lease.assertCurrent()
      if (
        entry.baseline &&
        (result.document.saved_id !== entry.baseline.document.saved_id ||
          result.document.revision !== entry.baseline.document.revision + 1)
      )
        throw new CreationError('outcome-unknown')
      const expected = { display_name: null, ...operation.intended }
      const observed = personal(result.document)
      if (
        (!entry.baseline && result.document.revision !== 1) ||
        (Object.keys({ ...expected, ...observed }) as WritablePath[]).some(
          (path) => !sameValue({ a: expected, b: observed, path: path })
        )
      )
        throw new CreationError('outcome-unknown')
      this.adopt({ key, result, operation, section })
    } catch (error) {
      try {
        lease.assertCurrent()
        const failure =
          error instanceof CreationError
            ? error
            : new CreationError(
                operation.dispatched ? 'outcome-unknown' : 'unavailable'
              )
        this.replace(key, {
          mutation:
            failure.kind === 'conflict'
              ? 'conflict'
              : failure.kind === 'outcome-unknown'
                ? 'outcome-unknown'
                : 'failed',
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
        })
        if (failure.kind === 'outcome-unknown') {
          // One bounded observation helps resolve a committed-but-lost response.
          // It never adopts state or retries the write automatically.
          await this.reloadForReconciliation(key)
        }
        if (failure.kind === 'unauthenticated') {
          try {
            await lease.getAccessToken(true)
          } catch {
            /* explicit next intent required */
          }
        }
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
    operation,
    section,
  }: {
    key: string
    result: AcceptedBuilding
    operation: Operation | null
    section?: SectionId
  }) => {
    const entry = this.requireEntry(key)
    const next = personal(result.document)
    const values = snapshotValues(next)
    const buffers = { ...entry.buffers }
    for (const control of Object.keys(buffers) as ControlKey[])
      if (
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
    this.reads.set(key, ++this.sequence)
    this.replace(key, {
      buffers,
      baseline: result,
      baselineStatus: 'present',
      canonical: result.document.base,
      values,
      // The operation is terminal; only current dirty generations remain useful.
      edits: dirtyGenerations({ ...entry, baseline: result, values }),
      mutation: 'accepted',
      error: null,
      reconciliation: null,
      acceptedSections: {
        ...entry.acceptedSections,
        ...(section ? { [section]: true } : {}),
      },
    })
    this.operations.delete(key)
    void this.refreshOwner(key, result).catch(() => {})
  }
  private refreshOwner = async (key: string, result: AcceptedBuilding) => {
    const lease = this.scope.lease()
    const client = this.scope.queryClient
    const queryKey = [
      'energy-owner-detail',
      this.scope.identity,
      this.origin,
      key,
      result.document.schema_version,
    ]
    await client.cancelQueries({ queryKey, exact: true })
    lease.assertCurrent()
    if (this.entries.get(key)?.baseline !== result) return
    client.setQueryData(queryKey, result)
    // Drop loaded cursors; the next observation is server-ordered page one, never an optimistic count.
    const predicate = (query: { queryKey: readonly unknown[] }) =>
      query.queryKey[0] === 'energy-owner-list' &&
      query.queryKey[1] === this.scope.identity &&
      query.queryKey[2] === this.origin
    await client.cancelQueries({ predicate })
    lease.assertCurrent()
    if (this.entries.get(key)?.baseline !== result) return
    client.resetQueries({ predicate }).catch(() => {})
  }
  reloadForReconciliation = async (key: string) => {
    const lease = this.scope.lease()
    const generation = ++this.sequence
    this.reads.set(key, generation)
    try {
      const result = await this.read(key)
      lease.assertCurrent()
      if (this.reads.get(key) !== generation) return
      this.replace(key, { reconciliation: result })
    } catch {
      try {
        lease.assertCurrent()
        this.replace(key, { error: new CreationError('unavailable') })
      } catch {
        /* scope lost */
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
    }
    const observed = personal(observation.document)
    const intended = { display_name: null, ...operation.intended }
    return (Object.keys({ ...observed, ...intended }) as WritablePath[]).every(
      (path) => sameValue({ a: observed, b: intended, path: path })
    )
      ? 'matching'
      : 'different'
  }
  reconcile = ({
    key,
    keepEdits,
  }: {
    key: string
    keepEdits: readonly WritablePath[]
  }) => {
    const entry = this.requireEntry(key)
    const observation = entry.reconciliation
    if (!observation || keepEdits.some((path) => !isWritablePath(path)))
      throw new Error('Read authoritative state first')
    const operation = this.operations.get(key)
    if (entry.mutation === 'outcome-unknown') {
      const status = this.reconciliationStatus(key)
      // A 404 or unchanged revision cannot exclude a still-pending commit.
      if (
        observation === 'absent' ||
        !operation ||
        ['unread', 'unchanged'].includes(status)
      )
        throw new Error('Write outcome remains unknown')
      if (status === 'matching') {
        this.adopt({
          key,
          result: observation,
          operation,
          section: operation.section,
        })
        return
      }
      // A newer revision/incarnation fences the original conditional request.
      // Deliberate reconciliation adopts the current baseline, without claiming
      // that the original submitted content was accepted or replaying the write.
    }
    if (!['conflict', 'outcome-unknown'].includes(entry.mutation))
      throw new Error('No conflict to reconcile')
    const next =
      observation === 'absent'
        ? { display_name: null }
        : personal(observation.document)
    const values = { ...next }
    for (const path of dirtyPaths(entry).filter((path) =>
      keepEdits.includes(path)
    )) {
      delete values[path]
      if (Object.hasOwn(entry.values, path))
        Object.assign(values, { [path]: entry.values[path] })
    }
    this.operations.delete(key)
    this.replace(key, {
      baseline: observation === 'absent' ? null : observation,
      baselineStatus: observation === 'absent' ? 'absent' : 'present',
      ...(observation === 'absent'
        ? { acceptedSections: {} }
        : { canonical: observation.document.base }),
      values,
      edits: dirtyGenerations({
        ...entry,
        baseline: observation === 'absent' ? null : observation,
        values,
      }),
      buffers: Object.fromEntries(
        Object.entries(entry.buffers ?? {}).filter(([path]) =>
          keepEdits.includes(controlOwner(path as ControlKey))
        )
      ),
      mutation: 'idle',
      error: null,
      reconciliation: null,
    })
  }
}

// Internal transport: callers must use CreationController.saveSection. No refresh/retry loop.
const sendCreationMutation = async ({
  origin,
  buildingKey,
  request,
  signal,
  getAccessToken,
  assertCurrent,
  onDispatch,
}: {
  origin: string
  buildingKey: string
  request: MutationRequest
  signal: AbortSignal
  getAccessToken: (refresh?: boolean) => Promise<AuthAccessTokenResult>
  assertCurrent: () => void
  onDispatch: () => void
}): Promise<AcceptedBuilding> => {
  const body = encodeWriteBody(request.body)
  const url = buildingUrl({
    origin,
    buildingKey,
    personalSchemaVersion: (request.body as { schema_version: 2 | 3 })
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
  let response: Response
  try {
    onDispatch()
    response = await fetch(url, {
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
    })
  } catch {
    throw new CreationError('outcome-unknown')
  }
  assertCurrent()
  if (response.headers.get('X-Energy-Write-Outcome') === 'unknown')
    throw new CreationError('outcome-unknown')
  if (response.status !== (request.etag ? 200 : 201)) {
    if (response.status >= 200 && response.status < 400)
      throw new CreationError('outcome-unknown', response.status)
    if (response.status >= 500 && response.status !== 503)
      throw new CreationError('outcome-unknown', response.status)
    const kind =
      (await personalServiceFailure(response)) ?? statusKind(response.status)
    const fields: WritablePath[] = []
    const controls: ControlKey[] = []
    if (response.status === 422) {
      try {
        const value = await response.json()
        if (Array.isArray(value?.detail))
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
            const owner = Object.keys(writeFieldsForErrors).find(
              (leaf) => path === leaf || path.startsWith(leaf + '.')
            )
            if (owner && isWritablePath(owner)) fields.push(owner)
            if (item.loc[1] === 'unset' && Number.isInteger(item.loc[2])) {
              const unset = (request.body as { unset?: WritablePath[] })
                .unset?.[item.loc[2]]
              if (unset && isWritablePath(unset)) fields.push(unset)
            }
          }
      } catch {
        /* status remains authoritative; never reflect backend prose */
      }
    }
    throw new CreationError(kind, response.status, fields, controls)
  }
  try {
    const result = validateMutationResult({
      value: await response.json(),
      etag: response.headers.get('etag'),
      buildingKey,
    })
    assertCurrent()
    return result
  } catch {
    throw new CreationError('outcome-unknown')
  }
}
