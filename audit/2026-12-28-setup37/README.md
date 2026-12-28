# Short campaign truck inventory at automatic deployment

A combined game with seed 7 starts on turn 26, stage 3. The [scenario](../../vendor/cna/data/scenarios/short-campaign-game.json) inherits the Race for Tobruk deployment under §64.3. Section 64.53 limits future Axis truck arrivals. It does not place spare vehicles at Tripoli.

## Independent evidence

The supplied R checkout `d7b9bb404b18a072f49b5802066b9c3b06ebba65` resolves the two starts to the same group in `R/scenario.R::scenario_group`. With the printed map, air and logistics enabled, `scenario_game`, `place_free_setup` and `setup_player` exhaust every truck pool. The figures below count truck points in the live R result. Italian and German attached trucks contribute 45/220/50 and 20/90/15 respectively.

| Opening inventory | Light | Medium | Heavy |
| --- | ---: | ---: | ---: |
| Axis attached | 65 | 310 | 65 |
| Axis independent | 95 | 290 | 50 |
| Commonwealth attached | 15 | 113 | 5 |
| Commonwealth independent | 70 | 275 | 60 |
| **Extra Axis trucks in the former implementation** | **640** | **1,800** | **385** |

The earlier setup topped up to 800/2,400/500. The three additional Tripoli counters carried 5,120/10,800/2,310 fuel. The convoy ledger still began with zero orders. Removing this top-up brings the Axis from 3,700 to 875 truck points at deployment. Only the Short campaign had this extra grant. The correction affects future deployments. It does not deduct stock from an existing game.

R uses `replacement_limits("trucks", 27)`, `pool_total` and `short_campaign_pool` to reduce the listed 835/2,890/525 production totals. The [shipping module](../../crates/cna-support/src/sea.rs) continues to enforce 800/2,400/500 across the campaign and 15/50/8 on turn 27. An ordinary order for one medium truck in the arrivals window books it for turn 29. It does not immediately change field inventory. A separate controlled probe puts each quota one below its limit and checks that only one more truck of each type can be ordered.

## Observed results on seed 7

The original module (`86cadeda`) failed the Axis independent-truck comparison at 735/2,090/435. The rebuilt module (`5b12c4de`) passed the live R comparison, the purchase and cap checks, and all nine deployments. Eight deployment saves matched their previous bytes. Parsing the old Short campaign save, removing only the three Tripoli trucks and decreasing the Axis truck serial by three produced the same JSON as the new deployment. The old deployed save still accepted all 48 archived orders and reproduced each event digest, with reloads every 12 orders.

| Start | Setup orders | Decisions to first available move | Move accepted on fork |
| --- | ---: | ---: | --- |
| Campaign | 38 | 17 | C4021 |
| Desert Fox Campaign | 127 | 15 | A2124 |
| Graziani's Offensive | 38 | 16 | C4021 |
| Italian Campaign | 38 | 16 | C3722 |
| Operation Crusader | 104 | 19 | C4607 |
| Race for Tobruk | 127 | 15 | A2124 |
| Short campaign | 127 | 15 | A2124 |
| The Last Chance | 260 | 17 | D3133 |
| The Long Retreat | 260 | 21 | D3133 |

## Reproduction

From the repository root with the rebuilt module installed, run the focused check or add `--all` for all nine starts. Set `SANDFRONT_RULES` to the pinned clean R checkout to regenerate the reference in memory and compare it with [reference.json](reference.json). `RSCRIPT` can specify the Rscript executable.

```sh
node audit/2026-12-28-setup37/deploy.mjs
node audit/2026-12-28-setup37/deploy.mjs --all
node audit/2026-12-26-play/replay.mjs check audit/2026-12-26-play/open-choices-frozen.json 48 --open-choices
```

The deployment check compares the desktop's private-fork path (`LandBatch.deploy`) and direct model path (`LandOrders.deploy`) byte for byte. It validates the opening clock, initiative holder and each side's independent truck totals against the four R setup families. For the three openings based on Rommel's arrival it also checks attached trucks. The game lists Desert Fox Campaign as a separate ninth scenario. R lists eight, so the Desert Fox check uses its shared group 2 deployment only.

The opening probe follows legal choices through the first movement segment, handles control declarations and submits an available move on a fork. It reloads the result. The check stops after this opening move. The Short campaign also follows a separate branch through the first truck purchase. The archived Short campaign check verifies that its old deployed ledger and all three additional counters survive reload and an idempotent deployment attempt.

The [video evidence ledger](../video-examples/coverage.md) covers field forces and supplies at 1:03:38 and 1:58:15 and initiative at 1:17:00. It does not establish the §64.53 pool treatment. The evidence for that decision comes from the supplied scenario data and R code above.
