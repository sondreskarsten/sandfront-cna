# Verifying the replacement displays

## Current opening sequence

The [paired run](https://github.com/sondreskarsten/sandfront-cna/actions/runs/52132151195) checked the [merged opening](https://github.com/sondreskarsten/sandfront-cna/commit/27e74d81b53d4c6f593648f9f0cdbb5edbf6fe71) against [345a6e2](https://github.com/sondreskarsten/sandfront-cna/commit/345a6e24f238562f492d5d3ef2465740dfca6581). All 432 orders in nine scenarios retained their events and saved states. All nine extra saves reopened with the same views. The default commander selected the same first order at all 432 decisions.

Of 441 scenario views, 156 changed to show the active support player's information. The comparison checked ownership of newly visible pieces, loss of enemy visibility and secrecy of opposing mines. The 80 menus with demolition corrections include 13 of these 156, leaving 223 changed views overall. Of 672 corrected quotes, 468 lower the die modifier by one, 142 raise the CP charge by one and 62 do both. Every changed view has a complete digest. For the 67 menus with only price changes, the replay also reverses each revised label and compares the full original view.

```sh
node audit/2026-12-26-play/replay.mjs check audit/2026-12-26-play/order-of-play-frozen.json 48 --order-of-play
```

The older comparisons below describe their own builds. The [observer checks](acting-views.json) and [quote checks](demolition-display.json) use the merged opening.

## Headquarters archive

The [support seat comparison](https://github.com/sondreskarsten/sandfront-cna/actions/runs/52085309306) on `0045d90` checks that the active side stays the same, opposing minefields conceal their real or dummy state and each newly visible piece belongs to the active player. All 432 orders, events and saves still match the archive. The new view projections affect 157 support decisions. Thirteen also have demolition corrections. At Crusader decision 27 one hidden target drops from the enemy count at C3721, which also changes the suggested priority. The archive remains intact. Each entry in [acting-views.json](acting-views.json) records the support seat, phase and complete view digest.

The [paired comparison](https://github.com/sondreskarsten/sandfront-cna/actions/runs/52080321978) ran 432 recorded orders from the headquarters archive at `d246291` against `3e82a45`. Every order, event and save matched. The additional convoy answer is still the only difference at campaign decision 8. In 81 other views the only differences were demolition quotes. Of 684 appearances, 476 lower the die modifier by one, 145 raise the cost by one point and 63 do both. The replay verifies the new view hashes, reverses the exact changed labels and then checks the full original view against the unchanged archive.

The [convoy and withdrawal comparison](https://github.com/sondreskarsten/sandfront-cna/actions/runs/52076150830) repeated the 432 orders against the same archive. All saves matched. Compared with the checks below, one additional view changed at `campaign-game 8`. The Axis can select an alternative report for lane 2 in turn 2 (§42.53). The replay pins the complete new view, verifies this one extra command and removes it to reproduce the original view byte for byte. The orders and events retain their previous checks.

The [paired run](https://github.com/sondreskarsten/sandfront-cna/actions/runs/52069334042) replayed all 432 orders from the ammunition archive in two processes. The [previous build](https://github.com/sondreskarsten/sandfront-cna/commit/a095486531d397c0c8289052483f54d063260a00) first had to match every archived save, event and view. The [revised build](https://github.com/sondreskarsten/sandfront-cna/commit/a860a2ef3a7892856a88c8d5631187d867517480) used the same orders and the original Crusader deployment. The comparison matched commands by ID and inspected the changed fields.

All 441 scenario positions retained their saved bytes. Seven service saves and two final campaign checkpoints also retained their saved bytes and views. The [additional hashes](production-display.json) cover 22 changed commander views and 14 changed event messages in the recorded orders.

| Source of the display difference | Check |
| --- | --- |
| New stage editor | Seven Commonwealth menus gained an optional command. Its balanced totals include the current draw and equipment already booked for that turn. |
| Scenario scoring | Purchase quotes and summaries in Crusader, Rommel’s Arrival and The Long Retreat no longer claim unused replacements are worth VP. Fourteen purchase confirmations show the supply remaining in the pool. |

The [replay](replay.mjs) compares each new view and event against its entire pinned digest, including any unchanged fields. All remaining hashes, all saves and all orders still come from [the original archive](ammunition-frozen.json). It exercises the old Crusader deployment by removing just the new-game marker before deploying and requiring the exact original opening hash. This preserves the first decision from GT56. A [separate scenario test](../../tests/video-replacement-planning.mjs) starts with the GT55 option in a new game and plays through the GT57.3 delivery.

```sh
node audit/2026-12-26-play/replay.mjs check audit/2026-12-26-play/ammunition-frozen.json 48 --production
```

## The naval range example

The supplied §30.15 and [R implementation](https://github.com/sondreskarsten/sandfront-rules/blob/55b3aee28af5a06aa90682e9f28a034c3d5df2e4/R/sorties.R#L2164-L2165) require both tests. In the R check Valiant can sail to B5829 with 100 supplied sea hexes, but cannot with 101. B5828 fails even with 100. R takes the distance as an argument.

Sandfront computes the shortest path through sea and coastal hexes from the two Alexandria cells. The previous implementation used the western limit and connectivity alone. Counting across sheet seams on the current map puts B5729 and B5829 exactly 100 steps away. All 295 destinations remain legal after the correction. The [Rust tests](../../crates/cna-game/src/fleet.rs) change the two constraints separately and compare every offered hex with direct application. The [player replay](../../tests/video-fleet.mjs) checks reach, refusal without mutation and the reloaded position.
