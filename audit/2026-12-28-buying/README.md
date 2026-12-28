# Paired purchases in the full campaign

A seventh replacement point reached the Benina AA Battery by GT7.3. Buying a fifth tank earlier left the extra point in Tripoli. Both purchases cost one prospective point under §64.74. Neither changed recorded Axis movement, assault orders or loss points within its three-turn test.

## Results

Both experiments start from seed 7 with `Game.combinedGame('campaign-game',7n)`, automatic deployment and the regular commander for both sides. Each pair loads one identical decision save twice. The intervention changes one production decision. All convoy loading, movement, training, supply and issue decisions thereafter use the regular commander. The windows overlap and the two effects cannot be added.

| Decision | Through | Run | Credit at start | Credit at end | Issued | Axis moves | Assault orders | Axis loss points | Decisions, both sides |
|---|---|---|---:|---:|---:|---:|---:|---:|---:|
| GT3.1 | GT5.3 | Four CV points | 2489 | 2473 | 0 | 43 | 8 | 93 | 695 |
| GT3.1 | GT5.3 | Five CV points | 2489 | 2472 | 0 | 43 | 8 | 93 | 694 |
| GT5.1 | GT7.3 | Close after six | 2473 | 2462 | 0 | 39 | 5 | 95 | 683 |
| GT5.1 | GT7.3 | Seventh point via Benghazi | 2473 | 2461 | 1 | 39 | 5 | 95 | 690 |

[The first larger order](../2026-12-28-score/first-purchase.mjs) occurs after two Italian AA points at GT3.1. The diagnostic control selects the offered `buy-it16-5` in place of `buy-it16-4`. Both lots reach Tripoli. At GT6.1 the respective four and five CV points are still in stock, with readiness pushed back to at least GT8.1. The optional purchasing adviser declines this extra point because tank training needs an instructor.

At GT5.1 the regular plan already contains five infantry points and one light AA point for Tripoli. The native ledger reports four unmet light AA points after deducting existing stock. Subtracting the incoming order leaves three. Half the minimum lift, less trucks and booked cargo, leaves 4,344 tons available for replacements. One more AA point costs six tons. Four remote AA points already earmarked for Benina remain in Tripoli at this decision. They count against aggregate need. The forecast separately reserves local or moving lots against the receiver's one vacant place.

The experimental sequence is `destination`, `port-3-1`, `buy-it2-1`, `destination`, `port-2-1`. The game then closes production through the regular command. At GT7.2 one uncrated AA point is at Benghazi (A4827). The regular commander issues `move-8-A4829` followed at GT7.3 by `attach-it2-unit:it:benina-aa-battery-1`. Benina reaches 3/3 strength instead of 2/3. Both runs still have seven light AA points in Tripoli.

## Reproduce

From the repository root, run either command. Each rebuilds the decision position using ordinary orders, runs both continuations in memory, checks save/reload and reports JSON to stdout. Allow several minutes per pair.

```sh
node audit/2026-12-28-buying/paired.mjs 3
node audit/2026-12-28-buying/paired.mjs 5
```

Both pairs ran on packaged WASM SHA-256 `74a3d4abd6f33d37fcf60f68d539be011d63583b5c6a0ab60900a092dfde7f25`. On the integrated build `26dc826433a52591614919b0549b6b661163bf22cdec4669645c76b6641687e7`, the opening to GT5.1 yielded the identical decision save. Both GT5 continuations gave the same recorded results, including their order histories and final stocks.

The credit is the Axis production balance only. Losses count visible Axis `losses.points` events. Issued counts Axis attachment orders in points. These short windows establish delivery and cost. A campaign or victory effect remains untested.

## Opt in

```js
import {purchaseStaff} from './audit/2026-12-28-buying/policy.mjs'
const staff = purchaseStaff(LandOrders, {turn: 5})
```

Pass `staff` in the existing computer-play harness's optional staff parameter. Omitting the turn tests every eligible production phase. The wrapper only reorders the commander's existing shortlist. It checks the full transaction on a fork including restoration of the original landing port, and reconstructs its place from the current ledger after reload. A missing command, insufficient room or an unusable route leaves the regular recommendation unchanged.

The adviser only considers one uncrating-stage gun point after exactly six points bound for Tripoli in the full campaign. It checks currently open Benghazi or Tobruk, the same reserve as [native purchasing advice](../../crates/cna-support/src/pools.rs), positive unmet need and a named recipient. A detached projection asks the native production module for a direct issue or a single recommended journey followed by issue. This assumes successful shipping and unchanged positions and truck capacity. The projection cannot roll dice or alter units. The live game still resolves shipping and checks every ordinary command. This experiment leaves the rules and the default commander untouched.
