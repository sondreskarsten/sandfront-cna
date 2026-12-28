# Finishing an interrupted approach

**Withhold the change.** The extra step worked and opened one more genuine Axis assault. Maletti's column was no longer adjacent at its next movement window and barely carried ammunition. Both later Axis stalls had a more basic constraint. The eleven leaders queried at each final decision all included an unwatered piece that the engine barred from moving.

## Reproduce

Base `dd01d8ad8d6c84125c6d599033adac9f901af159`, checked-in WASM SHA-256 `2cc60aa6b11a3cc26b1a65f182dad6dbe6b1805818ce4a0ebf0cef504dbdc2ea`, Node 24.22.1. Run from the repository root. The first two commands need no external saves.

```sh
node --test tests/engagement55.mjs
node audit/2026-12-28-contact55/paired.mjs 97 2
node audit/2026-12-28-contact55/paired.mjs checkpoint30/stall-axis.json 1
node audit/2026-12-28-contact55/paired.mjs checkpoint30/stall-cw.json 1
node audit/2026-12-28-contact55/paired.mjs checkpoint20/stall-axis.json 1
node audit/2026-12-28-contact55/blocked.mjs checkpoint30/stall-axis.json checkpoint20/stall-axis.json checkpoint30/stall-cw.json
```

The last four commands take paths to archived campaign positions outside the repository. SHA-256 fingerprints of the inputs and observations are in [observed.jsonl](observed.jsonl) and [blocked.jsonl](blocked.jsonl). Only the fresh game uses `combinedWithOpening('campaign-game',97n,true,{})` and automatic deployment. Later rows are continuations of old saves on the same current runtime. Counts begin at the save, and the two GT30 rows overlap. Do not add them together.

## What actually changes

