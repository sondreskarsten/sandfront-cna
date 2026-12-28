# Route estimates for shared fuel

The [§49.16 comparison](README.md) establishes which fuel the stack may draw. The quote uses the same movement bills and burn order as settlement. It runs once for each distinct positive fuel total on a private copy of the moving units, their local dump and eligible trucks. Every unit’s bill is nondecreasing in movement CP, so equal totals for the same stack imply equal component bills. Break-off CP is excluded.

The active commander sees `fuel_source` only when the estimate draws from first-line cargo. Its `tank`, `dump` and individual truck amounts sum to the unit fuel cost. Each listed truck carries its own ID and the friendly holder’s piece ID. The amount is the proposed draw. Remaining stock, other locations and opposing records are omitted. The move preview reports only disclosed steps, so a reaction or interruption may change the final charge. Hidden dice and sealed previews stay hidden.

An empty reach list gets `fuel_shortfall` only when at least one raw legal route exists and even the cheapest route costs more than the stack can pay. The usable amount excludes excess private fuel that a different unit cannot spend. The estimate skips carrier stacks, which face separate route, water and driving checks, and forced retreats, which can move despite a shortage.

## Campaign controls

Run `node --test tests/ground-delta.mjs tests/route-supply.mjs`. For browser checks run `node tests/route-supply.mjs --fixtures <directory>` and load the generated saves from that directory.

The [fixture generator](../../tests/route-supply.mjs) deploys Campaign Game seed 1, detaches 6 RTR during organisation and plays to the first Commonwealth movement. It changes supply records directly for comparison. These controlled saves preserve the board and clock. Their edited supply records cannot be reproduced by replaying the deployment orders alone.

| Save | Select | Check |
| --- | --- | --- |
| private.json | 6 RTR at D3612 | Original 64 fuel in the tank. D3613 costs 10 and uses no truck. |
| first.json | 6 RTR at D3612 | Same 645 destinations with the 64 on T15. Moving to D3613 leaves 54 on the brigade HQ’s stationary truck. |
| convoy.json | 6 RTR at D3612 | Detaching T15 leaves 64 on the convoy and zero usable fuel. Cheapest move needs 10. |
| empty.json | 6 RTR at D3612 | Empty T15 gives the same shortage. |
| front.json | 3 RHA at C3721 | The commander offers C4021 for 12 fuel from 1 RNF’s T6. Five remain on the truck after moving. |

The rear 6 RTR route is a map control. The front-line fixture checks the actual commander shortlist against the same deployment with fuel in 3 RHA’s own tanks. No ordering weights are changed.
