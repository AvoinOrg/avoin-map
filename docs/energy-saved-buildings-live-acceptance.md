# Energy saved buildings: real LOCAL acceptance

This is F107.3.2's reusable local acceptance record. Independent review and the
manager's distinct feature commit are required before completion. The parent
Energy task and F107.9 remote release remain pending.

The October 29–30 owner revisions supersede the old mock-auth, missing-owner,
source-index and seven-day-wait prerequisites. Current canonical reads and first
saves succeed. Controlled failures test frontend behavior; they are never evidence
of an actual provider outage or a changed permission policy.

## Target and execution identity

| Fact | Evidence |
| --- | --- |
| Branch | `energiakartta` |
| Initial child base | `95e24d757fef470103b2037576641e79f294e497` |
| Continuation HEAD | `fec68d2a60abf6a1ae626d53f278f8e883e971dd` plus candidate hashes in each new ledger |
| Delivered contract | `d0b3451b6c47cb34578411b754a1274af4cf0471` |
| Frozen running backend | `a089e350f174b96e0c18daafaafad91b76dbfbe7` |
| Browser/API origins | `http://localhost:6900` → `http://localhost:6903` |
| Topology | Browser-direct private GET; literal `.`/`..` use existing same-origin `/api/energy/saved-building?building_key=…`, upstream `http://172.17.0.1:6903` |
| Authentication | Existing core Better Auth, real sandbox Zitadel, ordinary `empty-owner` and `populated-owner`; mock auth off |
| Data | 23 approved synthetic historical rows for collection/lifecycle checks; separately tested actual canonical source and one temporary source-backed personal row |

The runtime/source receipt is `.codex-orch/runtime/source-runtime-receipt-20261030.json`.
Completed doctor runs `20261030-144214-472126` and `20261030-145312-529734` return
`RETRY_READY`, corroborating the actual process, branch, real-mode origins,
read-only frozen source mounts, readiness200/no-store and anonymous401/no-store.
These are operational observations, separate from authenticated acceptance.
Doctor `20261030-152139-441598` also verified both real logins and safely recovered
a test-owned row after a failed source-run cleanup, using exact owner/key/time/
revision/shape predicates and a strong conditional DELETE204 followed by404.
It found no runtime outage/restart/OOM evidence explaining that failed run. The
original failure remains recorded; the repaired source-only retry passes all nine
cases and cleanup. New diagnostics distinguish timeout/closure/transport failures
without retaining secret-bearing exception text.
The latter doctor installed only a checksum-matched framework Chrome helper in
the existing app container; no service restart or identity/source/state change.
That runtime artifact must be restored by doctor after container recreation.

Read the six immutable `src/api/` contract files using `git show` in the mounted
backend checkout at the delivered SHA. Contract, authentication, schema and
examples are byte-identical at the frozen runtime SHA; owner/share documentation
changes concern operational TLS/state/browser guidance. Schema SHA-256:
`d7dd4ee6989f934d7fbc7b7c9033f759fd5a1d3dad640427292eef0ee169090e`;
examples: `b87b590834c7cfb87a853d0e31f8fce0ab041c877a3054e511732aa62725f676`.

## Reproduction

Read the feature branch record, current source/runtime handoffs and
`/workspace/codex-orch/browser/README.md`. Use existing protected inputs in place;
never put their values on command lines or copy them into this repository.
Both runners reject the wrong branch and an existing output directory. Each
invocation must have a new directory; previous failures are retained.

```sh
git branch --show-current # must match energiakartta; workers never switch
CODEX_ORCH_IN_CONTAINER=1 node utils/scripts/energy-saved-buildings-live-acceptance.mjs \
  --users-file /host/home/xbexbex/git/avoin-energy-map-service/.codex-orch/runtime/local-sandbox-integration/test-users.private.json \
  --records-file /host/home/xbexbex/git/avoin-energy-map-service/.codex-orch/runtime/local-sandbox-integration/seeded-records.private.json \
  --owner populated --viewport desktop \
  --output-dir .codex-orch/features/F107.3.2-live-auth-and-owner-collection-acceptance/NEW-UNIQUE-RUN
```

Run serially. Repeat empty/populated and desktop1440×1080/mobile380×844 as
appropriate. The default suite uses real UI login and supported private GETs.
It issues no private mutations and never clicks sibling creation/edit controls.

