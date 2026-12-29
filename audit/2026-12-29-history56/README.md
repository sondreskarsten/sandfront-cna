# Italian campaign historical orders and checkpoints

This audit links the supplied R reenactment at `3899dbec29c22c35050be1d8ff32cf0983a93684` (#142) to Sandfront at `7cf472bb34dc4771604e76d6abfd89c813283492`. The fixture is test data. No runtime imports it.

## Reproduce

From the game root, the first command needs only Node and the checked-in game. The optional checks need R, the rules package dependencies and a clean checkout of the pinned rules revision.

```sh
node --test tests/history56.mjs
SANDFRONT_RULES=/path/to/rules node --test tests/history56.mjs
Rscript --vanilla audit/2026-12-29-history56/reference.R /path/to/rules --stage
```

Set `RSCRIPT` for the second command if Rscript is outside PATH. The second command rebuilds the facts in memory and compares them, including trial transitions in the actual R journal. The third runs an uninstrumented stage with live dice. It took several minutes here. Omitting `--stage` emits the compact facts on standard output.

## What the links mean

- `reference.R` reads `history_script(continued = TRUE)`, the journal, `order_of_battle`, `scenario_setup`, `arrival_dates`, `ship_arrivals` and `turn_date` from the source checkout. It resolves each land name exactly in R, then removes chart footnotes, case and punctuation for a unique match in Sandfront's Italian and Commonwealth charts. Ambiguous matches fail. The input prose and source annotations stay outside the fixture.
- `facts.json` keeps R row IDs. Each actor reference and each numeric target string looks up a Sandfront piece via `roster.ref`. Fleet keys are ship IDs. A fixed target is a map hex. A null target is a surrender from the current position. Weather sites identify the observation, with no player order.
- `start`, `index` and positive `due` count operational stages from 1, with three per turn. A zero due date means a deployed land unit. The scenario ends at 60. For a starting index of 4, for example, the orders can begin in turn 2 stage 1.
- The 91 rows have 205 actor references covering 33 starting land units, 30 reinforcements and two ships. All resolve on or before their first requested stage by the schedules. Three more units occur only in the seven optional tank-strength groups. The fixture links those groups and nine front dates without imposing a tank count or front line.
- All 32 distinct fixed sites exist. The R journal supplies 22 explicit coordinates and looks up ten via `hexes_of`. The Sandfront map has 20 matching place labels and 12 coordinate-only sites. The latter are usable positions. For example, this journal tests C3922 specifically. It does not substitute every hex of the larger pass objective.
- Checkpoints measure the sides with combat units in the specified hex at the end of the stage. R's `reenactment_measures` requires exclusive Axis presence for 13 entries, absence of Axis fighters for 17 and absence of Commonwealth fighters for one. An empty site satisfies either negative test. No checkpoint is a victory award.

## Timing and eligibility

The 20 R game weeks agree with `vendor/cna/data/tables/calendar.json`. The script assigns operational stages, with four game weeks to a month. It gives no universal conversion from a civil day. Rows 14–17 start in September IV and overlap October. Row 24 starts in November IV and overlaps December. The remaining 86 start in their stated month. All 31 checkpoint dates, nine front dates and seven strength dates agree to month precision.

The nominal end is `start + span - 1`. The 45 dependency edges are acyclic. A failed prerequisite skips six dependent rows under their policy. Other rows can open after failure. In `R/reenact.R`, `open_rows` allows an attempted assault to unlock a surrender before success. `settle_script` can expire an unfinished march after its grace or close a firing row at the nominal end. Rows 54, 60, 61, 70 and 82 have potential retry time beyond stage 60. Nothing here extends the scenario. A later march can supersede an earlier one, losses can void planned orders and an absent mobile target can already satisfy a pursuit.

| R family | Rows | Sandfront action or event | Limit |
| --- | ---: | --- | --- |
| move | 61 | `Move` during movement | 22 Axis, 39 Commonwealth. A target and a radius still require a path, sufficient points and any reaction. |
| assault | 19 | approach, `AssignForces`, `Assault` | Eleven target a formation's current hex. Taking a position or destroying its defenders is an intended outcome. |
| barrage | 3 | gun positions and sealed `Barrage` | Requires an eligible firer and a target at fire time. |
| bombard | 1 | `Station` then `Barrage` | Both ships must be available and in range. |
| surrender | 5 | `Surrender` during friendly movement | Requires an adjacent eligible enemy. The whole hex is affected. |
| weather | 2 | automatic `roll_weather` | Rows 33 and 83 observe stages 36 and 56. Live R fixes no dice. Scripted R supplies two readings at each date. |

The family links follow `R/reenact.R` functions `script_orders`, `script_fleet`, `script_surrenders`, `open_rows`, `settle_script` and Sandfront's `crates/cna-game/src/{order,fleet,surrender,phases}.rs` plus `combat/{barrage,assault}.rs`.

## Live controls and limits

1. R's abstract setup stages five truck choices. Land can spend the corresponding pools under §59.66 on five full supply units at C4020 (two), C3617, C3922 and E1829, plus 30 light truck points at A4827. The tests check the pool deductions and saved holdings. Combined uses its own logistics and rejects these abstract orders without changing state.
2. The native Land arrival checks advance only the date of an automatic setup, then issue initiative and organization orders. All 30 expected land units appear, 21 in the Tripoli box and nine in Cairo. Both ships arrive in Alexandria. A box arrival still needs onward transport. The snapshots omit earlier battles, losses and recalls.
3. In the same controlled-date design for row 65 at turn 15 stage 1, Valiant and Barham can station at C4321. They each fire six points in a real sealed barrage. Both shots have no effect with the selected blind slots and seed 7. These targets are legal test allocations. R can select other targets.
4. Live R, seed and setup seed 7 with the default 20-move setting, completes the first stage without a stall. All 12 journal orders play. The wider simulation records 23 moves, zero combats and 26 refused attempts. Three of four due rows finish. Row 3 remains open. Both checkpoints are met. Row 1 moves the 1st Libyan Infantry HQ from C4020 to C4021.
5. Combined plays row 1 from untouched automatic setup using legal orders. A Commonwealth pin and exerted zone of control prevent the advance under §41.9. Declining the zone allows the eleven-piece group to move for one point. With the other ground orders held, the successful branch meets the Sollum checkpoint and misses the C3922 clearance. The blocked branch misses both. Two independent alternatives at the same contact exercise voluntary surrender and a Commonwealth ground barrage followed by a close assault and loss allocation. These are mechanism checks at first contact, separate from the historical schedule of later battles.

The crosswalk establishes roster, calendar, action families and selected live examples. It does not execute 91 rows to completion, certify the remaining checkpoints, compare RNG streams, or turn a historical script into a default opponent. No missing actor, invalid coordinate or out-of-window nominal date was found.
