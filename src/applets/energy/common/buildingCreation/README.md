# Energy building creation boundary

This module owns private in-memory drafts and conditional saves for the Energy
creation page. It does not implement the four forms, lookup, or a report engine.
Use this interface for F107.4.2 and F107.5–F107.9; do not create another draft store
or call a write transport from a form.

## Identity and selection

`CreationProvider` lives below `SavedBuildingsProvider`, above route content.
`useCreationController()` returns null during SSR, unverified/loading auth,
sign-out or missing API configuration. A controller belongs to one trusted core
session incarnation **and** API origin. It reuses the core token acquisition and
incarnation fence, never decodes tokens or derives backend owners. Token rotation
and rolling expiry preserve drafts. Session destruction synchronously purges values,
owned requests and pending-operation snapshots. Private values never enter map
stores, QueryClientProvider, dehydration, browser storage, analytics or devtools.

Map now and lookup later use `CanonicalSelectionLane.select` with an exact opaque key;
it calls `fetchCanonicalBuilding` and fences late success/error generations.
The map-specific `creationCandidate` rejects numeric/missing properties and ID
fallbacks. Only matching, closed canonical responses may call `controller.confirm`.
The page fences rapid selection generations and uses `useCreationNavigation`
for reselection, clear, cancel, route changes/back/forward and before-unload.
Selection, sign-in, navigation and canonical/owner reads never create a record.

`confirm` reuses one draft per exact key. Owner status distinguishes loading,
authenticated 404 (absent), accepted present, and unavailable. Unavailable never
means absent. During temporary core loading, the provider hides the controller
but retains it for the same session incarnation. On restoration, the page calls
`confirm` again: an interrupted initial owner read restarts, while a still-active
read is reused. Neither path discards edits or treats interruption as absence.
Canonical source, saved baseline/document/ETag, working sparse
values and preview/provenance are separate. Current source loss sets canonical
null; historical summaries never become fallback source. Official/model facts
remain unchanged and are not recalculated from personal values.

## Registration and rendering

Stable section order: `property`, `systems`, `utilities`, `renovations`.
All four are unavailable/incomplete until their owning module registers a real
form. Register the module above the creation route, not only after opening a form.
For example, a future form provider may use:

```tsx
const controller = useCreationController()
useEffect(() => controller?.registerSection({
  id: 'property',
  paths: ['overrides.floor_area'], // Only this sibling's supported fields.
  available: true,
  validate: values => [], // Supply actual form validation; no fake production registration.
  render: PropertyForm,
}), [controller])
```

This example describes integration, not an authorized current property form.
Registration rejects unknown/read-only/container/wildcard paths, duplicate owners,
duplicate paths and cross-section edits. Three registry memberships are backend
validation; the structural client must not invent a registry catalog.
`CreationSections` renders the registered component with `buildingKey`, `sectionId`,
`onBack`, `onCancel`, and numbered navigation. Unregistering a renderer retains
edits. Back returns to overview; cancel uses the same page route guard.

```tsx
const section = useCreationSection({ key: buildingKey, section: 'property' })
section.edit({ set: { 'overrides.floor_area': 0 } })
section.edit({ set: { 'overrides.floor_area': null } }) // explicit personal unknown
section.edit({ unset: ['overrides.floor_area'] })       // current-source fallback
await section.save() // explicit user intent only
section.discard()    // restore that section's accepted saved values
section.reset()      // remove only owned personal leaves; name clears to null
```

`useCreationDraft` exposes the canonical base, accepted owner document/ETag,
sparse working values, field edit generations, mutation state, reconciliation
observation and unsaved preview. `useCreationSection` additionally exposes
availability, touched, local validation errors, dirty, saved and complete
separately. A section is complete only following an accepted explicit section
save and valid current local state. Canonical prefill and interaction alone do
not count. V1 persists no section-completion markers: after a fresh session,
previous section-completion history is unknown, rather than invented.
Backend field errors are sanitized paths on `draft.error.fields`.

## Saves, reset and concurrency

