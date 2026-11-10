Energy creation lookup checks borrow the existing app and dedicated development Chrome.
They never start/stop a service, create a real identity, or write private rows.

Run in the existing project app container, with dependencies already installed:

```sh
CODEX_ORCH_IN_CONTAINER=1 node utils/scripts/energy-creation-lookup-acceptance.mjs --no-start --output .tmp/f10742-lookup
CODEX_ORCH_IN_CONTAINER=1 node utils/scripts/energy-creation-lookup-acceptance.mjs --no-start --real --output .tmp/f10742-lookup-real
```

The VM browser must reach that same service at `http://localhost:6900` (override
with `--base-url` for its existing published address). The app must load the
already documented `PUBLIC_ENERGY_CANONICAL_API_ORIGIN` through its existing
public-env mechanism. Default CDP is Docker bridge port 9223; the framework
`browser/client.mjs` verifies the dedicated development-only identity first.

`browser.mjs` owns a fresh context and intercepted auth/API state per viewport,
then closes only that context in `finally`, including failure. The runner owns one
identity-verified CDP connection for the project and disconnects it in its finalizer.
The bounded delayed-response gate is released during teardown. No test process,
port, database, cookie import, real login, or persistent browser profile is used.
All private mutation requests are refused and counted. The published producer
synthetic example in `synthetic-search-page.json` contains no real source data;
`searchFixture.ts` adapts its dates/options for ordinary Jest interaction tests.

`--real` selects real unmocked rendered building polygons and obtains exact public
address/identifier inputs from their published facts in memory. It relays anonymous
GETs to the real Infra and F007 providers; canonical reads use the exact fixed
header, with no key-in-URL fallback. It explicitly chooses the matching key among
candidates and compares every confirmation. Selection checks wait until the pending
canonical read has finished, then verify detail, the exact-key highlight and the
public polygon snapshot. An already-enabled action for the previous building is
not completion evidence. After dismissing each probe's results, a single physical
pointer click must open Building details and sources while the restored input
focus blurs; keyboard activation or a retried click cannot satisfy this check.
A second real polygon click after lookup verifies map
selection still works; route-exit checks preserve public selections while removing
only route-owned highlights. Real lookup cases start above the building layer's
maximum zoom and require the exact polygon to be rendered after focus, in addition
to selected feature state. Auth/private reads remain synthetic.

Held canonical requests have a terminal receipt that awaits both the route handler
and the exact browser request finishing or being cancelled. The session-race case
awaits this receipt and two render frames before checking that the previous building
remains and no obsolete selection/dialog appeared. Unknown outcomes or an expired
hold fail the run; request dispatch alone never supplies session-fence evidence.
The relay does **not** verify localhost or deployed browser-origin CORS. No query,
key, cursor, credential or source payload enters the ledger/console/checked-in
fixtures. Screenshots show the actual UI and stay in the gitignored output.

Each attempt retains a separate `run-*` directory under the output folder.
The ledger identifies branch/base, contract pin, viewport and per-case provenance.
Failure keeps its partial ledger and propagates nonzero. It does not claim a save,
durable persistence, ordinary-user login, deployed release or national completeness.
Useful contract/race/navigation Jest tests run without this browser setup.
