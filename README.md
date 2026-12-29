# Sandfront · North Africa 1940–43

Open **[Sandfront-3D.html](Sandfront-3D.html)** in a desktop browser. The game, artwork, reference, map and engine work offline. The [standard client](Sandfront.html) uses the same orders and saves. No installation or login is required.

## Start a combined campaign

Press **Play vs computer** to lead the Axis in **Graziani’s Offensive**. The computer takes the Commonwealth and both armies deploy automatically. To change sides, choose **Your side** first. The scenario, mode, seed and rules below the button apply when you press Play.

To follow this example, set the seed to **7**. In **Combined operations**, your staff handles the opening air and supply orders before your first field decision. In **Land game**, supply is abstract and the initiative decision comes straight after deployment.

- **Axis** holds initiative in this opening. Choose **Axis moves first** to lead the advance.
- **Commonwealth** starts at **Organise forces** after the computer chooses the first side. Select a stack to reorganise or choose **Finish organisation**. Check **Objectives** for the scenario goals.

In both solo modes, your staff assigns default combat losses when possible. In **Combined operations**, it also handles support orders and routine repairs. You choose moves, attacks and retreats. Open **Commanders** to change these settings or adjust the pace. During a computer turn, use **Pause**, then **Step** for one order, **Resume** to continue or **Take command** to play that side yourself.

Your staff can finish a completed assault automatically when it verifies that the same choices remain available in reserve release. It waits for you if an attack, retreat or capture placement still needs a decision. To step through those transitions yourself, clear **Finish assaults when no combat choices remain** in **Commanders**.

During movement, **Continue to combat** appears when contact requires combat. When the engine allows you to finish immediately, choose **Review reserves** to keep the opportunity to move again or **Finish movement and combat** to move on. Expand **Raids and fuel** for local alternatives. Closing the list keeps your orders available.

If a selected group has no route, check the movement panel. **Show routes** selects a nearby formation in the same hex after the engine verifies a move. Fixed guns, attached battalions and vehicles short of water can hold up the whole group. Selecting the suggested formation leaves its position unchanged.

When a forced retreat would take the whole stack on a long detour, choose **Suggest orders**. **Split the stack** moves the first group and leaves a separate retreat order for the rest. Both groups have a checked exit when the offer appears. You can still choose a whole-stack route or select your own group.

In new Land games, moving a real supply unit draws one local fuel point on its first move of the stage. The preview shows the charge. Leave **Paid by** on automatic or choose a source for that move. Dummy supplies travel without fuel. Older saves keep their original costs. For the optional manual opening, see [trucks attached to headquarters](audit/2026-12-28-transport43/attached-ui.md) and [supply movement](audit/2026-12-28-transport43/supply-fuel.md).

**Play both sides** deploys both armies under your control. In this September opening, book the first two Axis convoys before assigning aircraft. **Deploy manually** lets you place both armies yourself.

In the desktop 3D view, use **Split cargo by port** to choose a turn. Click a port name to find it on the map or its capacity to choose that destination. Pick a stage and a load. **Back to shipping** keeps your bookings. The staff handles these steps in solo play unless you take over support.

[Combined operations](COMBINED.md) describes the turn sequence, available actions and known limits. For a shorter first battle, **Walk through a battle** demonstrates the Land Game.

## Try a campaign finish

**Save** any live game first. On the start screen, use **Load save** and select [the last order](examples/campaign-game-7-last-order.json). This is a played position from the final stage of turn 111. Issue the suggested order, then review the score and close the report to explore the map. Load [the final position](examples/campaign-game-7.json) to open the report directly. Both examples contain both armies’ orders.

## Practise the ground controls

1. Select **Land game**, **Graziani’s Offensive** and seed **7**. Choose **Play both sides**, then **Axis moves first**. The top bar shows whose orders are due.
2. Choose **Finish organisation** for the Axis and again for the Commonwealth. At the Axis fleet decision, choose **Keep the strike**. Choose **Pass** at reserve designation.
3. Select **Fort Capuzzo** at C4020. Leave the 11 units selected. Click the highlighted **Sollum** hex at C4021. In 3D you can instead use **Preview move**, choose C4021 and select **Confirm move**.
4. The column stops before entering Sollum. As the Commonwealth, leave **C3922 exerts a ZOC** checked and choose **Declare**. This declares a zone of control over the approach.
5. Back as the Axis, choose **Show stopped formation** and order the move to C4021 again. The column enters Sollum. The log records one fuel point spent by the 1st Libyan Artillery Regiment.
6. The Commonwealth can now react with 4 RHA or 7 Medium. Choose **Stay in place · End reaction** to return to Axis movement.

