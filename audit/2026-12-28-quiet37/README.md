# Finish assaults when only the transition is left

A new combined solo game already deploys both armies. The player keeps the initiative choice, movement, attacks, retreats and whether to begin another movement cycle. The [start screen](../../land/src/StartScreen.svelte) requests deployment and the [local command settings](../../land/src/local-command.ts) give the human side staff support. The [handover audit](../2026-12-28-staff34/README.md) explains the other stops.

This round isolates the extra **Finish assaults** click after the last target. An empty combat panel is insufficient proof that play can advance. The [native routine](../../crates/cna-game/src/combat/segment.rs) still checks for mandatory retreats. The player may also release anti-armour fire, place prisoners or equipment, set standing weapon priorities or demolish a dump.

## Reproduce

Run `node --test tests/completed-assault.mjs` with Node 24 and the compiled game. Setting `COMPLETED_ASSAULT_SAVES` to a new directory exports positions immediately before the five example decisions. Saves contain the game position only. To exercise solo staff after loading, assign the other side to the computer and enable staff for the human side, then enable automatic assault completion.

[Native test](../../tests/completed-assault.mjs) on Graziani’s Offensive, seed 7, combined operations, naval rail and default readings. Both armies deploy in 38 orders. Play the first recommended order for each human decision to compare both seats on the same 304 orders of turn one. Numbers below start at 1 after deployment.

| What the player faces | Orders | Result |
| --- | --- | --- |
| One or more unresolved targets | 14 prompts | Keep every target choice |
| No targets, free prisoner placement still available | 76, 113, 208 | Keep the placement window |
| No targets, no releases or captures, only a reserve transition | Axis 172 and 265, Commonwealth 296 | Finish for the same side |
| Reserve release | Six prompts | Keep both exits. Ending the segment starts another movement cycle |

A separate legal branch at C3320 leaves two points available to release against an unarmoured target. With no assault initially pending, choosing to release one point opens an attack. The helper leaves this choice alone even if the caller presents a stale empty release list.

The three automatic finishes matched manual Pass on reload, with byte-identical saves including the dice and order records. Issuing a standing priority or each demolition before versus after the transition produced the same events and state apart from order history. The run yielded 83 successful demolitions and three matching refusals out of 86 offers. This is evidence for one opening. The [helper](../../land/src/completed-assault.ts) checks the native preview, then tests the transition on a disposable fork and compares the acting side’s raid options every time. Any other raid type, hidden roll, extra event, missing release list or change of commander requires a manual response.

## Desktop behavior

New Combined solo games enable this assistance by default. The Commanders panel lets the player turn it off independently of casualty allocation and reaction checks. Imported files and old autosaves without the setting keep manual confirmation. Staff checks the current position and commander again before queueing the ordinary pass. The log records the transition. No automatic order is issued for the two following choices.

At reserve release, **Move again** opens another movement cycle. **Finish movement and combat** advances to the next phase. The player can locate a reserve before releasing it. The [real designation test](../../tests/real-reserve38.mjs) exercises 1 KRRC in C3922 with both choices before and after release. To run the [browser check](../../theatre3d/test-completed-assault.py), set both `RESERVE_SAVES` and `COMPLETED_ASSAULT_SAVES` to the same empty directory, run both Node tests, then pass that directory to the browser check.

## Independent issue found

At order 296, Commonwealth dump demolition offers `blow-E1730-1`, `-2` and `-3` name 1st Polish Cavalry Regt. Its counter is present, but `unit:cw:1-polcv` has no supply ledger entry. The orders return §48.0 before and after finishing assaults. [Demolition](../../crates/cna-support/src/orders.rs) selects a payer by available CP, while `spend` requires [a mutable supply record](../../crates/cna-support/src/run.rs). The [reinforcement regression](../2026-12-28-demolition38/README.md) covers registration on the first accepted spend. The counts above describe the original build.
