# Electricity and water acceptance

Run ordinary tests in the existing project development runtime. No fixture
service, new owner, database migration or extra container is needed. The
normal app is `localhost:6900`, the browser API `localhost:6903`, and container
API `172.17.0.1:6903`. Personal representation 5 is selected independently of
the HVAC catalog. Canonical source remains representation 1.

```sh
yarn test --runInBand --runTestsByPath \
  src/applets/energy/common/savedBuildings/utilities.test.ts \
  src/applets/energy/common/buildingCreation/utilities/model.test.ts \
  src/applets/energy/common/buildingCreation/utilities/controller.test.ts \
  src/applets/energy/components/buildingCreation/UtilitiesForm.test.tsx
node --test utils/scripts/energy-utilities/{admission,candidate-app,resources}.test.mjs
CODEX_ORCH_IN_CONTAINER=1 node --test utils/scripts/energy-utilities/chrome-requests.test.mjs
```

The reusable actual-app command uses existing private normal-runtime
`test-users.private.json` and `source-acceptance-input.private.json`. These must
remain private (no group/other permission bits). It logs in through the actual
sandbox Zitadel controls. It never imports personal browser storage, mocks
successful writes, creates identities, or starts/stops borrowed services.
Use a new output directory for every invocation:

```sh
CODEX_ORCH_IN_CONTAINER=1 node utils/scripts/energy-utilities-acceptance.mjs \
  --runtime-dir /host/home/xbexbex/git/avoin-energy-map-service/.codex-orch/runtime/local-sandbox-integration \
  --output-dir .tmp/F107.7-utilities-UNIQUE-RUN \
  --browser-client /workspace/codex-orch/browser/client.mjs
```

Shared development requires branch `energiakartta`. For authorized detached
review, pass both `--candidate-commit` and `--candidate-tree` from the Corch
review input. The runner matches both pins and checks for a clean checkout
before acquiring resources. In each fresh detached checkout, link the installed
dependencies, copy the existing private development inputs and generate the
public assets from that candidate:

```sh
ln -s /workspace/project/node_modules node_modules
install -m 600 /workspace/project/.env .env
cp -R /workspace/project/i18n i18n
node utils/scripts/prepareGeneratedPublicAssets.js
```

Both acceptance commands start a private candidate Vite server on an available
loopback port in detached mode. The per-context proxy preserves the normal
browser origin for pages, assets and auth callbacks. Session probes use the same
server. The candidate server sets its public canonical API origin to the same
local v5 backend at `http://localhost:6903`. On startup timeout or interruption,
the runner waits for its candidate child to exit, removes the private dependency
cache and disconnects from Chrome before exiting.
Shared-branch runs use the normal development service. The runner records this child's historical base,
then verifies private handoff permissions, the mounted reviewed backend source,
served app origin, v5 readiness and dedicated Chrome identity. Before reserving
the fixture, it checks the running Vite server's Git commit, tree and current
Git-visible worktree digest against the runner's checkout, including server-side
dependencies. It also checks and records the served Vite module hashes.
A missing or mismatched identity blocks writes. Each fresh context uses an
authenticated HTTP proxy owned by this runner. The proxy intercepts every local
app and Energy hop, including redirect destinations, popups and worker requests.
Only the pinned sandbox identity provider and the public geosearch endpoint use
end-to-end HTTPS tunnels. Detached acceptance supplies a synthetic 256 px grid
tile for exact public OpenStreetMap raster tile GETs, so the visible basemap can
render through WebGL. Shared-branch runs install no raster substitute. Page
errors fail the run.
Private Energy forwarding strips cookies and disables
redirects. The runner accepts only one exact, verified-owner write permit per
intentional step. Both runners share a private durable reservation directory
at `/workspace/project/.tmp/energy-owner-fixture-reservations`, including when
invoked from another checkout. Its configured host counterpart at
`/host/home/xbexbex/git/avoin-map/.tmp/energy-owner-fixture-reservations` must
match the device and inode. Both must be owned by the runner user with mode
`0700`. An occupied or unresolved claim
blocks another run even if the owner read returns absence. It tracks the accepted saved
incarnation, exact ETag and personal-state fingerprint. Cleanup requires all
three still to match, conditionally deletes only that record, and proves a typed owner 404.
Unexpected state, revision, incarnation or unknown create/delete outcome fails
closed and stays visible in sanitized evidence. There is no force cleanup or
collection-wide deletion. Do not run an older v2/v3 cleanup against v5 records.

The shared finalizer fences further admission on exit or signal, awaits owned
contexts and in-flight effects, and uses the retained, freshly verified bearer
for conditional cleanup after confirmed context closure. Unconfirmed closure
or effects preserve the reservation for manager reconciliation.
Assertions and Playwright errors are sanitized before recording; tokens,
cookies, owner/key values, passwords and private response bodies are not logged.
Screenshots are cropped to the utilities form. Do not enable traces/HAR or raw
DOM diagnostics on a signed-in page.

The form tests cover sparse/null/empty/zero handling, independent years, raw
invalid buffers, atomic replacement and reset, owner-read-before-Save conflicts,
explicit reconciliation, exact conditionals, later/sibling edits, lost-response
observation and outgoing-owner fences. The actual-app runner covers desktop
and mobile controls, units, provenance, keyboard-accessible field hints, section
statuses, invalid-input recovery and real local persistence. Its sibling
fingerprint includes nonempty property, resident, HVAC and renovation inputs.
It also expires one test-owned context's core cookie while a distinctive unsaved
utilities edit remains visible, then proves gating before write dispatch, no
state change/replay, and no stale draft after reauthentication. Intercepted
422/503/response-loss cases are explicitly labelled frontend fault simulations.
The lost PATCH is sent to the actual local API and reconciled without replay.
Local API/state and real sandbox-provider authentication are distinct from
deployed acceptance. F107.9 retains the deployed and integrated report journey.

Independent standards review is static. After Go, the functional reviewer runs
the same ordinary commands with fresh owned data. Helper defects return to
coder; concrete runtime failures go through the feature's runtime-doctor
current-issue contract. Keep the executing orchestration runtime and real
controls unchanged.

## Local provider history and current acceptance boundary

The November 11 public-provider Origin failures are historical. On November 12,
local confirmation was switched to the normal reviewed v5 API at
`http://localhost:6903`. On November 13, exact-origin GET and OPTIONS checks for
geosearch succeeded, and the real local creation page selected the matching
canonical building without mocking provider responses or writing an owner
record. The owner paused work after that bounded verification; the November 17
owner resumption later authorized continuing this existing feature candidate.

The first November 17 functional pass established real local desktop v5
persistence and desktop/mobile control behavior, but it stopped on acceptance-
runner selectors that required standalone text even though the rendered status
and recovery containers combine multiple messages. Its incomplete mobile,
fault, session and saved-detail results remain historical partial evidence.

After the helper correction, the checked-in command completed all ten cases in
a fresh run. It observed four exact owner reads returning 200, one conditional
create returning 201, five PATCHes returning 200, English and Finnish overview
copy, desktop and mobile save/reset/reload/reopen, concurrent-edit recovery,
second-owner isolation and session expiry without replay. The 422, 503 and
response-loss cases are frontend fault simulations; the withheld response's
PATCH persisted once in the actual local API and was reconciled without replay.
Guarded cleanup conditionally deleted only the owned temporary record, proved
404, closed all owned development-Chrome contexts and disconnected the client.
The historical run used direct browser networking. The current context proxy
guards the exact local targets and preserves browser Origin and TLS policy.

Local acceptance does not establish deployment or report integration. F107.9
still owns the real deployed persistence and complete personal-report journey.
