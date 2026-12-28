# Four controlled checks from the worked examples

The [new tests](../../tests/video-assault-round26.mjs) extend the existing [ground controls](../../tests/video-ground.mjs) and [organisation controls](../../tests/video-organisation.mjs). The claims come from the supplied [coverage register](../video-examples/coverage.md), [organisation notes](../organization.md), [land notes](../land.md) and [Graziani walkthrough](../video-examples/ground.md). None of these positions is an uninterrupted replay of the source game.

## What the orders establish

1. **4:46:17.** The combined Graziani seed-9 fixture follows the original test's controlled placement and truck loads, then issues the motorisation orders. At C3922 the uphill track to C3821 costs 3 CP. An uphill attempt over the escarpment to C3921 fails §8.4x with no save change. The two unfinished-road steps via C3822 cost 1 CP apiece with a declared zone between them. Ground 1 identifies the edges and absence of a ridge. Ground 16 ends the segment successfully at six SP and rejects seven there under §9.14. These checks distinguish the clear hex's stack limit from its approach costs.
2. **6:15:29.** After the approach, sealed gun positions, barrage and force assignments are submitted using real orders. As in the original controls, use separate seed-9 draw positions 109696 for barrage and 496 for anti-armour, with controlled ammunition. Defender 1 KRRC and attacker IX are pinned. The exchange leaves five CV33s. The original assault window at draw 77 gives a defender 42 and a retreat with loss base 45. The counterfactual at draw 191 gives morale 51/53, attacker 44 and defender 11 on +2. The attacker still loses 5%. The defender loses 25%, so floor(45 × 0.25) gives 11 raw points. The defender's dice sum of two triggers capture. The extra die is 4.

   The [prisoner chart](../../vendor/cna/data/tables/prisoners-captured.json) gives 50%. The [assault code](../../crates/cna-game/src/combat/assault.rs) includes forward-gun vulnerability before [allocating the captured share](../../crates/cna-game/src/captured.rs). Six infantry at two plus three forward gun points at two give 18 raw. The first five infantry cover the captured share of nine. Default payment loses four A9s at three plus the same three gun points. Three captured tanks cover nine, with no infantry prisoners. Both branches round-trip before and after settlement. The video describes a hypothetical roll. The loss choices and resulting captures here belong to controlled branches.
3. **3:25:36.** Each truck class passes its single-point fuel and water limit on reload and rejects one extra. Motorising five infantry TOE requires 10 light, 5 medium or 3 heavy points. One fewer is refused without mutation. The [route code](../../crates/cna-support/src/routes.rs) applies the supplied F152 B reading of [chart 54.2](../../vendor/cna/data/tables/truck-characteristics.json). Two clear track steps give 6/4/4 breakdown points. A single sloping track step gives 5/3/3 because light trucks pay an extra point for the entered hex and another for the slope. In the supplied rules checkout 3a7317f, inst/variants/points.csv marks F152 B verified and flags the inconsistent printed wadi example. This check uses the clear and sloping tracks. The separate [relay test](../../tests/video-relay.mjs) already checks the handling cost and stage-specific embargo on newly received goods. A later stage permits a new column to lift the cargo.
4. **2:52:13.** Two abstract Campaign Game starts use the ordinary movement helper, then relocate and detach only the 129th and 3rd Coldstream Guards, moving their existing supply units alongside. Each side takes the initiative in turn. Sealed positions, empty barrages, force assignments and assaults show 129th contributes five raw attacking and five defending, consistent with the deployed code x battalion's five TOE and the [unit chart](../../vendor/cna/data/tables/unit-characteristics.json). The opposing battalion contributes twelve defending and six attacking.

## Proposed register edits

For the 453 groups at ab48445, the following four proposed changes alone would give 36 Native scenario, 383 Controlled, 13 Table or calculation, 21 Partial and 0 Open. Keep all existing links, add the links listed below and retain the timestamps. The grouped truck claim covers the class differences and F152 B. Keep the separate note in organization.md that the same-stage relay restriction also depends on the received-goods ledger.

| Time | Proposed category | Additional tests | Proposed summary |
| --- | --- | --- | --- |
| 2:52:13 | Controlled | [assault round26 4](../../tests/video-assault-round26.mjs) | 129th has code x, 5 TOE and 10 CPA. Separate assaults give five raw attacking and five defending. |
| 3:25:36 | Controlled | [assault round26 3](../../tests/video-assault-round26.mjs), [relay 1](../../tests/video-relay.mjs) | Five infantry TOE take 10 light, 5 medium or 3 heavy points. F152 B gives 6/4/4 BP over two clear track steps and 5/3/3 on a sloping track. Newly arrived cargo waits until the next stage. |
| 4:46:17 | Controlled | [ground 16](../../tests/video-ground.mjs), [assault round26 1](../../tests/video-assault-round26.mjs) | Clear C3922 holds six SP. The slope costs 3 CP uphill, the upward escarpment blocks vehicles and the road to enemy contact costs 1+1 CP. |
| 6:15:29 | Controlled | [assault round26 2](../../tests/video-assault-round26.mjs) | Controlled defender 11 on +2 costs 25% and triggers capture. With die 4 the loss choice yields five prisoners or three captured tanks. |

## Reproduction

On ab48445 with its checked-in WASM 7ff0a735, all 14 selected checks passed, including the four new tests and both structural checks against the unchanged index.

```sh
node --test --test-name-pattern='4:46:17|6:15:29|3:25:36|2:52:13|4:45:26|2:52:41|3:25:59|5:15:05|4:41:19|6:03:08|4:51:20|Video index' tests/video-assault-round26.mjs tests/video-ground.mjs tests/video-organisation.mjs tests/video-relay.mjs tests/video-index.mjs
```
