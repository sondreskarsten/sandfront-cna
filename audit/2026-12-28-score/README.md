# Unused production in the full and short campaigns

The [paired check](../../tests/unused-points.mjs) finds the same §64.74 balances in Sandfront and the supplied R rules at `3a7317f801a2e5466500f9679fcfa5083a1d14fc`. These are prospective credits at a points finish. Automatic victory, geography, supply and withdrawals are separate. Neither the scoring code nor any game result was changed.

| Campaign | Nation | Infantry | Recce | Guns | Tanks | Credit |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| Full | German | 400 | 25 | 227 | 131 | 783 |
| Full | Italian | 1,200 | 25 | 281 | 204 | 1,710 |
| Full | Commonwealth | 0 | 90 | 536 | 332 | 958 |
| Short | German | 400 | 25 | 227 | 131 | 783 |
| Short | Italian | 1,150 | 25 | 247 | 196 | 1,618 |
| Short | Commonwealth | 0 | 75 | 501 | 302 | 878 |

Axis starts with 2,493 against 958 in the full campaign and 2,401 against 878 in the short campaign. The initial difference from this component alone is 1,535 or 1,523. Axis infantry accounts for 1,600 or 1,550 of its side’s credits. Excluding infantry from both sums **for comparison only** leaves equipment totals of 893 against 958 or 851 against 878.

## What changes

- §64.53 leaves all 23 German rows intact. Ten of 20 Italian rows fall by 92 in total. Only the early allowance through GT24 is subject to the half reduction, rounded up on the amount removed. The CV line retains 60 out of 68. Infantry falls by 50, guns by 34 and tanks by 8.
- §64.54 fixes nine of the 24 Commonwealth equipment rows at lower totals. Recce falls by 15, guns by 35 and tanks by 30. For example, Matilda retains 20 of 25.
- §64.74 counts unused national production, with one credit removed per booked point. Commonwealth infantry, trucks on both sides and aircraft do not contribute. Both deployed games have squadrons and trucks. Passing the production record alone gives the same balances. On GT55 the separate Axis order for one medium truck and the Commonwealth draw of 9 light, 44 medium and 6 heavy trucks plus 28 infantry leave both scores unchanged.
- Starting the short campaign normally and committing five Italian CV and 25 Italian infantry points for GT27 reduces Axis credit from 2,401 to 2,396 and then 2,371. Commonwealth stays at 878. The native preview spends nothing and reload preserves both orders.

## Scope and reproduction

The [R check](unused.R) creates each scenario with logistics and no pool orders. Sandfront uses each deployed Combined start with seed 7. Compare the [native catalogue, limits, score and booking code](../../crates/cna-support/src/pools.rs) with the R checkout’s `R/victory.R` lines 292–311, `R/replacements.R` lines 156–166, `R/scenario.R` lines 2364–2377 and `R/logistics.R` from line 1446. The source index is `data-raw/map/sentence_map.csv` lines 6460–6469 and 6492–6494.

Three independent production windows at GT35, GT55 and GT103 cover all 67 entries once per campaign, including time-limited equipment and local French guns. Each uses strict R arrival timing, actual replacement orders and native production options. Each native booking checks the owning side’s exact debit and the opposing side’s unchanged balance. Each window compares the two ending totals to R. A second Churchill exceeds its one-point pool and is refused. A separate sequence carries Crusader I purchases of 5, 5, 5 and 3 across GT31, 35, 39 and 43, leaving 17 from 35. These windows isolate production decisions. They do not simulate intervening campaign play, delivery or battlefield losses.

Run `node --test tests/unused-points.mjs` from the repository root for the [pinned results](unused.json). Set `SANDFRONT_RULES` to the clean checkout and optionally `RSCRIPT` to the local Rscript executable to regenerate and compare every R value in memory. The archived points finish and its separate location and supply checks remain in [video-victory](../../tests/video-victory.mjs).
