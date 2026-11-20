# Renovation reference model

The Energy renovation tab uses this pure frontend model for current use,
overall recommendations and scenario comparison. All three use the same
scenario resolver and metric evaluator.

## Source and reproducibility

`reference.generated.ts` is the only frontend data store. It contains 369 exact
reference tuples (234 detached-house, 135 apartment), each with purchased heat,
electricity and total energy in **kWh per heated m² per year**. Source totals are
retained at source precision, including small component rounding residuals.

The byte-for-byte source snapshots under `sources/` were verified against Antti
Häggqvist's January 12, 2026 attachments. His December 17, 2025 message supplied
the initial detached-house table. The authorized vault documents were
`explanation/renovation-recommendations.md` and
`resources/energy-consumption/explanation.md`. These describe the IDA ICE
residential archetype basis and Helsinki–Vantaa TRY2012 weather; they do not
establish measured validation for individual buildings. No source license or
scientific accuracy threshold is inferred.

| Snapshot | SHA-256 |
| --- | --- |
| `energiankulutustaulukot-omakotitalot.csv` | `ded2314de399d50087325c5415ee6dbd574201bb9e71a8c2bb9b375e9b4a8ffe` |
| `energiankulutustaulukot-kerrostalot.csv` | `d801af91c71d9b2939186beef8d3de8cbd009ae4dca9222586bb5309f71e09c5` |

Run from the repository root, with no vault, credentials or network:

```sh
node utils/scripts/energy-renovation-reference.mjs --write
node utils/scripts/energy-renovation-reference.mjs --check
```

`--check` does not write. The generator verifies original byte hashes, closed
row/age/quantity coverage, whole-cell decimal-comma numeric syntax, finite
nonnegative values, duplicates and heat + electricity ≈ total within **1e-5
kWh/m²/year**. It accepts an optional BOM, LF/CRLF and a final newline for parsing;
these transformations do not relax the pinned original-byte hashes. Output has
no timestamp or machine path. Intentional changes to source values, coverage or
interpretation require reviewing both hashes and the explicit version
`ida-ice-renovation-2026-01-12-v1` (schema 1). The integrity tests do not validate
simulation accuracy. CSV parsing and filesystem/hash work stay in the Node tool;
the frontend imports neither CSVs nor vault/Node APIs.

## Dictionary and coverage

| Dimension | Meaning |
| --- | --- |
| `dh`, `ab` | Registry purpose `05` detached houses, `06` apartments; no other table |
| `agegroup_1` … `agegroup_9` | ≤1975; 1976–1977; 1978–1984; 1985–2002; 2003–2007; 2008–2009; 2010–2011; 2012–2017; ≥2018 |
| `oil`, `wood`, `elecb`, `delec`, `distr`, `awhp`, `gshp` | Oil, wood, electric boiler, direct electric, district heat, air-to-water pump, ground-source pump |
| `default` | Unchanged heating-system baseline |
| `aahp` | Air-to-air heat pump |
| `solar` | **PV and solar thermal together**, never either alone |
| `windows` | **Windows and doors together**, never either alone |
| `heat`, `elec`, `total` | Purchased heating, auxiliary/appliance electricity, total |

All seven systems have detached-house baseline/solar/windows rows. AAHP rows
exist only for detached-house oil/wood/elecb/delec/distr. Apartments have
baseline/solar/windows for oil/delec/distr/awhp/gshp, with no wood, elecb or AAHP.
There are 108 baselines and 261 additional-measure tuples, covering all nine ages.
`resolveAgeGroup(year)` rejects noninteger/nonfinite/nonpositive years, with no
arbitrary cap on the newest band. `lookupReference(tuple)` returns the exact
immutable-typed row or `null`; no fallback to another row.

## Fresh effective inputs

`resolveRenovationInputs({ selectedBuilding, effectiveContext?, currentHeating? })`
returns `InputResolution`: `status: 'available'` with `inputs`, or
`status: 'unavailable'` with structured `reasons`.

For map-only selection, use current properties and the existing code, number and
calendar readers. Integer codes normalize to two digits; strings follow the
existing code catalog behavior. An explicit usable construction year wins over
completion date. Only a current valid completion date/year can provide fallback.
A personal unknown or invalid construction year blocks that fallback.
`inputs.yearField` identifies the actual field used.