Focused phases are `errors` (detail/later-page controlled faults), `refresh`
(one stripped-Bearer request → actual401 → real refresh → successful retry),
`first-errors`, `auth-state`, `races`, `signout-failure`, `terminal-detail`,
`return-intent`, `fi-tip`, `journeys` and `design`.
`--case-filter TEXT` selects named focused subcases while retaining login/privacy
checks; use it only with focused phases. `--same-window` controls only popup
blocking in the owned context, then uses the real core fallback. Journey variants
are selected by `--journey-case`: `dismiss-card`, `dismiss-account`,
`interrupt-route`, `interrupt-reload`, `target-loss`, `resize`, `collapse` or
`storage-unavailable`. The storage-denial case controls only UI-marker storage in
its owned context and claims same-document memory lifetime, never persistence
after refresh. `return-intent --same-window` verifies actual FI saved-key/hash
return through real login with controlled popup blocking. `fi-tip` verifies both
Finnish tip surfaces independently in each viewport.

The `design` phase captures FI/EN home/collection/detail/controlled503 and checks
layout and translation predicates. It asserts that the accessible compact heading
is exactly 1px by 1px and does not enlarge any scrollable ancestor, comparing the
same document with that heading temporarily removed from layout. Natural mobile
content scrolling remains allowed. Each locale waits for a collection200 from
its new home document, then the compact heading, with explicit 45-second bounds;
prior-document reads cannot satisfy readiness. Screenshots stay in the ignored run directory,
with account controls masked. No provider login or real source-detail screenshot
is exported. Curated pictures require human comparison with current Figma;
geometry assertions alone do not establish visual acceptance.

The scoped regression command is self-contained:

```sh
yarn test --runInBand --runTestsByPath \
  src/applets/energy/common/savedBuildings/client.test.ts \
  src/applets/energy/common/savedBuildings/lifecycle.test.ts \
  src/applets/energy/common/savedBuildings/queries.test.tsx \
  src/common/auth/client.test.tsx \
  src/applets/energy/common/savedBuildings/useEnergyLogin.test.tsx \
  src/applets/energy/common/savedBuildings/journey/EnergyJourneyProvider.test.tsx \
  src/applets/energy/common/savedBuildings/journey/lifetime.test.ts \
  src/common/utils/auth.test.ts \
  src/applets/energy/server/savedBuildingRead.test.ts \
  src/applets/energy/pages/EnergyHomePage.test.tsx
```

For a heading-only correction, rerun the last home suite; the full command above
records the original feature regression boundary. Run syntax checks for both
acceptance runners, scoped ESLint and `yarn start:typecheck` after code edits.
Pagination failures now identify the upstream status or fetch-failure substep
before waiting for final rows. Detail reload failures distinguish document load,
visible detail, owner read and backward/forward history substeps. These exported
labels contain no private URL, cursor, key, response body or exception message.

Both runners attach only through the identity-verifying framework
`connectDevChrome(chromium)`, create fresh owned `browser.newContext()` instances,
close those contexts and disconnect. They import no storage, HAR, trace, video,
owner state or personal cookies. They never use shared Brave or an existing
browser context. Switching accounts clears only provider cookies from that owned
context after real core sign-out; app/journey storage is preserved.

For a concrete runtime failure, update the feature's doctor request with the
failed command and invoke the prescribed runtime_doctor. Poll the same yielded
shell session through actual exit and read `exit.json` plus its report. Retry
after `RETRY_READY`; hand a remaining `RUNTIME_BLOCKED` condition to the manager.
Do not replace the real environment or restart services to make acceptance pass.

## Evidence and interpretation

- [October 29 observed ledger](energy-saved-buildings-local-results-2026-10-29.json)
  retains original facts and earlier failures, including the final 14-case mobile
  read run, focused transport/projection/error/refresh/onboarding observations.
- [October 30 selected source/session ledger](energy-source-and-session-results-2026-10-30.json)
  retains the original nine selected cases and exact source pointers.
- [Source/session method and commands](energy-source-and-session-acceptance.md)
  documents the separate conditional-write/cleanup boundary and expiry methods.
- The continuation ledger `energy-local-acceptance-results-2026-10-30.json`
  links new case outcomes, runner/product hashes, timestamps and diagnostics.
  It is a composite coder record, never one entirely passing historical run or
  independent whole-feature approval.

