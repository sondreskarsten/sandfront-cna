# R #139 and the Sandfront players

Compared the clean source trees `0311d0d0121504ce8ebb7a83788c0328b8b4078b` and `3f63afc7269c91f9be59c247e828d5851f3bb624` with Sandfront `e62346d043821ffaad3f9392304e4dfec4644ee5`. **The revision changes decisions in historical reenactments.** It adds no game engine rule or default commander. Of 1,717 earlier callable entries, 1,713 are unchanged, four changed and none disappeared. Seventeen functions and five references to them in `transport_parts` were added. All 36 data objects are identical. The remaining diff consists of NEWS, the manual page, tests and one continued history row. Row 42, the Australian advance to Bardia, changes from 12.1 for ten stages to 13.2 for six. Its date and target are unchanged and its note drops the earlier walking assumption.

`changes.csv` lists every changed function and alias with both source sites. Numbers in its evidence column refer to the first lines of the ten new examples in the supplied `tests/testthat/test-p-reenact.R`. The scanner compares parsed definitions, including formals, independent of comments and source line shifts. It verifies function identity for the dispatch aliases and checks the complete list of changed files. A passing R example alone does not demonstrate an identical Sandfront order.

## What applies

| R decision | Observed evidence and limits in Sandfront |
| --- | --- |
| `history_player` dispatches five transport actions for the Commonwealth under abstract supply. Both sides get targeted abstract flights. | The custom dispatcher control issues two transfers with strict rules, involving 2 points from a convoy and 4 from an idle battalion. The special dispatch log stays empty for Axis and detailed logistics. `land-orders.js` has separate support and Land branches. The Land findings do not justify assigning Combined trucks. |
| `script_movers`, `script_orders`, `trucks_lacking`, `script_trucks` find open rows, leaders and followers, prioritize historical motorization, and plan medium points for movement beyond ten hexes. | R 316, 419 and 458 show donation and priority. The new helper estimates capacity using half, one and two points for light, medium and heavy trucks, then plans transfers of medium points only. `organisation.rs` applies §32.54 to a Land unit from the local pool. The same donor-to-formation policy was not reproduced. |
| `script_convoys`, `convoy_way` seek shortages, favor small adequate loads and support up to two nearby real supply units over half full. | R 340 and 522 move a truck unit to E2123. Packaged §32.32 tests in `tests/rules40-motorisation.mjs` confirm local partial allocation and escort travel at 30 points. `supply_trucks.rs` operates on named holdings. A local allocation does not establish movement of that convoy to a remote requester. |
| `rail_reach`, `rail_way`, `rail_queue`, `rail_rides`, `script_rail` plan a halt or a train. | R 364 and 384 queue up to six stacking points for a saving of at least ten hexes, moving at most two on one train. `crates/cna-game/src/rail.rs` checks transport size, clearance and stage limits. `land-orders.js` evaluates rail destinations. A persistent three-train queue was not verified. |
| `script_detach`, `parts_apart`, `join_hex`, `reenact_move`, `script_attach` split oversized formations and guide their reunion. | R 384 and 502 detach and reattach. The custom follower control moves from C2002 to C2003, the waiting parent, where the old script continued to C2004. `tests/rules40-formation.mjs` exercises separate followers on the packaged engine. The script's reunion plan is additional policy. |
| `script_rail_supply` and `script_flight` seek unsupplied movers. | R 435 and 486 test replenishment. A flight requires an open movement row, over two hexes left, an eligible HQ within five and a valid lift. Rail can fall back to the random player. The supply rail and lift shown below establish manual feasibility. They do not establish target prioritization or identical supply need. |
| `units_above` and `reenact_assault` exclude bare HQs and duplicate subordinate attackers. | The live-dice R control previously failed §3.33. It now plays with Foot alone in the same position. `crates/cna-game/src/combat/plots.rs` enforces the bare HQ prohibition and `land-orders.js` builds from sealed attack options. No exact assault replay match is claimed. |

## Observable Land decisions

The packaged engine on the audit base allowed both orders under Graziani, seed 53, when the first-ranked advice was pass. One fork actually moves Axis supply 9 from Tripoli to C4218. Supply 10 pays 12 fuel. A second lift fails §32.37. In the other arm, Commonwealth supply 10 and 12 can travel west 39 steps by rail from E3613 to D3715. Further supply is barred that stage. The original quote also offered D3714, but both preview and apply refused it under §32.1x. Five local supply units already occupy the hex. The pilot validates the real order and checks atomic refusal separately from the route list. An attack, lift or march can be legal without being a sensible recommendation.

The corrected map excludes a destination when the incoming supply units and friendly supplies already there exceed the ceiling. It counts real and dummy supply units. Both the three-unit limit and the five-unit major-city limit use the same threshold as order validation. The full railway graph remains available for travel through that hex and for unloading earlier. The acting side's quote uses only its own counters. Order validation remains authoritative.

The check against the previous build (`561404b`) preserved all 79 open routes. Separate fixtures adjust two garrisons to exercise the last available space. A train carrying two units can unload one earlier, stop with the other or pass through. The saved positions from the accepted orders match the previous engine byte for byte.

## Reproduction

Use R 4.6.1 and Node 24 from the repository root, pointing the two variables at the clean pinned checkouts in order. The R script resolves package data and history from the checkouts. It writes only the small census in this directory.

```powershell
Rscript --vanilla audit/2026-12-28-rules49/check.R $rules40 $rules49
Rscript --vanilla audit/2026-12-28-rules49/check.R $rules40 $rules49 full
node --test --test-concurrency=1 tests/rules40-formation.mjs tests/rules40-motorisation.mjs
node audit/2026-12-28-rules49/land.mjs
node audit/2026-12-28-rules49/rail-stops.mjs
```

Use `--prior` on the last two commands only when running with the earlier bindings. The two existing suites passed 11 tests in about 30 seconds. The live Land trace took about six seconds.

The default R run took 16 seconds including the census and three focused probes. For inventory alone, specify `census`. The full run took 175 seconds including the ten new source example bodies and 84 checks. The supplied package's testthat runner was unavailable here. The script evaluates those parsed bodies in isolated environments with base R comparisons for all six assertion forms, including typed errors. Four examples invoke a real campaign start with zero stages and took 29–41 seconds each. A custom position is sufficient for the quick probes. No full reenactment or complete R suite was run.
