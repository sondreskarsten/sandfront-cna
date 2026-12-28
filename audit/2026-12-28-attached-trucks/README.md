# Attached Land transport at setup

Audit of Sandfront `93f6a17` and the user's rules `0311d0d`. This is a characterisation of the current Land behaviour and a recommendation. No production defaults change here.

## What moves

The [shared cases](cases.csv) cover Graziani's first Axis organisation and movement. [R](check.R) places Dump 1 through the scenario API on the printed map and selects strict steps as in the reference tests. [Sandfront](../../tests/attached-trucks.mjs) uses fresh games, ordinary placements, orders, forks and reloads. The branches for spending and movement start independently.

| HQ and step | Light / medium / heavy | R attached, free | Land hex pool | Can 30 come from that pool? |
| --- | --- | --- | --- | --- |
| 1st CCNN, C4218 → C4118 | 10 / 25 / 10 | 35, 0 | 25 | No |
| 4th CCNN, C4507 → C4406 | 10 / 25 / 10 | 35, 0 | 25 | No |
| 64th Catanzaro, C4707 → C4607 | 0 / 30 / 5 | 35, 0 | 30 | Yes, with no release from the HQ |
| 63rd Cirene, C4120 → C4019 | 0 / 45 / 5 | 50, 0 | 45 | Both games reject the supply placement near the enemy |

In Land all four HQs move without shifting a single point in the pool, including on reload. The HQ's own `motorised` count is zero. In R the three eligible HQs carry their original trucks to the new hex. After releasing 30 first they carry only five motorisation points, while the receiving convoy and supply stay behind. C4120 is a placement control in R.

Combined already models distinct physical truck groups. At seed 53 all three groups at C4218 follow 1st CCNN. At C4507 trucks report to the attached 240th Legion HQ. Its light group follows, while water shortages leave medium and heavy behind, detached, with explicit reports. At C4707 both follow 141st Infantry Regt HQ. At C4120 the heavy group stays for lack of water. The test follows each truck ID through the order and checks counts, location and attachment or an explicit report (`crates/cna-support/src/routes.rs:558–590`). The Combined carrier can be a subordinate of R's initial holder.

## How to release points

In R, `scenario.R::put_entry` gives the trucks to the listed owner. `setup_motorization` separates attached points from convoys. `setup_trucks` (§59.42) refuses moving first-line trucks to a convoy during setup. In strict reorganisation, `movement.R::split_trucks` (§§8.96–8.97) accepts a release to a friendly convoy on the same hex.

For each eligible row the test places a convoy from the separate §60.33 pool with one light point. On its own this moves no supply. Releasing 25 medium and five heavy from either CCNN HQ, or 30 medium at Catanzaro, makes **one** 30-point order available in `reenact.R::supply_trucks`. Running the order leaves five usable points with the HQ, one light point in the convoy and 30 with the supply. Neither movement phase nor a different hex permits this release.

Treat the direct HQ argument to `d-extra.R::motorize_supply_unit` as a probable validation gap. Its documentation and tests use truck counters, and the planner filters to unattached convoy rows in `players.R::convoy_units`. Direct calls nevertheless accept HQ IDs. With a synthetic loaded battery, this bypass leaves starting ammunition on a unit with no transport. It also bypasses cohesion −5. Both releases fail through the ordinary split. Conversely, the split helper accepts an enemy convoy in an artificial mixed stack. Do not copy these omissions. The mixed stack only probes the validator. Its reachability remains unverified.

## Narrow implementation

1. **Version new Land setup separately.** Preserve old saves, order logs and the existing rollout while testing an opt-in mode. Leave Combined exclusively on its support ledger. Land currently shares `setup.rs:137,643` with `arrival.rs:150–152`. The scenario’s §60.92 abstraction lists medium, but the R functions distinguish §59.63 setup (medium plus heavy, light worth zero) from arrivals (medium only without air, both with air). Use a separate setup conversion. Keep the ordinary arrival calculation and its existing allocation unchanged. R's `arrivals.R::land_listed_trucks` distributes arrivals by foot strength via `hand_out_trucks`, while native `arrival.rs:235–245` credits a hex. That separate ownership discrepancy needs its own checks.
2. **Assign each deployment row once.** Record class counts and a stable source row keyed to its explicit unit ID, independent of the receiving convoy. In `state.rs:797–812` skip both the immediate and pending hex credits for every migrated row. Never add a heavy supplement to an existing hex credit. Pending owners retain their row through place, unplace and replacement. Resolve ambiguous multiple owners, group 2 first-line exceptions and omitted air-facility rows before enabling this across scenarios. Keep general truck placement and starting supply purchases on their own allowance.
3. **Release before assigning.** Propose a typed owner-to-convoy order with nonnegative, nonempty class amounts. Gate it to Land abstract supply, acting side, phase C, a valid reorganisation window and no pending decision. R also allows distribution, construction and training, plus a narrow just-detached exception. Do not extend that exception to arbitrary movement. Require both records to be active, friendly and co-located, the controlling formation to permit release, cohesion above −5, and no protected §59.66 load. Validate every amount before debiting the owner and crediting the existing live named convoy atomically. Use the normal §32.32 supply order afterward, medium first and returns as medium. The planner may offer the sequence when eligible. Do not automatically strip an active formation.
4. **Track the owner's location.** The attached balance follows its owner through movement, detachment, retreat and box transfers. Derive the location from the unit. Keep transport inventory distinct from points actually carrying troops. Increasing `piece.motorised` directly would affect carrying eligibility, CPA, fuel, terrain restrictions and halftrack loss handling. Any explicit allocation to a rider must debit available stock first and respect historical priority. Recheck stale orders after either end moves.
5. **Settle losses once.** No independent truck breakdown or barrage hit on abstract points (§§32.55–56). Retire destroyed balances before rebuild. Count eligible balances once for monthly losses. On surrender include the remaining attached stock in the existing aggregated truck destruction calculation, then capture only survivors once (`surrender.rs:132–196`). Apply the same ownership transfer on overrun and assault capture. Keep already released convoy points separate. Test partial rider loss, elimination, captured equipment, withdrawal and return without restoration of a spent row.
6. **Verify conservation.** At setup, check each migrated source against scenario class counts. After every transaction reconcile opening medium plus heavy and arrivals against the sum still attached, pooled, convoy-held, rider-held, supply-held, spent, transferred out or lost, accounting separately for captures in. Do not count the same rider inside attached inventory. Validate class changes and both endpoints against logged transactions on reload. Refused orders must preserve state, RNG and the event log. Test a moving HQ after partial release, attempted repeat after separation, wrong side, empty or eliminated receiver, blocked load, movement and combat phase, forged balances, legacy replay and all nine scenario starts before changing defaults.

## Repeat

From the repository root with R 4.6.1, the existing rules dependencies, and Node 24, run

```sh
Rscript --vanilla audit/2026-12-28-attached-trucks/check.R <clean-rules-checkout>
node --test --test-concurrency=1 tests/attached-trucks.mjs
```

Set `SANDFRONT_TEST_LAND_PKG` to an existing alternate Land package directory to check a CI-built module. Combined always uses the repository's matched JS and WASM pair. The packaged `ee3e20dd` result was five passes and one explicit skip because named convoys did not yet exist. Both `eb312635` and `caf005a0` passed six, including the named convoy and partial transfer check. These checks cover the targeted examples. The full campaign replay remains a separate integration check.
