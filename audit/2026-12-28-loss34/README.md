# Combat loss priorities and automatic answers

On ordinary saves a pass at a loss question honours the owner's saved weapon priorities. This can increase the number of points lost. A weapon named first in one unit can take the hit ahead of unlisted entries **across the entire force**. The useful confirmation is the actual named losses, including the unit, weapon and quantity.

## Reproduce

Run from the repository root. Replace the checkout path with a clean copy of sandfront-rules at `d7b9bb404b18a072f49b5802066b9c3b06ebba65`. The final optional flag also tests the desktop decision helper on builds that expose `suggestedLosses` and requires Node TypeScript support.

```sh
node audit/2026-12-28-loss34/check.mjs /path/to/sandfront-rules Rscript
node audit/2026-12-28-loss34/check.mjs /path/to/sandfront-rules Rscript --policy
```

The check starts three Combined Graziani games with automatic deployment and [recorded orders](../../theatre3d/test-field-battle.json). It exercises the packaged Rust engine via WASM and reloads each answer from its preceding save. The tests passed on packaged Rust/WASM `74a3d4ab` and again with the desktop helper on integrated WASM `26dc8264`. The [R check](losses.R) runs the supplied allocation functions with the same point counts and ratings and passes the results directly to the JS assertions. It does not recreate an entire combat in R.

## Evidence

| Seed | Decision | Result |
|---|---|---|
| 4 | Before order index 42, rank the Italian 2nd Libyan Artillery Regiment's 75/27 before its 100/17. | The resulting attack asks Axis, Axis, CW, Axis and CW. The fourth answer leaves 8 and 3 points respectively. Without an order, or after clearing it, 9 and 2 remain. Passing all five questions and submitting the five displayed allocations explicitly give identical choices, events, dice state and final weapon counts. |
| 6 | CW has no placement window at the two questions after order index 42. | The first answer covers four damage. Its preview shows a second question for two. The second preview hides dice after validation. Insufficient allocations return §15.83 for both. Play returns to Axis after the second answer. |
| 23 | At order index 18, CW prioritises 4 RHA's only weapon, the 18/25-pounder. | All six 4 RHA points absorb six damage. Without that priority, three 1st KRRC points absorb the same six. CW also has fresh prisoners at C3020 and C3320, so automation must yield. The next distinct choice is a forced retreat. The recorded route reaches C3926. Passing at **that** prompt elects to stand and opens another loss question for three points. |

Order indices are zero based. Tests explicitly answer the protected questions to see what happens next. With `--policy` they also require the actual helper to decline any active-side placement window. Fresh prisoners belonging solely to CW leave Axis eligible.

## What the owner's instruction means

- [Rust allocation](../../crates/cna-game/src/combat/losses.rs) accepts an ordered subset of the owner's weapon entries. Duplicate, foreign and absent entries are rejected. An empty list clears the order. Set it before combat. The pending loss question accepts only pass or a specific loss allocation.
- For rated combat damage, Rust ranks eligible points by their position in the owner's lists, then descending absorption rate. An older save with `absorb_by_loss_order` disabled ignores this ordering for rated damage. Ordinary direct TOE losses use the largest remaining entry after the owner's list.
- The R functions `take_losses` and `place_losses` in `R/battle.R` accept unit counts for that allocation. Within a unit they consume eligible rows in table order. Reversing the mixed battery's input rows reproduces both legal outcomes. There is no equivalent persistent per-weapon instruction in this R path.
- A genuine fallback difference remains. Seed 23 without priority leaves 1 KRRC, 3 Coldstream, 4 RHA and 7 Medium at **3, 6, 6, 5** in Rust. The R allocation in the same unit order leaves **3, 6, 5, 6**. Both clear the three remaining vulnerability points. Rust picks rate seven and R uses the first eligible row at rate five. A manual Rust allocation matches R. With the explicit 4 RHA preference both yield **6, 6, 0, 5**.

## Boundaries

[The held order](../../crates/cna-game/src/combat/choice.rs) is replayed with the same dice. A pass requests the engine's current priority calculation. Never carry the previous answer over to the next player, support phase or retreat. Preview the explicit shares to check the native limits. A [hidden dice response](../../crates/cna-web/src/api.rs) follows successful validation of an ordinary loss order. A sealed step has its own preview rules and must stay separate.

The original desktop list editor required two live entries. The revised [moves.ts](../../land/src/moves.ts) offers single-weapon units too. Seed 23 provides a reason to keep that control available. A saved list naming just one gun can change a whole stack's losses.

Ordinary save round trips preserve the displayed default. A deliberate stress test replaced only the fourth question's stored `ask.usual` in seed 4 with another valid single-point choice. The loader accepted it. An explicit answer used the altered suggestion while pass recalculated the normal choice. Displayed defaults in manually edited saves are not authenticated. No such modification is needed for the three ordinary examples.
