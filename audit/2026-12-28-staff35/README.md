# Empty reaction checks

The [helper](../../land/src/empty-reaction.ts) returns the literal order `pass` or `null`. It never applies orders or reads saves. The [local desktop client](../../land/src/App.svelte) rechecks the active position before applying an answer. Use Commanders to turn the setting off or back on.

## Conditions

The caller supplies a local game and its current player view. Only a solo human facing a computer qualifies. Check the same engine, view, seat assignment and automation settings when queueing the answer and again at dispatch. Cancel if paused, editing, in a lesson, handing over behind a curtain or looking at a different position. The optional fourth argument is a synchronous check that the requesting session is still current.

The [pending order dispatch](../../crates/cna-game/src/state.rs) offers React and Pass. A placement for newly captured prisoners or equipment can also be legal. A fresh placement, a raid, a commander return opportunity, another pending question or a support window keeps control with the human. The helper also stops on a hidden or missing counter, an attached or multiple responder, or an incomplete view.

The remaining case requires a single visible, owned combat unit. The native [reaction query](../../crates/cna-game/src/reach.rs) and its [combined overlay](../../campaign.js) must both return an explicit empty list. The actor's read-only [logistics restrictions](../../crates/cna-support/src/events.rs) must also report `noMove` for this unit. This last check covers even a route returning to its starting hex. The [movement engine](../../crates/cna-game/src/movement.rs) treats reactions as voluntary and blocks each step of an immobilised unit. A dry counter by itself is insufficient because infantry and vehicles have different water limits.

The combined client supplies the current side’s context directly to the engine’s logistics query. The helper inspects no opponent records or campaign ledgers. It checks only the visible responder and uses the public legal move query for that actor. Finally, [declining a reaction](../../crates/cna-game/src/reaction.rs) can cause captures. Pass must preview successfully with zero events. Refused, hidden or malformed answers leave the prompt open.

## Native replay

From the repository root, run `node --test tests/reaction-handover.mjs` on Node 24. For the focused tests run `npm --prefix land test -- src/empty-reaction.test.ts`. Setting `REACTION_SAVES` to an empty directory exports the first real position of each kind for browser checks, never overwriting a file.

The [replay](../../tests/reaction-handover.mjs) uses Graziani’s Offensive, seed 7, combined operations, normal naval rail and automatic deployment. The first suggested order drives all other decisions. On the first turn it encounters these reactions.

| Acting side | Multiple eligible units | One unit with legal moves | One immobile unit with no moves |
| --- | ---: | ---: | ---: |
| Axis | 8 | 2 | 0 |
| Commonwealth | 2 | 1 | 2 |

Both automatic answers concern 3 RHA at C3921 during stage 3. Each of its six possible first steps was refused in a separate diagnostic. Both passes gave the same save as manual play after reloading. For each single responder with destinations, the test exercised a real move on an independent copy. The ten prompts involving multiple responders stayed manual. These counts describe this particular line of play.
