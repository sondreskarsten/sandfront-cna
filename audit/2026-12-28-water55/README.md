# Water for the formation that can move

**Keep this as an experiment.** One change to a real convoy order let a stalled Axis regiment advance. Its next water issue failed. Stopping where water was available preserved another movement window at twice the movement fuel. Other formations went without water. No attack occurred in these windows.

## Reproduce

Tested on base `dd01d8a` plus [the contact diagnostic](../2026-12-28-contact55/), Node 24.22.1, with the same checked-in WASM. Run from the repository root.

```sh
node --test tests/water55.mjs
node audit/2026-12-28-water55/paired.mjs checkpoint20/stall-axis.json 2
node audit/2026-12-28-water55/paired.mjs checkpoint30/stall-axis.json 1
```

The first command exercises the ranking and vetoes against [reduced public inputs and recorded receipts](observed.jsonl). The other commands require the original archived saves outside the repository. To rerun all five native branches and compare the complete records, set `SANDFRONT_WATER_SAVES` to the parent of the two checkpoint directories and run the test again. Each record identifies its original save by SHA-256. The program takes ordinary ranked orders up to the first Axis truck convoy. It checks a common save hash at the fork and executes real game actions onward. It never edits a save or consults an opponent's logistics.

## First preventable decision in the two positions

The Axis was already dry at the movement stops. [The adjacent-hex checks](../2026-12-28-contact55/blocked.jsonl) showed §52.5 refusals at both stops. The next truck convoy is the first opportunity examined for water relief. This cannot date the earlier decisions that caused those shortages.

At GT20.3, after ten ordinary decisions, C4021 had 58 water. [Demand](../../crates/cna-support/src/routes.rs#L604) protects the source's own requirements and subtracts staged cargo. [Shipment](../../crates/cna-support/src/routes.rs#L670) accounts for truck lift and driving water. The commander could send at most the 22 quoted to Maletti by this order. The remaining 36 in the source marker did not produce a further ranked water run. Cargo may stay on trucks at a site without a dump, so a destination marker alone cannot prove a failed delivery.

[Native relief estimates](../../crates/cna-support/src/orders.rs#L568) count combat units with ammunition and fuel expected to be restored. [The priority](../../crates/cna-support/src/orders.rs#L736) gives the number restored precedence over points and travel. [The commander](../../land-orders.js#L112) prefers the highest emergency water job. But [water issue](../../crates/cna-support/src/run.rs#L745) pays whole engine bills in order, including headquarters. The stack can still be immobile if a required headquarters goes dry.

* Ordinary play chose 22 water for C3925. The estimate was five combat units. At the next movement four of six actually showed water. Maletti HQ and three other pieces still showed dry. The entire column had zero routes.
* The diagnostic chose the same park's 9-water offer to C3825, a shorter run restoring one combat unit and its HQ. The ordinary commander then sent 12 to C3925 from a different park. These two trucks spent 15 convoy CP and three fuel versus eight convoy CP and two fuel originally. Maletti then had eight dry pieces, four in combat units. Aresca and XXI(L) were both watered.
* This preference only considers the first emergency. It requires a single fully dry HQ group with no pin, withdrawal, garrison, carrier indicated by motorisation or reserve. It compares the visible quoted water to a single daily issue using strength for the restricted HQ, tank, reconnaissance and artillery group. The smaller offer has to cover the whole estimated issue, restore all its combat units and use the same source and park with no higher quoted trip cost or breakdown points. Unknown wording or missing figures leave the ordinary choice intact. No future weather or concealed cargo is consulted.

## What the commander did with the opening

| Measure | Ranked control | Smaller complete delivery | Same delivery then water stop |
|---|---:|---:|---:|
| Water issued at 21.1 | 193 | 191 | 191 |
| Dry units at the 21.1 issue | 74 | 76 | 76 |
| Aresca routes at 21.1 | 0 | 56 | 56 |
| Aresca destination at 21.1 | C3825 | C4027 | C3926 |
| Aresca routes at 21.2 | 0 | 0 | 21 |
| Dry units at the 21.2 issue | 74 | 78 | 76 |
| Aresca destination at 21.2 | C3825 | C4027 | C4027 |
| Aresca movement CP over both windows | 0 | 3 | 3 |
| Aresca movement fuel over both windows | 0 | 8 | 16 |
| Aresca fuel held after 21.2 movement | 22 | 13 | 6 |
| Hexes to nearest visible enemy combat unit | 5 | 2 | 2 |

The ordinary commander chose the three-step move to C4027 when supplied. Two engine routes ended next to visible enemy units without an interruption or added disruption. The commander did not choose them. The next water issue left both pieces dry and unable to move. All cases still reported short stores and two ammunition in the group.

For the second experiment [water-stop.mjs](water-stop.mjs) changes just one movement choice after the relief. It requires a one-step route toward the front with a confirmed whole group preview, lower CP, no more fuel, and visible water budgeted for the column and local pieces in hot weather. The original destination must be dry and outside contact. C3926 held 138 water. The stop cost one CP and eight fuel. At 21.2 the 21 routes still included two ending next to opponents. Ordinary ranking selected C4027 again for two CP and eight more fuel. That extra stage consumes another movement fuel charge. A further issue after arrival is outside this test.

The logs distinguish reported water issues from the surviving positive-strength roster. Fuel held can change through more than movement charges. Off-map marches consumed another 540 and 180 reported fuel identically across the three branches. Movement, convoy and off-map fuel are separate measures.

## Late negative control

The old GT30.2 position started with 491 water visible at C4021. At decision four the current commander already dispatched 87 to C3925 for eight convoy CP and two fuel. Its estimate covered all six fighters, and this report also had two pinned counters. The diagnostic left the full dispatch alone. Subsequent ordinary dispatches included a bulk supply order that delivered to C3825. By 30.3 Maletti had 18 routes and Aresca 79. Both were clear of water shortages. Neither had a route ending beside an enemy without interruption or added disruption. No on-map movement or assault followed in this Axis window. Both branches produced identical orders and final save hashes.

## Limits

These short continuations leave win rates and a fresh campaign's ability to sustain contact through turn 30 unresolved. The receipts list explicit water jobs and the later effects of distribution. They do not itemize all deliveries inside bulk orders. The alternative spends water on a whole mobile column at the expense of individual fighters elsewhere. The second alternative buys time at additional fuel cost. Neither is supported as a change to automatic play.
