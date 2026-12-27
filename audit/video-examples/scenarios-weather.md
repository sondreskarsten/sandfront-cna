# Land scenarios and weather

These replays use native games from deployment, without editing the positions, clocks, weather, supplies or dice. The seeds are chosen to expose the effects below. The Last Chance runs through its final result. The other scenarios are checked for their opening forces or objective data.

## Scenarios

Run `node --test tests/video-scenario-replays.mjs`.

[0:29:21](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=1761s) introduces different objectives and opening conditions. The replay uses The Last Chance, seed 7, with air and logistics. Both commanders close optional windows, give the Axis the first half and use live orders for compulsory combat. The game requires an assault at D3033. The run covered all three stages of GT102 in 156 decisions. Its saved end clock has advanced to GT103 stage 1, when the victory check runs. No order was played on that date.

Neither Alexandria hex qualified for a strategic victory. Summing surviving combat and headquarters strength on the opposing map sheets gives the Axis 15 on E and the Commonwealth zero on D, agreeing with the tactical result. The total excludes the two listed special units and broken-down vehicles. This deliberate low-activity run checks the scoring rule. It cannot establish AI balance. A separate data check distinguishes the objective types across the nine available scenarios, including the different values assigned to Tobruk.

[1:03:38](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=3818s) and [1:13:09](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=4389s) concern the records needed at deployment. The full campaign, seed 7, inherits the Graziani order of battle. The test expands the listed units and formations through their eligible subordinates, accounts for exceptions and compares the resulting IDs to the deployed game. It checks listed starting units against placement instructions and compares transport and aircraft totals with the independent schedules. The fixed San Giorgio blockship at Tobruk is separate.

| Side | Combat units and HQs | Light / medium / heavy trucks | Aircraft | Ready |
| --- | ---: | ---: | ---: | ---: |
| Axis | 217 | 120 / 550 / 110 | 394 | 127 |
| Commonwealth | 68 | 60 / 255 / 57 | 174 | 130 |

Ground support, pilot assignments, all individual stores and ship arrivals are outside these totals. The additional, unofficial Brevity training position is absent from the nine scenario files. Its original save and firing allocations remain unknown. See the [separate movement controls](brevity.md).

## Weather

Run `node --test tests/video-weather-movement.mjs`. The vehicle replays use Graziani's Offensive in the land game. The affected weather in the opening anecdote is applied to an available scenario. These are direct checks of the mechanism, separate from a reconstruction of the unofficial position.

[0:41:51](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=2511s) and [2:15:15](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=8115s) describe reduced vehicle mobility. Two Italian tank battalions each pay one point for detaching. The table gives the separate cost of the subsequent map step, in movement points and breakdown points.

| First-stage conditions | Road C4120 to C4020 | Track C4218 to C4118 |
| --- | ---: | ---: |
| Normal, seed 5 | 0.5 / 0.5 | 1 / 2 |
| Rain on B, C and D, seed 1 | 1 / 2 | 1 / 2 |
| Sand on B, C and D, seed 43 | 1 / 0.5 | 2 / 2 |
| Sand on B and D, seed 4 | 0.5 / 0.5 | 1 / 2 |

[2:14:03](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=8043s) covers heat. A two-step track move earns four breakdown points. I(M)'s M11/39s shift one band to the right before weather. The same reading of 64 causes a 25% loss in normal weather and 33% in heat, seeds 5 and 33. Rounding up against seven points leaves five or four. In a local sandstorm, seed 233, a reading of 32 moves from zero damage to a 10% loss, leaving six. The route is entirely inside the storm. The threshold at half of movement expenditure remains untested.

[2:15:45](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=8145s) needs a qualification about water crossings. The Commonwealth's New Zealand cavalry can cross into E3614 in normal weather and in a sandstorm over D and E. The delta exemption leaves that move at four points. Rain over the same sheets prohibits the off-road entry. The road and rail step into E3513 remains possible. The Welsh infantry's open river crossing from E1730 to E1729 costs ten points normally and fails in rain. Seeds 5, 245 and 39 respectively provide normal weather, sand and rain. The refused orders preserve the save.