**Suggest orders** offers a short list of actions. Clicking one issues it. To plot your own route, Shift-click individual steps and press Enter. **End segment** advances from movement to combat. **Objectives** shows the victory conditions and **Rulebook** opens the reference.

Drag to pan. Zoom with the wheel, pinch or the + and − buttons. **Fit** shows all 7,073 hexes, **Front** returns to the starting sector and **123** toggles coordinates. Enter a location such as C4131 in **go to hex**. The **?** button opens the map key.

## Check the front

**Field report** shows the acting army’s formations, depot stock, transport, aircraft and engineering sites. Search for a unit, a place or a hex number. Select a row to centre the map without issuing orders. In support windows the selected depot shows the stores, ammunition, fuel and water on hand. **Field engineering** lets you build or repair roads, extend railways and assign crews to new facilities. See [engineering](WORKS-GAME.md) and [saving large campaigns](STORAGE.md).

## Choose how to play

| Mode | What to do |
| --- | --- |
| Solo or hot seat | Use **Commanders** to assign Human or Computer to either side. Enable the handover screen for shared-device play. You can pause, step or take over a computer seat. |
| Language models | Copy a brief and paste a JSON reply in **Commanders → Agent brief & orders**. For one or two connected models run `node server.mjs` and open [the local game](http://127.0.0.1:8765/). See [agent instructions](AGENT_PLAY.md) for the terminal and model configuration. |
| Guided play | Step through nine checkpoints in a 521-order game or jump directly to a chapter. **Take command** replaces the live autosave with that position. Merely viewing the walkthrough leaves it untouched. |
| Classic 1942 | Select **Classic 1942** on the title screen for the earlier, smaller game. [Classic instructions](CLASSIC.md) and [Classic agent commands](CLASSIC-AGENTS.md) cover its independent rules and save format. |

The built-in player uses heuristics. It can miss a better action or pause for human input. Play with trusted participants. Autosaves and downloads contain both armies and sealed orders. **Save** exports a portable JSON position. Starting or loading a game replaces the browser’s single campaign autosave. Export before changing browsers or moving between local file and server. The browser and `land.mjs` can load each other’s combined and Land Game saves. **Continue campaign** restores the local seats, staff, pace and handover preference for the matching autosave. Two computer seats resume paused. Imported saves and positions with external model controllers start under manual control.

## Share command

During a local human turn, select the role beside the acting army to open **Command staff**. Each army has five roles. The commander-in-chief reviews initiative and raids, logistics tracks supplies and transport, rear area handles reserves and works, air checks squadrons and routes, and front line directs movement and combat. Select a location to centre the map or open the full report for that role.

**To decide** marks the lead role. **Options available** shows other choices in the same window. **Activity this stage** means the role has acted and may still have work to do. The desk keeps up to 30 recent entries per army. It only records accepted actions, including passes.

Use **Commanders → Staff roster** to give each role a name. One person can hold several roles. These are shared local labels. Each army still has one controller. Names and recent activity stay in this browser with the matching autosave and are omitted from exported positions.

## What is simulated

The main game has nine selectable scenarios, from one turn at El Alamein to the 111-turn full campaign. Combined operations links the ground engine to playable air missions, shipping, replacement planning and detailed logistics. Some rules remain simplified or missing. See [combined coverage](COMBINED.md) and the [ground rules and scoring notes](LAND-COVERAGE.md). The optional Land Game uses abstract supply (§32).

The field reference indexes the twenty files in [sandfront-rules](sandfront-rules). The ground rules come from the [CNA engine](https://github.com/basmith7/cna-engine/tree/e6f2de4428b294604a456695cd4c7d6ed56231e1) with local corrections, using its pinned [Living Rules data](https://github.com/basmith7/cna/tree/d4fae30aba400ea3a199aa20569b94c628dbb413/data). The [online tables](https://basmith.net/cna/tables/) may change independently. Air, supply, production and convoy calculations also read the supplied tables and parameters directly. Changing a text description alone does not change an adjudication.

## Source and reproduction

- [Build and verification](BUILD.md) explains the standalone file, web client, test runs and the four engine patches.
- The adapted Svelte client and Rust engine use the upstream [MIT license](land/LICENSE). The [data license](land/LICENSE-DATA) covers the Living Rules data directory. The compiled game includes [dependency notices](land/THIRD-PARTY.txt) and the [font licenses](fonts).
- The provided reference files retain their original rights. No separate publication permission for those files is assumed. The package does not include scans of the board, counters or rulebook. The counter illustrations are representative. The opening image is original generated artwork.
