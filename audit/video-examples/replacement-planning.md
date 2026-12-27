# Replacement planning in the turn sequence

F129 in [the R rules source](https://github.com/sondreskarsten/sandfront-rules/blob/55b3aee28af5a06aa90682e9f28a034c3d5df2e4/data-raw/rulings.R#L80) compares three readings. Its [selected reading A](https://github.com/sondreskarsten/sandfront-rules/blob/55b3aee28af5a06aa90682e9f28a034c3d5df2e4/data-raw/rulings.R#L183) follows each sequence outline. Reading B gives every game a planning opportunity at convoy scheduling. Reading C puts every game at convoy arrival. The executable R rules implement B. Sandfront Combined also plans in the prelude. The timing discrepancy is open.

## Comparing the supplied rules

* The supplied `sandfront_rules_05-07.json` explicitly assigns replacement planning to II.A in the land game. Its Commonwealth lead of two turns conflicts with §20.21 and the §20.72 correction in `errata_1979.json`. Use four turns for the lead while checking the window separately.
* The supplied `sandfront_rules_33-47.json` lists air-game arrivals after organisation but omits any explicit instruction to plan future replacements there. F129 A relies on the fuller §33 outline. The abbreviated file alone cannot establish the timing for air alone.
* The supplied `sandfront_rules_48-58.json` expressly includes future planning at the arrival step. The §20.63 Axis example also uses arrival. The R rationale identifies the contrasting Commonwealth example in §20.72 as scheduling and gives the mode-specific outlines priority over examples.

## Evidence

| Game | Reading A | GT37 R orders during scheduling | GT37 R orders at arrivals in stages 1, 2 and 3 |
| --- | --- | --- | --- |
| Land, §5.2 | II.A, convoy schedule | Italian due 39, Commonwealth due 41 | Both refused under §5.2 |
| Air, §33 | Stage D, convoy arrival | Italian due 39, Commonwealth due 41 | Both refused under §5.2 |
| Logistics, §48 | Stage D, convoy arrival | Italian due 39, Commonwealth due 41 | Both refused under §5.2 |
| Air and logistics together | Stage D, convoy arrival | Italian due 39, Commonwealth due 41 | Both refused under §5.2 |

The R probe used all four sequences and selected each actual scheduling and arrival step by index and stage. At GT37 all eight schedule orders succeeded and all 24 arrival orders were refused. It used fresh states with no scenario restrictions and ordered a single point per side. German production was excluded from this check because the GT37 table has no eligible German row. Use the following probe from the game root with the rules checkout as `rules_path`.

```r
source("audit/2026-12-26-functions/load.R")
r <- load_rules(rules_path)
for (logistics in c(FALSE, TRUE)) for (air in c(FALSE, TRUE)) {
  state <- r$game_new(turn = 37, logistics = logistics, air = air)
  steps <- r$sequence_of_play(logistics, air)
  for (i in which(steps$key %in% c("convoy schedule", "arrival"))) {
    key <- steps$key[i]
    state$clock$step <- i
    state$clock$stage <- steps$stage[i]
    stopifnot(r$current_step(state)$key == key)
    for (nation in c("Italian", "Commonwealth")) {
      item <- r$replacement_limits(nation, 37)$item[1]
      result <- tryCatch({
        post <- r$plan_replacements(state, nation, item, 1)
        tail(post$pool$arrives_turn, 1)
      }, error = conditionMessage)
      print(list(logistics, air, key, state$clock$stage, nation, item, result))
    }
  }
}
```

The R player list dispatches both planning orders during scheduling (`R/players.R` lines 16–23). The order validator independently enforces that same step through `production_turn()` in `R/replacements.R` lines 125–136, called by `plan_replacements()` in `R/logistics.R`. Changing the player list alone would cause the engine to reject those orders.

## What the player can decide

Run `node --test tests/video-calendar-orders.mjs` to trace a week including automatically completed support windows. In Combined the regular turn opens with air planning, strategic air, production, convoy scheduling, lane resolution and stores. Each operation stage then runs initiative declaration, weather and organisation. Replacement allocation and training occur during organisation. Arrivals follow organisation. Land-only uses the abstract supply module and has no Combined production queue.

The difference concerns when the order becomes binding. At the start of a normal week a Combined player commits production before seeing that week's convoy result, the first weather result and the outcome of reorganisation. At D the player has that information. The arrivals window currently processes previously scheduled deliveries without taking fresh production orders. Choosing a trained recipient during organisation and carrying a draft by truck later are distinct actions.

The due turns still follow the ordinary leads. A GT37 Axis plan for GT39 uses the two-turn minimum in §20.63. The Commonwealth uses the planning month's table and adds four turns under the §20.72 correction, reaching GT41. A timing change would need to preserve existing bookings, monthly and weekly limits, priority over supply cargo under §20.64, one Commonwealth production roll per applicable turn and explicit scenario exceptions. Opening a full new allowance in each of the three D phases would incorrectly multiply production.

## Late starts

A separate setup issue was visible before the first normal operations window on the earlier packaged engine. Start `Game.combinedGame(slug,7n)`, deploy with `LandOrders.deploy(g)`, inspect `g.state.queue` and compare the first purchase in each production window with `g.state.production[side].incoming` immediately after the order. A plan's turn is the chart turn. The date in the incoming record is the delivery turn.

| Opening | Pre-play or first production windows observed | Due turns |
| --- | --- | --- |
| Rommel's Arrival, GT26 stage 3 | Axis chart turns 25 and 26 | 27 and 28 from the two-turn lead |
| Operation Crusader, GT57 stage 3 | Axis chart turns 56 and 57 | Purchases of five infantry and one infantry gun produced GT58 and GT59 records |
| The Long Retreat, GT102 stage 1 | Extra Commonwealth chart turn 101 then regular 102 for both sides | Commonwealth GT105 and 106, Axis GT104 |

In Crusader, §62.47 requires the November replacements to be planned before play. The calendar places GT57 and 58 in November 1941 and GT59 in December. The R function `replacements_before_play()` includes the current GT57 for setup group 3 as well as 58 and 59. The earlier native opening had an empty Axis incoming list and no chart-turn 55 order window. That left no player order for the remaining stage of GT57. The separate §63.38 exception for The Long Retreat permits GT105 and GT106 to be planned before play. Sandfront opens the second during its normal first-turn prelude.

### Isolated correction to the Crusader opening

Run `node --test tests/video-replacement-planning.mjs`. Its first run reproduced the missing GT55 planning opportunity and passed the §61 and §63 controls. On native revision `b9cf892` both tests passed. The corrected opening offers an optional GT55 order for direct GT57 stage 3 arrival. The order list offered one, five or twelve German infantry points. The first staff recommendation was to end this extra window. The R implementation accepts this late start without booking a GT57 convoy. It sends the five German infantry points to Tripoli at the first arrival step. GT58 keeps its regular sealed convoy plan. The replay checks both spending the five points early and saving them to book GT58. Neither path creates a GT57 shipping order. The timing disagreement over ordinary turn planning in F129 remains separate.

Relevant native paths are `crates/cna-game/src/command.rs` (`advance` and its scenario tests) and `crates/cna-support/src/pools.rs` (`booking`, `arrivals`, `begin_pools`, `finish_pools`). The scenario fix leaves normal planning windows unchanged.
