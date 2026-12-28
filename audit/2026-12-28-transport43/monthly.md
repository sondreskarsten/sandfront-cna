# Monthly Land transport losses

Game-Turn 7 opens November 1940. In its first naval convoy stage, the Commonwealth owes 6% and the Axis 2% of their motorisation points for October. The [loss chart](../../vendor/cna/data/tables/motorisation-losses.json) gives both percentages. The supplied rules checkout at `0311d0d0121504ce8ebb7a83788c0328b8b4078b` provides the denominator and where losses may be paid in `data-raw/map/sentence_map.csv`, §32.57 lines 3381–3386 and §59.63 lines 5823–5828.

## What the engine does

[Stage progression](../../crates/cna-game/src/phases.rs) calls [naval_convoy_stage](../../crates/cna-game/src/convoy.rs) when the first stage of a turn opens. The monthly calculation runs only at a month boundary with a chart entry for the previous month.

* The base includes points in the general pools, including boxes, points attached to pieces on map hexes, and the unassigned medium and heavy points in [separately paid convoys](../../crates/cna-game/src/supply_trucks.rs). Assigning 30 points to a supply unit lowers the convoy by 30 and increases the unit by 30. The base remains unchanged. A point that is already attached cannot be spent again from its original convoy.
* The existing rule takes whole losses by rounding down. The Commonwealth pays from map E. The Axis pays from map A and its off-map pools. The engine visits pooled locations in key order and then paid convoys in placement order, taking medium before heavy. It stops if the rear runs out. Front stocks contribute to the assessment but cannot pay it.
* Light trucks have no motorisation value under §59.63. They neither raise the assessment nor pay for losses. They remain physical targets for [patrol losses](../../crates/cna-game/src/patrol.rs) under §16.34. That separate rule hits the most numerous truck class first, consistent with `R/special.R` function `patrol_hits` and `R/battle.R` function `lose_trucks`.

## Controlled comparisons

The [paired tests](../../tests/rules40-motorisation.mjs) exercise the browser engine. They place a paid Commonwealth convoy at E1730 and use ordinary orders through the first organisation phase. To isolate the monthly boundary, each test changes the clock to the last patrol of GT6 and replaces unrelated Commonwealth pooled stock in a temporary save. A real pass opens GT7. The test checks the emitted assessment, remaining classes, front stock, receiver holdings and reload. These are controlled positions.

The R test builds the corresponding local rows at E2002 and C2002 on the example map. It invokes `enter_step` for the convoy schedule and checks that repeating the step does not take a second loss. All counts below are truck points.

| Commonwealth position | Sandfront loss | Supplied R loss |
| --- | --- | --- |
| Rear with 30 medium | 1 of 30 | 2 of 30 |
| Rear with 27 medium and 10 heavy | 2 of 37 | 2 of 37 |
| Same stock with 30 assigned to a supply unit | 2 of 37 | 0 of 7 |
| Rear with 15 light, 20 medium and 5 heavy | 1 medium of 25 | 2 light of 40 |
| Rear with 15 light, front with 100 medium | 0 of 100 | 7 light of 115 |
| Rear with 1 medium, front with 99 medium | 1 of 100 | 1 of 100 |

Three differences matter.

1. In `R/sequence.R` lines 339–345 and 369–375, `enter_step` calls `monthly_losses`, which calls `monthly_truck_losses` in `R/d-extra.R` lines 948–972. The R total reads the class columns of active units. It misses points transferred into supply assignment marks under §32.32. Section 32.57 includes all motorisation points. Sandfront keeps the 30 attached points in the assessment.
2. The same R code counts light trucks and takes them first from rear rows. Section 59.63 values each medium or heavy truck point at one motorisation point for attached and unattached transport alike. Its 4th CCNN example gives 35 points from 10 light, 25 medium and 10 heavy. The paid Land rows use this definition.
3. `R/abstract.R` lines 122–126 calls `round_half_up` from `R/dice.R` line 53. Neither the six supplied §32.57 clauses nor the chart states a rounding direction. Sandfront retains its historical floor. At 6%, 30 points yield 1.8 and therefore one loss in Sandfront and two in R. A future rounding change should preserve the convention recorded for older games and replays.

## Scope and reproduction

This comparison covers separately paid on-map general truck rows in the Graziani family of Land scenarios, including the inherited opening. It leaves normal automatic deployment and the existing medium-only Land arrival rate unchanged. It does not establish the correct initial holdings of first-line HQs. The tests do not cover attached counters in off-map boxes, direct placement of Tripoli or air-facility rows, separate quota scenarios, air depots, independent movement of an empty convoy, or a player's choice of which rear row pays. Combined uses its own physical transport records.

Run `node --test tests/rules40-motorisation.mjs` at the repository root with a browser engine rebuilt from the same Rust sources. To include the R comparison set `SANDFRONT_RULES_40` to the supplied rules checkout above and `RSCRIPT` to the Rscript executable. The R expectations lock down observed differences at that revision. Reassess those expectations when comparing a later rules checkout.
