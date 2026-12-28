# Operation Brevity · checking the dice

The 37:21 discussion starts by assuming the Commonwealth goes first. The players call for dice. At [38:49](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=2329s) the two individual d6 entries immediately below the turn and initiative marker moves show 6 followed by 1. The spoken 6 + 3 = 9 and the decision to play Commonwealth first identify the 6 as Commonwealth. The log displays raw results. The players do not name the Axis bonus in that exchange.

| §7.2 conditions on turn 32 | Axis | Commonwealth | Holder |
| --- | --- | --- | --- |
| No German combat unit on map | 1 + 1 = 2 | 6 + 3 = 9 | Commonwealth |
| German land combat on map, Rommel absent | 1 + 3 = 4 | 6 + 3 = 9 | Commonwealth |

The first row matches the spoken arithmetic. The second row applies to an ordinary game with those German units present. Either outcome leaves the choice of first player to the Commonwealth.

The test uses a controlled final placement decision from the Rommel opening, with the commander removed and the clock set to 32/1. Seed 70 rolls the displayed dice in engine order, Axis first. To distinguish the two modifiers, seed 4 gives 5 and 5. With German combat present both totals are 8, so the engine rolls again and Axis wins with 5 against 1. Removing the on-map German combat units makes the original pair 6 against 8, so Commonwealth wins immediately.

This is an unofficial training exercise. The recording does not establish a change to the normal chart. These checks isolate initiative and do not reproduce the entire training setup.

## From the log to the map

The 39:10 frame identifies the lead counters at C3821 and C3822. At [39:22](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=2362s), three log entries give the Commonwealth stacks and endpoints. Run `node tests/video-brevity.mjs` to exercise those orders. Intermediate steps follow the player’s directions and the mapped tracks and roads. The log itself gives endpoints only.

| Units | Observed start and finish | Controlled path | CP per unit |
| --- | --- | --- | ---: |
| 1 Durham Light Infantry, 4 RTR, 2 Scots Guards, 3 Coldstream Guards, 22 Guards HQ | C3723 → C3821 | Via C3722 on track. The last edge also has unfinished rail. | 1 + 1 |
| 2 Rifle Brigade, 8 Field, 2/3 Australian LAA | C3824 → C3822 | Via C3823 on the unfinished road. | 1 + 1 |
| 6 Australian Cavalry, 11 Hussars, 3 RHA, 4 RHA, 2 RTR, 7th Armoured HQ | C3521 → C3620 | One clear step. | 2 |

This isolates the moving stacks. The controls use the campaign and Crusader rosters, release 6 Australian Cavalry from training and assemble 2/3 LAA from its roster and characteristics. Three supply counters provide fuel at the starting hexes. The real counter strengths in this exercise are unknown. No enemy reaction, engagement, scenario boundary or final score is inferred. The uninterrupted seed 5 stream in the control produces a 64 and a 12, costing three Matilda points and no A13s. Those costs apply only to the control.

[39:45](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=2385s) shows 22, 44, 65 and 36 as two-die readings. A counter marked 27 is no evidence of 27 guns. The frame does not tie each reading to a firing unit, target class or strength column. As a sensitivity check, 65 alone permits four different outcomes across the barrage table. Only one of the 36 class and column combinations gives no effect, nine pin, fourteen cost one point and twelve cost two. These counts describe possible chart entries, not probabilities. Actual damage, the use of morale and any agreed simplification remain unresolved.

## What survives resuming the exercise

The [opening review](../opening.md) identifies GT32 stages 1 and 2 at 34:15. Neither supplied scenario list contains a Brevity setup. The R source at `3a7317f801a2e5466500f9679fcfa5083a1d14fc`, `data-raw/json/scenarios.json`, and the supplied Sandfront `scenarios.json` each list nine starts in five groups. The [calendar test](../../tests/video-calendar.mjs) checks the nine native windows. None specifies these two stages as a standalone game.

[Brevity test 4](../../tests/video-brevity.mjs) resumes the existing Land Game control at the end of the three moves. A fresh reload and the uninterrupted game produce identical events and saves after every remaining decision through stage 2. Both pass optional actions and choose Commonwealth first again in stage 2. Those are test decisions. The fourteen movers stay at the three endpoints, with their two spent CP cleared at the stage boundary. The three supply units retain 58, 58 and 54 fuel. No Combined air orders are used.

The ordinary campaign also brings 1 SA LAA to E1730 in GT32 stage 2, offers fleet decisions and continues to stage 3. Its [roster](../../vendor/cna/data/oa/cw.json) dates that reinforcement to 32/2. This demonstrates why changing the clock alone cannot recreate the training exercise. Missing inputs include the exact map limits, both complete rosters and positions, strengths, supply exceptions, reinforcement handling and the end or scoring instructions. No extra orders or victory result are attributed to the players.

## Morale evidence at 40:11

[Brevity test 3](../../tests/video-brevity.mjs) checks the roster in the movement table’s unit order. [Native lookup](../../crates/cna-data/src/oa.rs) takes a unit rating before its formation’s basic morale. The three groups give the following ordinary ratings.

| Destination | Basic morale in listed order |
| --- | --- |
| C3821 | +1, +1, +1, +1, unspecified for 22 Guards HQ |
| C3822 | +2, +1, +1 |
| C3620 | +1, +2, +2, +2, +1, +2 |

Ten movers are listed as deployed. The roster dates 2 RTR to 2/3, 4 RTR to 29/2 and 2/3 LAA to 29/3. The 22 Guards entry gives neither a numeric arrival nor a basic rating. The 6 Australian Cavalry formation also lists untrained morale −3. Its +1 here comes from the controlled position. The recording does not establish its training history.

All fourteen start at cohesion zero in this control. The movement events contain no morale checks and the ratings survive each move and reload. For a separate ordinary §17.4 check, the [chart](../../vendor/cna/data/tables/morale-modifier.json) gives +1 on 11, zero on the other 34 readings between 12 and 65, and −1 on 66 at cohesion zero. Enumerating all 36 pairs with the supplied R `morale_check(basic, 0, roll)` at basic +1 and +2 returned the same counts. No recorded die has been assigned to this calculation. Movement alone cannot tell us whether the players applied morale in an assault or used different ratings.
