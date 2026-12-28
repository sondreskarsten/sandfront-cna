# Demolition before the first supply window

In Graziani’s Offensive with seed 7, naval rail and the default combined readings, the first recommended order at every stop lands eight Polish counters in Cairo at E1730 on order 230 after deployment. They arrive during stage 3 of game-turn 1. The field sees them on order 231. All eight are still missing from the Commonwealth supply ledger through order 297. On order 298 the convoy window has registered all eight.

At movement, close assault and reserve release the player can blow the E1730 dump. At order 296 the menu offers charges of 15, 30 or 45 CP to 1st Polish Cavalry Regt. Each choice used to fail with §48.0 because the payer had no supply record. The same gap also appears for an Axis regiment entering the map at A2703. It has already used its CP, so no demolition should be available to that unit. The bug is not a shortage of CP or a reason to nominate another unit.

## Correction

[Demolition](../../crates/cna-support/src/orders.rs) selects a payer using the larger of the counter’s CP spent and its ledger entry, if any. The previous charge path then required an existing entry unconditionally. [Movement, supply and meals](../../crates/cna-support/src/run.rs) already register counters as needed. The shared support CP charge now uses the same `unit_for` initializer for a missing on-map combat or headquarters payer of the acting side. The first successful spend gets the standard personal load. The next supply window keeps the record. Nothing is added by inspecting the menu.

There is no change to normal arrival timing, player priorities, setup, stock calculation, dice, damage, or already recorded units. No global rescan or migration is needed for old saves. A blanket grant on arrival would change the resources of untouched reinforcements before any order. Replacements retain their existing records through [rename](../../crates/cna-support/src/events.rs).

## Checks

Run `node --test tests/native-demolition38.mjs` after rebuilding the bindings. The opening uses the original orders and exercises all three charges from a reload of the same position. A separate branch waits for ordinary convoy registration to obtain the expected load. Each charge must affect only the intended payer, prohibit a second attempt and survive reload and the convoy handover. The controlled tests isolate every member of the brigade and use one fixed die for the complete stack. The [quiet handover trial](../../tests/native-quiet37.mjs) also compares demolition immediately before and after reserve release.

Run `Rscript --vanilla audit/2026-12-28-demolition38/oracle.R <sandfront-rules-checkout>` from the game root. Verified against [d7b9bb4](https://github.com/sondreskarsten/sandfront-rules/tree/d7b9bb404b18a072f49b5802066b9c3b06ebba65). The [arrival code](https://github.com/sondreskarsten/sandfront-rules/blob/d7b9bb404b18a072f49b5802066b9c3b06ebba65/R/arrivals.R#L75-L100) adds these eight counters and attaches their formation. [§54.14](https://github.com/sondreskarsten/sandfront-rules/blob/d7b9bb404b18a072f49b5802066b9c3b06ebba65/R/logistics.R#L449-L477) rounds up each third subject to the allowance and prohibits a second attempt.

| Payer in isolation | One third | Two thirds | Three thirds |
| --- | ---: | ---: | ---: |
| 1st, 2nd or 3rd Polish Bn | 4 | 8 | 10 |
| Kopanski MG Coy | 3 | 6 | 8 |
| 1st Polish Cavalry Regt | 15 | 30 | 45 |
| Anti-tank or artillery | Ineligible | Ineligible | Ineligible |

The R function also permits a nominated brigade HQ for 10, 20 or 30 CP. The existing native selector excludes zero-TOE counters including this HQ. That separate eligibility question is left open. The cavalry wins the selection for the actual stack in every case.

With a die of 4, enemy distance over 20 truck CP and the eight counters alone in Cairo, the R result leaves the following stock. The fixed starting stock and roll are controlled examples. The opening test uses the game’s own dump and die.

| Thirds | Ammo | Fuel | Stores | Water |
| --- | ---: | ---: | ---: | ---: |
| Before | 11 | 19 | 17 | 13 |
| 1 | 9 | 17 | 15 | 11 |
| 2 | 8 | 15 | 13 | 10 |
| 3 | 7 | 12 | 11 | 8 |