For saved data, use `effectiveContextFromSavedBuilding(validatedDocument)`. It
projects only `building_key`, `effective.details`, `field_provenance` and
`source_availability`. For drafts, pass the **already projected** existing
`createPreview` details/provenance and the draft's exact key as `EffectiveContext`.
This model does no override merging. With a context, fields come exclusively
from its current details; missing/invalid/null effective fields are never
refilled from map properties, saved base/history or certificates. Null personal
values are explicit unknown; reset/unset must supply the newly projected current
source value. Legitimate personal details can work when source availability is
lost. Key matching is exact and opaque, without address/feature-ID substitution.
A mismatched context or heating signal is unavailable.

Heating codes retain the established mappings: source 01 district, 02 oil, 07
wood, 09 GSHP, source 04 + method 01 electric boiler, source 04 + method 03 direct
electric. Generic pump/electricity/hydronic evidence does not establish AWHP.
Codes 1101/1104 have no adopted authoritative mapping here. Unresolved/ambiguous
current heating stays unavailable; AWHP is fully supported as an explicit system
and replacement target.

`CurrentHeatingSignal` supplies explicitly identified current equipment, with
`buildingKey`, `system`, `origin` and a `snapshot` of the exact raw current
`heating_energy_source` / `heating_method`. The snapshot prevents a prior hint
surviving changed draft dependencies. Contradictory known registry resolution is
`conflicting-heating`; personal unknown/invalid dependencies block the hint.
For a **validated fresh saved response**, optional
`heatingSignalFromSavedBuilding(document)` captures `effective.scenario_prefix`
only if both heating fields are present/available and no heating divergence is
reported. Never build this signal from an old saved response over edited draft
fields; never rebind its old prefix to new dependencies. Pass an existing signal
unchanged to detect staleness, or omit it until new authoritative evidence arrives.
No hints are read from stored scenario column names, free text or model classes.

Positive finite effective `floor_area` creates an annual basis. Otherwise all
scenarios stay on `perSquareMeter` basis with `missing-annual-area` plus the
field-specific reason. `basis.sourceAreaField` is always `floor_area`;
`isHeatedAreaProxy: true` and its provenance explicitly preserve the registry-area
estimate caveat. Other registry/certificate areas never substitute. A numerical
failure with a valid annual basis never changes that scenario to per-m².

Every call consumes its arguments afresh. Recompute on type, year, heating,
area, metric, components or factor changes. Do not memoize only by building ID.
Legacy `<prefix>_<measure>_<quantity>` outputs and saved source-based
`consumption_scenarios` are always ignored: neither proves a matching effective
tuple and reference version. No persistence contract is added.

## Selections and evaluation API

Public domain types live in `types.ts`; public functions are imported from
`input.ts`, `reference.ts` and `model.ts` directly.

```ts
import { resolveRenovationInputs } from 'applets/energy/common/renovation/input'
import {
  compareRenovations,
  evaluateScenario,
  onNativeAreaBasis,
  recommendOverallRenovation,
} from 'applets/energy/common/renovation/model'

const input = resolveRenovationInputs({ selectedBuilding, effectiveContext })
const overall = recommendOverallRenovation({ input })
const context = { input: onNativeAreaBasis(input), metric: { metric: 'cost' } as const }
const current = evaluateScenario({ context, selection: [] })
const projected =
  overall.winner &&
  evaluateScenario({
    context,
    selection: overall.winner.selection.measures,
  })
const bottom = compareRenovations({
  context: { input, metric: { metric: 'energy', components: ['total'] } },
  a: [],
  b: ['gshp', 'solar'],
})
```

The upper tables use the same fresh input snapshot, metric and components.
The lower comparison has its own metric and selections. The UI retains controls
and selections when results are unavailable and rounds only for display.

