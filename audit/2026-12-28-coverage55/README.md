# Which worked examples still need evidence?

This review started with the 19 partial groups in the [453-group register](../video-examples/coverage.md) at game revision `dd01d8ad8d6c84125c6d599033adac9f901af159`. The [R checks](reference.R) use the supplied rules at `3f63afc7269c91f9be59c247e828d5851f3bb624`. Timestamps identify the claims. The tests use original game orders and selected controls. They do not reconstruct the speakers' private saves.

Only **1:58:15** moves to **Native scenario**. The other 18 groups retain **Partial**. In the full register that gives 37 native scenarios, 385 controlled groups, 13 table or calculation groups and 18 partials. The two 4:41:19 rows are distinct. This review covers the claim about men, leaving the separate movement setup row unchanged.

## September shipping

The claim has three parts. Ordinary bookings concern next week, the opening has an exception because there was no preceding turn, and the listed initial supplies are independent of shipments. The opening control uses the full campaign, seed 7, air and logistics, naval rail timing and default readings. [Game.combinedWithOpening](../../campaign.js) starts the Axis planning window after automatic deployment and before either air plan. R calls this a setup order. The previous constructor starts the air plan first. Both constructors give identical opening dump contents and dummies for both sides. Earlier saves keep their own allocations. New openings include the five Cairo airfields and divide the Commonwealth allowance among 29 locations. Sidi Omar and Amiriya each receive 7 ammunition, 9 fuel and 2 stores. The [pre-Cairo control](../../tests/video-supply-chain.mjs) still expects 9 ammunition, 11 fuel and 2 stores at Amiriya.

[The first test](../../tests/video-evidence55.mjs) and strict R independently follow the same fuel bookings. All quantities below are fuel points. The quantities distinguish successive loads and are test inputs.

| Tripoli checkpoint | Operation | R | Sandfront |
| --- | --- | ---: | ---: |
| Before play | Reserve 100 for GT1 stage 1 and 1,000 for GT2 stage 1 | 5,000 | 5,000 |
| Ordinary GT1 schedule | Reserve 10 more for GT2 stage 2. Reject GT1 and GT3 | 5,000 | 5,000 |
| GT1 stage 1 arrival | Unload only the first 100 | 5,100 | 5,100 |
| Ordinary GT2 schedule | Reject reopening GT2 | 5,100 | 5,100 |
| GT2 stage 1 arrival | Deliver 1,000 and keep 10 at sea | 6,100 | 6,100 |
| GT2 stage 2 arrival | Deliver the remaining 10 once | 6,110 | 6,110 |

The R test reserves additional stores in unused space because `players.R::convoy_orders` would otherwise fill the room automatically. The remaining 37.5 and 25 tons fall below that planner's 100-ton threshold. This is a comparison of shipping dates and fuel receipts. The complete cargo, troop decisions and random streams differ. Sandfront goes through every intervening decision, using legal passes and the commander for mandatory actions. There are no edited clocks or dice. Invalid new bookings must leave the save unchanged. Active bookings and deliveries survive reload.

The [second test](../../tests/video-evidence55.mjs) covers the following discussion about search, assignment and attack. Both branches use one real opening. A premature strike fails even after finding lane 2. The lane assignment offers a strike on the reported convoy and none on missed lane 6. Declining the strike delivers 852 ammunition, 13,656 fuel and 1,705 stores to Tripoli. The strike instead delivers 809, 12,973 and 1,619. Both branches consume the 250 starting stores **before** unloading. Calculating receipts from the opening balance would understate delivery by 250. The GT2 reservations stay intact. R independently confirms the medium size band and the 43, 683 and 86 points lost **given** a five percent attack. This does not establish the same air combat roll in R.

