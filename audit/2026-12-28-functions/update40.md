# Reenactment and formation checks for rules PR 136

[The inventory](update40.csv) compares the supplied R trees `d7b9bb404b18a072f49b5802066b9c3b06ebba65` and `0311d0d0121504ce8ebb7a83788c0328b8b4078b`. The initial Sandfront tests used `5417516` and the packaged WebAssembly module `ee3e20dd283f5527963cb6cad711898e0512f569e2045930867da626794eb465`.

## Scope

The script compares deparsed definitions, including arguments, for every top-level function and each named callback in all three function lists. It found 1,705 unchanged definitions, nine changed, three added and none removed. The 36 loaded data objects were identical. A caller can change behaviour through a dependency without changing its own definition.

- **One rule** changed in `R/d-extra.R`. To motorize a supply unit, medium and heavy points both count. Medium points leave first. The live example started with 5 light, 20 medium and 12 heavy. Sending 30 left 5/0/2. Sending 33 failed. Returning the 30 produced 5/30/2. The prior function rejected 30. Native implementation belongs to the separate truck work.
- **One random-player callback** now offers the same mixed column. The live test also checks the historical player's truck recommendation.
- **Ten historical-player functions** changed or were added in `R/reenact.R`. The checks cover route selection, following, competing orders, training, motorisation and dispatch to Benghazi. For a four-unit shipment, the first lane got three, the second one and the third zero. A Commonwealth unit at Benghazi changed that first preference. This preference is conditional advice. The general commander can choose other legal lanes.
- The five textual edits in `inst/history/italian-campaign-1941/orders.csv` change only three parsed rows. Row 42 advances the opening of the march to Bardia and extends its window. Rows 45 and 50 expand participants and change blocked-order handling. Rows 53 and 56 differ only in formatting. These are historical directions. They do not alter any scenario deployment, random stream or victory formula.

The script also protects forces needed by open orders from optional training, leaves supply near forces it already serves and stops the scripted assault dice search at the first desired result. The general game must preserve ordinary dice and player choices. This audit does not execute an end-to-end historical script, establish autonomous follower prioritisation in ordinary play, or validate the scripted supply-following and assault-search changes through full campaigns.

## Route and stacking evidence

[Live R](update40.R) uses the printed map, a six-point motorised Commonwealth battalion at E1730 and goal D3714. [Native tests](../../tests/rules40-formation.mjs) mount 1st Welch on six medium truck points through an ordinary Combined order. Only the traffic comparison stages blockers by editing a test copy. Each approach contains independent battalions. The R paths include the starting hex. Sandfront orders begin with the first step.

| Condition | R result | Native result |
| --- | --- | --- |
| Four points already on each approach at E1829 and E1830 | 40 steps to E3002 in 20 CP | Same steps and cost |
| Five, insisting on the E1830 to E1829 road | §9.33 refusal | Preview and application refuse the unbridged river crossing, save unchanged |
| Five, taking R's detour | Prior helper found no route. Updated helper reaches E2815 in 26 steps for 20 CP | Same steps and cost using the R order |
| Five, crossing from E1930 into E1829 | §8.37 refusal with both occupied approaches marked off road | Native reachability and execution reach E2815 for 16 CP |
| Abstract supply with five points | Direct path refused under §9.33 | Direct path succeeds under §32.9 |

The [route file](update40.json) contains two paths selected by R and one observed native alternative supplied to R as a control. The R and native games do not share a random stream. No comparison assumes equal breakdown rolls.

Two discrepancies need reconciliation in R before treating this example as a single expected route.

1. Both maps have road, rail and a major river between E1930 and E1829. R's `R/terrain.R::step_cost` allows rail across that river. Its `map_step` chooses no route when entering off road, which also removes rail. Native [road handling](../../crates/cna-game/src/road.rs) removes road and track but leaves rail. The [terrain calculation](../../crates/cna-rules/src/movement.rs) checks for a bridge. The adjacent crossing from E1830 has no railway. Check in R whether the off-road fallback should preserve an open rail bridge before changing this native behaviour.
2. R's `R/abstract.R` lists the §32.9 exemption. Its `R/movement.R` still checks crowded roads with abstract supply active. The R fixture verifies this with an actual supply unit. Native `road_limited` exempts the abstract module. Keep the negative control until the R movement check and its module description agree.

## Formations

The R setup has a division, an attached brigade and another attached unit, a separate unit assigned through that brigade, and an unrelated unit. Only the separate subordinate appears in `followers`. The old player emits one move. The new player emits the division and follower orders, then respects the subordinate's own row when opened. The C2002 to C2004 control ends at C2003 when moving beside the order's endpoint.

Two unedited Combined deployments use seeds 53 and 67. The player detaches 18 NZ in organisation. Its assignment to 4 NZ HQ remains. Moving 2 NZ HQ E3613–E3513–E3412 brings 4 NZ HQ and 19 NZ along, while 18 NZ stays at E3613. A separate move takes 18 NZ to E3513. The attached 19 NZ cannot move independently. This exercises actual orders and save/reload, with no automatic forced move of an independently tasked unit.

## Repeat

Run from the game root with R dependencies available and clean pinned checkouts. The R invocation regenerates only this comparison's CSV and JSON.

```sh
Rscript --vanilla audit/2026-12-28-functions/update40.R <prior-checkout> <new-checkout>
node --test --test-concurrency=1 tests/rules40-formation.mjs tests/route-supply.mjs
```
