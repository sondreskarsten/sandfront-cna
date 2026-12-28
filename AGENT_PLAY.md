# Play Sandfront with language models

Use **Commanders** to assign Human, Computer or LLM to each army. To let a coding agent play directly, give it the [terminal interface](land.mjs) and one position file. The browser works offline for copied JSON orders. For connected play, configure the local server below. [Classic 1942](CLASSIC-AGENTS.md) has separate commands.

## Terminal

Run Node.js 22.12 or newer from the extracted folder. No npm install is required to play.

New games deploy both armies automatically. Add `--manual` to place them yourself. In fresh Combined games starting in September 1940, the Axis books cargo for turns 1 and 2 before assigning aircraft. Ending this first window locks the first manifest. At the regular convoy window the Axis can still fill spare capacity on the second sailing. Use `run` with your own seat set to `human` to stop at your next decision.

The computer play and campaign soak tests use the same opening for fresh games. For older comparisons only, set `SANDFRONT_LEGACY_OPENING=1` when starting `test-computer-play.mjs` or `campaign-soak.mjs`. Saved games always keep their original timing.

```powershell
node land.mjs list
node land.mjs new desert.json grazianis-offensive 7
node land.mjs brief desert.json
node land.mjs play desert.json '{"side":"axis","ply":38,"ids":["campaign-dispatch-1-front"]}'
node land.mjs run desert.json 30 --axis=bot --cw=human
```

The default is **Combined operations**. The example uses seed 7 and 38 deployment orders. For the optional Land Game add `--land` to `new`. That opening has 56 setup orders and begins with initiative. A save determines which engine to load. **new** refuses to overwrite an existing file. Append `--manual` for the placement phase. `node land.mjs deploy desert.json` finishes remaining deployment on both sides. `run` limits the number of decisions and stops before a human seat acts. A seat may be `bot` (default), `human` or `model`.

- Read the returned JSON brief. Stop on `over`. For single-side play, wait whenever `side` changes away from your seat, even in the middle of movement or fire. Axis is `axis`, Commonwealth is `cw`.
- Read `goal`, `occupied`, `weather`, `phase`, `segment`, `pending` and `legal`. Occupation is a map hint. Actual scoring also tests eligibility and supply. The candidate list is deliberately short and changes after each order. `recommended` is the computer player’s heuristic.
- Choose an exact ID and reply with `{"ids":["campaign-dispatch-1-front"]}` or include the returned `side` and `ply` for stale-position checks. To avoid shell quoting, write the object to a file and use `node land.mjs play desert.json '@orders.json'`. A successful play returns the next brief. Rejections return a JSON error and preserve the save.
- Direct responses can use `{"orders":[{"declare-initiative":{"player_a":"axis"}}]}` instead of IDs. See the [order types](land/src/types.ts). There is a maximum of 24 orders per batch. Each is validated in sequence on a trial game. Stop before the opponent acts or the game ends. Never rewrite the save through a JSON number conversion, which can lose RNG precision.

| Additional command | Purpose |
| --- | --- |
| `node land.mjs report desert.json ground --page=2` | Read up to twelve formations for the active commander. Other tabs are `supplies`, `transport`, `air` and `works`. |
| `node land.mjs report desert.json supplies Tobruk` | Match names, hexes, IDs and status lines without reading the whole board. |
| `node land.mjs options desert.json Tripoli` | Search all active support choices. Append `--page=N` for more. Use the exact `id` with a raw campaign order. |
| `node land.mjs inspect desert.json` | Read the larger board view. |
| `node land.mjs reach desert.json '["piece-id"]' move` | Query reachable hexes, costs and paths for a stack. Use the actual IDs from inspect. |
| `node land.mjs preview desert.json '"pass"'` | Check an engine order without applying it. Dice and sealed results stay hidden. |
| `node land.mjs search "close assault"` | Find up to twelve reference entries. |
| `node land.mjs rule 8.17` | Read a supplied rule and its linked amendments. |

## Efficient combined play

