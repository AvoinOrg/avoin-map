# Energy building creation boundary

This module owns private in-memory drafts and conditional saves for the Energy
creation page. Property and systems are registered above the routes; utilities, renovations, lookup and reports remain separately owned.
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
`PropertyRegistration` registers exactly the eleven property paths beneath
CreationProvider, before route form mounts. Other steps remain unavailable until
their owning modules register. Property owns purpose/year; systems owns the
existing registry `floor_area` (m²) and `heating_method` required dependencies.
These are independent of personal HVAC sources and the four internally heated
quantities in the reviewed F004.3 structured contract. `SystemsRegistration` owns
the atomic `scenario_inputs.systems` subtree and the five independent legacy
registry inputs. Coefficients remain non-writable disabled TBD panels.

Registration rejects unknown/read-only/container/wildcard paths, duplicate owners,
duplicate paths and cross-section edits. Three registry memberships are backend
validation; the structural client must not invent a registry catalog.
The active sidebar panel renders the registered component with `buildingKey`, `sectionId`,
`onBack`, `onCancel`, and numbered navigation. Unregistering a renderer retains
edits. Back returns to overview; cancel uses the same page route guard.

```tsx
const section = useCreationSection({ key: buildingKey, section: 'property' })
section.edit({ set: { 'scenario_inputs.apartment_studio_count': 0 } })
section.edit({ set: { 'overrides.construction_year': null } }) // explicit personal unknown
section.edit({ unset: ['overrides.construction_year'] }) // current-source fallback
await section.save() // explicit user intent only
section.discard() // restore that section's accepted saved values
section.reset() // remove only owned personal leaves; name clears to null
```

`useCreationDraft` exposes the canonical base, accepted owner document/ETag,
sparse working values, field edit generations, mutation state, reconciliation
observation and unsaved preview. `useCreationSection` additionally exposes
availability, touched, local validation errors, dirty, saved and complete
separately, plus `canSave`, scoped raw buffers and current completeness. An
accepted persisted baseline labels unchanged personal answers saved after reopen.
`acceptedSections` is only a receipt for an explicitly accepted save in this
controller lifetime; it is never reconstructed from backend input status.
Property completeness follows `property-required-inputs-2026-10-29`: purpose,
construction year, systems-owned floor_area and heating_method. Optional personal
class/year/residents/counts/charge/name never enter the denominator. Persisted v2
input_status is current evidence, not durable section-save history. Unsaved
required edits use one pure projection with separate missing/unavailable lists;
unavailable takes precedence, source prefill counts, and area zero is present.
A partial saved draft remains incomplete/unavailable. Preview never creates a row.

`editBuffer` retains invalid raw text/partial class choices in this same draft,
including remounts/reselection. Buffers participate in dirty guards, local errors,
reset/discard, generation fencing, reconciliation and session purge. They never
become persistence payloads. Atomic class/year/systems objects and collections are recursively copied and frozen;
structural equality distinguishes absence, null and known values. Historical
read values survive unrelated PATCH; validation applies to submitted new intent.

Backend field errors are sanitized paths on `draft.error.fields`. Systems numeric
buffers and specific errors additionally use `ControlKey` identities. Shares use
source UUIDs, not live array positions. Every control belongs to one atomic write
path and uses that path's generation fence. Source removal prunes its raw buffers;
reset/discard clears all owned controls. A submitted 422 index is mapped against
the frozen submitted sources and suppressed after a newer atomic edit.

## Saves, reset and concurrency

The write transport is private to the controller. `saveSection` checks ownership,
registration/availability, validation, explicit intent, canonical confirmation,
ordinary owner-read state and the per-key lane. Initial save sends PUT with
`If-None-Match: *`, the negotiated personal schema and only that section's changed sparse values.
Existing saves send PATCH with the accepted exact strong `If-Match`, nested set,
leaf unset and optional top-level display name. No section-only replacement PUT
exists. PATCH omission preserves siblings, explicit null blocks fallback, zero
is retained where allowed, and unset removes presence. Reset of a never-saved
draft remains local. A separate explicit Save after authenticated absence may
create a valid empty/source-only partial record; a clean existing row is a no-op. Reset of saved values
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
Unsupported consumption/renovation fields remain their siblings' contract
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

