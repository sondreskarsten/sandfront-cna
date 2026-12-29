# Combined operations

This is the default in [Sandfront](Sandfront.html) and [the terminal](AGENT_PLAY.md). Each of the nine scenarios can be deployed automatically or by hand. The optional **Land game** still uses supply counters, the ground-only walkthrough and its original saves. Classic 1942 has separate rules.

## Reading the board

- Orange counters are Axis. Blue counters are Commonwealth. Choose **Front** to return to the opening sector or **Fit** for the whole theatre. The small **Theatre** map follows the viewport. Click it or a port name to move the camera. Use **−** on the inset to fold it away. Phones start with the inset folded.
- The heading names the active side and phase. A reaction, handover or sealed decision can change the active side midway through movement. The rule number opens the field reference. **Objectives** opens this scenario’s victory rule.
- **Field report** opens a searchable roster of the active command. Switch between ground, supplies, transport, air and engineering. Flagged units appear first. Readiness is for the current phase. A fully armed squadron can be unavailable because of weather, basing or another assignment. A formation’s carried stock excludes any shared dump. Selecting a place in this report does not move the unit.
- During support decisions, a dashed outline identifies a possible location. Select a hex to narrow the order list. The crosshair next to a command centres the board without issuing the command. At high zoom a small crate marks local stock and a truck marks transport. During air operations a plane marks aircraft available to the active commander. The ring marks a selected target. Dashed routes show that side’s plotted flights.
- The gold button issues one suggested order immediately. Read the quantity, stage and destination below it before accepting. **Finish phase** leaves optional actions unissued. On the ground, use **Suggest orders** for a shortlist or select a formation and use the map and phase controls. Moving can trigger an interruption before the intended destination.
- In **Commanders** delegate support work per side. Use Human to keep ground decisions yourself, Computer to automate an entire side or LLM to connect a model through the local server. The computer is a deterministic heuristic. Pause or change seats to take over. Reloading a save starts with both seats human.

## Following a turn

In fresh September 1940 starts, the Axis books its first two sailings before strategic air assignment. The turn 1 booking closes when you finish this opening window. During regular convoy planning you can still fill any unused capacity for turn 2.

When you control Axis support on a wide 3D board, **Split cargo by port** opens the individual sailings. The free tonnage is the remaining ship capacity. Each port also has a separate limit per stage. Select a port's tonnage, choose a stage and compare cargo by weight. **Load** books the selected quantity. The crosshair centres the map without loading anything. Tripoli is off the board. A booking becomes a sailing only once the convoy departs.

| Window | Decisions and effects |
| --- | --- |
| Start of turn | Plan available strategic flights. In the three §64 campaigns, allocate production. Send cargo, assign protection, search sea lanes and strike convoys. Check stores and rations. |
| Organisation | After initiative declaration and the weather roll, absorb available replacements. Transfer stock, allocate water and supplies, and assign port work. Organise formations on the board. Incoming shipments are processed as organisation closes. |
| Operations | Station eligible warships. Plan land support flights. Both sides commit before resolution. Losses, pins, fuel and ammunition change later options. Designate reserves and carry out ground movement, reactions, fire and assaults. |
| Transport | After each side’s combat, issue truck orders, move trained replacements when available and arrange Axis coastal shipping or carry Commonwealth troops by sea. Pass the transport review to continue to rail, repair and patrol opportunities. |
| Turn end | Resolve maintenance and advance to the next turn. The scenario deadline or automatic victory opens the score report. Check the result for each army. A side can finish with no victory level. The full campaign uses the engine’s names Tactical, Decisive and Strategic for the three §64.76 thresholds Marginal, Decisive and Smashing. |

Empty windows close automatically. Scenarios that begin or end partway through a turn have shorter calendars. The engine resolves mandatory housekeeping even when no optional order is offered. The [Rust command clock](crates/cna-game/src/command.rs) schedules decisions. [The campaign adapter](campaign.js) calls the support modules at each boundary.

## How the rules affect one another

The [ground engine](land/combined.patch) uses actual formations, weapons, terrain, losses, cohesion, contact, stacking, initiative and reserves. The combined controller replaces abstract supply counters, pre-play convoy rolls and the abstract harbour strike. The [uploaded files](sandfront-rules) supply chart values and parameters for the added systems. The [Living Rules data](vendor/cna/data) supplies the ground map and compiled engine tables. The field reference indexes the 20 uploaded files. Search results are reference material. They do not certify implementation of an entry.

