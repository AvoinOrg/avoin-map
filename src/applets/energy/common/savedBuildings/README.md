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

No collection UI, counts, creation, forms or mutation helpers are supplied here.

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