| Export | Contract |
| --- | --- |
| `canonicalizeSelection(string[])` | Sort/deduplicate the **complete** selection; empty ID `baseline`, otherwise stable JSON array ID (e.g. `["gshp","solar"]`), independent of locale/input order |
| `resolveScenario({ inputs, selection })` | Exact target tuple/row or unavailable reasons, always with the canonical full selection |
| `enumerateRecommendationSelections(inputs)` | All represented current-system additions, GSHP/AWHP replacement defaults and replacement plus one addition; removes unchanged/duplicate rows |
| `evaluateScenario({ context, selection })` | Single scenario result using the same evaluator as recommendation/comparison |
| `recommendRenovations(context)` | Baseline, per-candidate scenario/saving results, coverage, winner or explicit unavailability/no positive improvement |
| `recommendOverallRenovation({ input, factors? })` | Package with a positive overall score, no positive improvement, or unavailable, with ranking evidence per category |
| `compareRenovations({ context, a, b })` | Independently evaluated A/B values on native and supported annual bases, each with its signed percentage change from the same unchanged baseline |
| `calculatePercentage({ difference, denominator })` | Available unrounded percent only for a positive denominator and finite representable result |
| `rankCandidates(candidates)` | Positive unrounded absolute-saving order, exact ties by stable selection ID; recommendation itself additionally requires complete coverage |

`context` contains `input`, `metric`, optional typed `factors: CurrentReferenceData`
(default `CURRENT_REFERENCE_DATA`). Factors are never fetched or mutated. Use the
same context for all compared scenarios. `ScenarioResult` exposes the canonical
selection, original baseline tuple, target tuple/intensity when represented,
`compatibility`, metric `result`, and `provenance`. Provenance includes resolved
input/field provenance/basis, reference schema/version/hashes, factor
version/review date/price class table/accounting boundary and fixed limitations.
A represented tuple means **modeled compatibility**, with condition, equipment,
heat-distribution, space, roof, ground and site feasibility unverified.

Empty selection uses the original current-system default. One replacement plus
one addition maps exactly to its target-system row, against the original
baseline. Selecting an already current pump alone retains its selection and gives
no change. Conflicting replacements, multiple distinct additions, roof insulation,
unknown tokens or unsupported type/system/measure tuples make the **whole**
selection unavailable to the exact resolver. Unsupported selections still carry
every token for UI highlighting.

The lower comparison first uses that exact full-selection result. When it is
absent, it deterministically covers the selection with the largest represented
pair plus represented singletons, or all represented singletons. Every measure
appears at most once. Equal covers use canonical selection IDs. A composed value
is the unchanged baseline plus each contributor's change from that same baseline;
it is labeled as a derived estimate with its contributing subsets. Conflicting
replacement systems are never composed. An incomplete cover keeps the full
selection and reports the uncovered measures instead of showing a partial value.

## Metrics and numerical policy

Energy accepts `{ metric: 'energy', components: ['total'] }` or a nonempty set of
`heating`/`electricity`. Total plus components and unknown/empty components are
unsupported. Duplicate components are treated as a set. Total uses the original
source total; both components use heat + elec, preserving source rounding
residuals. Cost and CO₂ always use the complete pair of components, irrespective
of the Energy component selection.

Amounts use intensity × common area annually, or intensity per heated m² when
area is unavailable. Running cost and operational CO₂ apply component kWh / 1000
× the governed carrier factor. Electricity always uses electricity; heat uses
district heat for distr, oil for oil, pellets for wood and electricity for all
other systems. Heating replacements change the carrier. Prices use the supported
building class. The shared `applyCurrentReferenceFactorToEnergy` is basis-neutral;
the legacy annual wrapper and diagnostic field names remain compatible.

| Metric | Annual unit | Per-m² unit |
| --- | --- | --- |
| Energy | `kWh/year` | `kWh/m²/year` |
| Running Cost | `EUR/year` | `EUR/m²/year` |
| Operational CO₂ | `kg CO2/year` | `kg CO2/m²/year` |

A zero component needs no factor; a supplied zero factor is valid. Every nonzero
component needs a valid factor. Missing/invalid factors never become zero. The
approved pellet fossil factor of zero and apartment pellet price gap are
preserved. Overflow/positive-value underflow yields `invalid-numerical-result`.
No rounding occurs in the model.

