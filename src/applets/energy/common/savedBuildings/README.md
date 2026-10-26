# Energy owner reads

The reusable entry is `APP_ROUTE_KEYS.ENERGY_SAVED_BUILDING`, with
`savedBuildingRouteOptions({ buildingKey, locale? })`. Pass the **raw canonical
key**, never `saved_id` or an encoded value. TanStack serializes `building_key`
search state. Main mode uses `/<locale>/energy/saved-building`; standalone route
promotion uses `/<locale>/saved-building`. The route has no loader/private SSR
prefetch. Reload, history and locale navigation carry only public navigation
intent. Public polygon selection is unrelated to the saved selection.

`SavedBuildingsProvider` lives in the Energy runtime. Consumers use:

- `useSavedBuilding(buildingKey | null)`: full `{ document, etag }`, status,
  sanitized error, loading/refreshing, configuration state and `refresh()`.
- `useSavedBuildingsList({ limit = 20 })`: deduplicated items, error/loading,
  `next_cursor`, `hasNextPage`, `fetchNextPage()` and first-page `refresh()`.
- `fetchSavedBuilding` / `fetchSavedBuildingsPage`: validated GET-only transport
  used through the scope's fenced request function. They require a signal,
  origin, core-token acquisition and a current-request assertion.

`APP_ROUTE_KEYS.ENERGY_SAVED_BUILDINGS` opens the read-only collection:
`/<locale>/energy/saved-buildings`, promoted to `/<locale>/saved-buildings` in
standalone mode. The home card and collection share a bounded page size of 20.
Loaded counts explicitly say total unknown while a cursor remains; exhausted
pagination reports only the loaded count. Pagination is live, not a snapshot.
Errors never establish emptiness. Invalid cursor errors offer a first-page
restart; later-page errors preserve only the active owner's accepted rows.
Every row opens the full detail destination above, including unavailable sources.
Creation, forms and mutation helpers remain unavailable.

## Identity and private memory

The core session incarnation, core session user ID and core user ID partition
frontend memory. These are **not API ownership credentials**. The API still
introspects the opaque provider access token and owns exact trusted issuer and
subject authorization. No token decoding, email matching or owner filter exists.
A new core session conservatively discards cached data, even for the same backend
owner. Token bytes and rolling expiry timestamps never form cache-owner keys.

`getAuthAccessTokenForSession` reads fresh core session snapshots before and after
pending provider work. Its optional forced refresh calls the existing Better
Auth provider refresh endpoint. Energy coordinates concurrent acquisition and
allows one guarded core refresh/GET retry after 401. Account replacement during
acquisition cannot authorize a request under the earlier scope.

Each mounted provider owns one stable private QueryClient; the installed Query
observer binds its client at mount. It is separate from the shell/public client,
not registered with devtools, not persisted, not dehydrated and not shared across
SSR requests. Queries only execute in a verified browser session. Query identities
contain the frontend scope, configured origin and exact key or limit/cursor.
Request generation, per-request identity and cancellation additionally fence
publication. Detail memory is dropped when inactive; inactive list memory has a
60-second collection window. No private payload goes into a map/user store.

Loading/unverified core identity hides results and cancels requests. Account
replacement, invalid/expired session and sign-out clear the prior scope's queries,
cursors and document/ETag references. Both the registered user-store sign-out
action and direct core `signOutAuth` synchronously invalidate private access.
A failed sign-out request does not restore it. Known session expiry also has a
timer and focus check, plus a render-time expiry fence. Terminal 401 requires
reauthentication. A verified same-owner 503/network refresh error may retain the
last detail with a stale notice; authoritative detail failures discard it.

## Transport and representation

Set `PUBLIC_ENERGY_BUILDING_API_ORIGIN` to the intended API origin. Direct browser
reads send core's provider Bearer token, omit cookies, reject redirects and use
`cache: 'no-store'`. The API must allow the browser origin/Authorization preflight
and expose ETag. Public area configuration is separate and unchanged.

Browser URL parsers normalize the valid keys `.` and `..`, even in percent-encoded
form. Only those two keys use `/api/energy/saved-building?building_key=...`, an
Energy-owned raw-path GET bridge. It forwards the already session-bound core
Bearer token, without cookies or alternate authentication. Node's raw HTTP path
preserves the whole-key encoding. The bridge permits no other keys, query fields
or operations; it forwards status, quoted ETag, Bearer challenge and no-store,
with bounded response size/time and no redirect following. Optional server-only
`ENERGY_BUILDING_API_ORIGIN` supplies a server-reachable origin; otherwise it uses
the public origin. Keep both origins aligned to the same backend.

The backend contract authority is `d0b3451b6c47cb34578411b754a1274af4cf0471` in
avoin-energy-map-service, `src/api/building-contract-v1.schema.json` and the owner,
building, auth and share handoffs. `schema.ts` contains the reachable read DTOs;
validation applies no defaults/coercion and preserves sparse personal presence.
Deprecated saved codes and finite source quantities outside new-input bounds
remain readable. Cross-key envelopes and contradictory personal-null provenance
are rejected with sanitized contract errors.

ETag is retained exactly with its document, including quotes. It validates saved
personal state, not current source freshness. Reopening and refresh always issue
fresh GETs; no conditional GET/304 or ETag-based source cache is used. Collection
requests have only limit/cursor, preserve opaque cursors and server order, and
replace duplicate saved IDs in place with their latest observation. Refresh drops
the old cursor chain. Pages are not a frozen snapshot and provide no total.

The saved view consumes backend `effective` and provenance, rather than overlaying
values or fabricating map features. It retains base, sparse overrides, scenario
inputs, history and ETag separately in the full private document. Official
certificate denominators, published-certificate snapshots and source-based model
facts stay distinct. No published model is recalculated from personal inputs.
Historical identity never supplies missing current fields or a current polygon.

## Browser-local first use

`EnergyJourneyProvider` owns `energy-saved-buildings-v1` above child routes. First
use means the first eligible authenticated home visit for the stable core
session-user/user ID pair in this browser profile and origin, independent of
whether the collection is empty or populated. V1 has no server first-login flag.
Private request scoping still uses the full session incarnation described above.

Only journey version plus started/completed/dismissed/cancelled status is stored
in localStorage under that account/version namespace. No building, address, key,
cursor, ETag, document or token is persisted. Terminal status survives refresh,
route remounts and subsequent logins. An interrupted started run restores as
cancelled. Storage failures fall back to module memory; refresh retention then
cannot be guaranteed. Clearing browser storage, a new profile/device/origin or a
new journey version creates a new lifetime.

Tips wait for visible actual card/account targets, then run saved-card followed
by account. Losing the route, verified session or targets terminates the run.
Account anchors are registered by the common native control without applet imports.
On mobile the full-width Energy sidebar supplies a responsive instance of that
same account control above its header; covered map controls are not tip targets.
All outgoing session callbacks capture their own account marker. Neither the
onboarding account partition nor its marker authorizes a private API request.
