# Fleet and shipping decisions

Run `node --test tests/rules-parity-fleet.mjs` with `SANDFRONT_RULES` pointing to a clean checkout of [sandfront-rules c62ff7e](https://github.com/sondreskarsten/sandfront-rules/tree/c62ff7e52f1923270bcadf5a9d7b40dfd5faf295) and a matching native web build. The three tests passed on the integrated 2da26db build with WASM SHA-256 `268979e05fc6be8956dc9d563777f7a9198b97523779edad6918f55ca1b8e42a`. R emitted Windows locale warnings. No tests were skipped.

The times identify the walkthrough claims. The scenario, seed, hexes, ships, strengths and dice below are controlled inputs. The R comparison uses a strict board at the named clock steps. The combined engine uses Graziani’s Offensive, seed 7, deployed by the existing deployment helper. The fleet comparison advances only the date of a saved first-turn organisation position to GT2 so the §60.45 opening restriction has expired. It does not represent a played turn of intervening history.

| Walkthrough | Observed result | Scope |
| --- | --- | --- |
| 3:28:20 | A controlled Commonwealth bombing mission against an Axis coaster returned §41.34 in R. Native coastal ships including A were absent from the land and fleet rosters, while Valiant was present. | Native roster separation only. Direct attacks by player commands and indirect cargo losses are untested. |
| 3:35:25 | Both engines refused to move San Giorgio from Tobruk under §30.17. | R requested a port transfer to Alexandria. The native Axis command attempted a move from C4807 to C4707. Its rejected command left the complete save unchanged. |
| 3:40:38 | R placed Valiant at C4807 and shelled an Italian unit with no supply rows. Native stationing left dump balances unchanged. The Commonwealth barrage quote and San Giorgio’s actual cost were zero. | Only San Giorgio fired in the combined replay. No full native sea-to-land barrage is claimed. |
| 3:41:08 | A legal two-point attack on Valiant at C4807 resolved. Its actual damage matched R's fleet bombardment table at the native roll. The save recorded the blockship as fired. R rolls 11 and 62 left 6 guns and 12 AA, while 66 left 5 guns and 10 AA. R refused each repeat attempt under §30.39. | This compares the blockship at its own hex. The native repeat check observes the spent flag. It does not submit a second plot. The fourth test below covers ordinary batteries. |

## Adjacent hexes

[R fire_at_ships](https://github.com/sondreskarsten/sandfront-rules/blob/c62ff7e52f1923270bcadf5a9d7b40dfd5faf295/R/e-extra.R) compares hex distance. [Native blockship_sea_points](../../crates/cna-game/src/coast.rs) also checks for a sea hexside under §30.17. The six neighbors of C4807 give no actionable disagreement on this map. C4707 and C4806 are inland. C4808 and C4908 are sea. C4708 shares the sea neighbor C4808 with Tobruk, and C4907 shares C4908. This is a source and map check using [the offset grid](../../crates/cna-data/src/map.rs), [sheet C](../../vendor/cna/data/map/sheets.json) and the [terrain records](../../vendor/cna/data/map/hexes.json).

## Ordinary coast artillery at 3:41:08

A fourth test passed separately on the same W14d build. The run selected just the new test and skipped the previous three. At the GT2 barrage decision the replay relocates the 1st Libyan artillery regiment to C4807, replaces its guns, gives it one barrage load and clears common dump and truck ammunition there. These are controlled fixtures. The test submits the native legal plot against Valiant and the empty reply. R uses an Italian battery with the same 105/28 guns against Valiant in Tobruk.

| 105/28 points | R half of total raw barrage | R §41.5 column | Native bomb points | Native ammunition before → after |
| --- | --- | --- | --- | --- |
| 4 | 18 | 1 | 18 | 16 → 0 |
| 9 | 40.5 | 0 | 41 | 36 → 0 |

Two disagreements are explicit checks in the probe.

* The [R firing order](https://github.com/sondreskarsten/sandfront-rules/blob/c62ff7e52f1923270bcadf5a9d7b40dfd5faf295/R/e-extra.R) completed with its entire supplies table unchanged in both cases. The [native charge](../../crates/cna-support/src/land.rs) follows §§50.12 and 50.2 for ordinary barrage ammunition. The ship exemption does not extend to these land guns.
* [R chart_column](https://github.com/sondreskarsten/sandfront-rules/blob/c62ff7e52f1923270bcadf5a9d7b40dfd5faf295/R/rulebook.R) matches inclusive bounds. Its lookup has a gap between 40 and 41. At a fixed 66 the R order with 40.5 caused zero damage, while a direct R lookup at 41 caused one. The native engine rounds up after pooling. Both actual native shots matched direct R lookups using the native integer point count and the observed native roll. A native 66 was not forced. Section 30.35 states the halving step. This comparison does not establish a separate printed rule for rounding a half point.

No gameplay code changed.
