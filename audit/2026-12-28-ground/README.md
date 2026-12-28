# First-line fuel in the departure hex

A tank may spend fuel carried by another friendly unit’s first-line trucks where it starts moving (§49.16). Before this fix the combined engine accepted the same cargo when the truck was attached to a moving counter but refused to draw from the stationary neighbour. The native quote and debit now share the same list of eligible trucks. The owner’s onboard fuel and a truck’s own engine fuel stay separate from its shareable cargo.

## R provenance

[The function inventory](../2026-12-28-functions/changes.csv) lists usable_supplies and unloading_trucks as unsampled. Comparing 15c342c (#97) with 3a7317f, change 7e10e23 (#112) moved the exclusion of convoy cargo into R/logistics.R unloading_trucks. The default F62 B still excludes second- and third-line vehicles. The new F62 A alternative allows their cargo before unloading. In inst/variants/points.csv F62 changed from none to code with B still selected.

The supplied data-raw/map/sentence_map.csv §49.16 entries 1–3 specify the starting hex and the convoy exclusion. §50.15 does the same for ammunition. The data-raw/json/tables_01.json differences in 54.2 and 54.5 were notes about light-truck breakdown and transport weights. The medium-truck row and fuel figures were unchanged. The units.json change renamed I/902 to 1/902. Neither data change accounts for the failed withdrawal.

The [probe](probe.R) runs move_unit on the printed map. Its R path is burn_fuel → take_supplies → usable_supplies → unloading_trucks. The [native test](../../tests/ground-delta.mjs) deploys a combined campaign, isolates the forces and orders 1 RTR from C3824 to C3825. R uses seven A9 points. The comparison matches the one-CP step and 14-point fuel bill. The game and R both place three medium first-line points with a stationary neighbour.

| Fuel available before the move | R default | Rebuilt combined engine |
| --- | --- | --- |
| 100 on neighbouring first-line trucks | 86 left | 86 left |
| 9 on trucks, 5 in moving tank | 0 left | 0 left |
| 9 on trucks, 4 in moving tank | §49.16 | §49.16 |
| Truck empty or in another hex | §49.16 | §49.16 |
| 100 on a convoy before unloading | §49.16 | §49.16 |

The R alternative F62 A left 86 on the convoy. Native play continues to follow B. The comparison covers movement expenditure. The existing distribution order that fills personal tanks is separate and unchanged.

## Verification

Run `node --test tests/ground-delta.mjs` from the repository root. For live R also set SANDFRONT_RULES to the clean supplied 3a7317f801a2e5466500f9679fcfa5083a1d14fc checkout and optionally RSCRIPT to the Rscript executable.

* Original WASM 0705a45f50ced33e0630e84d8c43779e9aa3ccb1398c5e7f0907ca09c8fafa3c refused the first row under §49.16 and left the truck at 100. Moving the attachment to the tank allowed the same step and left 86.
* Rebuild d918646b4a3555aaf297be9d8c7835fffe5a3a7ba670ad102b68f82f266a86a9 and controller 459d7d4 passed all 14 checks with live R. Two battalions need 24 in aggregate. The test refuses 23 without altering the save. It checks source preference, second-step billing, opposing stock, transit, abandoned loads, mismatched locations, exact reloads and an executable controller choice.
* A visible move preview previously reported success when settlement would refuse §49.16. The controller now prices the disclosed steps through land.affordable. Hidden dice and sealed previews remain hidden. Only a failed carrier quote needs a fork to distinguish fuel from carrier route and water refusals. A local 15-iteration one-step check averaged about 1 ms for a preview, 0.02 ms for the extra quote and 18–24 ms for a fork and apply. These timings are indicative for this fixture.
* Three weather/movement controls, four selected video-ground controls (including forced retreat, contact charges, first-line fuel and refuelling), and both campaign checks covering direct orders and integrated play passed. This is targeted evidence. The change can alter which routes are available and which loads are consumed later.