Each case names its method: actual local provider/API, controlled fault,
held actual response, controlled own-browser credential lifetime, isolated
production core, or supplied operational observation. Assertions compare private
operands only in memory. Exported results contain booleans/counts/statuses and
non-identifying owner labels, never tokens, cookies, principals, building keys,
saved UUIDs, ETags, cursors, source addresses or raw error/DOM/network captures.

Historical collection evidence establishes20+3 unique records, opaque cursor and
server ordering, exhausted pagination and first-page restart. Loaded counts
remain lower bounds with an unknown total. The API has no total, arbitrary sort,
completion, groups or incomplete-form status; Figma examples add none of these.
Historical summaries are labelled and never promoted to current canonical facts.

Transport evidence includes real Bearer forwarding, API-cookie omission, entire
slash/percent/Unicode encoding, CORS/preflight and exposed strong saved-state ETag,
no-store, no-referrer and redirect rejection. Conditional owner GET stays200,
never304. Actual absent `.`/`..` bridge reads are404/no-store. The existing
`savedBuildingRead.test.ts` separately proves positive raw-dot path/status/header/
ETag preservation through a controlled local upstream; it does not manufacture a
canonical dot row. Real403 is conditional on permission policy; required scopes
are empty here. Controlled403 tests UI behavior without changing that policy.

The older race runner navigated the main document during account switching. Its
results remain limited historical evidence. New races assert a document marker,
hold actual outgoing first/next/detail/token/refresh responses, perform real
sign-out and B login, await route settlement and verify final real B userinfo,
B collection and other-owner404/no-store. Focused token/refresh repeats also
observe request dispatch order after B verification, wait for owned auth/read
fetches to settle and reject any outgoing A authorization after release. Actual
Set-Cookie headers are retained.
Browser route fulfillment/cancellation and an uncancellable application callback
are distinct: query/lifecycle integration tests separately deliver late successes
and terminal errors while B remains mounted and assert the outgoing scope has no
private cache entries. No delayed fault is labelled a backend/provider outage.

Diagnostics classify HTTP-status console errors and network cancellation/failure
by surface/resource type without raw operands. Expected controlled failures and
route cancellations are retained, not swallowed. Page errors, unintended writes,
private web-storage/public-cache/SSR/third-party disclosure are asserted. A count
alone does not prove an unexplained console error harmless; review the categories.

## Design and bounded changes

Current global HTTP Figma MCP context was fetched for file
`Vjf62EF7vUP3cbtSb0D09R`, nodes `851:12205`, `2663:54468`, `2663:54643`,
`2663:54979`, `2792:42401`, `2792:42555`, plus focused saved-card context and
populated-home metadata. The existing exact committed assets are reused. Ignore
the excluded bottom-right scale widget.

The populated reference omits the general introduction heading. Home now uses
the existing card's identity-scoped list query to compact the introduction only
after a successful active-owner populated read. The heading remains accessible;
empty/loading/error/signed-out states keep the visible introduction. No extra
collection endpoint, auth client, translation key or creation control is added.
Responsive live captures and scoped home regressions check this boundary.

The October 30 standards review found that numeric MUI `sx` dimensions expanded
the clipped heading to a full-size box. The corrected candidate uses explicit
`1px` dimensions. Its home regression checks computed width/height and retains
the accessible heading plus all existing state branches. Fresh real-owner
`design` runs at 1440×1080 and 380×844 verify FI/EN layout and compare ancestor
scroll heights with the heading temporarily removed: desktop content/viewport
are both876px; mobile content remains755px (FI) /737px (EN) in a622px viewport,
unchanged by removing the heading. The remaining mobile scroll is visible content.
Each corrected layout adds no scroll extent. Current masked home captures were
inspected against freshly fetched desktop/mobile Figma design context.

The continuation ledger's `review_corrections` records the corrected code hashes,
new observations and original reviewer retries. Original per-run hashes remain
unchanged. The first coder desktop design attempt failed before the new heading
assertions, with no page/private-request errors and no precise cause established;
the new step-labelled retry passes. The earlier reviewer mobile pagination and
reload failures likewise remain failed; its independent third attempt passed15/15.
Neither retry is evidence that an earlier failed attempt passed or that an
API/provider outage occurred. The correction awaits scoped independent review
and the manager's distinct commit gate.

## Functional review R1: first-page feedback selector

