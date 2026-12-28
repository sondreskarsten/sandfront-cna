# Air orders and ships at 3a7317f

[Native tests](../../tests/rules-air-orders.mjs) compare selected decisions with [live R](oracle.R). The [inventory](../2026-12-28-functions/changes.csv) describes an earlier build. These samples cover its 16 unsampled air rows and one naval row. R uses its example map for flights and the printed map for ships. Controlled flight comparisons use different hexes and sometimes different force sizes. Alternative readings remain outside these tests.

| R functions | Sample |
| --- | --- |
| assign_scramble, scramblers, require_capability, scramble_planes, fly_mission | Holding eight of twelve Hurricanes leaves four for patrol and consumes the only squadron slot. Another unit cannot take off. Eight scramble successfully. |
| fly_mission | A Blenheim can bomb a port. Neither coastal cargo ships nor an unknown target produce attack choices. |
| in_transfer, intercept_mission | A patrol intercepted five aircraft crossing its zone. All five landed with the selected dice and seven remained home. |
| fly_mission, in_transfer | Of twelve fuelled Bf 109Es, send five and two to separate fields or to the same field with two slots. Five fuelled, ready and armed remain home. Both detachments are armed, with zero fuelled or ready. Six more cannot fly. Native checks include pilots and fuel debt. |
| drop_bombs, require_passage | R allowed day dump bombing before a night fortification strike, rejecting reverse resolution under 41.44. Native code resolved day first even when night was ordered first. |
| ready_planes | Captured German aircraft with borrowed Commonwealth support regained nine of twelve on a roll of one (F116 A). |
| add_planes, base_room, off_map_full | R rejected adding aircraft in Ethiopia. The Crusader field is absent in game, an indirect setup comparison. Filling Abu Seier changed room from one to zero and enabled an extra ground crew when other listed fields were full. The native test artificially saturates counters. |
| sail, port_stages_served, ship_may_sail | Valiant with three of six guns can sail unless recovering from below half. Two guns fail and four pass. One port stage after firing fails, two suffice after one stage out. R uses a bombardment mark and elapsed stages, the game uses corresponding remaining debt. This samples eligibility, excluding the preceding recall and repair process. Native refusal codes differ. |

## Split transfer change

On 0654656 with WASM SHA256 B7F9A24858E0378D8C5BE58853C3A8A87C3C006611FC0679B21D73B03E6E2A86 the second transfer was absent. Seven of the first eight native groups passed. The fix in ced383b permits further transfers after transfer orders and subtracts aircraft already assigned. Native detachments occupy separate slots even for the same squadron. Matching R with only one destination slot, mixed assignments, exhausted ready strength with fuelled reserves and Malta transfers remain outside this fix.

Operation Crusader seed 7 also reproduced the missing order in campaign commands. With the rebuild both seats selected the field, flight size and transport twice. A1 reached A4829 and C1 reached E1730 in groups of five and two. Saves reloaded after each pair. The other side saw no prior flight routes when it began. The desktop receives these commands through App.svelte and map-orders.js. Two route entries share geometry and do not carry counts. This check used campaign commands without a rendered browser.

## Reproduction

Use the rebuilt module from ced383b (SHA256 EEE426151B5546179F7A566238691F1CE09783C2CCDA40219C7E218A29DC9D95) at land/src/pkg/cna_web_bg.wasm with matching bindings. Set SANDFRONT_RULES to the clean 3a7317f checkout and RSCRIPT to Rscript if needed. Without SANDFRONT_RULES the test uses recorded observations.

```
node --test tests/rules-air-orders.mjs tests/video-air-orders.mjs tests/video-air-combat.mjs tests/video-air-sequence.mjs tests/video-air-pins.mjs tests/video-air.mjs
node --test tests/video-airfield-openings.mjs
```

The first command passed all 56 tests including live R. The second failed three initial save hashes on both builds before any order. Actual hashes began 59cf9514, d27be82f and 42b6c57d respectively on each. The historical fixture was left unchanged.
