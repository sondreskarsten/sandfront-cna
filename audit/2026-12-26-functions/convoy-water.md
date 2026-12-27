# Water already on a convoy

Run [the paired tests](../../tests/rules-parity-convoy.mjs) from the game root with `SANDFRONT_RULES` set to the clean [R checkout](https://github.com/sondreskarsten/sandfront-rules/blob/55b3aee28af5a06aa90682e9f28a034c3d5df2e4/R/logistics.R) at `55b3aee28af5a06aa90682e9f28a034c3d5df2e4`. Set `RSCRIPT` if Rscript is outside PATH.

```
node --test tests/rules-parity-convoy.mjs
```

## The stranded truck parks

Two campaign saves show Axis units at C3925 with no water. The ten combat and headquarters counters had gone 31 consecutive stages without water at GT20 stage 3, then 60 at GT30 stage 2. C4218 and C4707 both had stock but no trucks. C4707 also had a live pipeline. C4021 was six movement CP from the dry stack and held 58 water at GT20, 491 at GT30. Neither checkpoint had fuel in the C4021 dump.

At C4021 the three empty trucks had no fuel. Several fueled groups carried just one or two water points. T136 held two medium trucks, nine fuel and one water at both dates. Its movement cost to C3925 was four fuel for the group or two for a single truck. The previous planner excluded every group with any cargo, even one point of drinking water. In each saved position, querying the convoy window gave no automatic `run-` offers anywhere on the map.

Two independent controls isolated the cause. Giving one empty medium truck two fuel made the route available. Alternatively, unloading T136's single water into the source dump during distribution let the game offer the route without adding fuel. In the no-loss control, a shipment of 21 at GT20 rehydrated seven of the ten units at the next issue. A shipment of 87 at GT30 rehydrated all ten. These are experiments on copies, holding position and weather fixed. A trip in the full campaign is subject to breakdowns, weather and combat.

## Legal order replay before the priority change

The revised engine `ff97e7d`, WASM blob `ffb9bacb43d7cc2f197d4eb2db8e4e467fb5590b`, was tested with the JS files from `b4806a1`. The two movement saves were advanced with pass and end orders. In both truck windows, the game's order list offered `run-T136-C3925-water` directly under **Truck deliveries**. The 12-item commander list in that JS version omitted it. These checks exercised the game command surface, without rendering a browser. The checkpoint files are outside this repository.

| Saved campaign branch | Position after dispatch | Next water issue |
| --- | --- | --- |
| GT20 stage 3, direct | Source 58 → 36, one point from the truck for driving, 22 delivered on T195 | Six of ten supplied at GT21 stage 1 |
| Same, auto convoy | Three jobs, source 58 → 37, zero delivered to C3925 | None of ten supplied |
| GT30 stage 2, direct | Source 491 → 403, one point each from truck and dump for driving, 87 on T227 | Ten of ten supplied in heat |
| Same, auto convoy | Eleven jobs, source 491 → 157, 87 delivered on T173 | Ten of ten supplied |
| Wait until GT30 stage 3, direct | Source 466 → 378, breakdown 65, no arrival, wreck with 87 water and two fuel | All ten remained dry |

The failed trip still paid eight CP, two fuel and two water. At C4021 one truck remained with five fuel and no water. Together the wreck and the remaining truck account for the two original vehicles, all nine fuel and 467 water after allowing for the driving charge. A separate no-loss replay with die 2, fixed positions and no intervening turn-end events gave eight of ten supplied at GT20 and ten at GT30. This isolated control does not replace the actual campaign result.

## Rules and controls

[R's player](https://github.com/sondreskarsten/sandfront-rules/blob/55b3aee28af5a06aa90682e9f28a034c3d5df2e4/R/players.R#L392-L396) treats ammunition or sufficient stores as a load. A small quantity of water need not prevent a dispatch. [The load action](https://github.com/sondreskarsten/sandfront-rules/blob/55b3aee28af5a06aa90682e9f28a034c3d5df2e4/R/logistics.R#L337-L372) checks space before movement. [The vehicle issue](https://github.com/sondreskarsten/sandfront-rules/blob/55b3aee28af5a06aa90682e9f28a034c3d5df2e4/R/logistics.R#L804-L822) uses carried water before taking additional water from the dump. The native [order generator](../../crates/cna-support/src/orders.rs) and [shipment calculation](../../crates/cna-support/src/routes.rs) now allow an unstaged water-only remnant up to the group's driving requirement. They still exclude other cargo, attached vehicles, passengers, transit, abandoned vehicles and groups that have already moved. The broader R player policy for fuel and small store quantities remains outside this change.

| One medium, already carrying one water | Normal | Hot |
| --- | ---: | ---: |
| Water spent on driving | 1 | 2 |
| Loaded from a dump containing 491 to deliver 87 | 87 | 88 |
| Water remaining in the dump | 404 | 403 |
| Maximum deliverable after loading to 100 | 99 | 98 |

The test uses R's actual load and vehicle charge helpers in that order. It deliberately requests an extra point past capacity and checks the §54.2 refusal. Sandfront checks the same space when quoting a delivery and settles the net amounts when the trucks depart. A two-truck group can split. Unused water stays with the trucks left at the source. The capacity test also covers stores, a truck that has enough water to drive without any draw and the same truck unable to drive in heat. A separate test prevents a convoy from relaying just-delivered stock.

The R charge comparison stops at the water and cargo balances. The native receipt at C3925 remains on a staged truck, available for the next local issue. The R tests do not establish an identical unloading step there. The no-loss route checks use ordinary map distances with fixed dice.

## Which convoy helps first?

A later change in [the native order generator](../../crates/cna-support/src/orders.rs) ranks water deliveries after retaining the same two offers per destination and commodity. The usual water score was eight plus the fraction of the request filled, less 0.01 per CP. This rewarded nearby stacks with small deficits. At GT20, delivering 10 of 10 to C4121 for 4 CP scored 8.96. C3925 requested 87, but the available load of 22 for 8 CP scored just 8.173. C4613 also had room for 22 and cost 20 CP.

The revised ranking compares local issue with and without each proposed shipment. It uses current weather, includes parked staged or attached water, and pays infantry before engines in stack order. A combat unit counts if it is dry, would receive water and can cover a fresh movement block and one point of close-assault ammunition. The estimate excludes stranded guns, counts shared fuel and ammo only once, and lets extra points funded by personal ammunition break ties. Then it prefers lower CP with breakdown points as a tie-breaker. Only offers with a positive net gain in such units receive priorities from 10 to below 20. The full automatic batch stays at 20. A batch now reports individual trips and breakdowns.

This is Sandfront's selection policy. The pinned [R shortage check](https://github.com/sondreskarsten/sandfront-rules/blob/55b3aee28af5a06aa90682e9f28a034c3d5df2e4/R/players.R#L358-L377) considers stores, ammunition and fuel. Its [convoy player](https://github.com/sondreskarsten/sandfront-rules/blob/55b3aee28af5a06aa90682e9f28a034c3d5df2e4/R/players.R#L1560-L1583) spreads loads over needy destinations. A controlled R probe with one dry Italian unit at C3925 left it on that list after adding water alone. It disappeared after adding stores, ammunition and fuel while leaving no water. C4218 qualified as a rich dump and C4021 with 58 water alone did not.

The revised engine used the `a840385` WASM build (blob `b3e1d352cd7d3e3f8788b3e83b104ca2a84c0493`) with the matching commander in `land-orders.js`. Six new ranking and reporting checks failed against the previous `ff97e7d` WASM build. The revised version passed all 17 checks including the additional R policy control and the original ten shipping checks. A batch control with fixed dice 6 and 5 charged a wrecked trip in full and reported both the breakdown and zero delivered.

### Campaign comparison

The [optional replay](convoy-checkpoints.mjs) accepts the original two campaign saves as command-line arguments. It follows legal orders from each saved position and compares branches at the next water issue. The game uses its own stored random state. The script does not change stock, weather, positions or dice. In the commander branch, it follows the first recommendation repeatedly until the convoy window closes. The separate automatic branch uses the single **Supply the front** order.

The scope is combat counters on hexes with a delivery offer at the opening of the window, 17 counters across nine hexes at GT20 and 19 across eleven at GT30. Each counter is checked individually for movement and assault restrictions, fuel for one CP and ammo for one point. The points column caps each unit's individually affordable fire by its TOE. This is a supply check, with no attack, route to an enemy, simultaneous spending or victory assumed.

| Window and order | Water left at C4021 | Combat units able to move and fire | Affordable points |
| --- | ---: | ---: | ---: |
| GT20 previous auto | 37 | 1 | 1 |
| GT20 revised auto | 36 | 4 | 14 |
| GT20 direct C3925 | 36 | 4 | 14 |
| GT20 revised commander | 36 | 4 | 14 |
| GT30 previous auto | 157 | 9 | 35 |
| GT30 revised auto | 157 | 9 | 35 |
| GT30 direct C3925 | 403 | 6 | 20 |
| GT30 revised commander | 157 | 9 | 35 |

Stock is measured immediately after dispatch. Finishing the phase raised C4021 stock from 36 to 50 in the GT20 commander run and from 157 to 185 at GT30. With no shipments, no combat counter in either group passed all the checks.

The revised build retained all 18 and 22 delivery IDs respectively. The first of the 12 commander choices in both cases was `campaign-run-T136-C3925-water`. The GT20 estimate was five dry combat units at C3925, while four passed the check after the intervening turn boundary. At GT30 six were estimated and six passed at C3925. The estimate makes no prediction of upcoming weather, combat, intervening consumption, well draws or breakdowns.