The movement ranking in [land-orders.js](../../land-orders.js#L626) skips a formation already marked moved. An interrupted march counts even if the legal destination remains short of the goal. [Round 40](../2026-12-28-march40/) considered interruptions at the final step. Here the order still has at least two hexes to go. The proposal is confined to this audit. It never issues an attack, overrides an existing order for the same group, or changes scoring or legality.

The two sides use the same procedure. Remember a paid prefix only when the selected route and the route to the stopping place were both priced during ordinary ranking. Require the intervening public declaration and the same paused column at its very next decision. Reprice and preview just the original next hex. The new step must put the whole group beside a single newly declared position, without another interruption, disruption, carrier fuel or a cumulative cost above the original quote. No dry, short, pinned, unarmed or departing combat element qualifies. Count only infantry, tanks and reconnaissance carrying enough for even the §50.2 armour rate. Require twice the visible opposing strength in those elements. This is deliberately conservative about the price of one volley. It does not guarantee a second attack or future water.

A public start-of-march interruption produced no proposal. The regression also checks vetoes for stale, changed, missing and hidden confirmations, an existing move, insufficient stores or strength, changed units, new clock, additional costs, a second interruption and a reload. The ordinary command and public order prefix match before intervention. The save remains unchanged during scoring and extra inspections. The extra order must produce exactly the promised units, step, CP and movement fuel. A refusal is never retried on another target.

### Fresh seed 97

At ranked decision 58 the Commonwealth had just declared control from C3721. Maletti had already paid 4 CP and 19 fuel from C3617 to C3819, intending C3821 at 8 CP and 38 fuel. Ordinary play switched to a C3921 order. The alternative moved the original 15 pieces to **C3820** for an additional **2 CP and 19 fuel**. This left ordinary assault assignment in charge. The new battle at C3721 was 58 against 24. The Axis lost three strength points, the defender none.

| Stage and side | Movement CP | Movement fuel | Combat CP | Resolved assaults | Loss events in strength points | Breakdown points |
|---|---:|---:|---:|---:|---:|---:|
| 1.1 Axis | 20 → 22 | 135 → 154 | 270 → 384 | 2 → 3 | 89 → 68 | 16 → 24 |
| 1.1 CW | 20 → 25 | 12 → 26 | 41 → 50 | 2 → 2 | 11 → 3 | 0 → 0 |
| 1.2 Axis | 5 → 1 | 10 → 10 | 148 → 220 | 1 → 1 | 1 → 88 | 0 → 0 |
| 1.2 CW | 44 → 36 | 64 → 46 | 36 → 27 | 1 → 2 | 11 → 8 | 1 → 0 |

The same column had 52 strength at the fork. At the next Axis movement window the ordinary branch had 51 strength with ammunition. The experiment had 48 strength and only four with any ammunition. Neither was adjacent to an enemy combat unit then. Adding recce to a tanks-only screen exposed a genuinely legal opportunity (22 qualifying strength against nine). The second stage shows why even that stronger force is a poor basis for a standing order. The different engagement also changes later dice and responses. The broad loss totals are observed branch outcomes, not direct casualties from the new assault.

### Distinguishing a budget stop from immobility

At the end of 1.1 movement both sides had moved five independent leaders. The normal cap then stopped the general search. Nine nearby Axis leaders still had previewable clean routes to enemy adjacency. For example 1 Libyan at C4020 could reach C3921 for 2 CP and 10 fuel. Of six sampled Commonwealth leaders, three already touched the enemy and could shift to a different adjacent position. None of the other three had a clean contact route. These quotes do not establish that another advance was wise.

| Archived start | Paid Axis / CW movement CP | Axis / CW fuel | Resolved assaults | Observed final movement search |
|---|---:|---:|---:|---|
| 20.3 Axis | 8 / 0 | 146 / 0 | 0 / 0 | Axis 11 empty queries after one leader moved |
| 30.2 Axis | 12 / 63.5 | 57 / 138 | 0 / 0 | Axis 11 empty after two leaders moved. CW five moved, no new general query |
| 30.2 CW | — / 63.5 | — / 138 | — / 0 | Same CW outcome from its own handoff |

[blocked.mjs](blocked.mjs) asks the engine to preview each neighboring map hex for the leaders whose queries were empty, immediately before ending movement. At 20.3 there were 48 refusals under §52.5, eight under §8.4x and six under §8.37. At 30.2 the numbers were 50, nine and seven. Every queried leader had a §52.5 refusal in each sample. [The rule](../../crates/cna-game/src/movement.rs#L719) names water or pinning. Every identified friendly blocker showed a positive dry count and no pin. For Maletti at C3925 the count was 31 and later 60. More search alone cannot move those columns.

The bounded search still misses other units. At 20.3, 4/1AR at C3926 could reach C4028 for 3 CP and 3 fuel, but its group was short. At 30.2 Trvli at C4021 had 295 priced routes, none cleanly reaching contact. Commonwealth 3 RHA at C4131 could reach C3826 for 7 CP and 8 fuel after five other leaders had moved. It too was short. The experiment did nothing at all three archived starts, with identical order and final save hashes. The next question is whether an earlier delivery can prevent dry immobilization.

## Reading the records

- `cp` sums actual movement step costs on move orders, once per stack step. `fuel` sums reported movement charges. `combatCP` is separate and can charge several pieces. `assaults` counts orders and `resolved` counts actual assault events. Losses and breakdowns can overlap.
- `finish.idle` counts on-map combat pieces without a recorded CP charge when movement ends. It cannot measure spare legal CP. The optional first-stage control survey takes up to 12 nearby independent leaders within ten hexes, excluding moved, reserve and garrison heads. `direct` counts routes ending adjacent to a visible enemy combat piece with no new disruption, shortfall flag or interruption. The survey previews the cheapest such route, otherwise the cheapest clean one. The result describes an individual alternative against an unchanged state. Shared fuel, stacking or newly declared zones can conflict across alternatives.
- `battles` lists stage, attacker, target, raw attacking and defending values, then each side's losses. `follow` measures surviving on-map strength of the original group. `carryingAmmo` only requires a positive amount. One opening and three partial continuations cannot establish a win rate or predict a whole campaign.
