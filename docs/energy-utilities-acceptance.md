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
node --test utils/scripts/energy-utilities/resources.test.mjs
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

The runner verifies branch `energiakartta` and this child's recorded base,
private handoff permissions, normal origins, v5 readiness and the dedicated
Chrome identity. All contexts are fresh and owned. Its temporary owner/key must
be absent before selection/conditional creation through explicit UI Save.
An occupied key refuses setup without writing. It tracks the accepted saved
incarnation, exact ETag and personal-state fingerprint. Cleanup requires all
three still to match, conditionally deletes only that record, and proves 404.
Unexpected state, revision, incarnation or unknown create/delete outcome fails
closed and stays visible in sanitized evidence. There is no force cleanup or
collection-wide deletion. Do not run an older v2/v3 cleanup against v5 records.

The helper closes every owned context (including popups) and disconnects its
CDP client in `finally`, including on interaction/request timeout and failure.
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
Do not add a proxy, spoof Origin, substitute endpoints or weaken browser
security.

Local acceptance does not establish deployment or report integration. F107.9
still owns the real deployed persistence and complete personal-report journey.
