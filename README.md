# Sandfront · North Africa 1940–43

Open **[Sandfront.html](Sandfront.html)** in a modern desktop or mobile browser. The game, artwork, reference, map and engine work offline. Use **Walk through a battle** for a guided first game or **Auto-deploy & play** to command both sides immediately. No installation or login is required.

## Start a combined campaign

1. Leave **Combined operations** selected, pick **Graziani’s Offensive** with seed **7** and press **Auto-deploy & play**. The supply map opens with the Axis convoy plan. Choose **Turn 1 · Forward ports** to send the first cargo, then allocate the second shipment and finish the phase.
2. As the Commonwealth, search a lane and send a strike. As each side takes command, the gold button offers the staff’s next suggestion. Read the other choices below it or select **Finish phase** to leave optional orders unissued. Mandatory steps resolve automatically.
3. For a quicker start, open **Commanders** and tick delegation for both sides. Leave the seats set to Human. Press **Return to map**. The staff will handle air, shipping and supplies, stopping when a ground decision is due. Choose **Axis is Player A** and pass both organisation decisions.
4. For direct air command, leave delegation off. At **Land support air**, select a sector and choose a squadron, size and mission. The map shows the plotted route. Orders resolve after both sides finish. Check **Log** for arrivals, hits and losses.
5. Set reserves or pass. At movement, select a formation and click a highlighted destination to move. Check blue or ochre counter details for supply and movement. Finish each segment to resolve gun positions, fire and assaults. Read the scenario objectives before spending stock or leaving a garrison behind.

[Combined operations](COMBINED.md) describes the turn sequence, available actions and known limits. For a shorter first battle, **Walk through a battle** demonstrates the Land Game.

## Try a campaign finish

**Save** any live game first. On the start screen, use **Load save** and select [the last order](examples/campaign-game-7-last-order.json). This is a played position from the final stage of turn 111. Issue the suggested order, then review the score and close the report to explore the map. Load [the final position](examples/campaign-game-7.json) to open the report directly. Both examples contain both armies’ orders.

## Practise the ground controls

1. Select **Land game**. Choose **Graziani’s Offensive**, enter seed **7** and select **Auto-deploy & play**. Choose **Axis is Player A**. The top bar identifies who acts next, including during enemy reactions.
2. Choose **Pass** three times to skip the opening organisation and reserve decisions. At movement, select **Fort Capuzzo** at C4020. Check the units selected below the map on mobile or on the right on desktop. Clicking a highlighted hex immediately issues a move by the cheapest route. Shift-click to plot individual steps, then press Enter.
3. Move the formation one hex east into **Sollum** at C4021. Check the log for the fuel payment. The Commonwealth now has a reaction. Resolve it before continuing the advance.
4. Use **Suggest orders** for a short list of possible actions. Clicking one issues it. At movement, **End segment** advances to the combat steps. **Pass** ends the movement and combat sequence when the engine permits it. Sealed decisions require both sides to answer.
5. Check **Objectives** before advancing east. A tactical victory here requires several objectives and a supply route. Use **Rulebook** to search the supplied charts, formations, weapons, locations and amendments.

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

Each campaign starts with both commanders set to Human. The built-in player uses heuristics. It can miss a better action or pause for human input. Play with trusted participants. Autosaves and downloads contain both armies and sealed orders. **Save** exports a portable JSON position. Starting or loading a game replaces the browser’s single campaign autosave. Export before changing browsers or moving between local file and server. The browser and `land.mjs` can load each other’s combined and Land Game saves. Controllers are session settings.

## What is simulated

The main game has nine selectable scenarios, from one turn at El Alamein to the 111-turn full campaign. Combined operations links the ground engine to playable air missions, shipping, replacement planning for the long campaigns and detailed logistics. Some rules remain simplified or missing. See [combined coverage](COMBINED.md) and the [ground rules and scoring notes](LAND-COVERAGE.md). The optional Land Game uses abstract supply (§32).

The field reference indexes the twenty files in [sandfront-rules](sandfront-rules). The ground rules come from the [CNA engine](https://github.com/basmith7/cna-engine/tree/e6f2de4428b294604a456695cd4c7d6ed56231e1) with local corrections, using its pinned [Living Rules data](https://github.com/basmith7/cna/tree/d4fae30aba400ea3a199aa20569b94c628dbb413/data). The [online tables](https://basmith.net/cna/tables/) may change independently. Air, supply, production and convoy calculations also read the supplied tables and parameters directly. Changing a text description alone does not change an adjudication.

## Source and reproduction

- [Build and verification](BUILD.md) explains the standalone file, web client, test runs and the four engine patches.
- The adapted Svelte client and Rust engine use the upstream [MIT license](land/LICENSE). The [data license](land/LICENSE-DATA) covers the Living Rules data directory. The compiled game includes [dependency notices](land/THIRD-PARTY.txt) and the [font licenses](fonts).
- The provided reference files retain their original rights. No separate publication permission for those files is assumed. The package does not include scans of the board, counters or rulebook. The counter illustrations are representative. The opening image is original generated artwork.
