# What the rules let each commander do

**Snapshot** 400a5429 compared with 9b19b09, 48 commits and 359 paths between endpoints. See the [change ledger](changes.md) for every commit. This is a historical baseline. Later fixes need a fresh run.

The highest-value work is to expose decisions the engine already accepts. In nine Combined openings and nine 3D saves, the first suggestion succeeded at all **441 decisions**. Yet the suggested list never included forming a raider or placing a dummy tank when the probe independently played those options. The difference matters for computer seats and for humans who rely on suggestions.

## What was played

[probe.mjs](probe.mjs) used the shipped WASM, auto-deployment and seed 7 for 48 decisions in each of nine scenarios, then one decision from each of the seven service saves, unit example and journey example. The main line always plays the first suggestion. Other branches were discarded. It checked that reading suggestions and exploring branches preserved the original save and view, and checked both after loading each final position.

| Baseline evidence | Result | What it means |
|---|---|---|
| Ordinary first suggestions | 432 opening decisions + 9 save decisions accepted | Short prefixes, no evidence of long-run strategy |
| Support windows | 315 decisions, 250 with omitted commands | One omitted command played successfully on a fork at each of those 250 decisions |
| Support commands | 3,079 of 27,502 menu occurrences also in suggestions | Counts repeat across decisions. `end` is excluded from the denominator. Other omissions were not played |
| First raider formation option | 16 accepted on forks, 0 suggested at those decisions | A new raider consumes a real point. Opportunity does not imply a good trade |
| First dummy placement option | 11 accepted on forks, 0 suggested at those decisions | A deception decision exists and costs stores |
| Existing checks | 70 passed, 1 optional full two-seat run skipped | Includes Node's file-level tests and focused fixtures. No Rust rebuild, browser or visual verification here |

`land-orders.js:115–135` shortlists up to twelve choices, including finish. `land/src/SupportPanel.svelte:9–18` instead filters the command list by section and text. An omitted suggestion can still be accessible in the ordinary order panel. `audit/check-limits.mjs` compares enum names with source strings. Its 26 exceptions in `audit/computer-orders.csv` include support-controller routes and a computed sealed order. Counting them as 26 missing rules would misclassify play.

## Ranked changes and acceptance criteria

Paths beginning `R/` and `tests/testthat/` refer to sandfront-rules. CNA paths below refer to the independent Living Rules checkout. Other paths are in this game.

