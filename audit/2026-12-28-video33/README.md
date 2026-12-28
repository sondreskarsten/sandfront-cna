# 1 KRRC and its headquarters

[Run the two controls](../../tests/video-round33-counter.mjs) with `node --test tests/video-round33-counter.mjs`. Both use the combined campaign, seed 7.

The [13:53–14:04 example](../video-examples/README.md) identifies 1 KRRC under 7th Support Group. The [Commonwealth roster](../../vendor/cna/data/oa/cw.json) schedules 7th Motor Brigade HQ as its headquarters replacement at turn 68 stage 2. The supplied Sandfront Rules revision `d7b9bb4`, `R/arrivals.R` lines 35–39 and 149–175, distinguishes replacement of a surviving counter from landing a reinforcement. The later date is a controlled extension of the example.

## Surviving headquarters

The test plays to the opening Commonwealth organisation phase, then sets only the game turn to 68. All three stages reach their arrival decisions through normal orders. This exercise skips intervening campaign history.

- At C3922, 1 KRRC has six TOE and six ammunition. The two artillery units each have 24 ammunition. Their guns differ. 4 RHA has six points of 18/25-pounders and 7 Medium has six of 60-pounders.
- During stage 1, 6 RTR temporarily attaches to 7th Support Group at D3612. The old headquarters remains in service through the first arrival window.
- In stage 2 the engine exchanges the headquarters at D3612. The five assigned units follow the new parent. 6 RTR retains its permanent brigade and follows the new headquarters via its attachment. The earlier order still identifies the old counter. 7 Medium shares a hex with 4 RHA and stays independent.
- The checks compare each unit and supply record across the exchange, plus the 15 medium and five heavy trucks attached to 1 KRRC. Preview and both the uninterrupted and reloaded games agree on the exchange. The two games return identical events and saves.
- In stage 3 the Commonwealth can detach 6 RTR from the new headquarters. An order naming the retired counter is refused without changing the save. Attaching to the current headquarters succeeds. The third arrival window does not repeat the exchange.

## Eliminated headquarters

A second exercise sets the turn and stage to 68.2 and the old headquarters location to eliminated at opening organisation. The new headquarters arrives separately at Cairo (E1730). This checks arrival handling only. It skips the loss procedure.

Both [coverage rows](../video-examples/coverage.md) stay partial. Neither this counter history nor the 4:39:48 check establishes every unit's historical accuracy or the size marking on the physical 7 Medium counter.
