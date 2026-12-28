# Light trucks on tracks

Sandfront now follows the printed F152 B default in sandfront-rules
`3a7317f801a2e5466500f9679fcfa5083a1d14fc` (#104, commit `487ec58`).
A light truck pays one extra breakdown point per hex entered and per
terrain feature crossed away from roads. Tracks qualify, including unfinished
and destroyed roads. Rain changes a paved road's terrain cost but leaves it
a road for this test. Previously Sandfront exempted tracks (reading A).
Reading A remains a comparison in R. This change adds no selector or save
field. Existing accrued points stay on the truck. Future moves use B.

## Paired evidence

The R probe calls `path_cost()` on the printed map, `step_cost()` for a
destroyed road treated as a track, and `move_unit()` and `check_breakdowns()`
on a small logistics game with strict sequencing disabled. The desktop
test uses the compiled logistics commands on a detached board and real
campaign deployments for the starting totals. All map IDs are unchanged.

| Light truck step | Movement CP | A and previous BP | B and corrected BP |
|---|---:|---:|---:|
| A0127 to A0227, clear track | 1 | 2 | 3 |
| A1729 to A1629, track down slope | 2 | 3 | 5 |
| A4033 to A4133, track across wadi into rough | 4 | 8 | 10 |
| B5527 to B5627, unfinished road | 1 | 2 | 3 |
| C4020 to C4021, intact road | 0.5 | 0.5 | 0.5 |
| Same road in rain | 2 | 3 | 3 |
| Same road destroyed | 2 | 3 | 5 |

Chart 54.2's wadi example prints a total of 18. Its terms add to
4 + 4 + 1 + 1 = 10, the result in R and the corrected route.
The table uses the terms of the example.

Plot A4033 → A4133 → A4232 → A4333 with 10 light truck points carrying
60 stores. Driving costs 10 CP and loading costs 2. At roll 66, A gives 20 BP
and no breakdown. B gives 25 BP and four broken points after the truck
adjustment of two columns left. Six points retain 36 stores and the wrecks
hold 24. On the same route, four infantry strength points require eight
light truck points. Three break down and the riders dismount. Medium and
heavy groups accrue 20 BP and have no losses. The tests also cover desert
exclusion, off-track salt marsh, artillery carriage, the convoy CP limits
and all twelve class and supply combinations.

### Mixed groups differ from the R simulation

With 10 points of each class together and roll 66, R's mixed convoy and
a motorized tank unit with the same trucks give the following results.
The desktop comparison attaches three separate truck groups to one leader.

| Interpretation | BP, light / medium / heavy | Working points |
|---|---|---|
| R mixed A | 20 / 20 / 20 | 10 / 10 / 10 |
| R mixed B | 30 / 25 / 25 | 6 / 7 / 7 |
| Sandfront with the per-class chart B | 25 / 20 / 20 | 6 / 10 / 10 |

In R, `step_movers()` includes light trucks for entry restrictions.
`joint_step()` in R/terrain.R takes the largest breakdown cost, already
including the light surcharge. In R/movement.R, `add_light_bp()` records
the same five points and `stopped_vehicles()` adds them again to the light
class. This conflicts with the class-specific charge in chart 54.2.
Sandfront charges each truck group separately. The probe records the
discrepancy so future R changes can be evaluated. This does not establish
general parity for pooling breakdown dice or allocating losses across
multiple groups.

## Starting truck pools

For #95, compare `setup_pool_table()` to unassigned deployed trucks at seed
7. In light / medium / heavy order, Short campaign Commonwealth has
70 / 275 / 60, Operation Crusader Commonwealth has 150 / 480 / 170, and
Operation Crusader Axis has 130 / 260 / 50. The Tobruk limit contributes
no extra pool. Short campaign Axis has a separate all-lines adjustment
of 800 / 2,400 / 500 from `short_campaign_pool()`. These are aggregate
checks. They do not certify every individual placement or airfield.

## Reproduction

Run from the game root with the rebuilt engine. Plain Node checks the
stored [R readings](readings.json). Set SANDFRONT_RULES to a clean checkout
at the revision above and RSCRIPT to the Rscript executable to compare
the full [live R output](probe.R).

```sh
node --test tests/transport-variants.mjs
node --test test-logistics-game.mjs tests/video-truck-assignment.mjs
```

With live R, the engine at `1106dc5` failed five of 19 checks, all involving
light trucks on tracks. Build 52199179017 with `117d020` passed all 19
and the existing 85 logistics and assignment checks. The WASM SHA-256
was `22a41d4b8d00ac01a820a3044cb879a1c42c11b13463e0c1b556d7ed776b5a09`.
The temporary build was removed from this test checkout after verification.
