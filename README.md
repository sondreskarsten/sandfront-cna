# Sandfront · North Africa 1940–43

## [Play Sandfront in your browser](https://sondreskarsten.github.io/sandfront-cna/)

Click the link above and wait for the title screen. To follow the illustrated opening, replace the random **Seed** with **7**. Otherwise, keep the default settings.

Click **Play vs computer** to lead the Axis in **Graziani’s Offensive**. Both armies deploy automatically.

Already playing? Click **Continue campaign** if it appears. Return in the same browser to the same website or offline file. The session log starts fresh when you reopen the game.

![Sandfront title screen with the side, scenario, rules and Play vs computer controls](docs/play/start.png)

*To play all 111 turns, change Scenario to Full campaign below the Play button before starting.*

<details>
<summary><strong>Play offline with Chrome on Windows</strong></summary>

1. Click [the Sandfront-3D.html file page](https://github.com/sondreskarsten/sandfront-cna/blob/main/Sandfront-3D.html).
2. In the upper right of the file page, click the down arrow labelled **Download raw file**.
3. When the download finishes, hold **Ctrl** and press **J** to open Chrome’s downloads.
4. Click **Sandfront-3D.html** to open the game. Keep this one file to play offline.

</details>

## Give your first orders

Your staff handles support, routine repairs and default combat losses. You choose moves, attacks and retreats. Watch the top bar for whose turn it is. The steps below use seed 7.

1. **Take the initiative.** Choose **Axis moves first**.
2. **Keep your starting formations.** Choose **Finish organisation**. When reserve designation comes up, choose **Finish reserves** to continue without holding units back.
3. **Move a formation.** With seed 7 and the default settings, the game selects the Libyan Parachute Regt HQ at Barce (B5504). Choose **Preview move**, pick **B5404** and check the cost of 1 CP and 0 fuel. Click **Confirm move**. To try a different formation, press **N** or click a friendly stack and tick the units to move. For a small group, choose **Clear ticks** and tick just those units. **Restore ticks** returns to the stack’s default selection. Outside preview, a click on a reachable empty hex can move them immediately. After a reaction interrupts a move, check the preview before continuing. **Preview again** can look up the last destination for the stopped formation. Its route and cost may have changed. This shortcut is available within a local session with private handovers off.
4. **Check the result.** The log records what happened. Enemy control or a reaction can interrupt a march. Answer any pending decision, then look for **Show stopped formation** to resume. After contact the camera may return to a different place. Click a destination to preview the route and confirm it before moving. Open **Objectives** to check what scores.

If you play the **Commonwealth** in this opening, the computer chooses who moves first. Your first field decision is **Organise forces**. You can select a stack to reorganise it or press **Finish organisation**.

![First movement preview from Barce to B5404 with the cost and confirmation button](docs/play/orders.png)

*During a preview, use **Reports** to check your forces. Confirm or cancel the preview before issuing a different order.*

### Choose the length and workload

| To play… | Choose |
| --- | --- |
| One turn at El Alamein | **The Last Chance** |
| The relief of Tobruk | **Operation Crusader** |
| All 111 turns from the Italian advance | **Full campaign** with **Combined operations** |
| A ground battle with abstract supply | **Land game** |
| Both armies with automatic deployment | **Play both sides** |
| Place the armies yourself | **Deploy manually** |

In the September opening with **Play both sides**, book the first two Axis convoys before assigning aircraft. In desktop 3D, use **Split cargo by port** to choose a turn. Click a port name to locate it or its capacity to choose that destination. Pick a stage and load. **Back to shipping** keeps your bookings.

## Work with your command staff

During a local human turn, click the role beside the acting army to open **Command staff**. Each army has five roles. **To decide** identifies the lead role. **Options available** marks other work you can do now. **Activity this stage** means the desk recorded activity, including passes. A role can still have decisions left. The desk keeps up to 30 recent entries per army.

| Role | Where to start |
| --- | --- |
| Commander-in-chief | Choose who moves first, check headquarters and review raids. |
| Logistics | Check a dump’s stock, draw water or plan truck and convoy deliveries. |
| Rear area | Set reserves, organise replacements or assign construction crews. |
| Air | Check ready aircraft, choose a flight target and review flight legs. |
| Front line | Move formations, answer reactions and resolve combat. |

![Commonwealth Logistics brief for the Tobruk supply dump at C4807](docs/play/staff.png)

*The Logistics brief helps you check supplies while Front line still owns the movement decision. Use the current decision link to return to that role.*

**Check a supply route before moving.** When a Logistics card appears under the movement controls, expand it. Choose **Locate** to mark the dump on the map, **Supply report** for the inventory or **Logistics brief** to consult that role. Locating a dump leaves your orders unchanged. Stock at a dump still needs a route to the troops. If selected troops are short of water, expand **Water shortage**. In the combined game, Logistics can arrange a truck run after combat. Troops draw available water at the next Supply distribution.

**Keep a report open.** Click **Pin to map** in Command staff or Field report. You can also click **Reports** at the top of the screen. Switch between **Staff**, **Field report** and **Forces** on the left while the map and orders stay available. Click **Expand** for the full report. Click **«** to give the map more room, then **Reopen report** to return to the same search. Locating a site changes the view. **Select stack** changes your selection.

![The Field report locates a supply dump at Tobruk while movement orders stay open on the right](docs/play/coordination.png)

**Plan the opening campaign.** In the Chief, Front or Supply report, open **Turn 6 · Objectives and supply** to locate each tactical objective. Holding a town and getting supplies there both matter. During combat, **Suggest orders** can group several attacks. Click **Edit assignments** to change the targets or commitments before sending your answer.

**Find reinforcements.** Open **Reports → Forces** for arrivals, replacements, off-map counters, field reserves and depot stock. A convoy still at sea has yet to deliver its load. Supplies in a depot can differ from what a unit can draw for a particular move.

![The Forces panel lists arrivals and reserves beside the open map](docs/play/forces.png)

To share a command, open **Commanders → Staff roster** and enter names for either army. One person can cover several roles. Each army still has one controller. Names and recent activity stay with the matching browser autosave and are omitted from exported games.

## Save and resume

The browser keeps one automatic save. Starting or loading another game replaces it. To keep a copy, click **Save** in the game. This downloads a file ending in `.json`.

**Moving between the web game and your downloaded copy?** They keep separate saves. Click **Save** in the game you’re leaving. Open the other copy, click **Load save** on the title screen and select the `.json` file from Downloads. If you’re already on the map, use **Load…** beside **Save**.

**Continue campaign** restores local players, staff settings, pace and handover preferences. The map camera, selected stack and scrolling log reset. The staff's recent activity stays with the browser autosave. Two computer players resume paused. Imported saves and games with external model controllers resume under manual control.

Play with trusted participants. Saves contain both armies’ orders, including sealed decisions. The browser and `land.mjs` can load each other’s Combined and Land saves.

Want to see the finish? Save your current game, download [the last order](examples/campaign-game-7-last-order.json) and use **Load save** on the title screen. Issue the suggested order in the final stage of turn 111 to see the score. [The final position](examples/campaign-game-7.json) opens the score report directly.

## More ways to play

- **Solo and hot seat** — In **Commanders**, assign Human or Computer to each side, change support and loss delegation, or enable the handover screen. During a computer turn, **Pause** lets you **Step** one order, **Resume** or **Take command**. The [computer player](COMPUTER-PLAY.md) can miss a better action or pause for input.
- **Guided battle** — **Walk through a battle** offers nine checkpoints in a 521-order Land game. Viewing leaves the autosave untouched. **Take command** replaces it with the selected position.
- **Language models** — Copy a brief and paste a JSON reply under **Commanders → Agent brief & orders**, or see [agent play](AGENT_PLAY.md) for terminal commands and connected models.
- **Classic 1942** — The smaller game on the title screen has its own [rules and save format](CLASSIC.md) and [agent commands](CLASSIC-AGENTS.md).

<details>
<summary><strong>Practise movement and enemy reactions at Sollum</strong></summary>

1. Select **Land game**, **Graziani’s Offensive** and seed **7**. Choose **Play both sides**, then **Axis moves first**.
2. Choose **Finish organisation** for both armies. At the Axis fleet decision, choose **Keep the strike**, then **Finish reserves** at reserve designation.
3. Select **Fort Capuzzo** at C4020. Leave the 11 units selected. Click the highlighted **Sollum** hex at C4021. In 3D you can instead use **Preview move**, choose C4021 and select **Confirm move**.
4. The column stops before entering Sollum. As the Commonwealth, leave **C3922 exerts a ZOC** checked and choose **Declare**. This declares a zone of control over the approach.
5. Back as the Axis, choose **Show stopped formation** and order the move to C4021 again. The column enters Sollum. The log records one fuel point spent by the 1st Libyan Artillery Regiment.
6. The Commonwealth can react with 4 RHA or 7 Medium. Choose **Stay in place · End reaction** to return to Axis movement.

</details>

<details>
<summary><strong>Map controls, movement costs and combat tips</strong></summary>

- Drag to pan. Zoom with the wheel, pinch or the + and − buttons. **Fit** shows all 7,073 hexes, **Front** returns to the starting sector and **123** toggles coordinates. Enter C4131 in **go to hex**. The **?** button opens the key.
- **Field report** shows formations, depot stock, transport, aircraft and engineering sites. Search by unit, place or hex. Select a row to centre the map. **Rulebook** opens the reference.
- **Suggest orders** offers actions that execute when clicked. Shift-click route steps and press Enter to send your own route. If a group has no route, try **Show routes**. Fixed guns, attached battalions and vehicles short of water can hold up a group.
- In new Land games, moving a real supply unit costs one local fuel point on its first move of the stage. Leave **Paid by** on automatic or choose a source. Dummy supplies travel free. Older saves keep their costs. See [HQ trucks](audit/2026-12-28-transport43/attached-ui.md) and [supply movement](audit/2026-12-28-transport43/supply-fuel.md).
- **Draw your own route.** Shift-click each hex along the way. Check the price when the whole path matches a quoted route. Use **Undo last** to remove one step or **Clear** to start over. If no quote is available the engine checks the route when you choose **Send**.
- **Continue to combat** appears when contact requires combat. If you can finish immediately, **Review reserves** keeps the chance to move again. **Finish movement and combat** moves on. Expand **Raids and fuel** for alternatives.
- To step through completed assaults yourself, clear **Finish assaults when no combat choices remain** in **Commanders**. During a forced retreat, look under **Suggest orders** for **Split the stack**. When available, this moves one group and leaves a separate order for the rest.

</details>

## Rules, coverage and source

- For a lighter version, use the [standard 2D game](Sandfront.html). Both versions share the same saves. To run a local server from the repository with Node.js 22.12 or newer, use `node server-3d.mjs` for 3D or `node server.mjs` for 2D. Open [the local game](http://127.0.0.1:8765/) and leave the terminal running.

- [Combined operations](COMBINED.md) covers the turn sequence and known limits across nine scenarios. See also [3D controls and examples](theatre3d/README.md), [engineering](WORKS-GAME.md), [ground rules and scoring](LAND-COVERAGE.md), [saving large campaigns](STORAGE.md) and the [coverage review](audit/README.md).
- The field reference indexes the twenty files in [sandfront-rules](sandfront-rules). Ground rules come from the [CNA engine](https://github.com/basmith7/cna-engine/tree/e6f2de4428b294604a456695cd4c7d6ed56231e1) with local corrections and pinned [Living Rules data](https://github.com/basmith7/cna/tree/d4fae30aba400ea3a199aa20569b94c628dbb413/data). The [online tables](https://basmith.net/cna/tables/) may change independently. Air, supply, production and convoy calculations also use supplied table values. Editing reference prose alone leaves the calculations unchanged.
- [Build and verification](BUILD.md) covers the standalone game, web client, tests and engine patches. [Rust integration](RUST-INTEGRATION.md) explains the campaign clock and order history.
- The adapted Svelte client and Rust engine use the upstream [MIT license](land/LICENSE). The [data license](land/LICENSE-DATA) covers Living Rules data. The game includes [dependency notices](land/THIRD-PARTY.txt) and [font licenses](fonts).
- The provided reference files retain their original rights. No separate publication permission for those files is assumed. The package excludes scans of the board, counters and rulebook. Counter illustrations are representative. The opening image is original generated artwork.
