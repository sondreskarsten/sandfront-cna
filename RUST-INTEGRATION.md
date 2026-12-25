# Sandfront engine integration

Combined operations is the default. A player opening the rebuilt Sandfront-3D.html runs the Rust engine through WebAssembly. The same engine runs in the terminal. Support decisions suspend the existing land clock inside Rust. Rust also holds the supply ledger, squadrons, shipping, replacements and training, and resolves their rules. JavaScript still resolves works and raids.

## Where to make a change

| Concern | Code to edit | Responsibility |
| --- | --- | --- |
| Scenario, unit and map definitions | [cna-data](crates/cna-data/src/lib.rs), [vendored data](vendor/cna/data), [cna-embed](crates/cna-embed/build.rs) | Load the pinned data into native and WebAssembly builds. The supplied [20 reference files](sandfront-rules) are a separate input to [build-data.mjs](build-data.mjs). |
| Pure rules | [cna-rules](crates/cna-rules/src) | Resolve movement costs, combat tables and supply calculations without changing the board. |
| Board and adjudication | [GameState](crates/cna-game/src/state.rs), [orders](crates/cna-game/src/order.rs), [events](crates/cna-game/src/event.rs) | Validate and apply ground orders. Maintain the clock, map occupancy, combat, casualties and victory. |
| Supply ledger and logistics | [cna-support](crates/cna-support/src), [support bindings](crates/cna-web/src/supply.rs), [logistics-game.js](logistics-game.js) | Hold stocks, trucks, wells, rail and truck convoys in typed Rust state and resolve §§48–54. The JavaScript file only passes calls on. |
| Air, convoys, production and training | [air](crates/cna-support/src/air), [sea.rs](crates/cna-support/src/sea.rs), [pools.rs](crates/cna-support/src/pools.rs), [training.rs](crates/cna-support/src/training.rs) | Hold these records in typed Rust state and resolve §§33–46, §§30 and 55–56, §20 and §17.3. air-game.js, convoy-game.js and production-game.js only pass calls on. |
| Combined turn sequence | [Command](crates/cna-game/src/command.rs), [save handling](crates/cna-game/src/log.rs) | Schedule both commanders, guard land orders, preserve support dice and interleave support actions with the ground log. |
| Cross-domain effects | [operations.rs](crates/cna-game/src/operations.rs), [campaign.js](campaign.js) | Rust applies losses, movement restrictions and infrastructure changes. The adapter sends the effects of support missions to Rust and collects movement, fire and repair payments. |
| Browser and model bridge | [cna-web](crates/cna-web/src/api.rs), [bindings](crates/cna-web/src/lib.rs), [land-runtime](land-runtime.mjs), [LocalEngine](land/src/engine.ts) | Use the same bindings and campaign adapter. Keep the original seed as a 64-bit integer. |
| Agent orders | [land-orders.js](land-orders.js), [land-batch.js](land-batch.js), [server.mjs](server.mjs), [cli.mjs](cli.mjs) | Build candidate orders and compact briefs, test batches on forks and check the acting side and decision number. The proposed MCP server remains unimplemented. |
| Display | [Svelte](land/src/App.svelte), [3D reader](theatre3d/unit-reader.js), [3D build](theatre3d/build.mjs) | The client publishes a presentation and lazy field reports. The Axis shipping report projects permitted fields. Both editions load the same compiled client. |
| Separate modes and artifacts | [Classic](CLASSIC.md), [atlas](theatre3d/README.md), [print studio](Sandfront-Print/studio), [original audit](audit/README.md) | Classic 1942 has its own rules. The atlas and print studio do not adjudicate orders. The audit folder preserves the original review and Rust snapshot. |

## How an order travels

1. A human, bot or model chooses an order from the acting commander's presentation. An agent batch first runs on a fork. The decision number counts both land and support orders.
2. Once a ground order succeeds, Rust compares the old and new land clocks. It queues the required support decisions. End-of-turn aircraft maintenance uses the previous turn. Commonwealth training, Axis coastal shipping and truck work keep their original side restrictions.
3. The adapter runs module entry and exit work even for an empty decision. A player can finish a window. Rust rejects ground play until every queued decision is complete.
4. The support module resolves its order using the native campaign dice. Rust records the accepted intent with the ground log position. The adapter flushes effects and refreshes the ledger. A failed support transaction restores the fork.
5. The game sends the active commander's presentation to the client. Rendering, hovering and inspecting must leave the save unchanged.