An earlier functional review found a runner defect: exact element text could not
match a translated error sentence sharing its alert with Retry. The delivered
`first-errors` phase now selects the visible alert containing the expected
nonterminal message and asserts that message. Terminal unauthenticated feedback
keeps its separate exact-text branch. The existing no-rows, no-empty-substitution,
request-count and bounded-refresh assertions are unchanged; no product code was
changed for R1.

The corrected delivered runner completed a fresh full phase on October 30,
17:25:47–17:27:14 UTC: **10/10 PASS**, exit0. Real ordinary-owner login and final
storage/SSR/cache/third-party privacy checks bracket eight controlled variants:
403,404,422,503, network abort, malformed200 response, repeated401 and refresh
failure. Each variant displays its expected feedback without rows or a successful
empty state. Repeated401 makes two reads/one refresh; refresh failure makes one
read/one refresh. The other variants make one read and no refresh. These are
frontend fault-handling observations, not real provider/backend outages.

```sh
CODEX_ORCH_IN_CONTAINER=1 node utils/scripts/energy-saved-buildings-live-acceptance.mjs \
  --users-file /host/home/xbexbex/git/avoin-energy-map-service/.codex-orch/runtime/local-sandbox-integration/test-users.private.json \
  --records-file /host/home/xbexbex/git/avoin-energy-map-service/.codex-orch/runtime/local-sandbox-integration/seeded-records.private.json \
  --owner populated --viewport desktop --phase first-errors \
  --output-dir .codex-orch/features/F107.3.2-live-auth-and-owner-collection-acceptance/NEW-UNIQUE-FIRST-ERRORS-RUN
```

The actual ledger is this feature's
`coder-r3-first-errors-20261030/results.json`; its sanitized cases, timestamps,
command, runner SHA-256
`8f41f64a34a02da2cacf2c0acbcd4b51f9bcb4588f35cc58e0c8fb993bd6f1be`
and diagnostics are versioned under `functional_review_r1` in the
[continuation ledger](energy-local-acceptance-results-2026-10-30.json).
All five other candidate code/test hashes are unchanged. Syntax, scoped ESLint
and whitespace checks pass. The same-session runtime-doctor invocation completed
with exit0 and a verified `exit.json`, run `20261030-172210-234092`; the
`2026-10-30T17:24:21Z` receipt returns `RETRY_READY` with no runtime repair.

The two original failed reviewer ledgers remain failed:
`reviewer-functional-final-first-errors-20261030/results.json` and
`reviewer-functional-final-first-error-probe-20261030/results.json`. The separate
`reviewer-functional-final-first-errors-visible-alert-probe-20261030` success is
only diagnostic evidence from an ignored runner copy. It is not counted as the
fresh delivered-runner pass. Original source/auth/design runs and hashes remain
unchanged; the new ten observations do not rewrite the original133 selections.

The fresh run has zero page errors and zero private mutations. Its eight
HTTP-status console errors and one network error accompany controlled faults;
one private fetch is deliberately aborted and three are cancelled during
navigation. Nine public-resource fetch cancellations are also retained. Actual
server OPTIONS200/no-store is recorded separately from interception-generated
OPTIONS204 without no-store. No synthetic preflight is claimed as server evidence.

The later functional review independently passed the delivered R1 first-errors
phase 10/10. It requested the separate design-readiness correction below. The
simplicity/project-standards pass and the manager's distinct feature commit
remain required. F107.9 and the parent/public release retain their existing gates.

## Functional review: current-navigation design readiness

The next functional review demonstrated a second runner defect: a previous
document's successful collection read could satisfy the process-wide predicate,
leaving the new locale's compact heading only Playwright's default five seconds.
The original desktop failure at `en-design-compact-state`, later unchanged
desktop success, and ignored 45-second diagnostic probe remain in their original
ledgers. The probe is diagnostic evidence, never a delivered-runner pass.

The delivered design phase now records the exact home navigation request and
recognizes only collection GET request objects dispatched in that main-frame
home document after navigation starts. Its response waiter is armed before
navigation and bounded to 45 seconds; the separate compact-heading poll also has
an explicit 45-second bound. It asserts the navigation request identity and real
collection200, removes its request observer in `finally`, and exports only
nonsecret current-document booleans and elapsed readiness durations. Product UI,
shared auth, API/source and session policy were unchanged in this correction.

Fresh delivered-runner runs completed serially on October30:

