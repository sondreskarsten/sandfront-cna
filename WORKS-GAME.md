# Field engineering

In Combined operations, use **Field report → Engineering** to find damaged roads, cut railways, workshops and current projects. Select a row to centre the map. A red cross marks a damaged site and a gold hammer marks a project. Click a highlighted hex during **Field engineering** to narrow the order list. The small location button finds the worksite. The large button assigns the named crew and spends supplies.

## What the orders do

- **Roads** use §24.53. An infantry battalion with three infantry points, an engineer or an eligible HQ can work in its own hex. Engineer battalions and eligible mixed crews can reach two neighbours as well. Each hex costs two stores. Bomb damage turns a road into a track until repairs finish. Completion updates movement, the drawn road and truck routing.
- **Railways** use §§24.61–67. An engineer can repair broken sections. The two New Zealand railway companies can extend the line toward Tobruk from the current railhead. One needs two stages, both together need one. Extension and repair cost one stores point per hex. Each extension opens one printed edge. From September 1940 the first extension is from D3615 to D3515 on the western route. A cut must be restored before construction can proceed through it. A unit can spend a stage demolishing rail.
- **Air facilities** include strips, airfields and facilities for flying boats. A squadron working on a facility has fewer options for flight. See [Air operations](AIR-GAME.md).
- **Workshops** can be built, restored or dismantled with the appropriate workers and supplies. Availability affects both the physical truck parks and native vehicle repair orders. See [Logistics](LOGISTICS-GAME.md).
- **Fortifications and mines** use the ground orders during organisation. Select the hex and tick the builders. A level of fortification costs 30 stores and requires three stages. A real minefield uses 15 ammunition and 15 stores. A dummy uses three stores.

A construction site in hot weather needs ten extra water points. Required stock is debited when work starts. Rejected orders roll back the whole transaction, including the native construction record. Stopping work forfeits expended materials. A road or rail crew loses the stage if it spends CP, is pinned or is caught in a storm. Leaving the worksite abandons the project. Staff orders for port, supply, road, rail and air projects consult builder assignments. A friendly formation elsewhere on the map cannot contribute its cargo.

## Attacking facilities

During a barrage, add a fire and choose the named facility or road or railway hex. The sealed order does not resolve until both players have answered. The game uses the gun's eligible targets, pooled actual barrage strength, applicable shifts, ammunition, CP and warship restrictions. The supply and air effects use the §41.5 chart under §§12.51–55. The log records the revealed firing order and damage. Inspect the target hex after the attack.

## Choices and limits

The map represents roads and railways as edges between hexes. Damage in a hex affects the links touching it. A finished road hex completes its adjoining printed unfinished segments. The rail extension follows the connected westward route from Alexandria and excludes the Delta branch. No construction is offered on the unused Benghazi–Barce railway. One road or rail order can group adjacent sites of one type. Mixed construction and rebuilding in a single assignment are omitted. A player may stop work of any kind in every window of the campaign that is theirs (§24.16). Completion is processed at the next stage boundary before initiative. An enemy unit exerts control unless its owner has said otherwise (§§10.11, 10.16), and that stops the work. Workers take no room on the road or track in their hex (§24.12), and count toward the stacking of the hex itself.

The [controller](campaign.js) and [field engineering](crates/cna-support/src/engineering.rs) use the supplied §24 rules with the [pinned map data](vendor/cna/data/map) and the [native engine changes](land/combined.patch). [Integration tests](test-operations.mjs) check deployment, an actual road project, costs, interrupted work, a railway fixture with both companies moved to the head, a cut and repair, and a sealed artillery salvo across a reload.
