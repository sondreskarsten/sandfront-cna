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

## Why the points differ

On a separate archived position, the last patrol order in [the victory replay](../../tests/video-victory.mjs) gives 2,247 unused replacement points and 75 for Benghazi to the Axis. The Commonwealth scores 870 entirely from unused replacements. Removing only the ammunition in the Benghazi dump leaves the same four defending units and loses 75 points. This is a controlled comparison against the archive, distinct from the two policy trials.

The reference checkout at `55b3aee` gives 2,493 and 958 unused points at the full campaign opening and 2,401 and 878 for the short campaign. Aircraft, trucks and Commonwealth infantry are exempt. The ratio uses exact half-points before display rounding. Equal totals draw. A lead up to 1.5 to 1 is marginal, up to 2.5 to 1 decisive and above that smashing. The engine names the first and last levels tactical and strategic. Automatic victories take precedence.
