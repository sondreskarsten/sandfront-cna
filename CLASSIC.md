# Sandfront · North Africa 1942

Open **Sandfront.html** in a current browser and select **Classic 1942**. The self-contained game runs offline and needs no installation. For connected model play use **node server.mjs** with Node.js 22 or newer and open [the local game](http://127.0.0.1:8765/classic.html). The browser edition and terminal share the same campaign format. There are no runtime packages to install.

Sandfront is an original strategy game with a stylised map and fictionalised formations. Its rules are independent of the SPI board game. The map, counters, illustrations and campaign rules were made for this project.

## Your first turn

You begin as Axis against the built-in Allied computer. Switch on coordinates under **Map layers**. Move the selected 15th Panzer from E5 to F6, then choose the Free French at G7 to preview combat. Another opening is to send the 21st Panzer from E7 to capture neutral Bir Hakeim at F8. Hover over a hex for costs or tap it to inspect. Drag to pan, pinch or scroll to zoom and choose Fit to see the entire theatre.

Each side has seven command points per turn. An order costs one point. A formation can move and then attack. Artillery needs to remain stationary to fire. The field manual, accessible with **?**, gives the full rules, including supply, damage rolls, weather and terrain.

Take the enemy headquarters or eliminate its last unit to win immediately. Otherwise, lead on victory points after the 18th turn. Holdings score at the end of each full turn and destroyed formations are worth two points each.

## Explore the map

Press **J** or choose **Campaign journal** to explore seven events, fourteen formations and eight places. Each entry links to a historical source. Jump to a site on the map or select a formation still in play. Press **I** or tap the unit illustration to open the selected formation's profile.

The journal follows the historical timeline independently of your orders. Some units combine elements of several formations, and the equipment plates are artistic interpretations. The July markers for El Alamein and Ruweisat Ridge show approximate locations on the schematic map. Only the external source links need internet access when browsing the journal.

Use **Tab** to focus the map. Left and right move horizontally. Up and down move diagonally to the right, or to the left with **Shift** held. **Enter** or **Space** activates the highlighted hex. Press **N** to select the next unit and **0** to fit the map.

## Choose commanders

Open **Commanders** or click the active side in the right panel. Assign each side independently.

| Mode | How to play |
| --- | --- |
| Human | Give orders on the map. Choose this for both sides for local hot seat. |
| Computer | Use the built-in deterministic opponent. Pause, step forward or change speed. |
| JSON orders | Copy the prompt, give it to a model, and paste back its list of orders. Invalid batches leave the position untouched. |
| LLM | Automate a configured chat completions model through the local server. See [AGENT_PLAY.md](AGENT_PLAY.md). |

For direct play by a coding agent, start with `node cli.mjs new campaign.json 1942 --compact`. Append `--compact` on subsequent commands to keep each legal ID and its preview together. Each CLI action returns a fresh position. The CLI needs no provider connection when a coding agent is choosing actions itself.

## Saves and replays

The menu exports a JSON save and imports saves from either client. Browser autosave is local to the browser and address, subject to storage availability. Export before switching between the file and server editions. Saves do not contain model settings or keys.

Open **Field log** and select an order to review the board at that moment. Step through the orders or use the slider. **Exit replay** restores your live position. **Watch current replay** plays back your game from the beginning, even while in progress.

**Watch LLM sample match** replays a real CLI game in which one language model selected orders for both armies. Use the slider to inspect the 121 recorded orders. This does not change your game. The full save is [examples/llm-match.json](examples/llm-match.json).

## Source and checks

- `engine.js` implements legal moves, combat, scoring, supply, deterministic rolls, replay and validation. `advisor.js` is the built-in player.
- `terrain.js` renders the relief and roads. `art.js` draws the silhouettes and plates. `ui.js`, `rules.js`, `classic.html` and `style.css` implement the browser game.
- `theatre.js` and `theatre.css` present the journal, combat previews and motion effects. `history.js` holds the historical notes and sources. `gazala.png` is the original AI-generated journal panorama.
- `server.mjs` and `cli.mjs` connect agents and models. Never put credentials in game files.
- `node --test test-engine.mjs test-bridge.mjs` runs the game and integration tests, including mock chat endpoints.
- `node balance.mjs 240` runs 240 computer matches. The default schedule produced 116 Axis and 124 Allied wins. This measures only the built-in opponent.
- `python test-browser.py` runs the optional UI tests with Python Playwright and installed Chrome. It starts and stops a separate temporary local server.
- `node bundle.mjs` rebuilds the offline HTML from the source files.

The interface bundles [Oswald](https://fontsource.org/fonts/oswald) and [IBM Plex Sans Condensed](https://fontsource.org/fonts/ibm-plex-sans-condensed) from Fontsource. Both are distributed under the SIL Open Font License 1.1. License texts are included in the fonts directory and the standalone HTML.