| Run | Actual time (UTC) | Outcome | FI / EN navigation-to-compact readiness |
| --- | --- | --- | --- |
| `coder-r4-design-desktop-20261030` |17:59:46–18:00:43 |3/3 PASS, exit0 |6417ms /6599ms |
| `coder-r4-design-mobile-20261030` |18:01:03–18:01:34 |3/3 PASS, exit0 |5227ms /6282ms |

Each run covers real ordinary-owner login, FI/EN home/collection/historical
detail and controlled detail503, then web-storage/SSR/public-cache/third-party
privacy. The new runner SHA-256 is
`bee2861c9cfe349e5832bcb9b09253a2e242453e7d63a4a350f2b62ee4483d97`.
All five other candidate code/test hashes are unchanged. The
`functional_review_design_readiness` section of the
[continuation ledger](energy-local-acceptance-results-2026-10-30.json) retains
the exact commands, copied sanitized cases, timestamps, hashes and prior-attempt
pointers. The original 29 runs/133 selections and dated ledgers are unchanged.

Reproduce each phase using a new output directory:

```sh
CODEX_ORCH_IN_CONTAINER=1 node utils/scripts/energy-saved-buildings-live-acceptance.mjs \
  --users-file /host/home/xbexbex/git/avoin-energy-map-service/.codex-orch/runtime/local-sandbox-integration/test-users.private.json \
  --records-file /host/home/xbexbex/git/avoin-energy-map-service/.codex-orch/runtime/local-sandbox-integration/seeded-records.private.json \
  --owner populated --viewport desktop --phase design \
  --output-dir .codex-orch/features/F107.3.2-live-auth-and-owner-collection-acceptance/NEW-UNIQUE-DESKTOP-DESIGN-RUN
```

Repeat with `--viewport mobile` and another new output directory. Both runs use
the identity-verifying development-only Chrome helper and fresh owned contexts;
they perform no private mutations. No service was started, stopped or reconfigured.
The synchronous runtime-doctor run `20261030-175535-406825` completed exit0 with
a verified `exit.json`; its 17:57:24Z report returns `RETRY_READY`, repair none.

Both runs have zero page errors, private failed requests and private mutations.
Each has two expected HTTP-status console errors from the controlled FI/EN
detail503. Desktop records 13 external public-resource cancellations. Mobile
records three such cancellations and three external public-resource fetch
failures; their exact cause was not established and is retained as a limitation,
without attributing it to the private API/provider or calling it harmless.

Fresh global HTTP Figma design context and inline images were inspected for all
six scoped nodes. Representative new masked desktop/mobile home, collection,
historical detail, controlled error and tip captures were inspected. They retain
the 320px saved card, 70px image, readable FI/EN content and natural mobile scroll;
the 1px compact heading adds no ancestor scroll height. Ignored synthetic-row
captures remain private artifacts. No pixel-baseline PASS or refresh is claimed.
The scoped home suite passes 27/27; runner syntax, scoped ESLint and whitespace
checks pass. This correction and its six fresh observations await independent
functional re-review, then standards review and the manager's distinct commit.

The no-start visual runner targets the existing app:

```sh
docker compose -f /workspace/project/docker-compose.dev.yml --project-directory /workspace/project \
  exec -e CODEX_ORCH_IN_CONTAINER=1 app sh -lc \
  'cd /app && yarn visual:after-edit -- --no-start src/applets/energy/pages/EnergyHomePage.tsx'
```

Its historical root baselines predate the current auth footer, ventilation and
mobile layout; desktop19680/mobile90067 pixel mismatches were inspected and are
reported as changed baselines, not a passing pixel comparison. The signed-out
branch is unchanged by this feature. Do not refresh those baselines to hide the
difference. The sidebar-route-smoke skill's explicit FI/EN Energy routes pass in
both viewports with fresh development Chrome; only a software-WebGL deprecation
warning is reported.

## Functional review R1: settled detail restoration

The subsequent functional review independently passed the earlier first-page
selector and design-readiness corrections. Its remaining R1 finding is a separate
runner synchronization defect in the complete mobile `errors` phase. After a
controlled detail error, cleanup clicked Refresh but waited only for a detail
panel that could already be visible. The next guarded case intercepted that
unfinished cleanup GET, causing three counted GETs. The observer-only diagnostic
establishes the ordering; it is not a delivered-runner pass or a service outage.

