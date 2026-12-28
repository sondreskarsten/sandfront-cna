# R changes through #127 against Sandfront 26d

[update127.csv](update127.csv) records 21 added, 35 changed and one removed function entry between clean R trees `3a7317f801a2e5466500f9679fcfa5083a1d14fc` and `f12ea7437c367747acb0814c368a6b9841635979`. The other 1,648 entries had unchanged parsed definitions. This uses the earlier inventory's scope of namespace functions plus named random order, setup order and sheet maker handlers. It compares deparsed formals and bodies, excluding comments and source locations. Unchanged callers can change behavior through data and helpers. Each row classifies a feature, not proof of every branch.

Native baseline `d82bc85`, WASM SHA256 `ecd67494e72185a68fade1a528293dbe8da34230f230392cde286306682da457`. Run from the repository root with Rscript on PATH or set `RSCRIPT` to its full path.

```powershell
$env:RSCRIPT = (Get-Command Rscript).Source
$env:SANDFRONT_RULES_127 = (Resolve-Path ../../../rules127).Path
& $env:RSCRIPT --vanilla audit/2026-12-28-functions/update127.R ../../../rules28 $env:SANDFRONT_RULES_127
node audit/2026-12-28-functions/update127.mjs
node --test --test-concurrency=1 tests/dated-transfers.mjs tests/rules-round26-air.mjs tests/rules-round26-rail.mjs
```

The [R probe](update127.R) rewrites only this update's CSV after assertions. The [native probe](update127.mjs) now asserts the four R assignments before and after deployment. The original 26d findings below describe the pre-fix build. No full campaign was played.

## Orders, arrivals and setup

* **Setup discrepancy.** R gives four explicit assignment rows in eight scenario setups. In Operation Crusader the 4th Armored Brigade is independent and the 22nd belongs to 7th Armored Division. Both are reversed in 26d at GT57 stage 3, before and after deployment. The [scenario notes](../../vendor/cna/data/scenarios/operation-crusader.json#L1496) corroborate R in the two brigade entries. Neither physical attachment nor location establishes assignment. The other two rows, 104th under 21st Panzer in The Last Chance and The Long Retreat, match.
* **Assignment and commander.** Both R and the [combined test](../../tests/dated-transfers.mjs) admit each attached regiment at GT55–58 and reject GT54 and GT59 in controlled clock samples. In ongoing play the new HQ must first exist. Only assigning the 155th replaces I/75 with II/155 and changes basic morale from 2 to 1. R removed automatic joining. Native [arrival](../../crates/cna-game/src/arrival.rs) and [reassignment](../../crates/cna-game/src/reassign.rs) retain the earlier automatic behavior for saves without the new module. The [commander menu](../../land-orders.js#L189) presents the next action, with different selection logic from R's random generator.
* **Trucks and caches.** For four 5cm Pak 38 points with zero or four medium trucks, R A → B → A yields CPA 15/15 → 0/15 → 15/15. The B branch covers anti-tank and anti-aircraft classes. Only anti-tank was exercised. For 288 Panzerjaeger with two 5cm points R A gives 15 and B zero. Native 26d uses [pace before row CPA](../../crates/cna-game/src/piece.rs#L368), here 15 before 20. No F127 B selector was found. R changed cache keys for both version and rulings.
* **Air, movement and rail.** [Air tests](../../tests/rules-round26-air.mjs) cover whole planes, regular before night, dual targets and separate box movement. Native selects a shared primary target by class, while R uses named overlap. See [air limits](../2026-12-28-air127/README.md). [Rail tests](../../tests/rules-round26-rail.mjs) cover default and alternative R starts. Native uses the A policy only, and network extents differ even then. [The Last Chance](../2026-12-28-rail127/README.md#L22) has five default R held sites and seven native.
* **Reenactment.** On a fixed seed 1 example map, movement from C2002 toward C2016 stops at C2007 instead of C2008. When targeting the enemy at C2009 it still stops at C2008. R resolves 11th Indian Brigade to its division for group movement and leaves 7th Royal Tank separate. A single scripted line 20 moves 2nd CCNN from Tripoli toward Nofilia. Native has [individual replayable orders](../../tests/replay-parity.mjs) and [box movement](../../tests/rules-round26-air.mjs), without R's historical script dispatcher, destination policy or automatic leader substitution. The R source also changes the Italian script data. This probe does not evaluate the full script.

## Version cells and consumers

All 22 cells in eight tables were read through R `tab()` in SPI → Vassal 2.1.0 → SPI order and matched their respective base and overlay values. A stale base was rejected. This checks table access, not every downstream order. Native [rule reference](../../tests/rule-reference.mjs) is a projection. No runtime R overlay selector or equivalent version-cell hash was found.

| Table | Cells | Native evidence and limit |
| --- | ---: | --- |
| box_flak | 1 | [Tripoli 26](../../crates/cna-support/src/air/setup.rs#L12), alternate 25 |
| port_start | 1 | [Tobruk](../../crates/cna-support/src/sea.rs#L541) starts with 3 blocked against level 5, R group 1 overlay starts at 5. A separate R F69 override takes precedence |
| set_up | 1 | 2nd South African Division in Crusader stays at C3532, alternate C3522 |
| sgsu_cpa | 1 | [USAAF ground crews](../../crates/cna-support/src/air/crews.rs#L248) use 30, alternate 25 |
| track_events | 1 | [Selby](../../crates/cna-game/src/sheet_notes.rs#L199) disbands GT21 stage 3, alternate stage 2 |
| training_box | 1 | [Training](../../crates/cna-support/src/pools.rs#L1909) has no matching Tripoli to Gabes switch |
| arrivals | 10 | [Schedule](../../vendor/cna/data/tables/reinforcement-schedule.json) and [arrival logic](../../crates/cna-game/src/arrival.rs) have no version-based date overrides. Individual dates were not paired |
| stacking | 6 | [Native sheets](../../vendor/cna/data/oa/) and [stack handling](../../crates/cna-game/src/attachment.rs) do not apply Vassal counter sizes. Return and Benghazi limits were not paired |

## Follow-up after the Crusader fix

[Setup](../../crates/cna-game/src/setup.rs#L205) at `2dde117` applies the two listed parents only to new Crusader games at GT57 stage 3 with dated division assignments enabled. The new assertion failed on the 26d 4th Brigade, then passed all four rows on WASM `ca9e3b066c6119403d2c5c7a477d8a738a15293e6098ed4d7775fd7dbf9c5b9d`. Land-only deployment also had the corrected parents. The dated transfer tests still passed.

I replayed the [48 saved orders](../2026-12-26-play/open-choices-frozen.json) for Crusader on 26d and the corrected build, using both the [archived opening](../2026-12-26-play/openings/choices-operation-crusader.json.gz) and fresh seed 7 deployments. Both accepted 27 Axis and 21 Commonwealth orders. The archive kept its previous assignments and matched all 49 saved-state hashes and 48 event hashes. Between builds, fresh saves and acting views matched after accounting for only the two parent fields. Event outputs matched without adjustment. Each sequence reloaded every 12 orders with identical save and view. These checks do not cover later play or new orders that exploit the corrected assignments.
