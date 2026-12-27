# Sandfront campaign tile inventory

The 7,073 printed cells have **3,193 distinct north-up designs** if a complete tile shows its own attributes, all six shared sides and the terrain it meets. A library allowing whole-tile 60° rotations can cover those designs with **2,520 patterns**. If every neighbor's settlement, coast and site properties are also painted into the center tile, the counts rise to **3,445** and **2,807**.

## Observed combinations

| What each design distinguishes | North fixed | Rotations reused |
|---|---:|---:|
| Center terrain, coastal flag, settlement, place kind and port | 45 | 45 |
| Center and six marked or unmarked sides | 1,498 | 1,029 |
| Also distinguish a map boundary from a neighbor | 1,569 | 1,089 |
| Also distinguish each neighbor's terrain | 3,193 | 2,520 |
| All center fields for the entire seven-cell cluster and the six shared sides | 3,445 | 2,807 |
| Terrain transitions with sheet joins and one-sided tags recorded | 3,298 | 2,641 |
| Full seven-cell cluster with sheet joins and one-sided tags recorded | 3,541 | 2,916 |

The last two rows preserve source annotations for audit. They add no new landforms. These counts cover actual observations, with no reflected tiles. The rotation column assumes that light, labels and other upright elements are rendered separately.

## Reusable artwork

Design layers separately. Of the 3,193 north-up patterns with neighboring terrain, 2,701 occur only once.

- **11 terrain types** produce 20 observed terrain and coastal-flag combinations. There are 37 unordered transitions between different terrain types, plus 11 same-terrain pairings.
- **11 site configurations** and one empty configuration capture settlement, place kind and port. A named place applies to its anchor. The other Cairo cells keep their own settlement data.
- **13 feature classes** become 15 variants if uphill and downhill markings each need distinct art. Features can coexist on one side. There are 55 distinct marked-side combinations, or 62 states including unmarked sides and boundary distinctions.

These are counts of reusable visual ingredients. They overlap and should not be summed into a required asset budget. Units, orders, map labels, procedural placement, continuous elevation and geographic coordinates are outside these static design keys.

## Reproduce and inspect

Run `node theatre3d/test-facts.mjs` and `node theatre3d/tile-inventory.mjs` from the game root with the theatre3d dependencies installed. The [generator](tile-inventory.mjs) bundles [hex-facts.js](hex-facts.js) and uses the [printed map data](../vendor/cna/data/map/) with the [game geometry](../land/src/geom.ts). The [JSON inventory](tile-inventory.json) records source hashes, all member IDs, a representative for every group, motif frequencies and the six directions of every cell clockwise from east.

The 42,438 directions include 990 true map boundaries, nine of them marked. The 359 sheet joins are resolved before counting marks. The source records three tracks and one road printed on just one sheet. An independently computed offset-row comparison verified group membership for all seven definitions in both orientation modes.
