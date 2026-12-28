# Close-assault handovers

**Keep the player in control.** All six single-target prompts still accepted a raid and a change to the standing weapon loss order. Two also allowed free prisoner placement. Those optional orders are enough to rule out an automatic assault based on the number of targets alone.

## What the two solo runs reached

The [native replay](../../tests/assault-order-handover.mjs) follows the same [turn-one handover policy](../2026-12-28-staff34/README.md) for Graziani’s Offensive, seed 7, combined operations, automatic deployment and default readings. The human takes the first commander suggestion so that both solo seats share the same order stream. The checks branch from real positions without changing clocks, units or dice.

| Acting side | Multiple unresolved targets | Single unresolved target | No unresolved target | Total |
| --- | ---: | ---: | ---: | ---: |
| Axis | 5 | 3 | 3 | 11 |
| Commonwealth | 3 | 3 | 3 | 9 |
| Both | 8 | 6 | 6 | 20 |

- The engine refused both Pass and End segment under 15.2x on all 14 prompts with outstanding targets. At each multiple-target prompt the last listed target could legally go first. Immediately repeating the first Axis assault was refused under 15.21.
- At all six prompts with no outstanding target, Pass and End segment produced the same events and saved game apart from the literal order record. These six went to reserve release. [Closing this step](../../crates/cna-game/src/combat/segment.rs) also invokes [the must-attack check](../../crates/cna-game/src/combat/assault.rs), which can order a retreat under 10.3x. The [holding barrage control](../../tests/video-ground.mjs) demonstrates three hexes of compulsory retreat when neither side assigns an assault.
- Each of the 20 prompts accepted an actual raid and a standing weapon loss order on separate branches. A raid preview conceals its dice. Six prompts allowed placement of a newly captured prisoner point, including the Commonwealth’s first two single-target prompts.
- The 15 reaction prompts in this run occurred during movement. None of the six single-target assaults or subsequent loss answers opened a movement reaction. Combat generated separate decisions over losses and forced retreats.

## Where each single assault leads

A visible preview can stop at a pending answer. The last column records the first state after completing any consecutive loss prompts with the native default, leaving retreats for the player.

| Side | Stage | Hex | Preview | First handover | Loss answers | After those answers |
| --- | ---: | --- | --- | --- | ---: | --- |
| Axis | 1 | C3922 | Visible | Axis losses | 5 | Commonwealth retreat |
| Commonwealth | 1 | C4021 | Visible | Commonwealth losses | 2 | Close assault |
| Axis | 2 | C3922 | Visible | Axis losses | 2 | Close assault |
| Commonwealth | 2 | C4021 | Visible | Axis retreat | 0 | Axis retreat |
| Axis | 3 | C3921 | Dice hidden | Commonwealth retreat | 0 | Commonwealth retreat |
| Commonwealth | 3 | C3821 | Dice hidden | Close assault | 0 | Close assault |

## An optional release can create a target

The main line had zero anti-armour release offers. Two alternate orders at the first Axis force assignment provide a counterexample under 14.23. II(M) commits four anti-armour points against C3320. One branch also commits five points from the 1st Sahariano Camel Battalion to close assault. The other omits the camel battalion. The Commonwealth commits nothing. Assignment previews remain sealed and the second commander cannot inspect the first plan.

Both branches offer up to two points for release. One point is legal and leaves another available. Two points exhaust the offer. Three are refused without changing the game. With the camel battalion the target is already mandatory, and resolving immediately forgoes the extra points. Without it, the target list starts empty. Finishing is legal, but a release creates a mandatory assault.

## Recommended controls

The reviewed [assault panel](../../land/src/App.svelte) already resolves an outlined hex on click. Add a matching **Resolve C3922** button for each outstanding target so the player can act without finding it on the map. Keep the optional release, prisoner placement and raid controls available. Offer a quantity from one through the current release limit. The reviewed release button sends the full limit only.

In [PhaseControls](../../land/src/PhaseControls.svelte), suppress the two refused exits while targets remain. When none remain, offer one **Finish assaults** button, with any unused release clearly visible. Keep the distinct Pass and End segment semantics in reserve release. Recheck the acting side, exact position and current options at dispatch. Send a single order and present the resulting handover. Never expose a concealed result or preselect a retreat.

## Verification

Run `node --test tests/assault-order-handover.mjs` and `node --test --test-name-pattern="holding barrage threshold" tests/video-ground.mjs` on Node 24. To reproduce the screens, set `ASSAULT_SAVES` to an empty directory before running. The test exports examples with one or multiple targets, no targets, and a release with or without an initial target. It does not overwrite existing saves.
