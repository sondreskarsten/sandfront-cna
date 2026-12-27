# Recovery and prisoner movement

The [paired tests](../../tests/recovery-round20.mjs) exercise actual orders on controlled positions. The [R script](check.R) loads [15c342c](https://github.com/sondreskarsten/sandfront-rules/tree/15c342cad04e06f800bce5d1847d7692d3af5384) with printed map sections A and E, seed 7. The [recorded values](oracle.json) are also usable offline. R uses relaxed sequence checks and explicit resets of the towing flags between attempts. Native tests use truck repair phases and edited save positions in the campaign and Operation Crusader. These samples do not measure autonomous play or campaign balance.

## Two changes

* [Truck tows](../../crates/cna-support/src/works.rs) to Tripoli now start at A2802. The [map](../../vendor/cna/data/map/hexsides.json#L4222) connects Nofilia A2703 by road to A2802. [Land movement](../../crates/cna-game/src/off_map.rs#L94) already exits at A2802 under 8.85. The [distance chart](../../vendor/cna/data/tables/off-map-distances.json) names the endpoint Nofilia. R explicitly requires A2802 in [off_map_tow](https://github.com/sondreskarsten/sandfront-rules/blob/15c342cad04e06f800bce5d1847d7692d3af5384/R/logistics.R#L1069). F214 is an inferred reading with default A. Both engines already allow the journey. Selecting B in R rejects it under 21.63. No switch or default was changed.
* A partial tow formerly cloned every supply and the truck fuel. The moving group now takes the floor of its share of each commodity and onboard fuel. The remainder stays behind. See [part_of_wreck](https://github.com/sondreskarsten/sandfront-rules/blob/15c342cad04e06f800bce5d1847d7692d3af5384/R/cargo.R#L115) and the native return_truck fuel split. R pools cargo by hex and side. Native stock stays with its individual wreck group. The comparison uses a single group. For two of three medium trucks, the moving and stationary loads in ammunition, cargo fuel, stores and water order are [2,3,2,4] and [1,2,2,3]. Onboard fuel splits 5 and 3. A whole tow keeps all 8 and the original cargo.

A [legacy save](../../crates/cna-support/src/validate.rs) with an A2703 marker already en route continues with its saved time. Starting a fresh tow there requires first towing along the road to A2802 and waiting for the next phase. The tests reject premature repair, repeat towing, a Commonwealth departure, an enemy-controlled exit and an invalid journey marker. No map, other Nofilia traffic or previous supply totals were rewritten.

## Scope by changed R binding

| Binding | Observation |
| --- | --- |
| tow_vehicles, off_map_tow | Two light truck points take six stages. Native play advances automatically after departure. R issues each stage separately. No off-map Land tank tow is shown here. The Land [facility code](../../crates/cna-game/src/facility.rs) checks map adjacency. |
| random_orders$tow_vehicles | A crew at A2802 produces a Tripoli order in R. Native support offers it even without a crew. The R action itself also works without a crew outside hostile control. |
| repair_distance | In A2802, A2703, A2704 order R returns 65, 64, 65 using flight_distance via Nofilia. It consequently refuses the road approach A2703 to A2802 under 21.67 while requiring A2802 for departure. Native truck routing targets the road exit directly to keep it reachable. This is an intentional difference. |
| random_orders$repair_hex | R nominates Tripoli after arrival. Neither engine permits an immediate repair. At the next opportunity, die 1 repairs both light points, leaving 8 fuel and 8 stores from 10 each. |
| random_orders$squadron_tow | The seeded R callback offers E2020 to E1920. Its action accepts the unchanged nearest distance of 10. Native Land requires progress and rejects this route. E2021 reduces the R distance to 9 and both accept two Matilda points. Both reject four. The R direct action allows moving one of the same two again while its callback makes no second proposal. Native rejects the second tow. |
| vehicle_sheets | R records two points at each of E2020 and E2021 and no Axis rows. The native save preserves the same two Commonwealth lots. No equivalence of log-sheet presentation is implied. |
| goes_on_foot, own_allowance | Native and R agree on the detached foot guard's allowance of 10. The R predicate also tests engineer, construction, zero-CPA artillery, tank and faster infantry classifications. Only the guard is paired with native play here. |
| march_prisoners, prisoner_sheets | Walking five prisoner points E2020 to E2024 with one guard costs 7 CP in both. Native reports the prisoner cost in the event and persists guard CP. R records both costs on the sheets. Both refuse E2025 from the start and a second march after E2024. No convoy or full sheet comparison is claimed. |

## Reproduce

From the game root, use a rebuilt module containing ec15a55 and 7fa7399. The rebuilt module (SHA-256 ea2928a27d81297c5478c466224b5f2c30981a7ca74df763c9f5e97b91fbcbcc) passed all nine checks and both existing towing tests. The baseline module at a5440e2 failed three cases out of nine with live R enabled. It offered Tripoli from A2703, sent A2802 wrecks back toward A2703 and retained 8 onboard fuel on both halves of the split.

~~~powershell
$env:SANDFRONT_RULES = (Resolve-Path ../rules97).Path
$env:RSCRIPT = (Get-Command Rscript).Source
node --test tests/recovery-round20.mjs
node --test --test-name-pattern="towing" test-logistics-game.mjs
~~~

Omit SANDFRONT_RULES to use just the recorded checks.
