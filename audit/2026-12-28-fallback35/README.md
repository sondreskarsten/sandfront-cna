# Gun allocation after the assault at C3922

**The two fallback orders are advisory policy.** Both can meet the required loss. No edition switch in the supplied catalogues determines which eligible gun must pay first. Changing that choice changed the next barrage in an unedited battle. A **separate disagreement in prisoner and equipment accounting** survives even when both engines remove exactly the same points.

## Evidence for the distinction

- [The supplied cases](../../sandfront-rules/sandfront_rules_11-15.json#L145-L146) and the rules checkout's `data-raw/map/sentence_map.csv` lines 1657–1670 set eligibility, proportional allocation and a minimum vulnerability loss. They give no preference between the two qualifying guns.
- [The Rust decision record](../../NOT_SIMULATED.md#L176) and the supplied engine snapshot `e6f2de4`, `docs/autopilot/PROGRESS.md` lines 167–172, describe the owner's priorities followed by the highest available rate. [The allocator](../../crates/cna-game/src/combat/losses.rs#L297-L315) does this to conserve strength points. [The answer code](../../crates/cna-game/src/combat/choice.rs#L78-L109) lets the owner choose after the dice. In this example both candidate rates cost exactly one gun point.
- The R checkout `d7b9bb4`, `R/battle.R` lines 65–72 and 1149–1167, specifies the owner's named unit amounts followed by eligible rows in table order, headquarters last. `R/combat.R` lines 353–364 consume those rows. The separate gun payment at `R/battle.R` lines 1044–1057 uses the surviving gun rows. Its call omits the owner's original named amounts.
- In the R catalogue F118 concerns the amount paid beside the raw losses. F119 and F120 concern who pays. All three resolve to A for the three supplied profiles. The only override in `inst/variants/version_readings.csv` concerns F130. Rust rulings [R-011](../../vendor/cna/rulings/R-011.md) and [R-122](../../vendor/cna/rulings/R-122.md) address the loss base. None prescribes a position in the fallback order.

## Paired battle

[The replay](paired.mjs) uses Combined Graziani, seed 23, automatic setup and [the recorded orders](../../theatre3d/test-field-battle.json) up to index 44, zero based. CW has already lost three 1st KRRC points. At the gun question it owes three vulnerability points. One branch passes and one submits the offered 4 RHA allocation. Both make the recorded retreat to C3926. The same ordinary commander plays both sides from there. No saves are edited. All rolls, the initial assault result and the final RNG state agree across the pair.

| Observation | Rust pass, 7 Medium pays | Alternative, 4 RHA pays |
|---|---:|---:|
| Vulnerability of the gun lost | 7 | 5 |
| Remaining 4 RHA / 7 Medium | 6 / 5 | 5 / 6 |
| CW prisoners held by Axis at C3921 | 3 | 2 |
| CW points rejoining from C3921, order 100 after retreat | 3 | 2 |
| First formation to move at the first different order, 111 | 4 RHA | 7 Medium |
| 4 RHA barrage points at order 119, GT1 stage 2 | 5 | 4 |
| Italian 157th Infantry Regiment HQ strength after roll 52 | 0 | 1 |

The [R control](fallback.R) opens the actual Graziani roster in `spi-1979`, `vassal-2.1.0` and `valefisk-video`. With column +9, rolls 53 and 31 and prisoner die 3, every profile returns 20% of 30, six raw lost, three more owed for vulnerability and 33% captured. R's first eligible infantry row is 3rd Coldstream Guards. Explicitly naming 1st KRRC reproduces the infantry payment already settled before the branch. R then spends 4 RHA first. Reversing **only** the two rows passed to R's gun allocator reproduces the Rust gun payment. R runs the chart and allocation functions here. The two complete continuations through the next barrage run in Rust/WASM. The results through order 119 matched on packaged WASM `74a3d4ab` and integrated `26dc8264`.

## Capture calculation needs its own ruling

In [Rust](../../crates/cna-game/src/combat/assault.rs#L1593-L1627), [capture](../../crates/cna-game/src/captured.rs#L176-L202) counts the full rates of removed points in loss order. The six infantry raw points plus seven or five give 13 or 11. At 33% the rounded quotas are five or four. The lost infantry pay first at two each, giving three or two prisoners and no captured gun.

In R, `R/battle.R` lines 1086–1119 apply a cumulative rounded percentage to the required amount. Six raw give a quota of two, met by one infantry point. Including three required vulnerability points raises the quota to three, met by one additional captured gun. Both gun choices yield one prisoner and one captured gun.

The [current project note](../../NOT_SIMULATED.md#L128) follows the inclusion of vulnerability losses introduced in `f61904f`. The [older R-152 decision](../../vendor/cna/rulings/R-152.md#L102-L106) excludes vulnerability losses from captured equipment. The supplied sentence map lines 1671–1678 include both classes of losses and allow a choice of types. They do not settle the treatment of excess absorption in this check.

**Recommendation.** Keep the existing default and the owner's override. Compare implementations by matching actual choices before judging totals. Resolve the capture base, the treatment of excess absorption and the owner's choice of captured types separately. Use both rows of this example as regression controls before changing either calculation. This pair measures a later combat effect, with no conclusion about the campaign winner.

## Reproduce

Run from the game root with a clean sandfront-rules checkout at `d7b9bb404b18a072f49b5802066b9c3b06ebba65`. Add `--allocation` after the Rscript path to stop after the retreat.

```sh
node audit/2026-12-28-fallback35/paired.mjs /path/to/sandfront-rules Rscript
```