The brief uses `rules: "combined"`. Each support phase provides a short `report`, a rule number and up to twelve candidate IDs. The full map and sealed enemy orders are excluded. The active seat may change within a stage. Count deployment, support and ground decisions in `ply`. Always reuse the value returned by the game.

Use `campaign-end` to finish a support window. Mandatory events still resolve. `inspect` includes the active side’s stock in `field` and all support choices in `support.commands`. To play a command outside the short list, send its raw ID using `{"orders":[{"campaign":"dispatch-1-front"}]}`. After selecting a flight sector, request a new brief to choose the aircraft. A successful reply records a sealed mission. An opponent’s brief omits that flight plan.

To conserve model calls, add `--staff` to a terminal run with model seats. The computer handles support decisions for those seats. Human seats still stop the run. In the browser enable delegation individually under **Commanders**. For testing, `node land.mjs run desert.json 20` uses only built-in computer players. A campaign can require thousands of orders. The server supports `SANDFRONT_AUTO_SINGLE=1` to skip the model call when only one suggestion is available.

## Connected commanders

Configure one or two chat completions endpoints. This example targets a local service. Replace the model names with installed identifiers.

```powershell
$env:SANDFRONT_URL = 'http://127.0.0.1:11434/v1'
$env:SANDFRONT_AXIS_MODEL = 'first-model'
$env:SANDFRONT_ALLIES_MODEL = 'second-model'
node server.mjs
```

Open [Sandfront](http://127.0.0.1:8765/), start a game and select **Commanders**. Assign a model to either army or both. **Return to map** starts play. **Pause** stops future orders, and **Step** advances a single decision. An outstanding provider request can still incur a charge. Reloaded games start with both commanders set to Human.

For a terminal-only match, use the same environment in the shell running the CLI. The CLI contacts the model service directly. No separate Sandfront server is required. The 200-order limit in the example can stop mid-game. Run the same `run` command again to continue from the save.

```powershell
node land.mjs new duel.json the-last-chance 7
node land.mjs run duel.json 200 --axis=model --cw=model
```

| Variable | Meaning |
| --- | --- |
| `SANDFRONT_URL`, `SANDFRONT_MODEL`, `SANDFRONT_KEY` | Shared URL, model and optional bearer token. Use a full chat completions URL, a root, or a base ending in /v1. Remote URLs require HTTPS. Localhost also accepts HTTP. |
| `SANDFRONT_AXIS_URL`, `SANDFRONT_AXIS_MODEL`, `SANDFRONT_AXIS_KEY` | Axis overrides. A separate provider needs its own key if authenticated. |
| `SANDFRONT_ALLIES_URL`, `SANDFRONT_ALLIES_MODEL`, `SANDFRONT_ALLIES_KEY` | Commonwealth overrides. |
| `SANDFRONT_AUTO_SINGLE=1` | Optional. Accept a sole suggested order locally after validation, saving provider calls. Other legal actions may still exist outside the suggestions. |
| `SANDFRONT_PORT` | Local port, default 8765. Restart the server after changing its environment. |

The bridge sends the provider a compact brief for the active side. On a support menu with more than eleven commands, the model can use one additional lookup per decision. For example, `{"find":"M13/40","page":1}` adds matches to the displayed choices. The next reply must choose an action. Requests stay scoped to the same side, position and menu.

One reply can contain up to six distinct independent commands from that support window. The game tests them in order on a private copy. A conflicting plan, a repeated key or a handover partway through rejects the batch. Put `campaign-end` last. For example, the opening Axis convoy plan for Graziani’s Offensive, seed 7, accepts `{"ids":["campaign-dispatch-1-front","campaign-dispatch-2-front","campaign-end"]}`. A terminal run respects the requested step limit even when the last batch contains more orders than remain.

The game asks for one order per ground decision. Credentials stay in the server or CLI environment. A malformed response gets one retry. A game can take hundreds or thousands of decisions. Start with a bounded run. For manual models, **Agent brief & orders** lets you generate a prompt and paste the response without connecting the game to a provider.