Complete candidate `saving` results expose `baseline` (X0), `scenario` (Xs), signed
`saving` (X0 − Xs), `savingPercent` as a separate availability result, `unit` and
`basis`. Rank the strictly positive unrounded absolute saving; exact ties use
stable ID. Recommendation is final only when the baseline and **every** eligible
candidate are complete. Otherwise `status: 'unavailable'`, `winner: null` and
`incomplete-coverage` explain the missing candidates/factors; valid individual
results remain available. `no-positive-improvement` requires complete coverage;
it does not mean no renovation is needed.

Each comparison side exposes its normalized result, optional annual result,
calculation kind (`exact`, `estimate` or `unavailable`), contributing subsets and
signed `change` from the unchanged building baseline. Percentage change is
100 × (scenario − baseline) / baseline on the unrounded native per-m² basis. A
nonpositive or unavailable baseline leaves any independently valid scenario
amount visible while its percentage is unavailable. A valid A/B side is retained
even if the other is unsupported.

The source example dh/delec/agegroup_4 gives 246.1346154 → 208.0673077 with AAHP:
38.0673077 kWh/m²/year saving, approximately 15.466052%. At an explicitly assumed
100 m², amounts are 24613.46154 → 20806.73077 kWh/year. GSHP + solar plus the AAHP
singleton composes to about 97.8076923 kWh/m²/year, 9780.76923 kWh/year and
−60.2625% from the same baseline. A metric-dependent fixture
is dh/wood/agegroup_1: Energy and Cost select gshp + windows/doors (about
284.0769231 kWh/m²/year and EUR 14.93331548/m²/year savings), while fossil CO₂
selects combined solar on wood (about 0.177836538 kg CO₂/m²/year). A pump replacement
can increase that fossil-accounting CO₂ amount despite reducing energy.

## Overall recommendation

Score the represented packages from `enumerateRecommendationSelections`
against the unchanged current-system tuple. The fixed ranking categories are
source total purchased energy, running energy cost and operational fossil CO₂.
Within each category, the baseline and every package use the source per-m²
basis and the same factors. Include a category only if its baseline is finite
and strictly positive and every eligible package has a valid comparison and
finite signed relative change. Exclude an incomplete category for every package and retain
its reasons in the ranking evidence. A valid zero still appears in the table.

Each included category contributes its unrounded signed percentage
`100 × (baseline − package) / baseline` with equal weight to the arithmetic
mean. Increases lower the score. Choose the greatest strictly positive mean.
For an exact tie, choose the first canonical selection ID in ascending
code-point order. With usable categories and no positive score the result is
`no-positive-improvement`. Missing inputs or no usable categories produce
`unavailable`.

For the detached wood-heated house in age group 1, the overall winner is combined
solar at about +11.53%. Windows and doors alone score about +6.41%. The combined
ground-source heat pump and windows/doors package wins the separate energy and
cost rankings, but its fossil CO₂ increase gives it a negative overall score.

The display metric and energy components only control the projection of the
unchanged and recommended scenarios through `evaluateScenario`. The selected
package can have a higher or missing result in the displayed metric. Both
tables evaluate per-m² values directly on the source basis and evaluate annual
values separately using the available floor area. Missing area or failed
annual scaling leaves the usable per-m² values and the applicable reason visible.

## Reason handling and limitations

`Availability<T>` is discriminated by `status: 'available' | 'unavailable'`.
Unavailable results carry `Reason[]` with stable `code` and applicable `field`,
`selection`, `component`, `carrier`, `detail`. Do not infer missing values from
truthiness or treat unavailable as numeric zero.

| Codes | Meaning |
| --- | --- |
| `missing-input`, `invalid-input`, `personal-unknown`, `identity-mismatch` | Effective input failure; personal unknown and key mismatch are explicit boundaries |
| `unsupported-purpose`, `unresolved-heating`, `ambiguous-heating`, `conflicting-heating`, `stale-heating-signal` | No defensible current reference tuple/evidence |
| `unsupported-tuple`, `unsupported-measure`, `unsupported-combination`, `conflicting-replacements` | Exact whole selection not represented; preserve its selected items |
| `unsupported-component`, `unsupported-metric` | Invalid metric/component request; retain the requested UI control state |
| `missing-factor`, `incomplete-coverage` | No complete metric/search result; component/carrier details identify the gap |
| `invalid-numerical-result` | Nonfinite/unrepresentable arithmetic, with no per-scenario basis fallback |
| `missing-annual-area` | Per-m² remains valid; field limitation explains why annual output is absent |
| `nonpositive-denominator` | Percentage absent; valid zero/absolute amounts retained |
| `unsupported-water`, `unsupported-investment`, `unsupported-payback`, `unsupported-roof-insulation` | No defensible source for that requested output/measure |

