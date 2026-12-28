# Replaying the Italian opening

**A legal move can leave an illegal stack at the end of the segment.** The first four Axis routes played in R all reached their destinations in Sandfront. Ending movement then failed under §9.14 at C3919 with 11 stacking points against a ceiling of six. The test retains the refusal and checks that it leaves the save unchanged. No correction, rerouting or die selection is applied.

## Reproduce

Run from the repository root with the matching desktop engine. Evidence used game 06546563e6abb51d8809f497dbdfa376d3918435 with WASM SHA256 b7f9a24858e0378d8c5be58853c3a8a87c3c006611fc0679b21d73b03e6e2a86. The [test](../../tests/replay-parity.mjs) uses [recorded measurements](opening.json) offline. Set SANDFRONT_RULES to a clean checkout at 3a7317f801a2e5466500f9679fcfa5083a1d14fc and optionally RSCRIPT to the executable to regenerate in memory and compare the entire result.

~~~powershell
node --test tests/replay-parity.mjs
node --test tests/video-brevity.mjs tests/video-scenario-replays.mjs
Get-Content audit/2026-12-28-replay/decisions.jsonl | node audit/2026-12-28-replay/choices.mjs italian-campaign 1
~~~

The last command replays six original choices made here from the available menus. For interactive play, run the node command alone. Each JSON line of output is the current brief. Return one JSON object with its side, numeric ply and one id from legal, for example `{"side":"axis","ply":56,"id":"first-axis"}`. Stop on a refusal. A choice ID can change meaning across builds or seats. Use the same seed, deployment and build, and keep the two commanders' briefs separate. There is no model service, authentication or automatic fallback. The CLI is for a trusted local operator. The exported choose function also accepts a locally constructed game. It exposes the ordinary command shortlist, which is smaller than the legal order space.

The final order in this run seeks C3821 with 1st Libyan Infantry HQ. Only the first step to C3921 completes before control passes to the Commonwealth at ply 62. The test checks the route description, reaction, position and exact save round trip. It also checks stale, wrong-side, unknown and mixed replies and a batch spanning opposing seats. This run is independent of the R routes.

## Paired evidence and limits

[Oracle](oracle.R) records function entry and movement arguments without wrapping the dice stack. It runs the supplied Italian Campaign script with live dice, setup and play seeds 1, a 20-move limit and one stage. Four rows came due, one completed and three stayed open. One of two checkpoints was met. There were nine played routes and two recorded decisions to issue no order. These are R results only.

Sandfront uses automatic deployment, Axis first, Land Game supply and native random draws. The comparison uses the same named units, initial hexes and ordered paths, dropping the origin in native commands. It declines offered reactions. R manually assigns setup trucks and records off-road exceptions on two paths. Native road handling is automatic and abstract supply ignores the road limit per [road.rs](../../crates/cna-game/src/road.rs). A shared numeric seed does not synchronize these engines.

| R order row | Actual desktop observation |
| --- | --- |
| 1 | No R order. A separate fork accepted the adjacent Sollum request and interrupted it. It never enters the Axis sequence. |
| 2 | Cirene, Maletti and Marmarica reached C3921, C3919 and C4121. R did not request a move for the other HQ already within tolerance. |
| 3 | 1st CCNN reached C4019. The blocked segment prevents a joint stage comparison. |
| 4 | In a fresh run with Axis movement declined, guns kept back, barrage held and forces committed, Coldstream and KRRC reached C3927. Both artillery moves were refused for fuel under §32.22. |
| 5 | In that same separate run RNF faced a 17 CP path against a 12 CP ceiling under §8.1x. R issued no order to 3rd RHA. The CW movement segment could end. |

These observations do not isolate a rules defect. Different setup, motorization, stacking and supply treatment need controlled comparisons before changing the engine. Neither the independent CW sequence nor the menu demonstration repairs the Axis block.

## All 41 replay functions

The test compares the disjoint name sets against [the inventory](../2026-12-28-functions/changes.csv). A hit means R entered that function. It does not establish branch coverage or native equivalence.

| R evidence | Functions | Desktop coverage |
| --- | --- | --- |
| Opening | history_script, reenact_game, history_player, reenactment_journal, script_setup | Scenario deployment and ordinary turns work. No importer for the R history folder or equivalent scripted truck setup was exercised. |
| Opening | ask_key, row_units, in_play, place_hex, script_stage, open_rows, supersede_moves, script_orders | Explicit identities, ordered paths and phase checks only. No general dependency, tolerance or supersession interpreter. Entry into supersede_moves need not supersede any row. |
| Opening | way_towards, supply_follows, reenact_order, reenact_move, note_order | Native move acceptance, interruption, fuel and movement limits tested. No automatic escort, path planner equivalence or proof a supply order fired. |
| Opening | dice_reader, dice_site, draw_dice, roll_d6, roll_d66 | Live native events and deterministic reload. No cross-engine random stream match. |
| Opening | close_row, settle_script, reenactment_measures, reenactment | R stage measures captured. Native game cannot complete that joint route sequence unchanged. |
| Separate live R encounter | reenact_barrage, reenact_assault, assault_outcome, outcome_met, branch, add_withdrawal | Battery fired and the defence held against a scout. The failed assault queued a withdrawal for stage 2. It did not execute. Native combat is separately playable in The Last Chance. No matched encounter or automatic withdrawal tree. |
| Separate controls | rides_along, roll_2d6 | R negative attachment check and three sums after combat. Native equivalence untested. |
| Reviewed only | fix_weather, note_override, played_at, search_assault, outcome_score, try_order | Scripted weather, candidate trials, scoring and override records excluded from live play. No outcome selection was added. |

The separate R encounter uses a small custom map and relaxed scenario setup. The local [Brevity exercise](../../tests/video-brevity.mjs) independently validates three narrated stack movements and fuel debits in a controlled GT32 position. Its four dice pairs lack enough information to infer damage. [Scenario checks](../../tests/video-scenario-replays.mjs) cover nine starts and play all three stages of The Last Chance. They cover only selected decisions from the broader historical record.

## Isolating the opening differences

The first divergence comes before movement. Auto-deployment puts five optional artillery counters in C3919 with Aresca. The R setup leaves only one stacking point there and Maletti brings five. Replaying the five measured artillery placements via legal Place orders clears §9.14 and reaches Commonwealth movement. Both sides withhold at force assignment to avoid adding a discretionary assault. The two CW fuel refusals and RNF movement ceiling persist.

In a second, explicitly custom setup, one additional fully loaded CW supply unit at Halfaya represents the 30 medium trucks allocated by the supplied R setup under §59.66. Ordinary Italian Campaign deployment has no equivalent placement for the extra unit. The native commander motorises three priority units and then RNF. The guns complete their routes and the supply unit has 57 fuel remaining in both engines. RNF now fails §32.22. Live R also sees no supply source in range, but RNF has three starting fuel on its own trucks and spends one. No stationary counter substitutes for this load. The native control reaches stage two with eight successful routes and the refusal recorded.