The write transport is private to the controller. `saveSection` checks ownership,
registration/availability, validation, dirty intent, canonical confirmation,
ordinary owner-read state and the per-key lane. Initial save sends PUT with
`If-None-Match: *`, schema 1 and only that section's changed sparse values.
Existing saves send PATCH with the accepted exact strong `If-Match`, nested set,
leaf unset and optional top-level display name. No section-only replacement PUT
exists. PATCH omission preserves siblings, explicit null blocks fallback, zero
is retained where allowed, and unset removes presence. Reset of a never-saved
draft remains local and cannot create an empty record. Reset of saved values
requires a subsequent explicit section save. Display-name clear is null.

Only one write per key is permitted. Other sections can still edit locally.
The dispatch snapshot and per-field generations preserve unsaved sibling changes
and edits made after dispatch, including edits to the same submitted field.
Late owner reads cannot downgrade an accepted mutation. Accepted responses must
match key, UUID/revision, strong `"ub1:<uuid>:<revision>"` ETag and sparse submitted
state. The private owner detail cache is refreshed, and collection queries reset
to page one; there is no optimistic row/count increment.

32 KiB UTF-8 body size, closed writable paths, finite quantities, counts, year,
Unicode text/control/length policy and pinned ventilation choices are enforced
before dispatch. Read DTOs retain historical values outside current input bounds.
Unsupported consumption/cooling/renovation fields remain their siblings' contract
gates; no arbitrary JSON form slots are available.

## Failure and reconciliation

Definitive validation/permission/dependency failures retain edits. A rejected 401
may ask core to refresh, but the write is never automatically replayed. A 412
stops saving until `reloadForReconciliation(key)` and deliberate
`reconcile({ key, keepEdits })`; reading alone never overwrites edits or retries.
`keepEdits` selects local field intents, including absent/unset intents.
Use `dirtyPaths(draft)` to offer keeping all current local changes. The `edits`
map contains response-fencing generations, not unsaved intent. Reconciliation
always adopts authoritative values for clean fields, even if a caller supplies
obsolete generation keys. Terminal adoption retires clean generation entries.
`CreationRecovery` connects those operations to the actual page.

A transport abort/lost response, malformed success or unexpected write response
may mean the server committed. State becomes `outcome-unknown`; no saved indicator
or retry is allowed. The snapshot survives route/section remounts. One bounded owner readback follows an uncertain response without adoption or retry;
further readback can be requested explicitly. Only an observed newer saved incarnation/
revision with matching **sparse personal state** permits explicit adoption.
Newer local edits survive that adoption. A 404, unchanged revision or unavailable readback leaves the outcome unresolved;
an in-flight write may still commit. A differing positive newer revision/incarnation
requires an explicit reconciliation choice, and any later explicit save uses its
current If-Match as PATCH. This does not claim the original submitted content was saved. The delivered backend has no idempotency/terminal-observation
API, so this module cannot safely prove a negative outcome in those cases.
Leaving retains uncertainty for this scope. Session destruction purges memory;
a new trusted session starts from fresh owner reads and conditional safety.

## Transport and verification

Ordinary whole keys use one encodeURIComponent boundary; dot keys use the fixed
same-origin raw Node HTTP(S) bridge. That bridge permits only `.`/`..`, canonical
GET and owner GET/PUT/PATCH, validates origin and conditional headers, strips
cookies, bounds bodies/responses, rejects redirects, preserves statuses/ETag/
Bearer challenges and no-cache(public)/no-store(private), and logs no bodies.
No environment flag enables synthetic production identity or a debug write route.

Targeted model, client, selection, page and real HTTP bridge tests are colocated.
`integration.test.ts` is an explicit doctor-managed local proof using a private
`.dev/energy-creation-runtime.json` fixture manifest. Both integration suites require an explicit `--runTestsByPath` invocation and are
skipped by ordinary Jest discovery. They must run separately;
synthetic sessions/introspection/canonical fixtures are not real Zitadel or live
source/owner/deployed durability acceptance. Ordinary-user deployed cases stay
with F107.3.2/F107.9. No extra product save control exists for adapter testing.
