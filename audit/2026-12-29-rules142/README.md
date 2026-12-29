# What changed through the El Agheila script?

[The function inventory](changes.csv) compares clean source trees of `sandfront-rules`. The [review by topic](families.json) maps each distinct name once to a related Sandfront test and states where the comparison ends. The tests exercise game behavior, and a link alone establishes no equivalence.

| Through | New definitions | Changed | Unchanged | Removed | Different data objects |
| --- | ---: | ---: | ---: | ---: | --- |
| [#139](https://github.com/sondreskarsten/sandfront-rules/pull/139) starting at #138 | 20 | 10 | 1,704 | 0 | None of 36 |
| [#142](https://github.com/sondreskarsten/sandfront-rules/pull/142) starting at #139 | 29 | 29 | 1,705 | 0 | rule_coverage |

Those 88 changes affect 75 distinct names. A definition is a parsed function, including entries in the order and sheet registries. Unchanged functions can still behave differently through their callers, callees or inputs. The 36 objects are those loaded from the package data and internal R data files. The historical CSVs are checked separately. The continued script has 91 orders, 31 checkpoints and 7 strength observations.

## Two decisions with direct comparisons

**Retreat stacking, §9.35.** In the R control two four-point counters cannot finish together in an empty neighbouring hex. Both leave in separate groups, without a short retreat. In a controlled Sandfront position near C4017 the engine already refused an eight-battalion retreat into empty C4018 while allowing four of them there. The computer was only searching for whole-stack exits. It chose a fourteen-step route to Tobruk for a one-hex order.

[The commander](../../land-orders.js) now checks a split when an assault result gives no direct full retreat. It keeps local parent links together, distributes groups by size and checks up to three exits. Groups of two or more prefer a safe direct route over a longer path to a city when disruption and shortfall are equal. A lone unit retains its original preference for refuge, including when it is the last unit waiting. A second position at C4508 checks this preference again after the first group has moved. It requires the full stack's actual §9.35 refusal. It then plays the first leg on a copy and checks the remaining group's best route after fuel use and stacking. A safe pair still needs two real orders. The original whole-stack alternative stays available. [The test](../../tests/retreat56.mjs) moves four to C3917, reloads the remaining decision and moves four to C4118. Both locations have supply counters. The same test keeps a smaller stack intact. This bounded search does not enumerate every possible partition or replace the engine's manual retreat controls.

**Ammunition, §32.21.** In R a one-point HQ and two attached battalions attacking together previously left 35 ammunition from 40. The same case now leaves 37, or 39 when two points are carried. With F106 A the corresponding balances are 34 and 36. In Sandfront's seed 53 Land opening, the first assault records 23 distinct paying counters. The three battalions under 157th Infantry Regiment HQ each pay two. The test checks the debit to each supply source. Sandfront prices battalion equivalents at the higher phasing rate and separately prices companies. The R default and [surrender timing](../2026-12-28-combat/README.md) remain differences. These are different formations and the checks do not establish interchangeable dice or combat results.

## Running the comparison

From the game root, provide three clean checkouts at the exact revisions in [compare.R](compare.R). The inventory checks use the existing [isolated loader](../2026-12-26-functions/load.R). The Node checks run with the shipped engine.

```sh
Rscript --vanilla audit/2026-12-29-rules142/compare.R PATH_138 PATH_139 PATH_142
node audit/2026-12-29-rules142/check.mjs
node --test tests/retreat56.mjs tests/history56.mjs
```

[history-live.R](history-live.R) runs the supplied history with live dice through stage 58, game turn 20 stage 1. It uses seed 1, abstract supply and the default move limit. Pass the #142 checkout and a new temporary output filename. The stage log records completed stages, journal orders, dice overrides, branches and distinct instrumented functions entered. The final CSV records entries, including refusals. The nested random-order registry entry is outside this instrumentation. A count of zero cannot establish that a mechanic is missing. A positive count cannot establish that Sandfront matches it. The script writes small counters in place of large R checkpoints and reports a stall as a failure.