## Save and replay boundary

The v1 save contains two deterministic random streams. Land uses ChaCha8. Support uses the original 32-bit xorshift sequence seeded from both halves of the land seed. Combining those streams would change subsequent outcomes. The native command header owns the support queue, scenario group, seed state and actions. The remaining module fields retain their insertion order and numeric representation.

For live combined games use the [campaign adapter](campaign.js) through [land-runtime](land-runtime.mjs) or LocalEngine. It supplies the current module fields to `campaignSave` and rebuilds the derived ledger after load. The native layer can reopen an intact combined snapshot. Its retained extension fields alone cannot resolve new missions. A land-only `Log` omits mission effects and cannot reconstruct a combined match. A full save contains both sides' private information. Never send it as a model brief.

## How the support records are read and changed

A campaign keeps five records in Rust: `logistics`, `air`, `convoys`, `production` and `training`. `game.state.logistics` and the other four read a copy. A change to that copy does not reach the campaign. Clone the record, change the clone and assign it to `game.state`.

A caller without a campaign, such as a test or the unit panel, can pass plain records to `SandLogistics`, `SandAir`, `SandConvoys` and `SandProduction`. They are updated in place and take the caller's dice. The records of a campaign always take the campaign's dice. Pass copies of all five to test with chosen dice. Load [land-runtime](land-runtime.mjs) or call `SandLogistics.bind` first, because the rules are in WebAssembly.

## Remaining simulation work

| Priority | JavaScript still running | Destination and verification |
| --- | --- | --- |
| 1 | The adapter's movement, fire and repair payments | The ledger and its rules are in Rust. Quote and apply the payments there too. Check interrupted moves, sealed fire, rejected payments and victory supply. |
| 2 | [Works](works-game.js) | Use the existing construction code. Test builder reservations and rail continuity. |
| 3 | [Raids](raids-game.js) | Move sabotage and countermeasures into typed orders and events. Verify hidden information at handovers and preserve the support draw order. |
| 4 | Remaining adapter and display calculations | Move support choice validation, projections, batch checks and replay into one Rust entry point. Replace text parsing in [air-reader.js](theatre3d/air-reader.js) and simulated issue calculations in [unit-state.js](theatre3d/unit-state.js) with structured reports. Keep drawing and input in the client. |

Each module should have a single writer. Compare each port against v1 before removing its JavaScript implementation. Finish by replaying a complete combined campaign on native Rust and WebAssembly from the same seed. These changes should preserve the existing decisions, map and rule interpretations. Matching v1 does not establish that it implemented every historical rule correctly.

## Provenance and comparison

The workspace starts at [cna-engine e6f2de4](https://github.com/basmith7/cna-engine/tree/e6f2de4428b294604a456695cd4c7d6ed56231e1) with the victory, Italian, calendar and combined patches already applied. The upstream [license](crates/LICENSE) accompanies the source. The data revision is [d4fae30](https://github.com/basmith7/cna/tree/d4fae30aba400ea3a199aa20569b94c628dbb413). Both build paths use [REVISION](vendor/cna/REVISION). The original audit snapshot and patch files are historical references. Edit the crates at the repository root.

Use [BUILD.md](BUILD.md) to rebuild. To compare against the original release, start at the repository root and extract the reference to a fresh folder.

```powershell
Expand-Archive -LiteralPath Sandfront.zip -DestinationPath target/v1
node verify-rust.mjs target/v1/Sandfront 48
python theatre3d/test-parity.py
python theatre3d/test-service-controls.py
python theatre3d/test-delivery.py
python test-finish.py
```

The comparison runs in separate Node processes to avoid shared JavaScript globals. With seed 7 it checks deployment and the first 48 decisions of all nine scenarios, including ordered events, saves, views, briefs and periodic reloads. It ignores the order of keys inside an object, because Rust writes the keys of some new records in another order. This samples 432 orders. The final-decision browser test independently checks the archived end-of-campaign save.
