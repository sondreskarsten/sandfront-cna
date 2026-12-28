# Does a supply flight get Axis formations into combat?

**Keep the flight experimental.** It changed which attacks were possible when the front held still. Once both commanders were free to act, all three paid flights produced the same number of assault orders as ordinary play. The useful fix was in the commander's response to an unfunded attack.

## Reproduce

Use Node 24 and run `node --test tests/scripted-opening49.mjs` from the repository root. The [test](../../tests/scripted-opening49.mjs) uses the fresh Land game, normal deployment and the top recommendation on each side through the first reserve release of Graziani's Offensive. The only intervention in each pair is an Axis supply flight during organisation. The test prints metrics from accepted orders and resulting events. It rechecks the rankings, live save, actual seal and reload.

The comparison used the same native module (SHA-256 `82d2f34722dbcc98c489ade6b043e397d7aba0985cfaf3d603d5f55b93e8cbe7`) with the [original commander](https://github.com/sondreskarsten/sandfront-cna/blob/6448d2be47eb4bbb97844bd4cb8774d356ad59f7/land-orders.js#L449-L471) and the repaired one. When running against the original commander, set `SANDFRONT_SCRIPTED49=before` to assert its 16-row result. The variable only changes expectations.

## What happened

| Seed | CW strength points lost without flight | CW lost with flight | Axis lost in either run | Assault orders per run |
| --- | ---: | ---: | ---: | ---: |
| 7 | 26 | 25 | 0 | 1 |
| 53 | 25 | 26 | 0 | 1 |
| 67 | 26 | 24 | 0 | 1 |

All six attacks targeted C3922 and ended with four defenders surrendering and 12 prisoners. No attack reached a contested assault roll. The correction preserved 31 assignments and raised gross Axis combat CP charges from 210 to 215 in each flight branch, matching the controls. The table's losses did not change with the correction. This short trial says nothing about campaign win rates.

1. The test flies a real, unmotorised supply unit from Tripoli to the Maletti division HQ at C3617. The [native order](../../crates/cna-game/src/air_lift.rs) checks the destination, friendly headquarters, forward limit and the one-flight allowance. It debits 12 fuel at the source. Movement subsequently spends another 4 of the original 60.
2. The 1st Libyan artillery uses 4 of the 5 delivered ammunition points during barrage. The remaining point makes Sceferzen at C3419 appear individually eligible for close assault. The [joint ammunition plan](../../crates/cna-game/src/ammo.rs) assigns it to the 1st Libyan anti-tank company instead. The actual debit comes at assault.
3. On the first Axis seal the full 31 assignments fail §32.21 for Sceferzen alone. The original commander kept the first 16. The native engine accepts the other 30 unchanged, and also accepts all 31 if Sceferzen uses its own offered one-point anti-armour fire at C3320. Preview stays sealed. The test checks only the first player's own eligibility on a fork before any opposing answer. A second answer would resolve both plots and must never be explored for information.
4. A separate seed 7 control holds both armies still and guns silent until force assignment. Ordinary ranking then gives two anti-armour shots and no close assault without a flight or with a flight to C4020 costing the same 12 fuel. Flying to C3617 instead lets the garrisons spend 3 ammunition. C3020 sees contested combat and C3320 surrenders. The test stops at the free placement of six prisoners before issuing another order.


## What transfers from the R scripted player

Reference version [sandfront-rules 3f63afc](https://github.com/sondreskarsten/sandfront-rules/blob/3f63afc7269c91f9be59c247e828d5851f3bb624/R/reenact.R). These are planning ideas for the computer player. The native engine decides what is legal.

- **Contact.** [Keep an open goal](https://github.com/sondreskarsten/sandfront-rules/blob/3f63afc7269c91f9be59c247e828d5851f3bb624/R/reenact.R#L454-L484) for units due to assault or bombard and their headquarters. [Plan a move and its support together](https://github.com/sondreskarsten/sandfront-rules/blob/3f63afc7269c91f9be59c247e828d5851f3bb624/R/reenact.R#L307-L418), comparing remaining path cost before expenditure and avoiding a move that strands a serviced group. [At contact](https://github.com/sondreskarsten/sandfront-rules/blob/3f63afc7269c91f9be59c247e828d5851f3bb624/R/reenact.R#L1023-L1056), exclude bare HQs and duplicate nested participants. Keep historical targets, future knowledge and the reenactment's search for favourable dice out of ordinary games.
- **Rail.** The [scripted Commonwealth queue](https://github.com/sondreskarsten/sandfront-rules/blob/3f63afc7269c91f9be59c247e828d5851f3bb624/R/reenact.R#L711-L777) groups unspent foot units on an open route with a common destination and a gain of at least ten hexes. It can plan up to three two-point trains. The [native Land limit](../../crates/cna-game/src/rail.rs) is one two-point stack each way and up to two supply units in one direction per stage. Reassess pending riders each stage. [Supply to a useful railhead](https://github.com/sondreskarsten/sandfront-rules/blob/3f63afc7269c91f9be59c247e828d5851f3bb624/R/reenact.R#L818-L840) remains a candidate for separate testing.
- **Flight.** The [R planner](https://github.com/sondreskarsten/sandfront-rules/blob/3f63afc7269c91f9be59c247e828d5851f3bb624/R/reenact.R#L898-L929) prefers off-map supply with over 12 fuel and positive ammunition, near an open formation short of fuel or ammunition and over two hexes from its goal. Native §32.37 allows one per side per turn during organisation in abstract Land supply. It requires an unmotorised supply unit, endpoints in major cities, villages, Tripoli or Tunisia, no enemy combat unit within five hexes of an on-map origin and a receiving division or brigade HQ no farther forward than the foremost friendly division HQ. Verify [actual traced access](../../crates/cna-game/src/supply.rs) to all intended recipients and budget for other users before paying. The test chose C3617 experimentally. It does not assert that a flight occurred historically or that the R planner would choose it.

[The initial attacker's validation](../../crates/cna-game/src/combat/segment.rs) can expose its own [unfunded assignment](../../crates/cna-game/src/ammo.rs) without resolving an answer. [Public preview](../../crates/cna-web/src/api.rs) deliberately returns `{"hidden":"sealed"}`. The controlled refusal on the first seal's isolated game copy was

```json
{"illegal":{"case":"32.21","reason":"unit:it:sceferzen-oasis-garrison-bn owes 1 ammunition and no supply unit in range can pay it"}}
```
