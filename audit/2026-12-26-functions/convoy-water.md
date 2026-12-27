# Water already on a convoy

Run [the paired tests](../../tests/rules-parity-convoy.mjs) from the game root with `SANDFRONT_RULES` set to the clean [R checkout](https://github.com/sondreskarsten/sandfront-rules/blob/55b3aee28af5a06aa90682e9f28a034c3d5df2e4/R/logistics.R) at `55b3aee28af5a06aa90682e9f28a034c3d5df2e4`. Set `RSCRIPT` if Rscript is outside PATH.

```
node --test tests/rules-parity-convoy.mjs
```

## The stranded truck parks

Two campaign saves show Axis units at C3925 with no water. The ten combat and headquarters counters had gone 31 consecutive stages without water at GT20 stage 3, then 60 at GT30 stage 2. C4218 and C4707 both had stock but no trucks. C4707 also had a live pipeline. C4021 was six movement CP from the dry stack and held 58 water at GT20, 491 at GT30. Neither checkpoint had fuel in the C4021 dump.

At C4021 the three empty trucks had no fuel. Several fueled groups carried just one or two water points. T136 held two medium trucks, nine fuel and one water at both dates. Its movement cost to C3925 was four fuel for the group or two for a single truck. The previous planner excluded every group with any cargo, even one point of drinking water. In each saved position, querying the convoy window gave no automatic `run-` offers anywhere on the map.

Two independent controls isolated the cause. Giving one empty medium truck two fuel made the route available. Alternatively, unloading T136's single water into the source dump during distribution let the game offer the route without adding fuel. In the no-loss control, a shipment of 21 at GT20 rehydrated seven of the ten units at the next issue. A shipment of 87 at GT30 rehydrated all ten. These are experiments on copies, holding position and weather fixed. A trip in the full campaign is subject to breakdowns, weather and combat.

## Legal order replay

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

The R comparison stops at the water and cargo balances. The native receipt at C3925 remains on a staged truck, available for the next local issue. The R tests do not establish an identical unloading step there. The route checks use ordinary map distances and hold breakdown dice at a no-loss result.
