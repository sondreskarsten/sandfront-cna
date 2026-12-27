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