| Rank | Evidence and rule | What to port or expose | Acceptance check |
|---|---|---|---|
| 1 | **Played** §§27.13, 16.42. `land/src/StackPanel.svelte:136`, `PhaseControls.svelte:146`, `land-orders.js:373–405`. R's `R/players.R` includes both actions | Use the actor's existing formation and dummy options. Offer a jump from the 3D stack to the correct panel. Score the permanent force loss or store cost against a reachable mission or plausible deception. Keep pass available | Replay the probe with fixed baseline orders. Verify costs once, depletion, three-dummy limit, ownership, cancellation and no repeated purchase loop. Extend P10 in `audit/check-air.mjs` |
| 2 | **Played** support shortlist. **Source** §27.42. `land/src/MovePanel.svelte:194–196`, `crates/cna-game/src/spot_try.rs` | Allow a filtered drill-down by location and action class in short briefs. Offer spotting only after this side receives a report. Never infer a hidden raider from the full save | Play a command outside the initial twelve. Recompute eligibility after handover. Verify one spotting attempt per eligible unit and the CP bill |
| 3 | **Source** §§21.6, 22.5, 20.41, 28.3. `land-orders.js:434–444` offers repairs. `land/src/App.svelte:1114–1125` sends tow and workshop moves. `StackPanel.svelte:151` sends absorption | Connect recovery, repair and reassignment. In 3D show which friendly wrecks have an eligible crew and which repaired points have a recipient. Use `land/src/replacements.ts` and preview before committing. Port R's sequence of choices, leaving adjudication in Rust | Trace one captured weapon from towing through repair to the recipient. Account for the workshop, reserve and cost once. Recheck on reload, transfer and failed route. Use `theatre3d/test-journeys.mjs` and `land/src/replacements.test.ts` |
| 4 | **Source** §§14.43, 15.83, 16, 30.46. `land/src/pending.ts` enumerates 11 interrupts. `theatre3d/field-state.js:72–82` directly maps three kinds plus assault targets | Add visible answer prompts for losses, patrol and harbour damage. Link to `land/src/Pending.svelte`. Use a location only when the actor's view supplies one. Sealed replies and unlocated orders need a neutral panel cue | Test each pending kind, replay a side switch and reload. Check no previous actor's choice, target, or strength survives. Extend `theatre3d/test-field-state.mjs`, `land/src/pending.test.ts` |
| 5 | **Source risk, unplayed** §§9.14, 20.45, 20.76. `audit/README.md` flags replacement landings. `crates/cna-support/src/pools.rs:424–429,544–558,662–699` checks enemy presence and credits stocks. `crates/cna-game/src/cycle.rs:152–172` counts replacement points | Reproduce a full destination before changing any logic. R's `R/scenario.R:2874–2893` has `points_room` and `divide_points` for city capacity. Check whether the same lot enters land stacking. Distinguish on-map points, stock in training and truck arrivals | Test 4, 5 and 6 points with zero or one free slot, a second legal city hex and a fully occupied city. Verify conservation. PR 44 covers road and rail, which do not establish production behavior |
| 6 | **Source** §§59.34, 45.23, 37.23. Automatic decisions recorded in `audit/limits.csv`. `crates/cna-support/src/air/setup.rs:148–158` distributes pilots. `air/combat.rs:1434,1553` reports diversions | Offer qualified pilot destinations, pairing and equal-distance diversion choices before falling back to automatic assignment. Adapt `R/setup-air.R:309` and pairing checks in `R/air.R:1126–1137`. Show allocation effects in the friendly air reader | Preserve nationality, theatre, capacity and pairing eligibility. Compare default and explicit choices on identical dice. Test under-strength and full bases and pilot conservation |
| 7 | **Optional** §§40.18, 58.0. `AIR-GAME.md`, `LOGISTICS-GAME.md`, `R/air.R:993`, `R/logistics.R:1099` | Treat pilot progression and logistics without detailed air as separate optional features. R has an ace-rating helper. Its own `tests/testthat/unreached_functions.csv` labels it a lookup. A persistent pilot history would require additional design | Test kill attribution and recovery separately. Verify the alternative fuel and attack procedure never runs alongside detailed air. Preserve default Combined saves |

### Disputed points

The historical dispositions contain **105** rows. They record 42 fixes, 50 findings judged not a fault, 10 outside scope and 3 open rows on **two** cases. An old snapshot, guide or disposition alone cannot establish current behavior.

* **§54.43** appears twice. R ruling F206 chooses the per-stage reading by inference. CNA `rulings/R-072.md` also chooses stage-based capacity by direction. Compare timing and cap separately in `crates/cna-support/src/rail.rs` and `crates/cna-game/src/rail.rs:215`. Exercise opposite directions, repeated runs, fresh stages and a cut line using `tests/testthat/test-d-logistics.R:113,465`. Keep the printed ambiguity visible.
* **§28.24** concerns deliberate abandonment in the desert. Escapee movement and delayed return already have logic in `crates/cna-game/src/guards.rs` and `crates/cna-support/src/pools.rs:701–729`. R's `stranded_prisoners` in `R/d-extra.R:1003` is an advisory check. Adapt it as a warning with actor-visible water and reach only. Hidden troop locations must never change the warning. A missing definition of the desert boundary prevents a definitive intention test.

## Reference reconciliation

