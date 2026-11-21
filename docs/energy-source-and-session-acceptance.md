# Local Energy source and session acceptance

On October30,2026 the sandbox source gained a non-unique building-key index.
Actual canonical reads and conditional first saves now work against the unchanged
reviewed local API. This closes the former Main exact-key timeout prerequisite.

`energy-source-and-session-results-2026-10-30.json` records nine distinct passing
cases, their actual evidence ledgers and test seams: ordinary-user login,
source-backed conditional creation, update/stale-tag handling, actual saved-detail
UI, fresh-session readback, cross-owner privacy, real-clock browser credential
expiry, late outgoing-owner error after account switch, and conditional cleanup.
Earlier failed harness observations remain in their original control ledgers.

Run the focused suite from this checkout using the existing protected runtime
directory; never put credentials, tokens or source keys on the command line:

```sh
CODEX_ORCH_IN_CONTAINER=1 node utils/scripts/energy-source-and-session-acceptance.mjs \
  --runtime-dir /host/home/xbexbex/git/avoin-energy-map-service/.codex-orch/runtime/local-sandbox-integration \
  --output-dir .codex-orch/features/F107.3.2-live-auth-and-owner-collection-acceptance/NEW-UNIQUE-SOURCE-RUN \
  --browser-client /workspace/codex-orch/browser/client.mjs
```

Use `--phase source`, `--phase expiry` or `--phase late-errors` for isolated
runs. The current command pins the normal v5 backend and uses the same guarded
request path, per-context proxy, shared reservation and awaited finalizer as
[utilities acceptance](energy-utilities-acceptance.md). Its positive writes use
v5 and send exact conditionals under the designated ordinary sandbox bearer.
Deterministic tests cover stale preconditions. Source reads remain anonymous.
The runner uses one-use write permits and preserves unresolved reservations for
manager reconciliation. Run the two writers serially when they use the same fixture.
Both use `/workspace/project/.tmp/energy-owner-fixture-reservations` from any
checkout. The runner verifies that its configured host counterpart at
`/host/home/xbexbex/git/avoin-map/.tmp/energy-owner-fixture-reservations` has
the same device and inode. Both must be owned by the runner user with mode
`0700`.

The browser expiry case shortens only its own credential-cookie lifetime, then
uses real clock passage and actual server responses. An inactive document avoids
legitimate in-flight sliding renewal. On return, session is null, userinfo is401,
private rows are absent and the anonymous login control appears. The shared
seven-day session and provider policies are unchanged. This does not claim an
untouched session was observed for seven days.

The existing production-auth smoke additionally tests the server's absolute
session-expiry branch in an isolated production auth instance using synthetic
OIDC input and real time. It verifies the pre-expiry session, post-expiry null and
cleanup of session-token, session-data and account-data cookies:

```sh
node --import tsx utils/scripts/start-auth-contract-smoke.ts
```

The delayed-error case holds an actual A-owner collection200, signs out and logs
in B without navigating the main document, then delivers a controlled503. B's
identity and collection remain intact and A's private keys do not appear. This is
frontend failure handling; no real provider/backend outage was induced.

Full F107.3.2 design/matrix review remains with its existing workflow. These tests
do not imply complete source coverage, shared address lookup, new property/HVAC
runtime activation or remote release. Remote acceptance remains F107.9.

The continuation adds a pre-update UI check: effective floor_area0 is rendered as
0m², explicit total_area null as personal unknown, with personal provenance and
separately retained canonical originals. Certificate/published-certificate/model
objects are compared to the actual canonical projection, including unavailable
values; no missing source fact is seeded. The update then changes floor area to42.
Cleanup first re-reads and checks the exact test-created identity and latest ETag,
then conditionally deletes and proves404. A conflict or uncertain receipt fails
closed; no collection reset or unconditional delete is attempted.

Shared development requires branch `energiakartta`. For authorized detached
review, pass both `--candidate-commit` and `--candidate-tree` from the Corch
review input. The runner matches both pins and checks for a clean checkout
before acquiring resources. Set up a fresh checkout as described in
[utilities acceptance](energy-utilities-acceptance.md). Both commands route the
normal app origin to their own detached candidate server. Each invocation refuses an existing output
directory and records branch, commit, tree, the historical source/session base,
runner hash, viewport, origins/topology and source receipt. Before reserving the
fixture, it checks the running Vite server's Git commit, tree and current
Git-visible worktree digest against the runner's checkout, including server-side
dependencies. It also checks and records the served Vite module hashes.
A missing or mismatched identity blocks writes. `source`
runs only the temporary-row positive/readback/privacy/cleanup journey; it permits
independent expiry/race retries without repeating writes. Earlier combined source
runs with a failed expiry or late-error subcase stay failed in their original
ledgers. Focused passing replacements supersede only those named cases. The
continuation ledger links actual outcomes and harness corrections; this document
never turns a mixed failed run into an entirely passing run.

The source-only `--exercise-cleanup-recovery` variant deliberately closes only its
own writer page after accepted create/update/read/privacy checks. Cleanup closes
all owned contexts and verifies the retained bearer directly with the pinned
issuer. It compares the exact saved identity, creation time, latest ETag and
personal state, conditionally deletes that row and proves a typed 404.
An expired bearer leaves the reservation for reconciliation. This is a controlled own-page
failure, not a provider outage. Redundant map documents are replaced with light
same-origin core documents between serial logins; the actual UI checks happen
before that change. Unexpected page/connection loss remains diagnostic evidence.

The failed continuation `coder-final-source` retains its seven positive cases and
cross-owner/cleanup failures. Completed runtime doctor `20261030-152139-441598`
verified the healthy unchanged environment and both ordinary logins, then privately
matched the exact bounded test-row provenance and recovered it with conditional
DELETE204/read404. It did not attribute the hidden exception to OOM or an outage.
The new `coder-final-source-r2` retry passes all nine actual source/read/privacy/
cleanup cases; focused expiry and same-document late-error repeats pass separately.
No mixed earlier failed run is relabelled as all passing.
