# Worked example coverage

The review follows the [video](https://www.youtube.com/watch?v=1FnyNfSdzEE) from 00:00 through 7:05:13. All 3,320 timed caption cues were read in sequence and grouped by the question being checked. The first four seconds have no caption. The private register retains the 6,016 punctuation fragments and their cue ranges. Captions can join or split sentences, and timestamps can repeat. Visual claims with unreadable counters or rolls remain open.

Each row below starts at the first cue of one related set of claims. The 202 ranges containing only context, historical discussion, workflow advice, filming or credits stay in the private register. Counts measure groups of claims. Multiple rows may refer to one test. A successful test can establish a disagreement with the speaker. Open rows show gaps in this replay suite and do not establish that gameplay is missing.

| Evidence | Groups | Meaning |
| --- | ---: | --- |
| Native scenario | 25 | Native orders from a deployed start without editing the board or the dice position. |
| Controlled | 244 | Actual orders, saved positions or production module calls with selected inputs. The linked test identifies setup changes. |
| Table or calculation | 40 | Executable arithmetic or data checks. No full order sequence for this claim. |
| Partial | 106 | Part of the example has executable evidence. The last column identifies outstanding scope. |
| Open | 38 | No linked executable check yet. |

Follow the file link and count top-level tests in source order, starting at one. For air-combat, 6 designates the paired Peterhead runs declared in a loop. Run the linked JavaScript file with `node` from the repository root.

Rust controls use the named functions in the linked modules. Voluntary 1, 2 and 3 are `points_accrue_by_whole_game_turn_and_cap_at_three`, `a_return_costs_two_points_and_lands_in_cairo_as_it_left` and `not_again_within_24_game_turns_and_the_cap_spans_the_game`. Victory 4 denotes `the_campaign_games_rank_a_points_win_by_ratio_64_76_r_109`.

Campaign controls in `campaign.rs`

5. `video_64_71_combined_automatic_victory_precedes_unused_production`
6. `video_64_71_72_combined_supply_counts_the_last_half_point`
7. `a_full_game_turn_in_alexandria_and_cairo_wins_for_the_axis_64_71`
8. `a_break_in_the_hold_or_its_supply_starts_the_count_again_64_71`
9. `the_commonwealth_wins_when_no_axis_unit_traces_but_not_before_game_turn_35_64_72`

Air controls in `air/probes.rs`

1. `three_fighters_may_choose_one_bomber_and_cannot_retarget`
2. `peterhead_divided_flak_uses_the_selected_guns_once`
3. `p9_captured_planes_need_a_ground_crew_and_wait_a_game_turn`
4. `p11_the_sas_brought_by_air_or_sea_is_in_supply_for_three_stages`
5. `p6_twenty_or_twenty_one_bombers_and_what_they_pin`

## 0:00 onward

| Cue | Evidence | Test | What the check covers or still needs |
| --- | --- | --- | --- |
| [0:00:47](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=47s) | Table or calculation | [opening 4](../../tests/video-opening.mjs) | The 1,500-hour estimate takes 250 weekends at six hours each, split 3+3 or 6+0. |
| [0:09:31](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=571s) | Partial | [opening 1](../../tests/video-opening.mjs) | Both commanders hand off. Five distinct roles per side remain outside this test. |
| [0:09:40](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=580s) | Controlled | [opening 2](../../tests/video-opening.mjs) | Turn 111 stage 3 ends after the last decision. Exact calendar dates are approximate. |
| [0:12:34](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=754s) | Partial | [opening 1](../../tests/video-opening.mjs) | Side names and ten-player correction. Staff duties are untested. |
| [0:13:32](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=812s) | Table or calculation | [calendar 1](../../tests/video-calendar.mjs) | 7,073 distinct map hexes. Physical dimensions describe the tabletop. |
| [0:13:53](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=833s) | Native scenario | [opening 3](../../tests/video-opening.mjs) | 1 KRRC is a 7 Support Group infantry battalion in 7th Armoured. |
| [0:14:04](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=844s) | Partial | [opening 3](../../tests/video-opening.mjs) | Unit and truck records are separate. The shots show no specific amounts to compare. |
| [0:29:21](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=1761s) | Partial | [calendar 1](../../tests/video-calendar.mjs) | Five scenario groups and nine windows. Objectives need separate checks. |
| [0:30:22](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=1822s) | Table or calculation | [calendar 1](../../tests/video-calendar.mjs) | Campaign and El Alamein groups. |
| [0:31:12](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=1872s) | Table or calculation | [calendar 1](../../tests/video-calendar.mjs) | Single-turn and long retreat windows. |
| [0:32:03](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=1923s) | Native scenario | [calendar 2](../../tests/video-calendar.mjs) | Crusader opens GT57 stage 3 and ends GT65 stage 1. The 23 stages span nine turn labels. |
| [0:32:28](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=1948s) | Table or calculation | [calendar 1](../../tests/video-calendar.mjs) | Two group 2 scenario lengths. |
| [0:32:57](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=1977s) | Table or calculation | [calendar 1](../../tests/video-calendar.mjs) | Graziani GT1–6 totals 18 stages. |
| [0:34:07](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=2047s) | Open | — | Brevity training setup is missing from this build. Reduced map, two stages at GT32, no air and assumed ample supplies. |
| [0:37:21](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=2241s) | Controlled | [initiative 1](../../tests/video-initiative.mjs) | First player depends on the holder’s choice. |
| [0:38:27](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=2307s) | Controlled | [initiative 1](../../tests/video-initiative.mjs) | Visible 6 vs 1 gives CW initiative. Axis +1 and +3 compared in a different controlled setup. |
| [0:38:55](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=2335s) | Table or calculation | [ground 1](../../tests/video-ground.mjs) | Foot versus motorized terrain costs. |
| [0:39:08](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=2348s) | Controlled | [brevity 1](../../tests/video-brevity.mjs) | The 39:22 log shows three CW moves. Tracks, unfinished road and clear terrain each give two CP per moving unit. Intermediate steps and available strength are controlled. |
| [0:39:36](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=2376s) | Partial | [brevity 2](../../tests/video-brevity.mjs) | The four readings at 39:45 have multiple possible barrage results. Fire assignments and actual damage remain unidentified. |
| [0:40:11](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=2411s) | Open | — | Unspecified Brevity morale treatment. |
| [0:40:26](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=2426s) | Partial | [initiative 1](../../tests/video-initiative.mjs), [brevity 1](../../tests/video-brevity.mjs) | Controlled initiative and movement reloads pass. Original training save unavailable. |
| [0:41:51](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=2511s) | Partial | [initiative 3](../../tests/video-initiative.mjs), [air 2](../../tests/video-air.mjs) | Rain on B–D affects tactical flights. Vehicle effects remain separate. |
| [0:55:46](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=3346s) | Native scenario | [opening 3](../../tests/video-opening.mjs) | Deployed 1st Libyan Infantry Division. |
| [0:57:04](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=3424s) | Native scenario | [opening 3](../../tests/video-opening.mjs) | Both Libyan HQs, 3 RHA, 11 Hussars and 1 KRRC opening locations and identities. |
| [0:58:10](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=3490s) | Table or calculation | [calendar 1](../../tests/video-calendar.mjs) | Five sheets A through E. |
| [0:58:55](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=3535s) | Table or calculation | [calendar 1](../../tests/video-calendar.mjs) | Four seam joins, including D33 to E01. |

## 1:00 onward

| Cue | Evidence | Test | What the check covers or still needs |
| --- | --- | --- | --- |
| [1:02:22](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=3742s) | Native scenario | [calendar-orders 3](../../tests/video-calendar-orders.mjs) | Land Game uses abstract supply and skips all air windows for the entire opening week. |
| [1:03:06](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=3786s) | Controlled | [organisation 8](../../tests/video-organisation.mjs) | Six battalions can finish movement together with 30 first-line trucks attached or detached. Seven fail in both cases. |
| [1:03:38](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=3818s) | Partial | [opening 3](../../tests/video-opening.mjs) | Direct backing for infantry, trucks and dumps. Other sheet types lack one combined check. |
| [1:05:14](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=3914s) | Partial | [opening 1](../../tests/video-opening.mjs) | Two acting sides. Ten people are a staffing suggestion. |
| [1:08:47](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=4127s) | Partial | [air-combat 4](../../tests/video-air-combat.mjs) | Individual air combat cases. No fixed campaign-wide aircraft count here. |
| [1:10:13](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=4213s) | Native scenario | [calendar-orders 2](../../tests/video-calendar-orders.mjs) | Three stages each contain both halves of movement and combat. Compare the single strategic assignment with three tactical windows per side. |
| [1:13:09](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=4389s) | Partial | [opening 1](../../tests/video-opening.mjs), [calendar 1](../../tests/video-calendar.mjs) | Full campaign opens with the shared five-sheet map. Individual setup counts remain. |
| [1:13:35](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=4415s) | Open | — | Verify separate air-only and logistics-only omissions. |
| [1:14:41](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=4481s) | Open | — | A 100-gallon requisition identifies the unit and location. No transfer was shown. |
| [1:15:21](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=4521s) | Native scenario | [opening 1](../../tests/video-opening.mjs) | Campaign start at GT1 stage 1 grants Axis initiative. |
| [1:17:00](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=4620s) | Table or calculation | [initiative 2](../../tests/video-initiative.mjs) | Ratings by Commonwealth turn, German ground presence and Rommel. Ties reroll. |
| [1:18:00](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=4680s) | Table or calculation | [initiative 2](../../tests/video-initiative.mjs), [opening 1](../../tests/video-opening.mjs) | Hypothetical 5+1 beats 2+3. GT1 actually grants initiative. |
| [1:18:25](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=4705s) | Native scenario | [initiative 4](../../tests/video-initiative.mjs) | The same holder chooses first mover each stage. |
| [1:18:33](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=4713s) | Native scenario | [calendar-orders 2](../../tests/video-calendar-orders.mjs), [calendar-orders 3](../../tests/video-calendar-orders.mjs) | All six half-stages, including truck movement in both player halves of the combined game and phase skips. |
| [1:21:11](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=4871s) | Controlled | [calendar-orders 4](../../tests/video-calendar-orders.mjs), [opening 1](../../tests/video-opening.mjs) | Strategic assignment, Malta availability, the raid and eventual return to readiness use distinct windows. |
| [1:23:14](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=4994s) | Native scenario | [opening 1](../../tests/video-opening.mjs) | EF.1 counts 394 Axis, 143 CW mainland and 31 Malta. |
| [1:23:27](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=5007s) | Table or calculation | [opening 1](../../tests/video-opening.mjs) | 45 Commonwealth aircraft types in the table. |
| [1:24:07](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=5047s) | Native scenario | [calendar-orders 2](../../tests/video-calendar-orders.mjs) | One strategic pair, three tactical pairs for the week. |
| [1:25:07](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=5107s) | Table or calculation | [air-orders 1](../../tests/video-air-orders.mjs) | CW has five mission types including four convoy missions. Axis has four including one convoy mission. |
| [1:26:59](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=5219s) | Partial | [air-orders 1](../../tests/video-air-orders.mjs), [air 1](../../tests/video-air.mjs), [calendar-orders 4](../../tests/video-calendar-orders.mjs) | Malta missions and raids checked. The description of four more phases remains ambiguous. |
| [1:27:32](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=5252s) | Controlled | [air 1](../../tests/video-air.mjs) | Separate Italy and Sicily aircraft assignment from later sortie. |
| [1:28:42](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=5322s) | Controlled | [air 1](../../tests/video-air.mjs) | Level 3 abstract call and subsequent strategic base target. |
| [1:29:39](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=5379s) | Controlled | [air 1](../../tests/video-air.mjs) | Malta land-support strike can target a ship. The same order fails in strategic air. |
| [1:30:25](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=5425s) | Partial | [calendar-orders 4](../../tests/video-calendar-orders.mjs), [supply 4](../../tests/video-supply.mjs) | Strategic raid and later convoy search checked. Exact strategic phase labels remain. |
| [1:32:10](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=5530s) | Partial | [supply 13](../../tests/video-supply.mjs) | Truck relay tested. End-to-end supply through a port, dump and unit remains. |
| [1:36:03](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=5763s) | Partial | [fleet 2](../../tests/video-fleet.mjs), [supply 3](../../tests/video-supply.mjs) | Physical CW vessel and Axis convoy controls. No direct fleet abstraction comparison. |
| [1:37:27](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=5847s) | Controlled | [supply 18](../../tests/video-supply.mjs) | All five Cairo and both Alexandria hexes have unlimited basic stocks. Two medium trucks carry 24 stores from Cairo to E1729. |
| [1:37:41](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=5861s) | Controlled | [supply 14](../../tests/video-supply.mjs), [supply 19](../../tests/video-supply.mjs) | An Axis booking on GT5 is due GT7. A CW booking is due GT9 under the one-month correction. |
| [1:39:22](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=5962s) | Partial | [calendar-orders 2](../../tests/video-calendar-orders.mjs), [supply 14](../../tests/video-supply.mjs) | Both sides have arrivals each stage. Future replacement planning still differs in phase order. |
| [1:39:54](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=5994s) | Controlled | [supply 14](../../tests/video-supply.mjs) | Buy five on turn 5, reserve for turn 7 stage 1, ship on 6, then train. |
| [1:41:08](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=6068s) | Controlled | [supply 19](../../tests/video-supply.mjs), [opening 1](../../tests/video-opening.mjs), [stage selection](../../tests/rules-parity-stages.mjs) | GT5 plan delivers 31 points in GT9 batches of 11, 10 and 10. F156 A allows swapping one equipment point for one infantry in a balanced batch without changing city totals. |
| [1:41:59](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=6119s) | Controlled | [organisation 9](../../tests/video-organisation.mjs) | The 61st Sirte formation enters Tripoli as a scheduled arrival with no replacement order. |
| [1:42:15](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=6135s) | Partial | [supply 15](../../tests/video-supply.mjs) | Two port limits charged. Stage resets need comparison. |
| [1:43:37](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=6217s) | Partial | [supply 3](../../tests/video-supply.mjs), [supply 14](../../tests/video-supply.mjs) | Shipment records include lane, stage, cargo and weight. Log display unverified. |
| [1:43:53](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=6233s) | Partial | [supply 3](../../tests/video-supply.mjs) | September B used. Full monthly range and A–G endpoints untested. |
| [1:54:58](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=6898s) | Table or calculation | [supply 3](../../tests/video-supply.mjs) | September B uses 7,000 plus 1,500 per die point. |
| [1:56:01](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=6961s) | Controlled | [supply 3](../../tests/video-supply.mjs) | A 2 produces 10,000 tons. |
| [1:56:23](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=6983s) | Partial | [supply 3](../../tests/video-supply.mjs) | Six lanes exist. 2, 3 and 6 available at opening. Later date changes remain. |
| [1:56:42](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=7002s) | Partial | [supply 15](../../tests/video-supply.mjs) | Port caps examined for a specific coastal shipment. |
| [1:57:23](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=7043s) | Controlled | [supply 3](../../tests/video-supply.mjs) | Ammo at 4 tons per point and fuel at 1/8. Check selected shipment against 10,000. |
| [1:57:59](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=7079s) | Controlled | [supply 14](../../tests/video-supply.mjs) | Five replacement points use 150 tons. |
| [1:58:15](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=7095s) | Partial | [supply 3](../../tests/video-supply.mjs) | Opening shipment and sealed following order. Separate initial dumps need complete comparison. |
| [1:59:45](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=7185s) | Controlled | [supply 4](../../tests/video-supply.mjs) | Four designated Sunderlands in range of lane 6. |

## 2:00 onward

| Cue | Evidence | Test | What the check covers or still needs |
| --- | --- | --- | --- |
| [2:00:26](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=7226s) | Partial | [supply 4](../../tests/video-supply.mjs) | Sequential dice checked. Search immunity remains. |
| [2:00:50](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=7250s) | Controlled | [supply 4](../../tests/video-supply.mjs) | Four aircraft require 32 or below. 41 misses, 32 finds, 33 misses. |
| [2:01:34](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=7294s) | Partial | [supply 4](../../tests/video-supply.mjs) | Search reports size. Opposing-view disclosure needs proof. |
| [2:01:54](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=7314s) | Partial | [supply 4](../../tests/video-supply.mjs) | Strike requires contact and lane assignment. Complete escort and suppression order remains. |
| [2:03:18](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=7398s) | Controlled | [supply 1](../../tests/video-supply.mjs) | Four stores per TOE, half rations at two, missed weeks add attrition at 2%, 4% and 6%, followed by replenishment. |
| [2:05:24](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=7524s) | Controlled | [supply 2](../../tests/video-supply.mjs) | At 100 points, weekly then heat losses leave 87 or 90. Separate rounding differs from adding nominal percentages. |
| [2:07:39](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=7659s) | Native scenario | [initiative 4](../../tests/video-initiative.mjs) | Axis holds initiative and can choose the other side. |
| [2:08:05](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=7685s) | Native scenario | [calendar-orders 2](../../tests/video-calendar-orders.mjs), [calendar-orders 3](../../tests/video-calendar-orders.mjs) | Axis chooses to move first three times in the combined and Land Game opening weeks. |
| [2:08:42](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=7722s) | Native scenario | [initiative 4](../../tests/video-initiative.mjs) | CW–Axis, Axis–CW, CW–Axis gives consecutive movement opportunities. |
| [2:09:22](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=7762s) | Native scenario | [initiative 4](../../tests/video-initiative.mjs) | Axis moves first. September 2 then 1 reads 21. |
| [2:10:22](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=7822s) | Controlled | [calendar-orders 1](../../tests/video-calendar-orders.mjs) | E-025 corrects the spring label for the first twelve turns. |
| [2:12:40](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=7960s) | Controlled | [organisation 9](../../tests/video-organisation.mjs) | The three §4.44b rosters are Sirte, Marmarica and Cirene. Verify 41 entries, including the delayed GT10/3 landing. |
| [2:12:46](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=7966s) | Controlled | [calendar-orders 1](../../tests/video-calendar-orders.mjs) | Calendar boundaries across all 111 turns and 42 native weather rolls. |
| [2:13:48](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=8028s) | Native scenario | [calendar-orders 2](../../tests/video-calendar-orders.mjs), [initiative 4](../../tests/video-initiative.mjs) | Weather 21 gives normal. |
| [2:14:03](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=8043s) | Partial | [air 5](../../tests/video-air.mjs), [supply 2](../../tests/video-supply.mjs), [supply 12](../../tests/video-supply.mjs) | Hot construction, evaporation and water checks. Breakdown modifier remains. |
| [2:14:28](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=8068s) | Controlled | [initiative 3](../../tests/video-initiative.mjs), [air 2](../../tests/video-air.mjs) | Sheet-specific rain and unaffected flying areas. |
| [2:15:15](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=8115s) | Partial | [air 2](../../tests/video-air.mjs) | Tactical sandstorm effects only. Nile exception, movement and breakdown remain. |
| [2:15:45](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=8145s) | Partial | [air 2](../../tests/video-air.mjs), [supply 6](../../tests/video-supply.mjs) | Rain affects wells and flying. Crossings and engineering remain. |
| [2:16:10](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=8170s) | Native scenario | [initiative 3](../../tests/video-initiative.mjs), [initiative 4](../../tests/video-initiative.mjs) | Weather 21 and Graziani 63 followed by location 6 give the two stated outcomes. |
| [2:20:45](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=8445s) | Controlled | [supply 12](../../tests/video-supply.mjs) | Stage water and repeated shortage. |
| [2:21:27](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=8487s) | Controlled | [supply 5](../../tests/video-supply.mjs), [supply 9](../../tests/video-supply.mjs) | Finite and unlimited draws compared. |
| [2:21:43](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=8503s) | Controlled | [supply 5](../../tests/video-supply.mjs) | B3406 uses bir yields, C4020 village yields. Map classifications supersede a place-name guess. |
| [2:24:24](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=8664s) | Controlled | [supply 9](../../tests/video-supply.mjs) | City and oasis supply. |
| [2:24:42](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=8682s) | Controlled | [supply 5](../../tests/video-supply.mjs), [supply 6](../../tests/video-supply.mjs) | All six yields, second-die thresholds, hidden depletion, capture and rain limited to affected sheets. |
| [2:25:36](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=8736s) | Controlled | [supply 7](../../tests/video-supply.mjs) | Italian cooking water, excess CPA barred and disorganization checked at −9, −10 and −11. |
| [2:27:51](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=8871s) | Controlled | [supply 8](../../tests/video-supply.mjs) | Well denial before withdrawal. |
| [2:28:07](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=8887s) | Controlled | [supply 8](../../tests/video-supply.mjs), [supply 9](../../tests/video-supply.mjs) | Concealed well denial until drawing. Cities and oases exempt. |
| [2:28:43](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=8923s) | Controlled | [supply 8](../../tests/video-supply.mjs) | A failed then successful recovery attempt costs 5 CP each. |
| [2:29:17](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=8957s) | Controlled | [supply 9](../../tests/video-supply.mjs) | Unlimited oasis water and unit upkeep. |
| [2:30:07](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=9007s) | Controlled | [supply 9](../../tests/video-supply.mjs) | Oasis upkeep does not permit stores-funded construction. |
| [2:30:40](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=9040s) | Controlled | [supply 10](../../tests/video-supply.mjs) | Supply through connected pipeline for 10 stores per hex. |
| [2:30:55](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=9055s) | Partial | [supply 10](../../tests/video-supply.mjs) | Downstream effects and repair checked. Separate causes of interruption remain. |
| [2:31:03](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=9063s) | Partial | [supply 11](../../tests/video-supply.mjs) | Working CW rail gives water. Axis exception and pipeline origin need focused checks. |
| [2:31:28](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=9088s) | Controlled | [supply 2](../../tests/video-supply.mjs) | Separate weekly and heat rounding. |
| [2:31:36](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=9096s) | Controlled | [supply 12](../../tests/video-supply.mjs) | Dry movement and assault restrictions, half defence and losses after the first dry stage. |
| [2:33:49](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=9229s) | Controlled | [ground 6](../../tests/video-ground.mjs) | A divisional HQ moves a formation with one order. |
| [2:35:00](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=9300s) | Controlled | [ground 6](../../tests/video-ground.mjs) | HQ distributes movement through the formation. |
| [2:35:11](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=9311s) | Controlled | [ground 6](../../tests/video-ground.mjs) | First-line carriers follow their passengers. |
| [2:35:59](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=9359s) | Partial | [organisation 1](../../tests/video-organisation.mjs) | Actual parentage and code checked for 1 CCNN. Regiment names alone do not imply size. |
| [2:37:17](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=9437s) | Native scenario | [organisation 1](../../tests/video-organisation.mjs) | 1 CCNN roster, both three-battalion legions, 55 TOE and the I(M) tank attachment. |
| [2:38:50](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=9530s) | Native scenario | [organisation 2](../../tests/video-organisation.mjs) | Detachment and return by accepted orders. |
| [2:40:04](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=9604s) | Partial | [organisation 1](../../tests/video-organisation.mjs), [organisation 3](../../tests/video-organisation.mjs), [formations 3](../../tests/video-formations.mjs) | The host carries I(M) and the nested 219th Legion until detachment. Printed counter representation remains separate. |
| [2:41:20](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=9680s) | Native scenario | [organisation 2](../../tests/video-organisation.mjs) | 219th Legion stays assigned during detachment and retains its three battalions. |
| [2:42:32](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=9752s) | Partial | [organisation 10](../../tests/video-organisation.mjs) | 2:42:46 shows a marked fifth counter left of four. The inset depicts 1 CCNN independently. No legible identification of the mark or evidence that it corrects an error. |
| [2:43:07](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=9787s) | Partial | [organisation 10](../../tests/video-organisation.mjs), [organisation 7](../../tests/video-organisation.mjs) | The inset shows 1 CCNN as an infantry division with five SP. The physical counters cannot all be read at this distance. |
| [2:43:47](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=9827s) | Native scenario | [organisation 3](../../tests/video-organisation.mjs) | 4 RHA and 1 RTR have distinct assignments within 7th Armoured. |
| [2:44:18](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=9858s) | Partial | [organisation 10](../../tests/video-organisation.mjs) | Parenthesised five shown for the 1 CCNN division in the inset. The unassigned dash on the separate counter could not be verified. |
| [2:45:31](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=9931s) | Controlled | [organisation 4](../../tests/video-organisation.mjs) | 1 CCNN has one empty AT slot. Two extras allowed, with a shared infantry or tank limit of one. |
| [2:47:28](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=10048s) | Controlled | [organisation 4](../../tests/video-organisation.mjs), [formations 2](../../tests/video-formations.mjs) | Removing a regular engineer and legion does not expand the two-extra limit. |
| [2:50:20](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=10220s) | Controlled | [organisation 1](../../tests/video-organisation.mjs), [formations 4](../../tests/video-formations.mjs) | The original 1 CCNN roster keeps seven M11/39. A controlled breakdown leaves five operating and two wrecks. |
| [2:51:49](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=10309s) | Partial | [opening 3](../../tests/video-opening.mjs), [ground 6](../../tests/video-ground.mjs), [formations 4](../../tests/video-formations.mjs) | Weapons, supplies and current TOE verified independently. The original logistics sheet is not reconstructed. |
| [2:52:13](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=10333s) | Table or calculation | [organisation 5](../../tests/video-organisation.mjs) | 129th uses code x, 5 TOE, 10 CPA, attack and defence 1 each. |
| [2:53:53](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=10433s) | Partial | [organisation 6](../../tests/video-organisation.mjs), [organisation 7](../../tests/video-organisation.mjs) | Clear and mountain stacks. Other terrain remains. |
| [2:55:48](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=10548s) | Controlled | [organisation 6](../../tests/video-organisation.mjs), [organisation 7](../../tests/video-organisation.mjs) | Clear six and mountain three. Division takes five. |
| [2:56:16](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=10576s) | Controlled | [organisation 6](../../tests/video-organisation.mjs), [formations 1](../../tests/video-formations.mjs) | Seventh clear battalion may cross C2020. Both attempts to finish while overstacked fail. |
| [2:56:24](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=10584s) | Controlled | [organisation 6](../../tests/video-organisation.mjs) | Six separate British battalions occupy clear terrain. |
| [2:56:32](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=10592s) | Controlled | [organisation 7](../../tests/video-organisation.mjs) | 1 CCNN and one extra battalion fit. The listed reconnaissance component is a company. |
| [2:58:00](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=10680s) | Partial | [organisation 2](../../tests/video-organisation.mjs), [supply 14](../../tests/video-supply.mjs) | Detachment and replacement separately. Combined truck redistribution remains. |
| [2:58:43](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=10723s) | Open | — | German antitank groups, Commonwealth augmentation and battle group formation. |

## 3:00 onward

| Cue | Evidence | Test | What the check covers or still needs |
| --- | --- | --- | --- |
| [3:00:10](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=10810s) | Partial | [supply 1](../../tests/video-supply.mjs), [supply 12](../../tests/video-supply.mjs) | Ration attrition and dry losses tested. Disease separate. |
| [3:01:12](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=10872s) | Partial | [air 5](../../tests/video-air.mjs), [training 1](../../tests/video-training.mjs) | Construction progress and training separately. Full order of windows remains. |
| [3:01:44](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=10904s) | Partial | [air 3](../../tests/video-air.mjs), [air 4](../../tests/video-air.mjs) | Project prerequisites for selected engineer and air support units only. |
| [3:03:11](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=10991s) | Controlled | [air 3](../../tests/video-air.mjs), [air 4](../../tests/video-air.mjs) | Airfield terrain and builder eligibility, 50 fuel and 100 stores on site. |
| [3:04:12](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=11052s) | Controlled | [air 5](../../tests/video-air.mjs) | Three work stages before opening the field. |
| [3:04:35](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=11075s) | Partial | [air 5](../../tests/video-air.mjs) | Demolishing the airfield tested. Dump demolition remains. |
| [3:04:48](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=11088s) | Partial | [air 5](../../tests/video-air.mjs), [mines 3](../../tests/video-mines.mjs) | Heat consumes ten more water. Dump exception remains. |
| [3:05:43](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=11143s) | Partial | [mines 3](../../tests/video-mines.mjs) | Real field consumes 15 stores and 15 ammunition. Completion timing separate. |
| [3:05:53](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=11153s) | Controlled | [mines 1](../../tests/video-mines.mjs) | Friendly, enemy and escorted movement prices. |
| [3:06:25](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=11185s) | Controlled | [mines 2](../../tests/video-mines.mjs), [mines 3](../../tests/video-mines.mjs) | Equal hidden price, different losses and costs. Dummy uses three stores. |
| [3:07:03](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=11223s) | Controlled | [mines 4](../../tests/video-mines.mjs) | F125 B removes revealed dummy at movement and combat phase end. |
| [3:07:29](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=11249s) | Controlled | [mines 4](../../tests/video-mines.mjs) | Later entrants still pay until phase end. |
| [3:07:33](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=11253s) | Open | — | One defensive column shift in applicable minefield combat. |
| [3:07:50](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=11270s) | Partial | [training 1](../../tests/video-training.mjs), [calendar-orders 2](../../tests/video-calendar-orders.mjs) | Three study orders for 2/3 Australian and three duplicate refusals in Combined GT1. A second control completes morale training. Exact order of completions and new starts remains. |
| [3:08:30](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=11310s) | Partial | [organisation 9](../../tests/video-organisation.mjs) | The 14 Sirte counters can begin the march to Tripolitania at once. CW schedules and restrictions on withdrawals remain. |
| [3:10:21](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=11421s) | Controlled | [supply 14](../../tests/video-supply.mjs), [supply 20](../../tests/video-supply.mjs) | German infantry orders open on GT38 for GT40, Italian light AA on GT2 and infantry on GT5. Truck totals and tonnage checked. |
| [3:11:22](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=11482s) | Controlled | [supply 19](../../tests/video-supply.mjs), [supply 21](../../tests/video-supply.mjs) | CW heavy AA cap resets monthly. Minimum infantry can be zero while trucks still arrive. |
| [3:12:20](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=11540s) | Controlled | [supply 14](../../tests/video-supply.mjs), [training 1](../../tests/video-training.mjs) | Replacement training and morale development use separate clocks. |
| [3:13:31](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=11611s) | Controlled | [training 1](../../tests/video-training.mjs) | The 6th Australian Division begins at −3 and can reach +1. |
| [3:14:45](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=11685s) | Partial | [training 1](../../tests/video-training.mjs) | Instructor eligibility checked. Site and replacement rules separate. |
| [3:15:31](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=11731s) | Controlled | [training 1](../../tests/video-training.mjs) | Six stages per morale gain for 24 stages total. |
| [3:15:47](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=11747s) | Partial | [supply 14](../../tests/video-supply.mjs) | Three-stage infantry delay verified. Guns and tanks remain. |
| [3:16:57](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=11817s) | Partial | [withdraw 1](native-cases.md#case-1), [withdraw 2](native-cases.md#case-2), [withdraw 3](native-cases.md#case-3) | 5 Indian withdraws with ten motorisation at Cairo. A separated or weak formation or nine motorisation fails. A qualified substitute can go. Exact 75% and strongest-unit boundaries remain. |
| [3:18:08](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=11888s) | Controlled | [voluntary 1](../../crates/cna-game/src/voluntary.rs) | Voluntary withdrawals accrue half a point per whole game turn up to three. |
| [3:18:51](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=11931s) | Controlled | [campaign 5](../../crates/cna-game/src/campaign.rs) | Winning both capitals overrides the normal score even with 958 unused CW points. |
| [3:19:14](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=11954s) | Controlled | [campaign 6](../../crates/cna-game/src/campaign.rs), [campaign 7](../../crates/cna-game/src/campaign.rs), [campaign 8](../../crates/cna-game/src/campaign.rs) | §64.71 requires both cities, an uninterrupted full turn and supply. Exactly 90 truck CP qualifies, 90.5 fails. |
| [3:19:45](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=11985s) | Controlled | [campaign 6](../../crates/cna-game/src/campaign.rs), [campaign 9](../../crates/cna-game/src/campaign.rs) | §64.72 starts on GT35 stage 1. One Axis trace at 60 CP prevents CW victory, 60.5 fails to supply. |
| [3:20:06](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=12006s) | Partial | [victory 1](../../tests/video-victory.mjs) | The supplied seed 7 ending and a controlled ammo change remove 75 Benghazi points. Unsupplied Tobruk scores zero. Other resource minima remain. |
| [3:20:28](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=12028s) | Controlled | [victory 2](../../tests/video-victory.mjs) | Unused points are 2,493 to 958 for the full campaign and 2,401 to 878 for the short one. Trucks, aircraft and CW infantry are exempt. |
| [3:20:45](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=12045s) | Controlled | [voluntary 1](../../crates/cna-game/src/voluntary.rs), [voluntary 2](../../crates/cna-game/src/voluntary.rs), [voluntary 3](../../crates/cna-game/src/voluntary.rs) | Half-points, cap of three, recall costing two and a 24-week repeat restriction. |
| [3:21:50](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=12110s) | Controlled | [victory 3](../../tests/video-victory.mjs), [victory 4](../../crates/cna-game/src/victory.rs) | The fixture scores 2,322 to 870. Exact equality draws, 1.5 is tactical, 2.5 decisive and over 2.5 strategic. |
| [3:23:51](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=12231s) | Controlled | [ground 6](../../tests/video-ground.mjs) | First-line carriers move infantry and stocks. |
| [3:24:08](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=12248s) | Controlled | [ground 6](../../tests/video-ground.mjs), [formations 5](../../tests/video-formations.mjs) | T6 detached while T7 follows 1st Libyan to C3921. The two truck counts appear separately. |
| [3:24:31](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=12271s) | Controlled | [supply 13](../../tests/video-supply.mjs) | Convoy movement window and relay restriction. |
| [3:25:14](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=12314s) | Controlled | [supply 13](../../tests/video-supply.mjs) | Fresh trucks cannot reload newly delivered stores in the same movement segment. |
| [3:25:36](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=12336s) | Partial | [ground 2](../../tests/video-ground.mjs), [ground 3](../../tests/video-ground.mjs) | Three truck capacities. Light truck BP subject to F152. |
| [3:25:59](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=12359s) | Partial | [supply 3](../../tests/video-supply.mjs), [supply 13](../../tests/video-supply.mjs) | Port receipt and truck relay separately. |
| [3:26:31](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=12391s) | Controlled | [ground 6](../../tests/video-ground.mjs) | Mounting infantry and cargo capacity control. |
| [3:27:38](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=12458s) | Controlled | [supply 15](../../tests/video-supply.mjs), [supply 16](../../tests/video-supply.mjs) | Port transfers on both sides. |
| [3:27:53](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=12473s) | Controlled | [supply 15](../../tests/video-supply.mjs) | Alexandria to Tobruk accepts 425 ammunition, rejects 426, debits both ports. |
| [3:28:20](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=12500s) | Partial | [supply 16](../../tests/video-supply.mjs) | Axis loading and movement. Attack immunity remains. |
| [3:29:16](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=12556s) | Controlled | [supply 16](../../tests/video-supply.mjs) | F110 A restricts coastal shipping to truck convoy phase. |
| [3:33:32](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=12812s) | Controlled | [supply 14](../../tests/video-supply.mjs) | Axis two-turn production lead and port unloading. |
| [3:33:50](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=12830s) | Controlled | [supply 19](../../tests/video-supply.mjs), [supply 21](../../tests/video-supply.mjs) | The four-turn lead follows §20.72. Weekly orders and monthly limits coexist. |
| [3:34:02](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=12842s) | Controlled | [fleet 2](../../tests/video-fleet.mjs) | Commonwealth fleet assignment and repair. |
| [3:35:25](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=12925s) | Partial | [supply 17](../../tests/video-supply.mjs) | San Giorgio at Tobruk as blockship. Movement denial remains. |
| [3:36:56](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=13016s) | Controlled | [supply 17](../../tests/video-supply.mjs) | Effective port capacity 5 to 2, restored across three paid stages. |
| [3:37:21](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=13041s) | Controlled | [convoy 7](../../test-convoy-game.mjs), [convoy 8](../../test-convoy-game.mjs), [convoy 10](../../test-convoy-game.mjs) | Harbour closure accepts a marked divisional HQ and refuses an unmarked one. Port repair spends supplies and restores Tobruk in stages. |
| [3:39:29](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=13169s) | Controlled | [fleet 20](native-cases.md#case-20), [fleet 21](native-cases.md#case-21) | Valiant may fire once in a stage. A second barrage is refused and the next two stages are spent in Alexandria. |
| [3:40:05](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=13205s) | Partial | [fleet 2](../../tests/video-fleet.mjs) | Valiant 6 guns, 12 AA. Other ratings and calendar separate. |
| [3:40:38](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=13238s) | Partial | [fleet 22](native-cases.md#case-22), [fleet 23](native-cases.md#case-23), [fleet 24](native-cases.md#case-24), [fleet 25](native-cases.md#case-25) | One stage out requires two in port, three require six, a fourth at sea is denied. Valletta does not discharge the firing obligation. Supply cost is unverified. |
| [3:41:08](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=13268s) | Partial | [fleet 2](../../tests/video-fleet.mjs), [air 1](../../tests/video-air.mjs) | Ship repair and air attack only. Shore artillery remains. |
| [3:41:20](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=13280s) | Controlled | [fleet 2](../../tests/video-fleet.mjs) | One gun restored each six stages. Four of six guns needed to leave after crippling. |
| [3:41:59](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=13319s) | Controlled | [fleet 26](native-cases.md#case-26), [fleet 27](native-cases.md#case-27), [fleet 3](../../tests/video-fleet.mjs) | §30.15 enforces both the Bxx29 boundary and a strict 100 sea hexes. B5729 and B5829 are at 100. The menu offers 295 stations. B5829 reloads successfully and B5828 is refused. |
| [3:48:58](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=13738s) | Controlled | [fleet 1](../../tests/video-fleet.mjs) | July 1941 execution, seven stages after planning. A 1 gives three dice totaling 12, allocated once. |
| [3:50:01](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=13801s) | Partial | [air-combat 6](../../tests/video-air-combat.mjs) | Squadron and crew assignments in the worked duel. Seven-segment order incomplete. |
| [3:51:15](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=13875s) | Table or calculation | [air-orders 1](../../tests/video-air-orders.mjs) | 23 land-support types split four non-combat, ten fighter and nine bombing. |
| [3:51:32](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=13892s) | Controlled | [air-orders 7](../../tests/video-air-orders.mjs) | With clearance stipulated, infantry, motorcycle recce and airborne troops accepted. Motorised and camel recce refused. |
| [3:52:03](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=13923s) | Controlled | [air-orders 8](../../tests/video-air-orders.mjs) | Twelve ready fighters transfer from C4414 to C4108. |
| [3:52:20](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=13940s) | Controlled | [air-orders 3](../../tests/video-air-orders.mjs) | One die plus one per full four survivors. Three TOE can be stated as five. |
| [3:53:25](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=14005s) | Controlled | [air-orders 9](../../tests/video-air-orders.mjs) | Six airborne TOE or 30 stores dropped at C4415 without an airfield. Ground clearance stipulated. |
| [3:53:51](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=14031s) | Controlled | [air-orders 4](../../tests/video-air-orders.mjs) | Scramble at four hexes. Five succeeds, six fails, decline allowed. |
| [3:55:32](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=14132s) | Controlled | [air-orders 5](../../tests/video-air-orders.mjs) | Offensive patrol intercepts at a waypoint. Defensive patrol does not. Mutual recall avoids combat. |
| [3:56:50](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=14210s) | Controlled | [air-orders 6](../../tests/video-air-orders.mjs) | Hurricane IID accepted, Hurricane I refused. |
| [3:57:40](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=14260s) | Controlled | [air-orders 18](../../tests/video-air-orders.mjs), [air-combat 6](../../tests/video-air-combat.mjs) | Deployed counters announce the class at the mission hex, combining two fighter types into one class. |
| [3:58:10](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=14290s) | Controlled | [air-combat 6](../../tests/video-air-combat.mjs) | Fictional forces at C4028 and C4029. B-CU strike and defensive interception. |
| [3:59:28](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=14368s) | Controlled | [air-combat 6](../../tests/video-air-combat.mjs) | Controlled squadron, crew and stocks. |
| [3:59:56](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=14396s) | Controlled | [air-orders 2](../../tests/video-air-orders.mjs) | Italy 9+3, Germany 12+4, CW 12+4 through GT62 and 18+6 from GT63. |

## 4:00 onward

| Cue | Evidence | Test | What the check covers or still needs |
| --- | --- | --- | --- |
| [4:00:47](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=14447s) | Controlled | [air-orders 2](../../tests/video-air-orders.mjs), [air-combat 6](../../tests/video-air-combat.mjs) | Ready and reserve totals tested separately from pilots and available fuel. |
| [4:01:02](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=14462s) | Controlled | [air-combat 6](../../tests/video-air-combat.mjs) | Two Ju 88D squadrons, 12 Bf 109E and nine CR32 escorts face 24 Hurricanes. |
| [4:02:44](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=14564s) | Controlled | [air-combat 6](../../tests/video-air-combat.mjs), [air-orders 12](../../tests/video-air-orders.mjs) | Larger side attacks. A single identical fighter on each side isolates the initiative tie-break. |
| [4:03:09](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=14589s) | Controlled | [air-combat 6](../../tests/video-air-combat.mjs) | 21 pairs and three surplus attackers. |
| [4:03:48](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=14628s) | Controlled | [air-orders 18](../../tests/video-air-orders.mjs) | The shared log reports Bf 109E and CR32 counts before combat results. The same notice appears with and without the ace. |
| [4:04:08](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=14648s) | Controlled | [air-combat 6](../../tests/video-air-combat.mjs) | Rated pilots include one German +6 ace. |
| [4:04:28](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=14668s) | Controlled | [air-orders 10](../../tests/video-air-orders.mjs) | The grade-four pilot leaves the Hurricane and joins a Beaufighter squadron three stages later. |
| [4:05:01](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=14701s) | Controlled | [air-orders 11](../../tests/video-air-orders.mjs), [air-combat 6](../../tests/video-air-combat.mjs) | A 1 saves both aircraft and pilot, 2 just the pilot, 3 neither. Survivors return in three stages. |
| [4:05:44](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=14744s) | Controlled | [air-combat 5](../../tests/video-air-combat.mjs) | Group 3 CW excluding Malta has 628 aircraft and 41 rated pilots. |
| [4:06:21](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=14781s) | Partial | [air-combat 6](../../tests/video-air-combat.mjs), [air-orders 12](../../tests/video-air-orders.mjs) | Unrated pilots can fly. Unbounded availability remains untested. |
| [4:07:01](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=14821s) | Partial | [air-combat 6](../../tests/video-air-combat.mjs) | Illustration uses controlled pilot roster. Visible skill of every pilot not established. |
| [4:07:31](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=14851s) | Controlled | [air-combat 6](../../tests/video-air-combat.mjs) | Three extra fighters double up and opponents fire once. |
| [4:07:56](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=14876s) | Table or calculation | [air-combat 1](../../tests/video-air-combat.mjs) | Hurricane 4+4 vs Bf 109E 6+0. Maneuver 32 vs 34 reduces +2 to +1. |
| [4:09:43](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=14983s) | Controlled | [air-combat 4](../../tests/video-air-combat.mjs), [air-combat 6](../../tests/video-air-combat.mjs) | Weaker fighter fires first. Leading 6 and 4 guarantee misses. Check boundaries at 13 and 15 separately. |
| [4:10:56](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=15056s) | Controlled | [air-combat 6](../../tests/video-air-combat.mjs) | Three fighter losses each, 18 inconclusive. Later Italian kill on 11 rules out three German kills. CR32 maneuver 25. |
| [4:12:16](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=15136s) | Table or calculation | [air-combat 5](../../tests/video-air-combat.mjs) | Later Hurricane variants and TacAir 8. |
| [4:12:32](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=15152s) | Controlled | [air-combat 6](../../tests/video-air-combat.mjs) | Five pilots lost, one returns. |
| [4:13:26](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=15206s) | Controlled | [air-combat 6](../../tests/video-air-combat.mjs) | Three surviving excess Hurricanes engage three separate bombers. |
| [4:14:36](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=15276s) | Controlled | [air probes 1](../../crates/cna-support/src/air/probes.rs) | Three spare fighters may concentrate on one bomber. It fires back at each while alive. The fighters cannot retarget after a kill. |
| [4:14:54](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=15294s) | Table or calculation | [air-combat 1](../../tests/video-air-combat.mjs) | Hurricane 6 vs bomber 7, maneuver difference seven yields +1 for fighter. |
| [4:15:34](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=15334s) | Controlled | [air-combat 6](../../tests/video-air-combat.mjs) | Second and third attacks each down one bomber. Exact dice unspecified. |
| [4:16:16](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=15376s) | Controlled | [air-combat 6](../../tests/video-air-combat.mjs) | 22 Ju 88Ds reach six Bofors TOE. |
| [4:16:56](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=15416s) | Partial | [air-combat 6](../../tests/video-air-combat.mjs) | Group resolution exercised. Hidden mission and attack order choices remain. |
| [4:17:17](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=15437s) | Controlled | [air-combat 2](../../tests/video-air-combat.mjs), [air-combat 6](../../tests/video-air-combat.mjs) | Six AA points against bomber and fighter groups using F114 A and corrected §46.3. |
| [4:18:23](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=15503s) | Controlled | [air-combat 2](../../tests/video-air-combat.mjs), [air probes 2](../../crates/cna-support/src/air/probes.rs) | Five AA points against bombers and one against fighters fits the correction at 46. Four and two fails. Seven is denied. No split was specified. |
| [4:18:48](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=15528s) | Table or calculation | [air-combat 2](../../tests/video-air-combat.mjs) | 22 and 23 do not shift, 24 does. |
| [4:19:11](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=15551s) | Controlled | [air-combat 6](../../tests/video-air-combat.mjs) | A 46 downs one. EK.3 adds a separate abort and leaves 20 bombing. |
| [4:19:34](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=15574s) | Partial | [air-combat 6](../../tests/video-air-combat.mjs) | Ammo charged twice on default branch. Stacking cap separate. |
| [4:19:41](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=15581s) | Partial | [air-combat 6](../../tests/video-air-combat.mjs) | Abort and continue paths. Omitted route restrictions untested. |
| [4:20:13](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=15613s) | Table or calculation | [air-combat 3](../../tests/video-air-combat.mjs) | 21 × 33 gives 693 bomb points, using the highest combat-unit band. |
| [4:21:18](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=15678s) | Partial | [air-combat 6](../../tests/video-air-combat.mjs) | Bomber pilot treatment checked through ability to launch. |
| [4:21:43](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=15703s) | Partial | [air-combat 6](../../tests/video-air-combat.mjs) | Unrated bomber control. Other exempt roles remain. |
| [4:22:30](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=15750s) | Table or calculation | [air-combat 3](../../tests/video-air-combat.mjs) | Highest band returns four on 15 and seven at the maximum. |
| [4:22:47](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=15767s) | Controlled | [air-combat 6](../../tests/video-air-combat.mjs), [air probes 5](../../crates/cna-support/src/air/probes.rs) | Two eligible Peterhead units fit. A three-target control changes first priority among armour, infantry and guns. |
| [4:23:20](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=15800s) | Controlled | [air-combat 6](../../tests/video-air-combat.mjs) | Both fictional units pinned. |
| [4:23:27](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=15807s) | Controlled | [air-pins 1](../../tests/video-air-pins.mjs), [air-pins 2](../../tests/video-air-pins.mjs) | §41.9 uses the initiative order. If CW goes first, the pin expires for the second half. Otherwise it lasts through the stage. |
| [4:24:09](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=15849s) | Partial | [air-combat 6](../../tests/video-air-combat.mjs), [air-pins 1](../../tests/video-air-pins.mjs), [air-pins 2](../../tests/video-air-pins.mjs) | No direct damage. Half CPA for 1 KRRC with entry and exit denied and both initiative orders checked. Voluntary combat and defence remain. |
| [4:25:52](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=15952s) | Controlled | [air-combat 6](../../tests/video-air-combat.mjs) | Return and refit costs checked against the original bases. |
| [4:26:52](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=16012s) | Controlled | [air-combat 6](../../tests/video-air-combat.mjs) | Squadron refit with controlled dice. |
| [4:27:17](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=16037s) | Controlled | [air-orders 13](../../tests/video-air-orders.mjs) | With a borrowed crew nine of twelve aircraft return, then all three remaining on the next attempt. One store per attempt. |
| [4:27:34](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=16054s) | Controlled | [air-combat 6](../../tests/video-air-combat.mjs) | Bf 109E 1+1 gives 80%, ten of twelve. Each attempt consumes one store. |
| [4:28:06](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=16086s) | Controlled | [air-orders 13](../../tests/video-air-orders.mjs) | A crew with 16 slots services ten refits and eight fills at home. That leaves six repair attempts and eight fills. One occupied facility slot blocks the borrowed crew. |
| [4:28:14](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=16094s) | Controlled | [air-orders 13](../../tests/video-air-orders.mjs), [air probes 3](../../crates/cna-support/src/air/probes.rs) | A captured Bf 109E in CW hands retains the German +1 and incurs another +1 with borrowed support, giving 70% on a die of 1. |
| [4:28:31](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=16111s) | Controlled | [air-orders 14](../../tests/video-air-orders.mjs), [air 2](../../tests/video-air.mjs) | Twenty-four ready aircraft in one hex lose readiness on five. Unaffected sheets and delta terrain are exempt. |
| [4:29:08](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=16148s) | Table or calculation | [air-orders 15](../../tests/video-air-orders.mjs) | Optional §38.39 individual refits yield 26, 21 or 15 successes in 36 dice pairs, reduced to 15, 10 or 6 with another crew. No alternate order tested. |
| [4:29:33](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=16173s) | Controlled | [air-combat 6](../../tests/video-air-combat.mjs) | Ammunition charged on both original and EK.3 abort branches. |
| [4:31:45](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=16305s) | Controlled | [air-orders 16](../../tests/video-air-orders.mjs), [supply 4](../../tests/video-supply.mjs) | Bf 109E patrol from C4414 accepted at 41 hexes, denied at 42. The CR32 still reaches 42. |
| [4:31:56](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=16316s) | Controlled | [air-orders 17](../../tests/video-air-orders.mjs), [air 5](../../tests/video-air.mjs) | Restore an existing airfield from five to six, build a six-slot field and build a three-slot flying boat basin. |
| [4:35:10](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=16510s) | Controlled | [initiative 4](../../tests/video-initiative.mjs), [reserve 4](native-cases.md#case-4) | The phasing player may designate 1 KRRC and 7 Medium. Opposing, duplicate, invalid and supply counters are refused. |
| [4:35:29](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=16529s) | Controlled | [ground 6](../../tests/video-ground.mjs) | Movement follows reserve designation. |
| [4:35:53](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=16553s) | Controlled | [ground 6](../../tests/video-ground.mjs) | Breakdown at movement end, six combat steps then reserve release. |
| [4:36:32](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=16592s) | Controlled | [ground 6](../../tests/video-ground.mjs), [cycle 10](native-cases.md#case-10), [cycle 19](native-cases.md#case-19) | Declining release can end the phase. Ending the segment instead starts another movement cycle with CP retained. |
| [4:38:06](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=16686s) | Controlled | [ground 6](../../tests/video-ground.mjs), [cycle 19](native-cases.md#case-19) | Six combat steps. A second movement cycle opens, with another ZOC declaration. |
| [4:38:50](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=16730s) | Controlled | [ground 6](../../tests/video-ground.mjs) | Controlled GT1 positions, two infantry battalions and two artillery battalions at C3824. |
| [4:39:48](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=16788s) | Partial | [organisation 11](../../tests/video-organisation.mjs), [ground 6](../../tests/video-ground.mjs) | 7 Medium has a regimental name. CW code x gives artillery battalion strength with six 60-pounder points. Size marking on the printed counter remains unverified. |
| [4:39:56](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=16796s) | Controlled | [ground 6](../../tests/video-ground.mjs) | 3 RHA is battalion-equivalent with six 2-pounders despite the spoken company. |
| [4:40:20](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=16820s) | Controlled | [ground 6](../../tests/video-ground.mjs) | Seven A9s oppose an augmented 1st Libyan with nine CV33s. |
| [4:41:19](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=16879s) | Partial | [ground 6](../../tests/video-ground.mjs) | Ratio of 30 to 12 infantry TOE. No actual headcount determined. |
| [4:41:19](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=16879s) | Controlled | [ground 6](../../tests/video-ground.mjs) | C3922 and C3824, with controlled inventories to motorize. |
| [4:41:47](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=16907s) | Controlled | [ground 6](../../tests/video-ground.mjs), [organisation 6](../../tests/video-organisation.mjs) | Six Commonwealth battalions on clear terrain. |
| [4:42:18](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=16938s) | Controlled | [ground 1](../../tests/video-ground.mjs), [ground 6](../../tests/video-ground.mjs), [road 42](native-cases.md#case-42) | Unfinished road priced as track. A fifth point still uses the road rate while a sixth bypasses. |
| [4:43:15](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=16995s) | Controlled | [road 42](native-cases.md#case-42), [road 43](native-cases.md#case-43) | A vehicle may join four points. Add a friendly truck point in convoy and it pays more to enter. Enemy convoy does not fill the road. |
| [4:43:45](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=17025s) | Controlled | [formations 1](../../tests/video-formations.mjs) | The seventh battalion can traverse a full clear hex. It cannot finish there. |
| [4:44:16](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=17056s) | Controlled | [road 41](native-cases.md#case-41), [road 42](native-cases.md#case-42) | A vehicle going around a full road pays more and gains the off-road designation. One unit moving off-road restores room. |
| [4:45:26](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=17126s) | Partial | [ground 6](../../tests/video-ground.mjs) | Six defenders loaded in C3824. Explicit off-road markers unverified. |
| [4:45:33](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=17133s) | Partial | [ground 6](../../tests/video-ground.mjs), [organisation 7](../../tests/video-organisation.mjs) | Augmented 1st Libyan moved together. Its exact stacking margin needs a separate check. |
| [4:46:17](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=17177s) | Table or calculation | [ground 1](../../tests/video-ground.mjs) | Clear hex, slope and escarpment, two steps to enemy contact. |
| [4:46:31](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=17191s) | Controlled | [ground 6](../../tests/video-ground.mjs) | Two-step movement with enforced stop for ZOC. |
| [4:47:24](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=17244s) | Controlled | [ground 6](../../tests/video-ground.mjs) | CP per moved record and combat participant. |
| [4:48:06](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=17286s) | Partial | [supply 8](../../tests/video-supply.mjs), [organisation 2](../../tests/video-organisation.mjs), [ground 6](../../tests/video-ground.mjs) | Denial, attachment and attack costs. Not every action checked. |
| [4:48:23](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=17303s) | Controlled | [formations 6](../../tests/video-formations.mjs) | In a controlled 12-CP march the HQ and unmounted infantry take two DP. The mounted infantry and tanks take none. |
| [4:49:04](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=17344s) | Table or calculation | [ground 1](../../tests/video-ground.mjs) | Mountain 4/6, major city 1/0.5 and clear 2/2. Two clear entries normally cost 4. |
| [4:49:47](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=17387s) | Controlled | [ground 6](../../tests/video-ground.mjs) | Actual unfinished road 1+1. |
| [4:50:12](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=17412s) | Controlled | [formations 6](../../tests/video-formations.mjs), [ground 6](../../tests/video-ground.mjs) | 1st Libyan C3922 through C3822 to C3823. Two of ten CP spent by the infantry, eight remain. |
| [4:51:05](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=17465s) | Partial | [ground 6](../../tests/video-ground.mjs) | Motorization of 30 infantry. Revised cap needs direct exercise. |
| [4:51:20](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=17480s) | Table or calculation | [ground 2](../../tests/video-ground.mjs) | Ten light and 15 medium carry only 20. |
| [4:51:47](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=17507s) | Controlled | [ground 6](../../tests/video-ground.mjs) | CV33 moves under own power. |
| [4:51:54](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=17514s) | Partial | [ground 6](../../tests/video-ground.mjs) | Guns and HQs move together. Integral vehicle restrictions need targeted checks. |
| [4:52:19](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=17539s) | Controlled | [ground 6](../../tests/video-ground.mjs) | F127 A allows AT company to move under own power. |
| [4:53:01](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=17581s) | Controlled | [ground 2](../../tests/video-ground.mjs), [ground 6](../../tests/video-ground.mjs) | Fifteen heavy carry all infantry. Alternative towing capacity checked separately. |
| [4:53:18](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=17598s) | Open | — | Demonstrate 15-CP bottleneck after trucks added. |
| [4:53:26](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=17606s) | Partial | [ground 6](../../tests/video-ground.mjs) | Controlled four ammo for each firing HQ. Original supply differs. |
| [4:53:47](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=17627s) | Controlled | [ground 2](../../tests/video-ground.mjs), [ground 6](../../tests/video-ground.mjs) | Corrected 15 medium hold 60, or 52 if towing. 64 fails. Twenty light carry the other resources. |
| [4:54:23](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=17663s) | Controlled | [ground 6](../../tests/video-ground.mjs) | British infantry mounted before combat. |
| [4:54:30](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=17670s) | Partial | [ground 6](../../tests/video-ground.mjs) | Paid two movement and five combat points. Repeat untested. |
| [4:55:28](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=17728s) | Open | — | Wadi cost versus salt marsh, edge and weather. |
| [4:56:02](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=17762s) | Partial | [ground 1](../../tests/video-ground.mjs) | Slope and escarpment identified. High-ground combat effects remain. |
| [4:56:38](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=17798s) | Open | — | Two successive assaults without excess cost. |
| [4:56:59](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=17819s) | Open | — | Regular repetition within two hexes. |
| [4:57:12](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=17832s) | Open | — | Voluntary excess movement and actual practical limits. |
| [4:59:14](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=17954s) | Open | — | Distance at repeat eligibility window. |

## 5:00 onward

| Cue | Evidence | Test | What the check covers or still needs |
| --- | --- | --- | --- |
| [5:00:03](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=18003s) | Partial | [reserve 5](native-cases.md#case-5), [reserve 6](native-cases.md#case-6) | First or later release by order. Explicit distance exemption remains. |
| [5:00:43](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=18043s) | Controlled | [reserve 5](native-cases.md#case-5), [reserve 6](native-cases.md#case-6) | Reserve I may shift one hex for free and becomes II if unused at first release. |
| [5:01:15](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=18075s) | Controlled | [reserve 7](native-cases.md#case-7), [segment 9](native-cases.md#case-9) | 11 Hussars with three CP left can spend three, while five is denied. 1 KRRC cannot make a second assault after release. |
| [5:01:53](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=18113s) | Partial | [reserve 6](native-cases.md#case-6), [reserve 7](native-cases.md#case-7), [segment 8](native-cases.md#case-8) | 1 RNF has four of eight CPA after release from II. Splitting the assault is denied. Assault DP checked, voluntary fire penalties remain. |
| [5:03:05](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=18185s) | Controlled | [ground 2](../../tests/video-ground.mjs), [ground 6](../../tests/video-ground.mjs) | Use 15 heavy, corrected 15 medium and 20 light. |
| [5:03:22](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=18202s) | Controlled | [ground 6](../../tests/video-ground.mjs) | CV33 45 fuel falls to 36 after two steps. |
| [5:04:19](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=18259s) | Controlled | [ground 3](../../tests/video-ground.mjs), [ground 6](../../tests/video-ground.mjs) | Every truck burns one from 6 or 8 capacity. |
| [5:04:49](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=18289s) | Open | — | Refuel from cargo, siphoning and no foot fuel charge. |
| [5:05:32](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=18332s) | Controlled | [ground 6](../../tests/video-ground.mjs), [air-pins 2](../../tests/video-air-pins.mjs) | C3823 entrant stops. An existing contact at C3921 costs two extra CP to break in a separate controlled copy. |
| [5:06:05](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=18365s) | Controlled | [zoc 44](native-cases.md#case-44) | §10.11 requires more than one combat SP and at least ten raw defence. A single 11 Hussars battalion with 24 defence is insufficient, C3922 with 30 defence qualifies. |
| [5:06:31](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=18391s) | Open | — | Compulsory attack, holding barrage or three-hex retreat. |
| [5:06:54](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=18414s) | Controlled | [zoc 45](native-cases.md#case-45) | Control does not reach C4022 at sea from C3922. The escarpment C4020–C4121 blocks it too. |
| [5:07:02](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=18422s) | Partial | [ground 6](../../tests/video-ground.mjs) | C3823 entrant fights. Disengagement in repeat remains. |
| [5:07:21](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=18441s) | Partial | [ground 6](../../tests/video-ground.mjs) | All six can react. Withdrawal cost not exercised. |
| [5:07:53](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=18473s) | Open | — | Engaged versus ordinary contact. |
| [5:08:09](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=18489s) | Partial | [ground 6](../../tests/video-ground.mjs) | Reaction and pre-assault withdrawal are separate. Compare costs. |
| [5:08:20](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=18500s) | Open | — | Repeated reaction eligibility. |
| [5:08:45](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=18525s) | Open | — | Separate XXI(L) blocking approach. |
| [5:09:00](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=18540s) | Controlled | [ground 6](../../tests/video-ground.mjs) | CW explicitly declines reaction. |
| [5:09:36](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=18576s) | Controlled | [rail 1](../../tests/video-rail.mjs) | The service rejects every printed B-sheet rail edge with two endpoints. |
| [5:09:52](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=18592s) | Partial | [rail 1](../../tests/video-rail.mjs), [rail 18](native-cases.md#case-18) | Alexandria to Mersa Matruh is open. An unfinished eastern extension is unavailable until built. Separate CP treatment remains. |
| [5:10:15](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=18615s) | Controlled | [rail 4](../../tests/video-rail.mjs) | Only the 10th and 13th NZ railway companies may extend at the supplied D3615 railhead. One store, one rested stage. |
| [5:10:41](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=18641s) | Controlled | [rail 4](../../tests/video-rail.mjs) | CW and Axis general engineers may repair a damaged rail hex in one rested stage for one store. |
| [5:10:56](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=18656s) | Controlled | [rail 2](../../tests/video-rail.mjs), [rail 12](native-cases.md#case-12), [rail 13](native-cases.md#case-13), [rail 17](native-cases.md#case-17) | The full line connects in a single lift. 1 KRRC rides free unless CP was already spent. Skipping a hex is denied. |
| [5:11:21](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=18681s) | Controlled | [rail 2](../../tests/video-rail.mjs), [rail 13](native-cases.md#case-13), [rail 14](native-cases.md#case-14), [rail 15](native-cases.md#case-15), [rail 16](native-cases.md#case-16) | Two SP accepted, three denied including at stops. One stack per direction. A battalion can leave while supplies board. |
| [5:12:10](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=18730s) | Controlled | [rail 3](../../tests/video-rail.mjs), [rail 5](../../tests/video-rail.mjs), [rail 11](native-cases.md#case-11) | The Axis can use captured rail. F206 A puts freight in the truck convoy phase in each stage. One troop SP requires capacity for 900 tons. |
| [5:12:36](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=18756s) | Partial | [rail 3](../../tests/video-rail.mjs), [rail 5](../../tests/video-rail.mjs) | Five connected hexes required. 250 stores plus 100 fuel buy 300 tons of capacity. Losing one of five destroys it. Overseas delivery to the railhead remains. |
| [5:13:53](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=18833s) | Partial | [ground 6](../../tests/video-ground.mjs), [breakdown 28](native-cases.md#case-28), [breakdown 29](native-cases.md#case-29) | CV33 and truck, armoured car and recce checks. A camel is exempt. Motorcycle and self-propelled gun examples remain. |
| [5:14:07](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=18847s) | Open | — | Repeated movement accumulates BP and checks. |
| [5:15:05](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=18905s) | Controlled | [ground 3](../../tests/video-ground.mjs), [ground 6](../../tests/video-ground.mjs) | Two unfinished-road steps give 4 BP on CV33. |
| [5:16:06](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=18966s) | Partial | [ground 3](../../tests/video-ground.mjs) | A 4 shifts two columns right. Lower threshold needs denial test. |
| [5:16:36](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=18996s) | Partial | [breakdown 30](native-cases.md#case-30) | Sandstorm exposure records six of eight movement CP. Exact shifted result and the separate heat and rain cases remain. |
| [5:16:55](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=19015s) | Controlled | [ground 3](../../tests/video-ground.mjs), [ground 6](../../tests/video-ground.mjs) | Normal d66 33 at 10% leaves one of nine broken. |
| [5:17:30](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=19050s) | Table or calculation | [ground 3](../../tests/video-ground.mjs) | 25% would break three. |
| [5:17:39](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=19059s) | Controlled | [ground 3](../../tests/video-ground.mjs), [ground 6](../../tests/video-ground.mjs) | F152 unresolved. Four and six light-truck BP both avoid losses under 2L. |
| [5:18:25](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=19105s) | Controlled | [ground 6](../../tests/video-ground.mjs) | Eight CV33 remain, one at C3823 for repair. |
| [5:19:07](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=19147s) | Partial | [breakdown 31](native-cases.md#case-31), [repair 32](native-cases.md#case-32) | Mark VI Light wrecks captured and towed. A separate control credits repaired captured equipment. Return to combat remains. |
| [5:19:15](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=19155s) | Controlled | [repair 33](native-cases.md#case-33), [workshop 36](native-cases.md#case-36), [workshop 37](native-cases.md#case-37) | Field repair is available for broken tanks. A qualified mobile recovery squadron is an exception to the ordinary facility requirement for destroyed tanks. |
| [5:19:41](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=19181s) | Partial | [facility 39](native-cases.md#case-39), [facility 40](native-cases.md#case-40) | R-099 gives scenario lists precedence. Graziani gives Alexandria a major shop, Mersa Matruh a temporary and Cairo none. Off-map Tripoli tank handling and temporary construction remain. |
| [5:19:48](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=19188s) | Controlled | [ground 6](../../tests/video-ground.mjs), [repair 32](native-cases.md#case-32) | A repaired CV33 becomes one CV33 point at the site. A separate captured repair converts a tank to captured equipment and one armoured car to two captured recce points. |
| [5:20:19](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=19219s) | Controlled | [ground 3](../../tests/video-ground.mjs), [ground 6](../../tests/video-ground.mjs), [repair 33](native-cases.md#case-33), [repair 34](native-cases.md#case-34) | A tank field attempt consumes one fuel. Temporary repair costs one fuel and one store. Field repairs for armoured cars and trucks use point columns and no fuel. |
| [5:20:36](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=19236s) | Controlled | [ground 3](../../tests/video-ground.mjs), [ground 6](../../tests/video-ground.mjs) | One CV33 repairs on 1–4 at the controlled temporary facility. The recovered tank returns its four fuel to the dump. Misses leave the fuel on the wreck. |
| [5:21:00](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=19260s) | Controlled | [repair 35](native-cases.md#case-35), [workshop 36](native-cases.md#case-36), [workshop 37](native-cases.md#case-37), [workshop 38](native-cases.md#case-38) | Three CW recovery squadrons and one German. German crew accepts German tanks only, CW crew rejects captured tanks. Separate German and Italian truck rolls. |
| [5:21:31](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=19291s) | Controlled | [ground 6](../../tests/video-ground.mjs) | Defer repair until the later phase. |
| [5:22:13](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=19333s) | Controlled | [ground 6](../../tests/video-ground.mjs) | Six ordered steps from gun positions through assault. |
| [5:22:55](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=19375s) | Controlled | [ground 6](../../tests/video-ground.mjs) | Both sides place guns, pool forward fire and separate rear fire. No repeat. |
| [5:24:36](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=19476s) | Partial | [ground 6](../../tests/video-ground.mjs) | Italian same-hex pooling accepted. Adjacent-hex denial needed. |
| [5:25:00](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=19500s) | Controlled | [ground 6](../../tests/video-ground.mjs) | Forward units pay gun losses while supplied rear guns remain. |
| [5:25:53](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=19553s) | Open | — | Mid-segment repositioning denial. |
| [5:26:01](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=19561s) | Controlled | [ground 6](../../tests/video-ground.mjs) | Four Italian gun records. |
| [5:26:17](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=19577s) | Partial | [ground 6](../../tests/video-ground.mjs) | Aresca HQ survives TOE loss. Regimental gun case remains. |
| [5:26:35](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=19595s) | Controlled | [ground 4](../../tests/video-ground.mjs), [ground 6](../../tests/video-ground.mjs) | Six 75/27, two 47/32 and two single 65/17 guns. |
| [5:27:33](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=19653s) | Controlled | [ground 4](../../tests/video-ground.mjs), [ground 6](../../tests/video-ground.mjs) | Eight forward artillery points plus two AT. CW batteries and six 2-pounders checked. |
| [5:28:45](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=19725s) | Controlled | [ground 6](../../tests/video-ground.mjs) | 3 RHA forward. 4 RHA and 7 Medium rear. |
| [5:29:10](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=19750s) | Controlled | [ground 6](../../tests/video-ground.mjs) | Gun positions and barrage orders remain sealed until both sides submit. |
| [5:29:37](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=19777s) | Partial | [ground 6](../../tests/video-ground.mjs) | Infantry slots checked. Full class counts, two armed HQs and excluded HQ need assertions. |
| [5:32:06](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=19926s) | Partial | [ground 6](../../tests/video-ground.mjs) | Blind target orders tested. Prior identification exception remains. |
| [5:32:32](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=19952s) | Table or calculation | [ground 4](../../tests/video-ground.mjs) | Pool raw strength before conversion. |
| [5:33:52](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=20032s) | Table or calculation | [ground 4](../../tests/video-ground.mjs) | Multiply TOE by factor. |
| [5:34:23](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=20063s) | Table or calculation | [ground 4](../../tests/video-ground.mjs) | Divide total by ten. |
| [5:35:17](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=20117s) | Open | — | Brigade attachment and the status of §15.55. |
| [5:36:21](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=20181s) | Table or calculation | [ground 4](../../tests/video-ground.mjs) | Round after division. |
| [5:36:45](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=20205s) | Controlled | [ground 4](../../tests/video-ground.mjs), [ground 6](../../tests/video-ground.mjs) | Exclude AT. Six guns yield 36 raw or 4 actual. Both HQs bring it to 46 or 5. |
| [5:37:57](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=20277s) | Open | — | Alternative splitting fire by TOE. |
| [5:38:22](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=20302s) | Controlled | [ground 4](../../tests/video-ground.mjs), [ground 6](../../tests/video-ground.mjs) | 72 becomes seven and 48 becomes five, resolved separately. |
| [5:39:11](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=20351s) | Controlled | [ground 6](../../tests/video-ground.mjs) | Controlled 62 pins KRRC, 46 pins IX and 32 leaves X unaffected. |
| [5:40:46](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=20446s) | Controlled | [ground 6](../../tests/video-ground.mjs) | KRRC cannot withdraw voluntarily. Five Axis and one CW infantry battalion fight. |
| [5:41:38](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=20498s) | Open | — | Barrage losses plus pin before assault. |
| [5:42:02](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=20522s) | Controlled | [ground 6](../../tests/video-ground.mjs) | Three collateral rolls, no truck losses. |
| [5:42:33](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=20553s) | Open | — | Truck loss when infantry also take casualties. |
| [5:42:50](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=20570s) | Controlled | [ground 6](../../tests/video-ground.mjs) | Four ammo per point gives 32 including HQs and 48 CW. No terrain adjustment. |
| [5:43:51](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=20631s) | Partial | [ground 6](../../tests/video-ground.mjs) | Pin denial exercised. Cohesion limit remains. |
| [5:44:15](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=20655s) | Controlled | [ground 6](../../tests/video-ground.mjs) | Commonwealth remains in place. |
| [5:45:02](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=20702s) | Open | — | Reversed pinned IX case and attached formation withdrawal under F113 and F151. |
| [5:47:55](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=20875s) | Controlled | [ground 6](../../tests/video-ground.mjs) | 25 infantry, eight CV33s after breakdown and forward guns before anti-armour. |
| [5:49:09](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=20949s) | Partial | [ground 4](../../tests/video-ground.mjs) | Weapon footnote verified. Test GT62 and GT63 separately. |
| [5:50:36](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=21036s) | Controlled | [ground 6](../../tests/video-ground.mjs) | Commit eight Axis artillery points, CW Guards and A9s. Both AT units fire first. |
| [5:52:42](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=21162s) | Controlled | [ground 4](../../tests/video-ground.mjs), [ground 6](../../tests/video-ground.mjs) | CV33 has no AT rating. Assign its eight points to assault. |
| [5:53:53](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=21233s) | Partial | [ground 6](../../tests/video-ground.mjs) | Sealed assignments tested. Other information boundaries remain. |
| [5:54:13](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=21253s) | Open | — | Probe threshold under half and contact costs. |
| [5:54:50](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=21290s) | Controlled | [ground 6](../../tests/video-ground.mjs) | Full assault chosen. |
| [5:55:28](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=21328s) | Partial | [ground 6](../../tests/video-ground.mjs) | Both AT units target armour. Gun-only target denial remains. |
| [5:55:51](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=21351s) | Controlled | [ground 6](../../tests/video-ground.mjs) | Later forward gun losses. |
| [5:56:10](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=21370s) | Table or calculation | [ground 4](../../tests/video-ground.mjs) | Tank protection one each, A9 and CV33 fire factors. |
| [5:56:45](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=21405s) | Controlled | [ground 4](../../tests/video-ground.mjs), [ground 6](../../tests/video-ground.mjs) | Six 2-pounders at four give 24 or two. A 42 removes three of eight CV33s. |
| [5:58:34](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=21514s) | Table or calculation | [ground 4](../../tests/video-ground.mjs) | M14/41 protection three would absorb the hit with one point. |
| [5:58:56](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=21536s) | Controlled | [ground 4](../../tests/video-ground.mjs), [ground 6](../../tests/video-ground.mjs) | Return fire of two 47/32s at four gives eight or one. A 24 misses. |
| [5:59:13](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=21553s) | Controlled | [ground 6](../../tests/video-ground.mjs) | Three destroyed and one broken recorded at C3823. |

## 6:00 onward

| Cue | Evidence | Test | What the check covers or still needs |
| --- | --- | --- | --- |
| [6:00:14](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=21614s) | Table or calculation | [ground 5](../../tests/video-ground.mjs) | Both sides use final attacker differential. |
| [6:01:25](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=21685s) | Controlled | [ground 6](../../tests/video-ground.mjs) | Five Axis infantry, eight guns and five tank points against Guards and seven A9s. |
| [6:02:34](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=21754s) | Controlled | [ground 5](../../tests/video-ground.mjs), [ground 6](../../tests/video-ground.mjs) | 25+8+5 gives 38 against 12+21 for 33. |
| [6:04:08](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=21848s) | Table or calculation | [ground 5](../../tests/video-ground.mjs) | Without the pin, KRRC adds 12 for 45 and five. |
| [6:04:27](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=21867s) | Controlled | [ground 5](../../tests/video-ground.mjs), [ground 6](../../tests/video-ground.mjs) | Six infantry cannot support seven tanks. Reduce three to two. |
| [6:05:15](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=21915s) | Table or calculation | [ground 5](../../tests/video-ground.mjs) | Twelve infantry support seven tanks without penalty. |
| [6:05:33](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=21933s) | Controlled | [ground 6](../../tests/video-ground.mjs) | Voluntary withdrawal declined. |
| [6:06:39](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=21999s) | Controlled | [ground 6](../../tests/video-ground.mjs) | 1st Libyan morale −2. |
| [6:06:47](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=22007s) | Partial | [ground 6](../../tests/video-ground.mjs), [training 1](../../tests/video-training.mjs) | Training alters morale and victory changes cohesion. |
| [6:07:47](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=22067s) | Open | — | Modified morale clamped at ±3. |
| [6:08:05](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=22085s) | Controlled | [ground 6](../../tests/video-ground.mjs) | Participants at +3 while other components remain at zero. |
| [6:08:30](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=22110s) | Open | — | Largest and average cohesion with mixed levels. |
| [6:08:40](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=22120s) | Open | — | Excess CP penalty before battle and inactivity gains. |
| [6:09:20](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=22160s) | Controlled | [ground 5](../../tests/video-ground.mjs), [ground 6](../../tests/video-ground.mjs) | Zero cohesion. Controlled 32 and 25 give neither side a modifier. |
| [6:10:06](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=22206s) | Controlled | [ground 6](../../tests/video-ground.mjs) | Basic +2 without terrain adjustment. |
| [6:10:41](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=22241s) | Controlled | [ground 6](../../tests/video-ground.mjs), [formations 7](../../tests/video-formations.mjs) | In a separate tank-only control an attached XXI(L) uses 1st Libyan morale −2. Detached it uses zero. The same rolls change the shift from −6 to −4 and cause one defender loss. |
| [6:11:12](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=22272s) | Partial | [ground 6](../../tests/video-ground.mjs) | Guards +1 and 1 RTR +2. Final shifts match −4 morale and +4 size, components not individually emitted. |
| [6:12:16](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=22336s) | Open | — | Shell formation size adjustment. |
| [6:13:04](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=22384s) | Controlled | [ground 5](../../tests/video-ground.mjs), [ground 6](../../tests/video-ground.mjs) | Division versus battalion adds four. Net shift zero. |
| [6:13:37](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=22417s) | Controlled | [ground 6](../../tests/video-ground.mjs) | Final +2 and rolls 34/42. Attacker loses 5%. |
| [6:14:10](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=22450s) | Table or calculation | [ground 5](../../tests/video-ground.mjs) | Sum seven misses the engagement threshold of nine. |
| [6:15:15](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=22515s) | Controlled | [ground 6](../../tests/video-ground.mjs) | Defender loses 5%. |
| [6:15:29](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=22529s) | Table or calculation | [ground 5](../../tests/video-ground.mjs) | Defender 11 would inflict 25% and capture. |
| [6:15:36](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=22536s) | Controlled | [ground 6](../../tests/video-ground.mjs) | Defender sum six orders one hex, no prisoners. |
| [6:15:45](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=22545s) | Open | — | §15.74 simultaneous retreat and engagement. |
| [6:15:53](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=22553s) | Partial | [ground 6](../../tests/video-ground.mjs) | One CP and fuel charged on withdrawal. Refusal surcharge remains. |
| [6:16:20](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=22580s) | Controlled | [ground 6](../../tests/video-ground.mjs) | Pinned KRRC retreats with all six units. |
| [6:17:00](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=22620s) | Controlled | [ground 6](../../tests/video-ground.mjs) | Commonwealth supplied and depleted controls. |
| [6:17:08](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=22628s) | Table or calculation | [ground 5](../../tests/video-ground.mjs), [ground 6](../../tests/video-ground.mjs) | Spoken 51 excludes AT and uses five surviving tanks. 64 less 16 leaves 48 only on the hypothetical cargo. |
| [6:18:11](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=22691s) | Controlled | [ground 6](../../tests/video-ground.mjs) | Defender cohesion stays zero. Only participating attackers earn +3. |
| [6:18:49](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=22729s) | Controlled | [ground 5](../../tests/video-ground.mjs), [ground 6](../../tests/video-ground.mjs) | Defender 45 rounds down to two. Attacker 38 rounds up to two. Counting pinned IX would give three. |
| [6:19:41](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=22781s) | Controlled | [ground 6](../../tests/video-ground.mjs) | F118 A and F119 A add vulnerability losses including AT. One gun point lost on each side. |
| [6:21:30](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=22890s) | Partial | [ground 6](../../tests/video-ground.mjs) | Selected 75/27 vulnerability four halved to two. 65/17 control remains. |
| [6:21:45](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=22905s) | Controlled | [ground 6](../../tests/video-ground.mjs) | 3 Coldstream Guards lose one TOE to absorb two points. 3 RHA also loses a gun. |
| [6:21:55](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=22915s) | Controlled | [ground 6](../../tests/video-ground.mjs) | IX ineligible. Take two infantry points from VIII and one artillery point. |
| [6:23:08](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=22988s) | Open | — | Infantry surrender creates one prisoner per TOE. |
| [6:23:23](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=23003s) | Partial | [prisoners 1](../../tests/video-prisoners.mjs) | Guards tested. Feeding and shipping need separate checks. |
| [6:23:42](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=23022s) | Open | — | Guard supplies. |
| [6:24:01](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=23041s) | Partial | [prisoners 2](../../tests/video-prisoners.mjs) | Exactly 40 allowed and 41 rejected. Camp marker and departure remain. |
| [6:24:17](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=23057s) | Controlled | [prisoners 1](../../tests/video-prisoners.mjs) | One KRRC TOE creates a single guard with CPA 10. |
| [6:24:26](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=23066s) | Partial | [prisoners 1](../../tests/video-prisoners.mjs) | One guard holds 40 or marches five under E-029. Its combat ratings remain. |
| [6:24:43](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=23083s) | Controlled | [prisoners 1](../../tests/video-prisoners.mjs), [prisoners 3](../../tests/video-prisoners.mjs), [supply 22](../../tests/video-supply.mjs) | Eleven CW escapees rejoin, then a controlled intake returns all eleven to training in the same stage four turns later. |
| [6:25:00](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=23100s) | Controlled | [prisoners 3](../../tests/video-prisoners.mjs) | Dry 40 lose four, dry 19 lose two, eleven rejoin without losses. |
| [6:25:17](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=23117s) | Open | — | §28.24 conduct restriction. Intent cannot be inferred from ordinary guard orders. |
| [6:26:56](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=23216s) | Open | — | Repeat movement after qualifying reserve release. |
| [6:27:13](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=23233s) | Controlled | [ground 6](../../tests/video-ground.mjs) | Decline release, advance to truck convoy. |
| [6:28:22](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=23302s) | Controlled | [ground 6](../../tests/video-ground.mjs), [prisoners 1](../../tests/video-prisoners.mjs), [supply 13](../../tests/video-supply.mjs) | Convoy movement and guard orders. |
| [6:28:39](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=23319s) | Controlled | [ground 6](../../tests/video-ground.mjs), [rail 3](../../tests/video-rail.mjs), [rail 11](native-cases.md#case-11) | The ordinary CW railway step is skipped by Axis here. On a held section with enough stock the Axis can run a train. |
| [6:29:07](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=23347s) | Controlled | [ground 6](../../tests/video-ground.mjs) | Tow the broken CV33 from C3823 to a controlled workshop at C3822. §22.31 rejects immediate repair without changing the save. |
| [6:29:58](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=23398s) | Controlled | [ground 6](../../tests/video-ground.mjs) | F59 A bars Axis patrol after assault even by uninvolved Aresca. The actual phase is skipped. |
| [6:30:26](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=23426s) | Controlled | [ground 6](../../tests/video-ground.mjs) | C3919 out of range. In the controlled C3822 position pay one ammo and two fuel. |
| [6:30:41](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=23441s) | Controlled | [ground 6](../../tests/video-ground.mjs) | F126 A captures lone CV33 on 4. Aresca remains at zero. A real recce 4 survives. |
| [6:31:35](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=23495s) | Controlled | [ground 6](../../tests/video-ground.mjs) | One surviving point and a 4 expose one battalion. |
| [6:32:00](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=23520s) | Open | — | Two per origin, three per destination. All units reported on six with three survivors. |
| [6:32:15](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=23535s) | Controlled | [ground 6](../../tests/video-ground.mjs) | Report five actual Guards TOE as seven motorized. Eight refused. |
| [6:32:39](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=23559s) | Open | — | Previously known units may be excluded. |
| [6:32:53](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=23573s) | Controlled | [ground 6](../../tests/video-ground.mjs) | Objective 3 causes no loss. A 6 instead costs one point. |
| [6:34:12](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=23652s) | Open | — | Dummy construction at ten stores and limit of three. |
| [6:34:24](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=23664s) | Controlled | [ground 6](../../tests/video-ground.mjs) | Preplaced dummy reports 4 RTR with 1,300,000 TOE, using hypothetical later unit elsewhere. |
| [6:34:56](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=23696s) | Open | — | Dummy removal in combat. |
| [6:35:44](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=23744s) | Native scenario | [calendar-orders 2](../../tests/video-calendar-orders.mjs), [calendar-orders 3](../../tests/video-calendar-orders.mjs) | The second and third stages repeat both halves. |
| [6:35:51](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=23751s) | Controlled | [calendar-orders 2](../../tests/video-calendar-orders.mjs), [calendar-orders 4](../../tests/video-calendar-orders.mjs) | A20 stays away for three stages, returns and restores eight of twelve aircraft. |
| [6:36:31](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=23791s) | Native scenario | [calendar-orders 2](../../tests/video-calendar-orders.mjs), [calendar-orders 3](../../tests/video-calendar-orders.mjs), [opening 2](../../tests/video-opening.mjs) | Both systems cross from turn one to two. The separate final campaign decision ends play. |
| [6:43:09](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=24189s) | Native scenario | [raiders 1](../../tests/video-raiders.mjs) | Both DSA and LRDG use the raider class and have CPA 50. |
| [6:43:25](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=24205s) | Partial | [raiders 1](../../tests/video-raiders.mjs), [raiders 6](../../tests/video-raiders.mjs) | Recruitment is visible until movement starts. Airfield, truck, aircraft and dump strikes still need trials. |
| [6:44:05](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=24245s) | Native scenario | [raiders 1](../../tests/video-raiders.mjs) | Two CW units consume two TOE, Italy is refused and a single DSA is allowed. |
| [6:44:21](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=24261s) | Controlled | [raiders 2](../../tests/video-raiders.mjs) | A CW raider is accepted in the commander hex, a distant unit and ordinary cavalry are refused. |
| [6:44:59](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=24299s) | Partial | [raiders 4](../../tests/video-raiders.mjs) | Same-hex escort gains five CPA. Morale +1 is in the commander data and still needs combat verification. |
| [6:45:07](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=24307s) | Controlled | [raiders 4](../../tests/video-raiders.mjs) | Recall on twelve, rating three and return on ten give different initiative holders at 3 vs 3. |
| [6:45:49](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=24349s) | Controlled | [raiders 2](../../tests/video-raiders.mjs) | Same-hex attempt costs ten CP. Printed 27.54 is §27.92 in the supplied rules. |
| [6:46:17](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=24377s) | Controlled | [raiders 2](../../tests/video-raiders.mjs), [raiders 3](../../tests/video-raiders.mjs) | Four attempts in a campaign, one in Operation Crusader. Excess orders are refused. |
| [6:46:26](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=24386s) | Controlled | [raiders 2](../../tests/video-raiders.mjs) | Two temporarily pins Axis initiative through GT59 at GT57. |
| [6:46:43](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=24403s) | Controlled | [raiders 2](../../tests/video-raiders.mjs) | Four has no extra effect. |
| [6:46:50](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=24410s) | Controlled | [raiders 2](../../tests/video-raiders.mjs) | Ten has no extra effect. |
| [6:47:02](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=24422s) | Controlled | [raiders 2](../../tests/video-raiders.mjs) | Twelve removes Rommel. |
| [6:47:17](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=24437s) | Controlled | [raiders 2](../../tests/video-raiders.mjs) | Check the other sums, guard exception and exhausting all fifty CP. |
| [6:47:17](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=24437s) | Table or calculation | [raiders 5](../../tests/video-raiders.mjs) | Optional §27.65 changes eleven into twelve. No family input in the native order. |
| [6:49:14](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=24554s) | Partial | [raiders 5](../../tests/video-raiders.mjs), [air probes 4](../../crates/cna-support/src/air/probes.rs) | Both units rate as battalions. Three stages of supply from an air or sea arrival tested on a saved landing record. Behind-lines delivery remains. |
