# Contact, supply and victory

A win and an active front are separate observations. The combined campaign gives both sides one point per unused eligible replacement. The opening balances already favour the Axis. Changing movement incentives does not alter the victory table.

## First 333-stage comparisons

The [first paired campaign](https://github.com/sondreskarsten/sandfront-cna/actions/runs/52045977836) kept seed 7, the deployment and the engine constant. The [second](https://github.com/sondreskarsten/sandfront-cna/actions/runs/52051160602) compared the revised policy and a relief detachment on the later build.

| Axis measure | Earlier policy | Revised | With detachment |
| --- | ---: | ---: | ---: |
| Movement CP charged | 1,344 | 2,564.5 | 2,564.5 |
| Assault orders | 18 | 22 | 22 |
| Assaults resolved | 10 | 14 | 14 |
| Batteries plotted | 18 | 32 | 32 |
| Longest span without a new assault or barrage plot | 105 | 274 | 274 |
| Dry combat counters at the final movement report | 148 / 201 | 139 / 196 | 139 / 196 |
| Final points, Axis / Commonwealth | 2,328 / 854 | 2,353 / 830 | 2,353 / 830 |

The revised policy moved and fought more but stopped attacking earlier. The detachment test proves that an empty formation can leave a covering force and reach the depot. It made no difference to this seed's aggregate result. A turn with no new assault or barrage plot may still include movement, logistics or defensive fire.

## Missed orders

For three movement decisions, the first seven calls to the route finder returned no routes. Trying up to four additional uncommitted reserves found a legal option on the eighth call in each of these saved positions. Each row was applied to a separate copy.

| Position | Unit | Path endpoints | CP | Fuel |
| --- | --- | --- | ---: | ---: |
| Turn 20, Axis | Ariete | A2703 → A2407 | 8 | 146 |
| Turn 30, Axis | 55 Sav | A2010 → A1715 | 8 | 38 |
| Turn 30, Commonwealth | 42 RTR | E1730 → E3614 | 15.5 | 120 |

The extra search is only for a stalled march. It cannot dislodge a sole defender or justify extra damage. A formation short of stores must close the distance safely or seek relief. A dry formation needs a stocked destination to approach. The commander also retains the best [emergency delivery](../2026-12-26-functions/convoy-water.md) when it would otherwise fall outside the short menu.

## Searching beyond the first seven formations

The [paired reserve search](https://github.com/sondreskarsten/sandfront-cna/actions/runs/52059040699) ran the same simulation and seed 7 for 333 stages twice. The previous arm replaced only `land-orders.js` with the one at `ac4e42f`. The revised arm used `cf946f8`. Both runs agree through stage 13. The first different stage is 14. These runs predate the water dispatch priority change.

| Observation | Previous | Wider search |
| --- | ---: | ---: |
| Axis movement CP | 2,785 | 2,940.5 |
| Axis assaults ordered / resolved | 22 / 13 | 26 / 16 |
| Commonwealth assaults ordered / resolved | 26 / 8 | 22 / 9 |
| Longest Axis stretch without a new assault or barrage, stages | 182 | 99 |
| Longest Commonwealth stretch without a new assault or barrage, stages | 155 | 81 |
| Axis combat units dry at the finish | 136 of 184 | 139 of 187 |
| Commonwealth combat units dry at the finish | 14 of 152 | 33 of 134 |
| Final score, Axis / Commonwealth | 2,325 / 798 | 2,316 / 822 |

The wider search increased resolved assaults and shortened the longest periods without new attacks on this seed. Both campaigns still ended with an Axis win. Both sides had more dry units in the revised run. The commander can spend more movement points without improving supply. These two trials cannot establish a win rate or isolate a cause of the score gap.

## Full campaigns after the water dispatch change

The [next two 333-stage games](https://github.com/sondreskarsten/sandfront-cna/actions/runs/52063237312) used seed 7. They compare builds `3fe9ee4` and `404f5d6`. Several things changed together, including reserve selection, dispatch priority and the browser engine. These numbers cannot isolate the effect of water priority. Direct deliveries count individual truck orders. A quartermaster order can handle several loads and is counted separately.

| Measure | Axis earlier | Axis revised | Commonwealth earlier | Commonwealth revised |
| --- | ---: | ---: | ---: | ---: |
| Movement CP | 2,785 | 2,778 | 11,416 | 12,435.5 |
| Direct deliveries | 36 | 74 | 226 | 248 |
| Convoy quartermaster orders | 38 | 24 | 331 | 326 |
| Empty truck returns | 0 | 0 | 5 | 4 |
| Assaults ordered / resolved | 22 / 13 | 16 / 9 | 26 / 8 | 32 / 13 |
| Longest span without a new assault or barrage plot | 182 | 180 | 155 | 92 |
| Dry at final report | 136 / 184 | 139 / 186 | 14 / 152 | 32 / 143 |
| Unused replacement points | 2,250 | 2,255 | 798 | 818 |
| Supplied objectives | 75 | 95 | 0 | 0 |
| Final points | 2,325 | 2,350 | 798 | 818 |

The revised Axis made its last new attack or barrage plot in stage 153. It made 242 moves and won with 2,255 of its 2,350 points from unused replacements. Neither score awards unused movement CP. A higher count of individual truck orders alone does not establish how much water reached troops. Both Axis runs ended with almost three quarters of combat units dry.

## Empty truck returns

In a [paired 333-stage run](https://github.com/sondreskarsten/sandfront-cna/actions/runs/52074253388) both commanders played seed 7 on the same pre-Sirte engine. One policy additionally returned empty trucks to dumps where supplies exceeded parked vehicles. It took those orders only after higher-priority offers ran out. Each row compares complete campaigns. Subsequent decisions and dice use can diverge.

| Axis result | Existing policy | Additional depot returns |
| --- | ---: | ---: |
| Decisions by both seats | 24,689 | 26,621 |
| Command points | 2,778 | 2,630.5 |
| Empty returns | 0 | 9 |
| Deliveries | 74 | 43 |
| Resolved assaults | 9 | 9 |
| Last resolved assault, stage | 107 | 21 |
| Final dry units | 139 of 186 | 136 of 189 |
| Unused replacement points | 2,255 | 2,288 |
| Objectives | 95 | 95 |

Keep the existing policy. Returning more trucks alone did not sustain contact. The experiment also left the Commonwealth with 199 deliveries instead of 248, and ten resolved assaults instead of thirteen. This single seed does not establish how often either side wins. The test predates the later movement and observer corrections.

## Why the points differ

On a separate archived position, the last patrol order in [the victory replay](../../tests/video-victory.mjs) gives 2,247 unused replacement points and 75 for Benghazi to the Axis. The Commonwealth scores 870 entirely from unused replacements. Removing only the ammunition in the Benghazi dump leaves the same four defending units and loses 75 points. This is a controlled comparison against the archive, distinct from the two policy trials.

The reference checkout at `55b3aee` gives 2,493 and 958 unused points at the full campaign opening and 2,401 and 878 for the short campaign. Aircraft, trucks and Commonwealth infantry are exempt. The ratio uses exact half-points before display rounding. Equal totals draw. A lead up to 1.5 to 1 is marginal, up to 2.5 to 1 decisive and above that smashing. The engine names the first and last levels tactical and strategic. Automatic victories take precedence.

## Six offline trials before the opening sequence changed

The [d730740 build](https://github.com/sondreskarsten/sandfront-cna/commit/d7307405719d55fb3a261d0e1f1d2322e6217e76) used the first staff pick for both sides. Six runs produced 76,174 accepted decisions across 1,008 consecutive stages. Each new policy needs its own comparison on the same engine.

| Full campaign seed | Decisions | Movement CP, Axis / CW | Assaults resolved, Axis / CW | Last resolution, Axis / CW | Last Axis move | Axis dry / on map | Axis unused points / total | CW total |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 7 | 24,643 | 2,553.5 / 13,205.5 | 11 / 12 | 92 / 253 | 317 | 138 / 193 | 2,253 / 2,348 | 780 |
| 23 | 25,395 | 2,349 / 9,413.5 | 10 / 7 | 46 / 66 | 324 | 126 / 189 | 2,277 / 2,372 | 799 |
| 41 | 25,134 | 2,464 / 13,012.5 | 10 / 10 | 143 / 181 | 316 | 136 / 189 | 2,288 / 2,363 | 785 |

All three reached stage 333 and awarded the Axis a strategic victory. The last Axis moves came 225, 278 and 173 stages respectively after its last resolved assault. At the final movement window 67–72% of its combat units on the map were dry. Eligible unused replacement points are the remaining purchase allowance. Purchased stocks still sitting in Tripoli are a separate quantity.

An empty phasing assignment occurred with no legal close-assault or anti-armour target 255, 322 and 272 times for the Axis. Neither side made an empty assignment while an eligible target was offered. This check cannot tell whether earlier movement missed an opportunity to approach. The last Axis assault order in seed 23 was stage 79, but the last resolution credited to Axis attackers was stage 46.

Three shorter controls reached stage three with both sides resolving attacks in that stage. Graziani seed 21 resolved 4 Axis and 5 Commonwealth assaults across the three stages, Crusader seed 7 resolved 6 and 6, and The Last Chance seed 7 resolved 8 and 10.

Run the game at the linked revision and save each trial's stdout to its own file. Use the summary script in this checkout to verify successive stages, decisions and cumulative counters.

```sh
node test-computer-play.mjs campaign-game 333 7 > seed7.log
node audit/2026-12-26-play/campaign-summary.mjs 333 seed7.log
```

## What the Nofilia depot changed

A paired test began from one saved position at turn 20, stage 3 and ended at 27.3. Both seats took their first suggested order. Both runs used the [same game build](https://github.com/sondreskarsten/sandfront-cna/commit/fcbd5a4). The computer policy changed from [fbf318a](https://github.com/sondreskarsten/sandfront-cna/commit/fbf318a) to [2b03060](https://github.com/sondreskarsten/sandfront-cna/commit/2b03060). The starting save had 2,416 orders and SHA-256 `ec870f654f758a1b59a9e7bc8e3bd0d8f5435bab101998a945d131772580d116`.

| Through stage 27.3 | Earlier policy | Depot policy |
| --- | ---: | ---: |
| Orders by both sides | 1,632 | 1,675 |
| Axis moves | 28 | 34 |
| Resolved assaults by Axis / Commonwealth | 0 / 3 | 1 / 2 |
| Axis combat counters dry | 69 of 143 | 25 of 150 |
| Axis combat counters short of stores | 105 of 143 | 112 of 150 |

At 23.1 nine light trucks took 50 stores from Tripoli to Nofilia. They arrived at 23.3. At 24.1 the 606 Flak Battalion spent three CP and ten stores to build a dump. A second column delivered 800 fuel at 24.3. The new route carried 186 replacement points in eight lots and one further gun. By 27.3, 15 points had funded 11 gross points of unit strength and 172 remained at Nofilia.

Each side's assault count uses the first attacker's side on the resolution event. The total stayed at three. This test shows more Axis movement and one Axis attack, with continuing supply problems. A follow-up experiment through 31.3 sent another 345 stores at a cost of 276 fuel. It left 337 stores unused at a site with no water and moved no replacements onward. Both policies resolved Axis assaults at 27.2 and 28.1 only. That extra dispatch was rejected.

### Repeated losses between turns 28 and 32

The [stage records](nofilia-rebuild.jsonl) follow the same position from 28.1. The original recommendations (`base`) and the [revised policy](https://github.com/sondreskarsten/sandfront-cna/commit/9c9eb8c) (`guard`) ran through 32.3. The `direct` rows start a separate three-stage check at 30.3 from the original position. In each row `stock` counts unissued replacement points at A2703, `issues` lists accepted replacement orders, and `trace` records phase, position, strength and consecutive dry issues for the affected unit.

| From 28.1 to 32.3 | Original | Revised |
| --- | ---: | ---: |
| Accepted orders by both sides | 1,275 | 1,249 |
| Axis moves | 24 | 25 |
| Resolved Axis assaults | 1 | 1 |
| Replacement points remaining from 172 | 142 | 170 |
| Lots sent on from Nofilia | 0 | 0 |

The 17th Machine Gun Battalion lost strength at water issue. From 30.3 the staff then raised the 17th Engineer Battalion at one strength point seven times in a row. All seven times the next water issue eliminated it. The revised staff defers a previously dry casualty at this depot when the unit carries no water and the site has neither water nor stores. A human commander can still raise it. The direct check raised the 201st instead. It survived three stages and was dry and short of stores at the end.

The extra 28 replacement points retained did not produce another attack. Eight lots at the depot needed rations, and the site had no stores at any observed draft window. The campaign recorder now counts `unitsRaised` and `repeatRaises` separately from `rebuilds`, which only counts strength attached to existing units. Older comparison runs lack the new fields.

### Three full campaigns with each depot policy

The [six runs](https://github.com/sondreskarsten/sandfront-cna/actions/runs/52136581975) paired each seed on one engine. Both commanders chose the first suggestion through all 333 stages. Only the order policy changed, from [earlier](https://github.com/sondreskarsten/sandfront-cna/commit/da74a9f) to [automatic depot routing](https://github.com/sondreskarsten/sandfront-cna/commit/2b03060). These runs predate the corrected airfield openings and the dry casualty check.

| Seed | Policy | Orders | Axis movement CP | Axis moves | Assaults by Axis / CW | Last Axis assault stage | Dry Axis combat counters | Draft orders to / from Nofilia | Axis unused quota / score | CW score |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 7 | Earlier | 25518 | 2449 | 204 | 11 / 8 | 93 | 127 / 194 | 0 / 0 | 2249 / 2344 | 789 |
| 7 | Depot | 24038 | 2366.5 | 219 | 9 / 12 | 19 | 135 / 192 | 6 / 0 | 2241 / 2336 | 822 |
| 23 | Earlier | 24536 | 2255.5 | 204 | 10 / 14 | 17 | 136 / 180 | 7 / 0 | 2290 / 2385 | 792 |
| 23 | Depot | 25841 | 2079 | 191 | 10 / 12 | 17 | 131 / 184 | 4 / 0 | 2289 / 2384 | 776 |
| 41 | Earlier | 24373 | 2344.5 | 190 | 12 / 11 | 254 | 134 / 201 | 0 / 0 | 2210 / 2305 | 784 |
| 41 | Depot | 21608 | 2031 | 175 | 6 / 10 | 252 | 149 / 198 | 21 / 0 | 2188 / 2263 | 794 |

Automatic routing raised the number of draft orders to Nofilia from 7 to 31. No move order took a draft onward in either group. Across the three games Axis moves fell from 598 to 585, movement CP spent fell from 7,049 to 6,476.5, and resolved Axis assaults fell from 33 to 25. The last movement reports counted 397 dry counters of 575 before and 415 of 574 with the depot policy. A draft order may cover multiple points. The assault columns count resolutions, including probes.

All six games awarded an Axis strategic win. Unused replacement purchase allowance accounted for 95.9–96.7% of the Axis score. Movement CP carry no such reward. Neither side made an empty phasing assignment while its native menu offered a close assault or anti-armour target. This check cannot establish that the commander manoeuvred into contact when it could have.

Consequently, an eligible stores, construction or fuel order for Nofilia stays near the top of the manual shortlist after Finish. Automatic play no longer commits a column or builds the depot solely on this heuristic. Emergency water deliveries and beneficial empty truck returns retain priority.