- [Engineering](WORKS-GAME.md) covers costs, workers, roads, rail extensions, workshops, facilities and bombardment.
- [Desert raids](RAIDS-GAME.md) covers targets, guards and losses in combined play.
- [Air operations](AIR-GAME.md) covers squadrons, target selection, air combat, flak, specialised missions, damage, supply, transfers and maintenance.
- [Shipping and ports](CONVOY-GAME.md) covers freight, deliveries, attacks at sea, port efficiency and coastal shipping.
- [Logistics](LOGISTICS-GAME.md) covers trucks, dumps, stores, ammunition, water, fuel, weather and shortages.
- [Production](PRODUCTION-GAME.md) covers replacement requests and deployment in the full, short and Desert Fox campaigns.
- [Ground and scoring notes](LAND-COVERAGE.md) covers shared ground rules, original scenario choices and Land Game exceptions. In combined play, supply checks use available stock where the scenario requires it. Unspent eligible production enters §64.74 before the victory ratio is evaluated.

Movement pays by movement CP accumulated for each piece in the stage, including steps before a reaction. Two short orders in the same five-CP bracket cost the same fuel as one continuous route. Sealed fire and assault menus show the points each unit can afford. Several units may draw from one dump, so the final allocation is checked as a whole. The engine checks pinning, water, half rations and armed escorts. A shortage of cooking water can temporarily disorganise an Italian battalion without changing its underlying cohesion. The 1979 correction to §50.12 restricts ammunition surrender to anti-armour fire or close assault. Fire allocations consume ammunition when sealed. The field log reports that payment after the reveal. A force can use its last committed rounds in the same combat.

## Scope and verification

The linked guides identify the limits of combined play. The computer assigns some starting positions and aircrew. It pairs the fighters in air combat within the orders given for the hex. Patrols raid trucks during their movement segment and can lie in wait for an opposing convoy (§27.59). The optional pilot ratings by kills (§40.18) are omitted.

All nine scenarios passed deployment, supply and save restoration tests. The automated combined matches at seed 7 completed Graziani’s Offensive in 1,149 decisions after deployment and The Last Chance in 232. Both armies fell short of a victory level in the former. The latter gave the Axis a 129–0 tactical win. A separate HTTP match on The Last Chance reproduced that score using two simulated model endpoints. These results establish that the tested paths reach scoring. They cannot verify every rule interaction or predict what a language model will choose.

For blocked browser storage or large saves see [Saving campaigns](STORAGE.md). A save contains both sides, the full land record, both random states and all support orders. Keep it private in competitive play. The on-screen handover is a courtesy for trusted players. The local model server sends a compact current-side brief to the configured provider. See [agent play](AGENT_PLAY.md) and [build instructions](BUILD.md).

[Campaign tests](test-campaign.mjs) exercise real deployments, save and reload, loss handling and effects across the systems. [Browser tests](test-simulation.py) operate the offline and served client, support delegation, individual commands and both model seats. [Controller tests](test-land-bridge.mjs) include a full simulated two-endpoint match. These tests use local stand-ins for model providers. A separate scoring test starts from a synthetic final stage with real units and stock to isolate §64.74. The [full campaign runner](campaign-soak.mjs) plays real turns and checks each stage by reloading it.
## Replaying the full campaign finish

The [first automated run](examples/first-run.jsonl) played all 333 operations stages from deployment. It used seed 7 and the first suggestion at each decision for both armies. The runner accepted 18,373 decisions after 38 deployment orders. It reopened and verified the save, board and decision brief 455 times, including after scoring. The terminal clock advances to turn 112, stage 1. The final report labels this as the end of turn 111, stage 3.

That run began on an earlier build. For a compatibility check the [release build](examples/finish-run.jsonl) loaded the same match at turn 109, stage 1, and played the remaining nine stages in 521 decisions. Both runs gave the Axis a strategic victory, 2,322 points to 870. The order histories diverged. A fresh playthrough on this build may choose different orders and produce a different score.

| Source of points | Axis | Commonwealth |
| --- | ---: | ---: |
| Supplied occupation of Benghazi | 75 | 0 |
| Unused eligible production | 2,247 | 870 |
| Total | 2,322 | 870 |

The score is dominated by unused production. The computer players made conservative moves and often left units out of supply. This sample demonstrates the campaign clock and adjudication. It is a poor benchmark for competitive play.

To see it yourself, export your current game before loading [the final decision](examples/campaign-game-7-last-order.json). Choose **Suggest orders** and **Finish this phase**. Expand an out-of-supply count to see which formations lost their claim to an objective. The [browser check](test-finish.py) verifies that this action produces [the terminal save](examples/campaign-game-7.json) byte for byte at desktop and phone widths. The [model bridge check](test-land-bridge.mjs) sends the same decision through a simulated endpoint and compares its result. The provider received 665 bytes of game data for this particular decision, excluding instructions and message formatting. More complex decisions have larger briefs.
