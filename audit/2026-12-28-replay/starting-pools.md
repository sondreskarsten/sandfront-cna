# Starting supplies in the Graziani setup

## What the orders pay for

The land-only scenario already includes abstract supply units. The optional §59.66 orders draw on two separate transport records. They leave all preprinted supply loads intact. Neither order is available in combined logistics.

| Source in [Graziani’s Offensive](../../vendor/cna/data/scenarios/grazianis-offensive.json) | Native handling |
| --- | --- |
| §60.92, air_and_logistics.replaces and .adds | The [scenario loader](../../crates/cna-data/src/scenario.rs) replaces the detailed dumps and adds three supply units in Alexandria and three in Cairo. The [setup expansion](../../crates/cna-game/src/setup.rs) gives each real supply unit its block’s printed load. |
| Deployment rows, deployments[].trucks | Each medium point enters the deployment’s hex pool or awaits its deployment. [LoadStartingPoints](../../crates/cna-game/src/organisation.rs) draws the rider’s TOE, one point per ammunition and one per three fuel rounded up. A rider cannot take the same allocation twice. |
| General rows, sides[side].trucks | [CreateStartingSupply](../../crates/cna-game/src/place.rs) deducts 30 medium points from one eligible row and creates one supply unit with 30 attached points, 40 ammunition and 60 fuel. It does not touch the deployment pool. |

The printed supply blocks alone yield 22 real Axis units carrying 375 ammunition and 1,036 fuel, and 15 real Commonwealth units carrying 600 ammunition and 810 fuel. These totals include off-map and pending supplies. They exclude dummies. All three openings below had those balances before any order in the rebuild containing 5984167.

| Side and general row, numbered from 1 | Medium points | Full units possible | Left after maximum |
| --- | ---: | ---: | ---: |
| Axis 2, Libya (§60.33) | 100 | 3 | 10 |
| Commonwealth 1, Cairo (§60.43) | 40 | 1 | 10 |
| Commonwealth 3, maps A–E (§60.43) | 40 | 1 | 10 |

The five conversions therefore use 150 points. They add 120 ammunition and 180 fuel for the Axis and 80 ammunition and 120 fuel for the Commonwealth. [The recorded R opening](opening.json) put two units at C4020 and one at C3617 for the Axis, and one each at C3922 and E1829 for the Commonwealth. These are player choices. Automatic deployment does not select them.

## Evidence and limits

The supplied R reference at 3a7317f801a2e5466500f9679fcfa5083a1d14fc keeps the general rows in R/scenario.R setup_pool_table unless a specified unattached allocation replaces them. Its place_setup_trucks debits a row and checks the site. R/reenact.R script_setup then uses load_starting_points to convert full groups of 30. R/abstract.R supply_unit_limits gives 40 ammunition and 60 fuel. This supports the additional supply units independently of the §60.92 replacement blocks.

* The native land-only scenario specifies medium trucks in its §60.92 motorisation data. R/scenario.R distinguishes initial points under §59.63 (medium plus heavy) from the medium-only rate during land-only play. The native orders follow the narrower scenario data. The four recorded placements fit within it.
* The native order handles whole 30-point groups per on-map row. It cannot pool remainders across rows, use the separate air-facility rows or place the 140 Tripoli medium points in the off-map box. Alexandria’s 20 medium points alone fall short. R permits off-map convoys and has additional air options.
* The [native rider check](../../crates/cna-game/src/organisation.rs) applies §32.54 priority, requires an eligible single unmotorised combat counter without dependants and budgets one point per TOE. R’s empty_points considers attached strength and uses chart 54.2, including two anti-aircraft TOE per medium truck point. The native order covers a subset of that allocation space.
* Setup options are for the current seat. [Views](../../crates/cna-game/src/view/state.rs) withhold the opposing pool balances, carried loads, motorisation and order log during play. The complete save remains a trusted operator record.

## Scenario versions and checks

The initial implementation at 5984167 enabled flexible rows for Graziani’s Offensive and the Italian Campaign. The full [Campaign Game](../../vendor/cna/data/scenarios/campaign-game.json) is classified as group 5. Its §§64.4 and 64.6 notes expressly inherit Graziani’s initial supplies and abstract setup. Commit 7251313 checks the inherited opening as well as group 1. The [Short Campaign](../../vendor/cna/data/scenarios/short-campaign-game.json) instead inherits Rommel’s Arrival, whose §61.72 quotas are handled by [unattached.rs](../../crates/cna-game/src/unattached.rs).

The native test campaign_starting_trucks_follow_the_opening_scenario_64_6 compares both sides’ inherited rows, pays for one full unit, checks deployment points and rejects the same order in the Short Campaign. The [Italian replay tests](../../tests/replay-parity.mjs) exercise placement, opposing views, balances and reloading through game orders.