Water estimates from occupancy, certificate-authored advice, measured/certificate
consumption and modeled energy classes are not ranking evidence. No energy
fallback, invented zero water saving, insulation efficiency, investment cost or
payback is emitted. Fixed provenance limitations identify the IDA ICE archetype
estimate, registry-area proxy, unverified condition/site feasibility, operational
fossil boundary rather than lifecycle emissions and running cost rather than
investment advice.

## Verification

Focused Node-environment Jest suites: `reference.test.ts`, `input.test.ts`,
`model.test.ts`, and `__tests__/utils/scripts/energy-renovation-reference.test.ts`.
They exercise original hashes/parser failures/determinism, all 369 tuples,
age boundaries, effective freshness/unknown/reset/identity/source loss, AWHP/GSHP,
stale-output exclusion, area units/scaling/numerical guards, metric/carrier
changes, exact ties, valid zero/missing factors/incomplete coverage, unsupported
outputs/whole selections and independent signed comparisons. Existing factor and
building-info suites cover compatibility. No browser or runtime setup is required
for this model; F109.2 owns UI and actual-app acceptance.

## Renovation tab integration

`EnergyHomePage` resolves current inputs through `useEffectiveRenovationInput`.
The owner-scoped creation controller rebases retained editor entries on validated
saved-query observations through its existing baseline projection. New saved
revisions replace clean inherited values; authoritative absence removes obsolete
saved overrides. Actual dirty edits, explicit unknowns, reset intent and invalid
buffers survive the rebase. Results are gated until that reconciliation completes
and while mutation outcomes require resolution. Only permitted same-scope query
documents survive transient network/503 errors. Public inputs apply to guests or
proven absence with no local edits. Changed raw heating dependencies discard an
old explicit heating hint. The existing provider/query ownership fences remain
the read authority; no separate override merge or result cache is introduced.

`RenovationStateProvider` retains only the two metric requests and two complete
scenario selections in memory across editor routes, tabs, collapse and responsive
remounts. Owner changes reset its selections without remounting route children;
building changes reset selections.
Inputs and computed results are never cached there. The basic consumption
normalizer keeps its existing pruning policy. Explicit renovation presence keeps
the six-section tab available even when the basic graph is empty.

The selectable `waterHeating` Energy request is intentionally unsupported by the
model, just like Water savings. It remains selected with an explanation. Both
output areas call the shared model independently; formatting and localized
reasons live in `presentation.ts` and `components/renovation/`.

For normal-app acceptance against the existing server (no service lifecycle):

```sh
CODEX_ORCH_IN_CONTAINER=1 DEV_PORT=6900 \
  timeout --signal=TERM --kill-after=30s 10m \
  node utils/scripts/energy-renovation-acceptance.mjs --locale en &&
CODEX_ORCH_IN_CONTAINER=1 DEV_PORT=6900 \
  timeout --signal=TERM --kill-after=30s 4m \
  node utils/scripts/energy-renovation-acceptance.mjs \
  --locale fi --project 'desktop fixture'
```

The runner uses the existing app and the verified development-only Chrome
service. English covers the public-building smoke and the in-memory projects.
Finnish starts after successful English teardown and checks the desktop fixture.
Each invocation prints a fresh evidence folder. An explicitly requested
`--output-dir` must be a new directory with an existing parent.

`--admission-check` checks the lock without attaching. `--isolation-check` uses
owned sentinel pages to check that runner attachment, viewport changes, popups
and cleanup leave the other connection's pages intact. An unresolved ownership
record in `.dev/dev-chrome-admission/` prevents later attachment.
`--reconcile-cleanup` can clear known ownership after a read-only check on the
original verified Chrome generation confirms absence and disconnects. Unknown
ownership requires authoritative runtime retirement evidence.

Run `node --test utils/scripts/energy-renovation-chrome.test.mjs` for the
admission and timeout checks with disposable controls and a simulated CDP server.