The [R package](https://github.com/sondreskarsten/sandfront-rules/tree/293eaaf86708ce81132a053bf2dec3045e32f530) lists 1,688 cases. Its saved registry names functions or charts for 1,579 of them. [CNA Living Rules](https://github.com/basmith7/cna/tree/c8769224721feb252cef530a2099cb44efbd6f28) lists 1,736, of which 1,572 have primary badges and 164 are explicitly omitted. The game pins a **different** Living Rules revision, d4fae30a, in `vendor/cna/REVISION`. The external comparison is a second reading. It does not demonstrate that the vendor copy is out of date or incorrect.

| Group | Count | Interpretation |
|---|---:|---|
| Shared exact IDs | 1,678 | Case contents and readings can disagree |
| R only | 10 | 2.1–2.4, 22.15, 23.11, 30.56, 30.6, 56.18, 56.24 |
| CNA only | 58 | Includes headings and chart IDs such as 8.37 and 12.6. Inspect individually |
| Union including the game field reference | 1,746 | All 1,688 R IDs occur in the game. 1,685 parsed case objects match, 3 differ |
| Compared JSON files | 20 R pairs, 103 CNA pairs | 9 R pairs and 14 CNA pairs differ. File equality includes notes, reference metadata and array order |

### Three case differences to reconcile first

| Case | Shipped field reference vs independent sources | Actual native path and safe change |
|---|---|---|
| 17.35 | Half strength in the local reference. R uses one third, see `NEWS.md:254`. Living Rules `rules/10-units-and-state.md:345–352` uses one quarter | `crates/cna-support/src/training.rs:36–40` tests three times current strength against maximum along with arm, location, morale and CP. Preserve the one-third implementation, document all three readings and align local help. `test-production-game.mjs:577–590` exercises 1/6 vs 2/6 |
| 20.55 | Local reference leaves a misprint unresolved. `PRODUCTION-GAME.md:29` suggests equipment alone determines timing. R F26 infers stage 1 of turn 39 from the date format. CNA `rules/70-organisation.md:396–406` retains the compact notation | `crates/cna-support/src/pools.rs:479–480` and `crates/cna-game/src/sheet_notes.rs:43–44,427` gate recce upgrades at turn 39. Update the field reference and guide, preserve other eligibility checks. `test-production-game.mjs:406–414` checks the turn 38 refusal |
| 29.1 | Spring ends June I in local parameters. R F42 infers June II while noting inconsistent errata. CNA `rules/90-special.md:415–427` uses June II | `crates/cna-data/src/weather.rs:68–95` reads the corrected table. `vendor/cna/data/errata/E-025.json` gives spring turns 25–36 and summer from 37. `tables/calendar.json:226–237` gives June II and III for 36 and 37. Align field parameters and test both boundary turns. Source and data inspection only |

Preserve local corrections. Reconcile these fields separately from the other file differences and retain their source and ruling notes. The raw weather table before the errata patch is an unsafe basis for comparison.

## Code and evidence map

* **Execution.** Rust 2024 crates split data, rules, game state, support windows and the web boundary. `land-runtime.mjs` and `campaign.js` bind the shipped WASM for Node. `land/src/App.svelte` drives local panels. Svelte 5.57.3, TypeScript 6.0.3 and Vite 8.4.6 are locked under `land/`. Three.js 0.180.0 in `theatre3d/` augments the same client. No separate 3D rules engine.
* **State.** Scenario → clock and actor → visible pieces keyed by ID and hex, pending decision or support commands → order → accepted events or illegal response. The side to act can change mid-phase. Support and native orders follow different paths. Rust snake_case fields reach JS views, tagged orders use hyphenated keys, and `preview` or a private fork checks legality. Reading a suggestion should never advance the clock.
* **Infrastructure.** Local file or loopback server, browser autosave and portable JSON. No database or login required for this path. Full saves include both sides. Optional model endpoints use the configured server and current-side briefs. No external services or credentials were used in the runtime probe. Changes to Rust require a WASM rebuild, changes to Svelte require a client rebuild, and both standalone bundles must be refreshed per `BUILD.md`.
* **Source signals only.** The scanner found tagged ID references in Rust (653), land UI (108), 3D (6), bot (6) and test files (115). These overlap. It records the first match per file for labels, quoted IDs and parenthesized references in comments. Numeric strings can be false positives. Inline Rust tests count with their file. Untagged rules, derived behavior and indirect calls are easily missed. **No implementation percentage follows from these counts.**

## Reproduce

From the game root use the two Git checkouts above with the specified commits available. Python 3.10+, Git and base R are sufficient for the inventory. Pass `--rscript` if Rscript is outside PATH. The scanner reads pinned Git objects, validates the commit ledger and creates four CSVs outside the checkout. Import case numbers as text. `cases.csv` links R names, local reference status, CNA source lines and candidate code locations. `commits.csv` lists changed code and separate checks. `sandfront-rules.csv` and `vendor.csv` compare paired JSON files. For the runtime results run the script against the baseline client and WASM using Node 24.22.1. Later clients may yield different results.

```powershell
python -X utf8 audit/2026-12-26-council/coverage.py ../sandfront-rules ../cna ../proof
node audit/2026-12-26-council/probe.mjs
node --test --test-concurrency=2 (Get-ChildItem audit -Filter 'check-*.mjs').FullName test-orders.mjs test-land.mjs test-lane-rows.mjs test-operations.mjs (Get-ChildItem theatre3d -Filter 'test-*.mjs').FullName
node --test test-production-game.mjs
```
