# Opening convoy bookings · §60.37

**The first September manifest is available too late in Combined operations.** The first two turns have shipping capacity in the current game, and the commander books both. The timing matters to a human player. The supplied rules permit booking turn 1 before play and refuse it at the ordinary convoy schedule. Sandfront first offers that booking after both strategic air assignments. The [1:58:15 example](../video-examples/supply-chain.md) remains partial.

## Reproduce the difference

Start **Graziani’s Offensive**, Combined operations, seed 7, default readings and **Play both sides**. The [test](../../tests/convoy-opening38.mjs) uses the same deployment and order APIs. It never edits a Sandfront position.

1. The 38 deployment orders create no manifests. Axis holds initiative and no side has been named Player A. The first support window is Axis air assignment. A direct `dispatch-1-front` is refused under §48.0 on preview and submission. The save remains unchanged.
2. Finish Axis and Commonwealth air assignment without assigning any aircraft. Axis naval convoys opens. The dice are 2 and 5, giving 10,000 and 15,000 tons for turns 1 and 2. Both manifests can now be filled.
3. Choose the forward ports for each turn and finish. Three turn 1 loads sail. Turn 2 stays booked and sealed. The same orders after reloading give byte-identical saves. In a separate run, finishing without booking cargo also survives reload with empty orders.

In the supplied rules revision `d7b9bb404b18a072f49b5802066b9c3b06ebba65`, `R/logistics.R` lines 1275–1296 define the booking turns. In `R/players.R` lines 1909–1937 the automated setup rolls tonnage and plans the initial loads. The reference regression in `tests/testthat/test-n-convoy-stores.R` lines 17–26 covers turns 1 and 2 and a later refusal of turn 1. The [R check](convoys.R) makes independent bookings of one ammunition point on lane 2, stage 1, with a fixed roll of 3. It tests the opening turn and the following two turns on separate copies.

## Other starts

| Scenario | R permits during setup | First Sandfront manifest turns | Orders or windows before Axis can plan |
| --- | --- | --- | --- |
| Graziani’s Offensive, Italian Campaign, Full campaign | 1, 2 | 1, 2 | Axis and Commonwealth air assignment |
| Race for Tobruk, Short campaign | 27, 28 | 27, 28 | Axis production for turns 25 and 26 |
| Desert Fox campaign | Shared group 2 comparison | 27, 28 | Axis production for turns 25 and 26 |
| Operation Crusader | 58 | 58 | Axis production for turns 55, 56 and 57 |
| The Last Chance | None | None | No later sailing within this scenario |
| The Long Retreat | None | 103 | Commonwealth production then air assignment, followed by the ordinary schedule |

The [captured R results](reference.json) cover all eight names returned by `scenario_list()`. Desert Fox is a ninth Sandfront variant sharing the turn 26 opening. R stage 0 means the pre-operations part of the turn. For the separate ordinary schedule control, the probe closes the setup mark on a copy and sets the clock step to convoy schedule. Each scenario then accepts only the following turn of the three tested. This isolates the permission check. It does not imply that every scenario visits that schedule or plays through the following turn.

The stage-three openings put production and booking ahead of the first field decision already. Moving their manifests earlier risks losing priority for replacements. In Race for Tobruk, buying one Italian infantry point in the first production window reserves 30 tons on lane 2, stage 1 of turn 27. Ending both production windows without that order leaves it empty. [The shipping planner](../../crates/cna-support/src/sea.rs#L714) reserves [replacement capacity](../../crates/cna-support/src/pools.rs#L753) when it creates the plan. It returns immediately for an existing plan.

## Effects on commanders and existing saves

- **Solo.** Following the first ranked order, the opening takes five air orders before booking. The Axis commander dispatches turns 1 and 2 once each and ends planning. At the Commonwealth search window the player sees no private Axis manifest. The initiative decision follows 14 support actions. The first valid convoy batch uses order count 43. The same batch at 38 is stale.
- **Initiative and dice.** On the two-handoff path the support random state changes from 836005749 to 2958092634. The land die count stays at zero. [The streams are separate](../../crates/cna-game/src/command.rs#L118). Adding a second roll or changing the order of support draws could affect later results. Neither side is declared Player A by these operations.
- **Land game.** [Abstract supply](../../crates/cna-game/src/convoy.rs#L24) has a separate R-097 implementation. Seed 1 demonstrates both opening arrivals with two and one supply units respectively. The 56 placement orders lead straight to the initiative decision.
- **Saved games.** The archived [turn 111 position](../../examples/campaign-game-7-last-order.json) starts its support history with Commonwealth production followed by the two Axis dispatches. Loading it and applying the last patrol pass matches the recorded final save byte for byte. This checks continuation of an existing history. It does not replay the entire campaign from a new game.

For a future timing change, separate initial Axis bookings from the [ordinary convoy sequence](../../crates/cna-game/src/command.rs#L150). Keep the current decisions over cargo and routes, and preserve the later search, air attack, railway, sailing and arrival windows. Apply the new order only to eligible fresh starts. Preserve existing rolls, cargo and window history on reload, including an intentionally empty manifest. Verify both the pre-play booking and ordinary turn 2 capacity left over under §56.21 before changing when manifests seal.

## Verification

Run `node --test tests/convoy-opening38.mjs` with Node 24 from the repository root. For the independent rules result, run `Rscript --vanilla audit/2026-12-28-opening38/convoys.R <rules-checkout>` against the revision above and compare the parsed JSON with `reference.json`. These are comparison checks. They record the observed timing difference so an intentional correction can update the affected assertions.
