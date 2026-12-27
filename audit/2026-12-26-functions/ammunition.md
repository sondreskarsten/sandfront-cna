# Field ammunition, §§50.15, 50.17 and 50.2

Run [the paired tests](../../tests/rules-parity-ammo.mjs) from the game root with `SANDFRONT_RULES` set to the clean [R revision](https://github.com/sondreskarsten/sandfront-rules/blob/55b3aee28af5a06aa90682e9f28a034c3d5df2e4/R/logistics.R) `55b3aee28af5a06aa90682e9f28a034c3d5df2e4`. Set `RSCRIPT` if Rscript is outside PATH.

```
node --test tests/rules-parity-ammo.mjs
```

The 13 checks passed on integration `b4806a1c8d544d7488f250bb10613145d396de26` with WASM blob `664043ccd59e47ab6f09cc3988aed57297793fab`. R emitted Windows locale warnings and returned valid JSON. The initial comparison against WASM blob `c443f8b41255e5f204efb334eb940435a2f86998` failed eight of 13 checks. The first comparison preceded adding the R salvo replay and separating medium and heavy convoy examples.

## One shot for each weapon

| Controlled unit | R ammunition load | Previous game issue |
| --- | ---: | ---: |
| Six 75/27 guns | 24 | 24 |
| Headquarters with one 65/17 gun | 4 | 1 |
| Headquarters without a gun | 1 | 1 |
| Two 65/17 guns and three 20 mm Breda points | 17 | 20 |

The last battery uses 2 × 4 + 3 × 3. R [prices each weapon](https://github.com/sondreskarsten/sandfront-rules/blob/55b3aee28af5a06aa90682e9f28a034c3d5df2e4/R/logistics.R#L219-L237). Sandfront now uses the same [weapon calculation](../../crates/cna-support/src/view.rs) for the opening issue, replenishment and the planner's two-load target. The planner still subtracts what each counter carries and the stock already at the destination. Existing saved ammo quantities stay unchanged until the player actually draws or fires. The armed regimental HQ pays two points for a close assault, compared with one for an unarmed HQ, following [the class rule](https://github.com/sondreskarsten/sandfront-rules/blob/55b3aee28af5a06aa90682e9f28a034c3d5df2e4/R/supply.R#L65-L74).

## Whose ammunition can fire

A gun with one round and a truck carrying 60 rounds attached to a friendly divisional HQ in the same hex can draw on 61 points. The old game saw only one. The HQ keeps its own personal round. [R's supply selection](https://github.com/sondreskarsten/sandfront-rules/blob/55b3aee28af5a06aa90682e9f28a034c3d5df2e4/R/logistics.R#L113-L133) separates shared stocks from private loads. The [game ledger](../../crates/cna-support/src/run.rs) checks the requesting unit, its side and site, the truck's position and its parent. A transport at another hex, enemy stock, a missing or displaced parent and abandoned trucks each fail independently.

The second- and third-line controls use unattached medium and heavy trucks. Both systems represent these here by separate convoy stock. Neither gives an unstaged convoy's cargo to firing guns. Both examples share the same underlying unit class. The fixtures do not exercise unloading, an attached truck's movement, or transport between hexes.

[The barrage debit](https://github.com/sondreskarsten/sandfront-rules/blob/55b3aee28af5a06aa90682e9f28a034c3d5df2e4/R/battle.R#L333) charges the six-point battery and each HQ gun for a total of 32. The test sets existing private quantities to 24, 1 and 1 and provides a truck carrying 60. Using carried rounds first leaves 54 on the truck and zero on the guns. With local stocks first, the truck retains 28 and the guns keep all 26. Either way the divisional HQ retains its own round. If the truck is empty, giving the battery six excess private rounds cannot supply the HQ guns. Failed orders preserve the ledger.

These tests submit controlled orders to the support settlement method. They compare eligible supplies, payment, restoration and refusal. They do not validate sighting, the target choice, hit rolls, the sequence of combat losses or claims about force positions in the recording.
