# Captures after a close assault

Games started by `Game.combinedWithReadings` now apply the capture percentage to the damage owed and paid. Spending a seven-rated gun to absorb three damage adds three to the calculation. The owner's loss order, roll, total strength lost and payment for the assault stay the same. The split between prisoners, captured equipment and eliminated points can change.

## Calculation

Use the selected losses in their existing order within each of the two payments. Cap each payment at both its obligation and the sum of the ratings actually removed. Call the resulting amounts O for ordinary and G for gun vulnerability. At p percent, allocate `ceil(p × O / 100)` from the first payment. Allocate the increase to `ceil(p × (O + G) / 100)` from the second. Each point used consumes its rating. No allocation creates an extra lost point.

In [the paired battle](../2026-12-28-fallback35/README.md) at C3922 the original six raw losses call for three vulnerability points. F118 A charges six plus three. F118 B charges three plus three because guns are included in the original six. At 33% each reading gives one prisoner and one captured gun, whichever gun the owner spends. The original pass under A produced three prisoners and no gun. A captured gun enters the repair queue at C3921.

## What established this choice

- The supplied [case data](../../sandfront-rules/sandfront_rules_11-15.json#L145-L148) and the R checkout's `data-raw/map/sentence_map.csv`, lines 1657–1678, include both payments and round the captured share up. Lines 1753–1764 distinguish the vulnerability owed from the higher rating of a gun used to pay it. The example has no captured result on that gun's side. The calculation above follows the project's R control for excess absorption. It remains an implementation decision where the example does not resolve that detail.
- The original [R-152 decision](../../vendor/cna/rulings/R-152.md) addressed use and repair of captured equipment. Its closing exclusion of guns removed for vulnerability conflicts with the later inclusion of those losses in the supplied cases. Initial Rust import `9b19b09` rounded counts by class. Commit `f61904f` pooled the full ratings of removed points, including guns. Commit `52c8010` put captured equipment through repair. This change retains the repair path.
- The R allocation is present in the oldest locally available rules snapshot `293eaaf`. The local rules history is shallow. At `d7b9bb404b18a072f49b5802066b9c3b06ebba65`, `R/battle.R` lines 1040–1057 and 1086–1119 allocate a cumulative share. F118 was connected in `e4f4d90`. It controls what is due, while F119 and F120 concern eligibility. None of the three catalogue profiles introduces a different capture calculation.
- **One R boundary remains.** Under F118 B, R passes the original raw loss as `earlier` even after deducting guns from the ordinary payment. At a single raw point and 10%, this subtracts a quota of one although nothing was previously due. R records zero captured guns. The new Rust calculation uses the reduced ordinary amount of zero, giving one gun. The [R control](capture.R) demonstrates both calls. The Rust unit test in [captured.rs](../../crates/cna-game/src/captured.rs) covers that boundary. In the 24 six-point controls both R calls give the same material result.

## Replay and tests

[The launch](../../crates/cna-web/src/api.rs) enables `modules.capture_by_damage` only for a new readings-aware game. An absent flag loads false, including old saves that already have F keys. The original land, Combined and rail constructors retain their accounting. [The log](../../crates/cna-game/src/log.rs) carries modules into replay. [Held assaults](../../crates/cna-game/src/state.rs) replay the initiating order and prior answers. The capture calculation uses the same dice and does not reroll after an answer or reload.

Run from the game root using the rebuilt browser package and a clean checkout of the R revision above.

```sh
node audit/2026-12-28-capture36/check.mjs /path/to/sandfront-rules Rscript
```

[The test](check.mjs) uses the first 42 recorded Graziani commands with seed 23. Die 3 is the unaltered position. Five controls vary only the random draw index before the assault. Each of the six chart rows runs with both F118 readings and both offered gun choices. The R check uses the actual scenario roster and the same combat column and readings. Every held question preserves ammunition and the dice position, final settlement spends 36 ammunition once and save/reload preserves the result.

[The archived checksums](legacy.json) are SHA-256 values from the earlier `26dc8264` package. They cover the first question, second question, 4 RHA answer and 7 Medium pass for each reading. Running `node audit/2026-12-28-capture36/check.mjs --legacy` on that build prints them. The rebuilt fixture `86cadeda` matched all eight checksums, the 24 R allocations and all 24 legacy calculations. The two modes agreed on non-capture combat events throughout. This tests the assault and its immediate settlement. Later decisions can change once different prisoners or equipment appear.
