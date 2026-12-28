# Solo handovers during turn 1

Run `node --test --test-concurrency=1 tests/staff-handover.mjs tests/quiet-patrol.mjs` from the repository root on Node 24. The first test uses the shipped browser WASM and the combined client loaded by `land-runtime.mjs`. The separate patrol control uses a deliberately fuel-starved Crusader position.

## Scope

Graziani’s Offensive is the default scenario. Fix the normally random seed to 7, use the default readings with naval rail, and launch solo for each side. The browser automatically issues 38 deployment orders. Both deployments give identical saves. Each player follows the first commander suggestion at every human stop to make the trace repeatable. This fixed test policy makes the two sides comparable. Other player decisions and seeds can change the totals.

The [handover test](../../tests/staff-handover.mjs) follows local seats and the automatic support, maintenance and empty-answer gates in [App.svelte](../../land/src/App.svelte) and [local-command.ts](../../land/src/local-command.ts). It counts the acting side’s choices independently. The identical start and the check that empty answers match the computer choice let one execution represent both solo runs. The exercise ends at turn 2 stage 1. A stop counts an order request, so three successive attacks count three times. Camera changes, animation delays and individual clicks within an order are outside the measurement.

## Decisions with automatic combat losses off

| Request | Axis stages 1 / 2 / 3 | Commonwealth stages 1 / 2 / 3 | Consequence |
| --- | --- | --- | --- |
| Initiative | 1 / 1 / 1 | 0 / 0 / 0 | Chooses the first side |
| Organisation | 1 / 1 / 1 | 2 / 1 / 1 | Changes field assignments |
| Reserve designation | 1 / 1 / 1 | 1 / 1 / 1 | Holds units back |
| Movement | 11 / 6 / 7 | 7 / 6 / 6 | Spends movement and supplies |
| Declare zone of control | 3 / 0 / 1 | 1 / 0 / 0 | Contests enemy movement |
| Reaction | 3 / 5 / 2 | 2 / 0 / 3 | Commits or holds reacting troops |
| Sealed combat answers | 6 / 6 / 6 | 6 / 6 / 6 | Gun positions, barrage and commitment |
| Retreat before assault | 1 / 1 / 1 | 1 / 1 / 1 | Yields ground before combat |
| Close assault | 4 / 5 / 2 | 4 / 3 / 2 | Resolves targets or finishes assaults |
| Forced retreat | 1 / 2 / 0 | 2 / 1 / 1 | Selects path or absorbs the cost |
| Combat losses | 3 / 2 / 0 | 4 / 1 / 0 | Chooses what absorbs damage |
| Reserve release | 1 / 1 / 1 | 1 / 1 / 1 | Another movement cycle or finish the half’s fighting |
| Truck convoy after staff handoff | 2 / 1 / 1 | 1 / 2 / 1 | Guards, prisoners and other land orders |
| Field repair | 1 / 3 / 2 | 1 / 3 / 2 | Repair, recover, tow or move workshops |
| Patrol | 0 / 0 / 0 | 0 / 0 / 0 | No human patrol order in this trace |
| **Total** | **39 / 35 / 26** | **33 / 26 / 25** | **100 Axis and 84 Commonwealth** |

The staff handled 57 Axis and 63 Commonwealth support orders. No additional order on this line was delegated for an empty sealed answer or a repair with no field work. The engine skipped six patrol windows.

## A combat loss standing order

The **Commanders** dialog controls automatic combat losses separately for each human side. Fresh solo starts enable the setting. Older saves without this preference and manual imports keep casualty choices with the player. A commander can delegate the repeated casualty allocation while retaining direct control over assaults, retreats and reserves. Even when the first suggestion is always the default, other legal choices can change which units survive. In the Commonwealth examples a different allocation changes the surviving strengths of 4 RHA and 7 Medium.

Apply only the native `pass` for a visible, current `pending.losses.ask` belonging to the local human. Require a positive damage request, visible options and the engine’s proposed losses. Stop at fresh prisoner, wreck or tank placement flags, other pending requests, support windows and a change of actor. Keep the existing pause, tutorial and local seat protections. Re-evaluate after each order, including a further loss prompt from the same battle.

[Native allocation](../../crates/cna-game/src/combat/choice.rs) holds the combat order and dice while the player decides. For every prompt the test completes the same chain on two branches with `pass` or explicit `take-losses` using `ask.usual`. Immediate previews can conceal the dice. The test therefore applies the orders on forks. Events and the full saved position agree once the different command histories are removed. With the standing order enabled, **five Axis and three Commonwealth answers** move to staff, leaving 95 and 81 stops respectively on this line of play. Two Commonwealth prompts retain a fresh-placement flag. The first shows 40 prisoners at C3821. Rule 15.83 still requires resolving the pending losses before a march, so the flag alone does not establish immediate march legality.

To reproduce the three decision screens, point `STAFF_HANDOVER_SAVES` at an empty directory before running the handover test. It exports the first eligible `axis.json`, `cw.json` and the first protected `cw-held.json` without editing any position. Existing files are never overwritten.

## Why other apparent pauses remain

The commander offered only Pass at nine Axis and ten Commonwealth stops. That recommendation alone is insufficient evidence to advance.

- **Organisation** has three Axis stops with only Pass suggested. The 1st Saharan Libyan Battalion can detach on all three.
- **Repair** has six stops showing only Pass. The Axis can tow one M11/39 point from C3419 to C3418, and the Commonwealth can tow one point of captured artillery from C3520 to C3521. Each tow succeeded on a separate branch at every one of those stops.
- **Ground support** moves through `crew.*` during convoy support. Each side can still send a crew after deliveries before closing that window. The later native phase H rejects the stale support order under 48.0 and ordinary ground movement under 8.1x. The [crew offer](../../crates/cna-support/src/air/crews.rs) and [movement restriction](../../crates/cna-game/src/movement.rs) operate at different points in the same phase.
- **Guards** remain consequential. Passing before detail in Axis stage 1 returns four prisoners to the Commonwealth under legacy accounting and two on [new starts](../2026-12-28-capture36/README.md). Passing before Commonwealth detail in stage 2 returns 31 to the Axis. In stage 3 the Axis has no prisoners and the recommendation list offers only Pass, yet [guard detail and release](../../crates/cna-game/src/guards.rs) still spend and restore a point of infantry.
- **Reserve release** has zero reserved units at all six prompts. The native `end-segment` opens another movement cycle, sometimes starting with zones of control. Passing moves to the truck convoy phase. A blanket pass would remove that choice.
- **Forced retreat** offers no reachable destination in one Commonwealth stage 3 case. Passing costs 3 RHA one point. The resulting loss merits a visible explanation.
- **Patrol** already skips unavailable windows. The [separate patrol control](../../tests/quiet-patrol.mjs) finds 23 unaffordable routes, yet surrender and a standing loss order are legal before that window closes.

## Further opportunity

Three Commonwealth reaction prompts in stage 3 had only Pass suggested. For the first, checking every nonempty group of the three offered units produced four empty route lists and three refusals under 8.1x. A refused query leaves uncertainty. In the other two, 3 RHA was the only offered unit and the engine returned a successful empty list each time. No fresh placements, raids or commander return options appeared at any of these three prompts.

A narrow follow-up could answer only those last two cases. Require a single visible eligible counter on the acting side, a successful empty [native reaction query](../../crates/cna-game/src/reach.rs) for that counter and a legal Pass. Recheck the same view and side before dispatch. Leave multiple units, missing data, query errors, other orders, pending placements and any reachable destination with the player. This idea is outside the measured reduction above.