Each detail-error cleanup now arms a matching successful GET response waiter
before its Refresh action, awaits the complete response, and checks the exact
key and saved identity privately in memory. It then waits for the detail panel,
absence of the stale/error alert and the re-enabled Refresh button before
advancing. The guarded case's two-GET/one-refresh bound is unchanged. There is no
product UI/auth, source, provider-policy or runtime-configuration change.

The corrected delivered runner completed these serial fresh-context runs:

| Run | Actual time (UTC, October30) | Outcome |
| --- | --- | --- |
| `coder-r5-errors-mobile-20261030` |18:47:07–18:47:59 |13/13 PASS, exit0 |
| `coder-r5-refresh-mobile-20261030` |18:48:05–18:48:40 |5/5 PASS, exit0 |

The complete errors phase includes all seven controlled detail variants, settled
restoration after each, guarded refresh and later-page failure/restart. Both runs
also pass real ordinary-owner login, personal projection/locale, validators and
absent-dot transport, and final storage/SSR/public-cache/third-party privacy.
In both guarded cases, exactly two GETs surround one actual stripped-Bearer401
and one real core refresh200; the token rotates, one successful detail200 is
parsed, the detail recovers and no alert remains. These are controlled-fault
handling checks with real provider/API recovery, never actual outage evidence.

```sh
CODEX_ORCH_IN_CONTAINER=1 node utils/scripts/energy-saved-buildings-live-acceptance.mjs \
  --users-file /host/home/xbexbex/git/avoin-energy-map-service/.codex-orch/runtime/local-sandbox-integration/test-users.private.json \
  --records-file /host/home/xbexbex/git/avoin-energy-map-service/.codex-orch/runtime/local-sandbox-integration/seeded-records.private.json \
  --owner populated --viewport mobile --phase errors \
  --output-dir .codex-orch/features/F107.3.2-live-auth-and-owner-collection-acceptance/NEW-UNIQUE-MOBILE-ERRORS-RUN
```

Then repeat with `--phase refresh` and another new output directory. Each run
uses the framework identity check and a fresh owned development-Chrome context,
closed before disconnecting. No existing context is selected or changed.

The runner SHA-256 is
`252b2c75107a201606d34c19e3c9093ca72e795858fc335d0b378aaebcc5d68a`.
The other five candidate code/test files are unchanged. Exact commands, copied
sanitized cases, result-file hashes, method labels, timing, diagnostic categories
and retained-attempt pointers are in `functional_review_restoration_boundary` in
the [continuation ledger](energy-local-acceptance-results-2026-10-30.json).
The two failed complete reviewer error runs remain failed; both ignored
observer-only diagnostic ledgers also retain their actual outcomes. The earlier
isolated refresh success does not relabel either combined failure as passing.
The original 29 runs/133 selections and dated ledgers remain unchanged.

Both new runs have zero page errors and private mutations. Errors-phase console
diagnostics are nine expected HTTP-status messages (two absent dot404, four
detail status faults, the stripped-Bearer401, and later-page503/422) and one
intentional network failure. The refresh phase has three expected HTTP-status
messages (two dot404 and stripped-Bearer401). The single failed private request
is the deliberate errors-phase network abort. Six/five external public-resource
fetch cancellations respectively remain classified; their individual causes
were not exported. These diagnostics do not establish a provider outage.

Runtime doctor run `20261030-184529-435839` completed exit0 with a verified
`exit.json`; its 18:46:21Z receipt returns `RETRY_READY`, repair none. Runner
syntax, scoped ESLint, whitespace, artifact privacy and evidence-integrity checks
pass. The unchanged product/UI/design and earlier regression observations are
retained without claiming new visual or whole-feature approval in this pass.
Independent functional re-review of this correction, simplicity/standards
review and the manager-owned distinct feature commit remain required.

## Completion and retained release gates

All required local outcomes must be observed and independently reviewed. Consult
the continuation ledger and its review-correction record for exact remaining gates; neither a
prepared runbook nor a selected passing composite completes this feature.
Only the manager may make the reviewed distinct non-empty Conventional Commit
and record it through `require_feature_commit`. No push, deployment, notification,
backend implementation, ETL, migration, provider policy or identity administration
is part of this frontend child.

F107.9 retains remote ingress/version/provider/owner/transport, remote process/
state lifecycle, ETL, host reboot, backup/recovery and final create/write/reopen/
report acceptance. Local new-session/reload and supplied local API restart
readback establish only their stated local durability. No remote case is passed,
deleted or inferred. Independent siblings retain the owner's sequencing exception.