Personal detail/list/mutations share a session/API-scoped representation policy.
Private reads select `personal_schema_version=5` and writes use `schema_version:5`,
independently of HVAC catalog availability. Catalog failures affect HVAC choices,
never the selected private representation. Unsupported responses fail closed;
there is no lower-version write fallback. Cache identities and mutation refresh
include the version. Canonical/base remains v1, and legacy DTO parsers remain
intact. Historical stored documents are promoted only by an explicit conditional
v5 mutation; viewing and selection never write saved state.
Purpose discovery validates the adopted seven-code catalog pin, uses actual
localized labels and no-store, and has an explicit retryable unavailable state.
Catalog outage does not block unrelated sparse writes or reset.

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

Both named probes require a doctor-verified disposable reviewed-v2 runtime and
pin their controller representation to v2 inside the test module. Canonical
reads stay v1; personal reads/writes and conditional DELETE cleanup explicitly
select v2. Independent PUT/PATCH bodies include `schema_version: 2`.
Cleanup is limited to the manifest's synthetic owners/keys (plus the designated
`delayed-building` uncertainty fixture), asserts DELETE 204 and a fresh GET 404,
and runs on completion/failure so both checks can be repeated. The test-only raw
Node cleanup helper preserves dot-key paths without adding DELETE to the
production bridge. Never point these mutation-bearing tests at ordinary sandbox
state or the real-auth candidate database.

```sh
yarn test --runInBand --runTestsByPath src/applets/energy/common/buildingCreation/integration.test.ts
yarn test --runInBand --runTestsByPath src/applets/energy/common/buildingCreation/uncertainty.integration.test.ts
```

## Structured personal HVAC

`systems/model.ts` owns pure source identity operations, permissive personal
number parsing and unchanged required-input completeness. Every new HVAC answer
is optional. Shares mean annual useful space heat excluding hot water; quantities
are independent internal measurements, residential excluding common/non-residential
space. Omission/null/none/zero/false remain distinct. Equipment is self-reported
and independent of selected sources. No mapping to scalar registry fields or
report calculations is made. The technical pin supplies no scientific defaults.

`scenario_inputs.systems` is a whole-subtree PATCH replacement; descendant unsets
are forbidden. Changes start from the current private draft. Numeric-only,
equipment-only, clearing and retained-source edits remain possible during a
catalog outage after v3 was established. New choices require selectable discovery
entries. Reorder/primary switches preserve UUIDs; replacements and re-additions
allocate new identities and discard the removed source's answers.

A separate guarded v3 persistence probe pins its controller representation to
v3, explicitly loads the reviewed HVAC catalog, uses
`.dev/energy-hvac-v3-runtime.json`, and refuses normal port 6903, an unreviewed
commit or a non-disposable target:

```sh
yarn test --runInBand --runTestsByPath src/applets/energy/common/buildingCreation/systems/integration.test.ts
CODEX_ORCH_IN_CONTAINER=1 node utils/scripts/energy-hvac-acceptance.mjs .tmp/F107.6.1-app
```

Runtime doctor provisions this temporary fixture. The browser harness uses
verified development Chrome and fresh contexts, synthetic auth and public-selection
seams, real private-state API writes/read/reopen, conditional cleanup and no
personal browser state. These local proofs do not establish deployed/provider or
report acceptance. Existing v2 probes above remain version-specific.

F107.6.2 may copy accepted personal systems/scalar inputs later. It must regenerate
source UUIDs/remap primary, preserve sparse meanings and omit coefficients,
effective/canonical values, owner/saved identities, revisions and completion/save
history. This leaf supplies no enabled placeholder copy action.