Relevant code is in R `scenario.R::place_supply`, `players.R::setup_player`, `logistics.R::convoys_before_play`, `sailing_turn`, `plan_convoy`, `land_convoys`, `air.R::reconnoitre_convoy` and `ports.R::convoy_losses`. In [sea.rs](../../crates/cna-support/src/sea.rs) see `september_booking`, `plan_turn`, `sail`, `search`, `strike_convoy` and `unload`.

## Claim-by-claim comparison

R paths are relative to `R/`. Sandfront entries name production functions or the public test that exercises them. A source pointer indicates where a mechanism exists. The last column states the limit of the check.

| Start | Supplied R | Sandfront | Evidence and outstanding claim |
| --- | --- | --- | --- |
| 0:09:31 | `players.R::game_actions`, `sides_of` | [Staff test](../../tests/video-automation49.mjs), `land-batch.js::deploy` | Both sides exercise five duties. Separate logins or seats for ten people are untested. |
| 0:12:34 | `players.R::game_actions` | [Opening](../../tests/video-opening.mjs), [staff test](../../tests/video-automation49.mjs) | R identifies Axis and Commonwealth responsibilities. The game uses axis and cw. The correction to ten concerns the suggested human team size. |
| 0:14:04 | `scenario.R::scenario_setup`, `order_of_battle` | [Counter checks](../../tests/video-round33-counter.mjs), [evidence 3](../../tests/video-evidence55.mjs) | 1 KRRC, 4 RHA and 7 Medium have distinct records. Selected weapons, parentage and supplies cannot establish historical accuracy for every unit. |
| 0:29:21 | `scenario.R::scenario_list`, `scenario_group`, `victory.R::victory` | [Calendar](../../tests/video-calendar.mjs), [scenario endings](../../tests/video-scenario-replays.mjs), `victory.rs::evaluate` | R has nine raw entries and eight distinct names. Both Short campaign entries have the same case, dates and objective. Sandfront offers a separate Desert Fox start. Matching dates do not verify each combined ending. |
| 0:34:07 | `scenario.R::scenario_list`, `sequence.R::sequence_of_play` | [Brevity 4](../../tests/video-brevity.mjs) | No standalone Brevity start in either list. GT32 stages 1 and 2 can be exercised within a campaign. Reduced boundaries, unlimited supply and training victory remain unverified. |
| 0:39:36 | `combat.R::barrage` | [Brevity 2](../../tests/video-brevity.mjs), `combat/barrage.rs::resolve_barrages` | R and the game table agree on the outcome counts at 22, 44, 65 and 36 across all 36 target and fire column pairs per roll. The four original assignments are unknown. |
| 0:40:11 | `order_of_battle`, `battle.R::unit_morale` | [Brevity 3](../../tests/video-brevity.mjs) | All 14 listed basic morale entries agree, including the absent entry for 22 Guards. No original training morale ruling or roll was recovered. |
| 0:40:26 | `game.R::game_log`, `sequence.R::advance_to` | [Brevity 4](../../tests/video-brevity.mjs), `cna-web::load` and `save` | Reopening works on the controlled exercise. A game log cannot replace the lost training position. |
| 1:05:14 | `players.R::game_actions`, `play_step` | [Duty matrix](../2026-12-28-video49/README.md), `land-runtime.mjs::apply` | The staff control covers briefing, aircraft assignment, local issue, reserve and movement per side. It does not exercise every duty or command arbitration between people. |
| 1:13:35 | `sequence.R::sequence_of_play` | [Four schedules](../../tests/video-turn-sequence.mjs), `Game.turnSequence` | All 540 reference checkpoints match, including the two mixed options. Only Land and Combined are playable in these tests. |
| 1:14:41 | `log-sheets.R::fill_log_sheets`, `field_sheets`, `counter_table` | [Soluch delivery](../../tests/video-supply-chain.mjs), `routes.rs::dispatch` | The controlled R brigade and attached battalion at C2002 need 36 fuel, carry 33 and produce one three-point shortfall linked to the HQ. At 35 gallons per point the game delivery of three points is about 105 gallons. No routed request for exactly 100 gallons was demonstrated. |
| 1:58:15 | `logistics.R::plan_convoy`, `land_convoys` | [Evidence 1 and 2](../../tests/video-evidence55.mjs), `sea.rs::sail` | Native scenario. Opening stock, the preplay exception, prior-week timing, search and losses are checked above. |
| 2:40:04 | `organization.R::assign_unit`, `movement.R::attach_unit`, `log-sheets.R::counter_rows` | [Formations 3](../../tests/video-formations.mjs), [evidence 3](../../tests/video-evidence55.mjs), `occupancy.rs::assigned_to` and `attached_to` | R groups a nested stack under the co-located host and splits a unit in another hex. The I(M) tank remains assigned to Aresca and moves with 1 CCNN. The filmed arrangement of the physical counters remains outside this check. |
| 2:42:32 | `battle.R::unit_symbol`, `order_of_battle` | [Organisation 10](../../tests/video-organisation.mjs) | The inset is identifiable. A symbol on the fifth counter cannot be confirmed from an infantry roster entry. |
| 2:43:07 | `strength.R::unit_size`, `battle.R::unit_symbol` | [Organisation 7 and 10](../../tests/video-organisation.mjs) | R row 795 has infantry symbol, five stacking points and division size. Other physical counter IDs remain uncertain. |
| 2:44:18 | `order_of_battle`, `log-sheets.R::counter_table` | [Organisation 10](../../tests/video-organisation.mjs) | The 1 CCNN five is parenthesised. An unassigned dash on a different counter cannot be inferred from that field. |
| 4:07:01 | `sorties.R::enroll_pilot`, `pilot_roster` | [Peterhead](../../tests/video-air-combat.mjs), `air/setup.rs::add_pilots` | A selected six-pilot roster including grade six is representable in both. The exact skill of each depicted pilot remains uncertain. |
| 4:39:48 | `strength.R::unit_size`, `battle.R::unit_symbol` | [Evidence 3](../../tests/video-evidence55.mjs), [organisation 11](../../tests/video-organisation.mjs) | R row 187 gives 7 Medium six 60-pounder points. Both engines treat it as battalion-equivalent despite the regimental name. The filmed size mark is unreadable. |
| 4:41:19 | `order_of_battle` rows 465–467, 469–471, 35 and 159 | [Evidence 3](../../tests/video-evidence55.mjs), [ground 6](../../tests/video-ground.mjs) | Six Libyan infantry battalions at five points versus two Commonwealth battalions at six give 30 to 12. This excludes guns, tanks and HQs and cannot establish a total headcount. |

