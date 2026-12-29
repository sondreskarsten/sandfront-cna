# Rejoining a formation in the commander's orders

The new R #139 decision code is a historical player. The [earlier inventory](../2026-12-28-rules49/README.md) identifies how the changed functions relate to ordinary play. This pass follows one §19.41 decision from assignment to actual movement. It uses R `3f63afc7269c91f9be59c247e828d5851f3bb624` and Sandfront `dd01d8ad8d6c84125c6d599033adac9f901af159` as the comparison points.

## What was missing

In a fresh Combined Graziani's Offensive, seed 19, detach 1 Saharan/Libyan Bn from its parent at C0716 in organisation. The engine accepts reattachment to that same HQ immediately. Previously the Axis brief offered only Pass. With the optional single-choice shortcut enabled, the model received no decision. The Commonwealth's 1/6 Rajputana Rifles at D3615 had the same omission alongside four existing choices.

The brief now appends a reunion **after** ordinary choices when the current seat's detached unit and assigned parent occupy the same map hex. The offer uses the recorded parent and requires a preview confirming that exact attachment. A pending decision, support phase, dated change for the child or withdrawal of either unit suppresses it. The engine still charges one capability point to each participant. The model may keep the unit independent. No automatic setup, staff priority, historical recording, engine or save format changed.

## Paired checks

- [rejoin.R](rejoin.R) runs the supplied §19.41 example at `tests/testthat/test-p-reenact.R:502`, with its two fixture helpers. The unit named With joins Brigade at E1830. Away stays at E1829. Their capability point changes, in Brigade, With, Away order, are 1, 1, 0. Only Brigade then receives a march. Direct duplicate and distant orders fail. See `R/reenact.R:786–795` and `R/movement.R:1204–1245`.
- [compare.mjs](compare.mjs) examines the first two organisation decisions in each of the nine Combined openings at seed 19. It deploys normally, follows the first choice and forks each position to issue one legal detachment. It compares complete prior and current candidate objects on exactly the same positions, with and without detachment. No save editing is involved. All 18 original menus matched. On all 18 forks the new choice followed the old menu with the original recommendation unchanged. It occupied slots 2–7, within the desktop's first 12 suggestions, and the engine applied it. These are **decision states**, so the same commander can appear twice.
- [unit-gap55.mjs](../../tests/unit-gap55.mjs) exercises fresh Combined and Land games. It compares terminal and in-process briefs, checks batch versus direct orders and exact saves, and charges each participant 1 CP for detaching and another 1 CP for rejoining. A reunited battalion cannot march alone. Ordering the Saharan HQ from C0716 to C0717 carries the battalion with it. Wrong-side, repeated, distant and stale actions are rejected.
- The model bridge test intercepts a local request in memory. With `SANDFRONT_AUTO_SINGLE=1`, the original single Pass is local. After detachment a model gets both choices and can select the rejoin ID. After rejoining, Pass is local again. Additional view-only controls test dated changes, withdrawals, hidden and refused previews, and missing or mismatched attachment events. These controls never modify game data.
- The movement check uses seed 83 and inspects both ledgers. The 1.5 CP march reduces fuel at C0716 from 47 to 42. The escort T25 also travels to C0717 and spends five of its own 38 fuel. Combined bills the formation and escort separately in `crates/cna-support/src/land.rs`. Testing the Land-only fuel event would miss both costs.

## Limits

| R #139 activation family | Coverage in this pass |
| --- | --- |
| Detach, route and rejoin | Verified the optional rejoin to the assigned parent in organisation and a following march. There is no historical journal here to establish a shared goal or exclude a scripted rail queue and foot party. The R choice depends on those conditions. A deliberate separation can matter, so this order remains optional. |
| Motorisation and convoy dispatch | The escort follows and burns fuel. The example does not dispatch a remote convoy or transfer trucks to an understrength formation. |
| Rail rides, rail resupply and flights | No test here establishes a persistent queue or exact choice of recipient. |
| Assault leadership | The separate formation regression covers attached attack leadership. This check does not compare a historical assault plan. |

The compact commander's brief lists all the offered IDs. The desktop suggestion panel shows the first 12. Larger menus may leave a late optional item outside that panel. The ordinary stack controls still allow direct orders. No campaign-wide win rate or equality with R's scripted player is inferred.

## Reproduce

From the game root with the pinned R checkout and base commit present locally, run

```sh
Rscript --vanilla audit/2026-12-28-units55/rejoin.R /path/to/sandfront-rules
node audit/2026-12-28-units55/compare.mjs
node --test --test-concurrency=1 tests/unit-gap55.mjs tests/dated-transfers.mjs tests/rules40-formation.mjs tests/video-formations.mjs
```