## Reproduce

Use a clean copy of the pinned rules, R 4.6 with the package imports and Node 24. The R script loads the source checkout. No R package installation or Cargo rebuild is part of these checks.

```sh
Rscript --vanilla audit/2026-12-28-coverage55/reference.R /path/to/sandfront-rules
node --test --test-concurrency=1 tests/video-evidence55.mjs tests/video-index.mjs
node --test --test-concurrency=1 --test-name-pattern='1:58:|09:31|29:21|39:|40:|34:07|4:05:44|4:07:|1:13:35|^2:42:46|^4:39:48|^2:35:59' tests/video-opening.mjs tests/video-supply.mjs tests/video-supply-chain.mjs tests/video-automation49.mjs tests/video-turn-sequence.mjs tests/video-calendar.mjs tests/video-brevity.mjs tests/video-organisation.mjs tests/video-air-combat.mjs
node --test --test-concurrency=1 --test-name-pattern='^2:40:45|^4:38:41|^1:59:45|^1:14:41|^4:03:48' tests/video-formations.mjs tests/video-ground.mjs tests/video-supply.mjs tests/video-supply-chain.mjs tests/video-air-combat.mjs
```

The ledger test checks timestamps, group counts, file links and numbered cases. It does not execute every linked test. The final two commands select 24 supporting controls. No browser captures, private captions or participant records are required.
