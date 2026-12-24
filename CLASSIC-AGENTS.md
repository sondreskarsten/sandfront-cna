# Playing Sandfront Classic with language models

Two interfaces use the same rules and JSON saves as the browser. A coding agent with shell access can play directly through the CLI. For automated play in the browser or terminal, connect a chat completions model. Each side can have a different controller.

## Play directly from a shell

Use Node.js 22 or later in the folder containing `cli.mjs`. No package installation or credentials are needed for the following commands.

```powershell
node cli.mjs new desert.json 1942
node cli.mjs act desert.json X2.move.F8 X1.move.G5
node cli.mjs view desert.json
node cli.mjs act desert.json end
node cli.mjs bot desert.json
```

The opening orders occupy Bir Hakeim and approach Tobruk. The last two commands end the Axis turn and let the local planner take the Allied turn. Continue with `act` or hand both sides to the planner with `node cli.mjs run desert.json`.

| Command | Effect |
| --- | --- |
| `new FILE [seed]` | Create a campaign. Optional seed from 1 to 2147483647. Existing files are protected. |
| `view FILE` | Read a decision brief. Use this to resume or after a rejected order. |
| `act FILE ID ...` | Apply one order or a batch to the active side. |
| `act FILE -` | Read a JSON array of IDs or an object with an `ids` array from stdin. |
| `bot FILE` | Play the active side through the end of its turn with the local planner. |
| `model FILE` | Play the active side through the end of its turn with the configured model. |
| `run FILE [axis] [allies]` | Continue until victory or the next `human` side. Each position accepts `bot` (default), `human`, or `model`. |

Each success writes **one JSON brief to stdout**. Use that brief directly as the next observation. Each failure exits nonzero and writes a JSON error to stderr. A rejected batch leaves the save unchanged. Automated play saves after every successful side turn, so earlier turns survive a later failure.

Append `--compact` to any CLI command to use the same smaller format as the model bridge and browser prompt. For example, `node cli.mjs view desert.json --compact` returns a single `legal` object. Each key is an exact order ID. Read the preview from its value.

| Key example | Value format |
| --- | --- |
| `X2.move.F8` | `[fuel,cover,supplied]` where 1 means currently in supply and 0 means outside the network |
| `X7.fire.G7`, `X1.attack.G7`, `air.G7` | `[base damage,return damage]` before the random roll, with no return if the defender falls |
| `X1.dig`, `X1.refit`, `end` | `[]` |

Only send keys available in the current position. In the default CLI format, `legal` remains an array and the previews appear separately in `moves` and `attacks`.

### Decision loop

1. Stop if `over` is set. Otherwise read `side`, `turn`, `cp`, `score`, `pool` and `weather`. To play both sides, make the next decision for whichever side is active.
2. Check `sites` for the hex, victory points or HQ, owner and port status. Check `units` for position, strength and status. A `null` owner means neutral. Unit IDs starting with X belong to Axis and B to Allies.
3. Choose exact strings from `legal`. Consult `moves` for fuel, cover and supply information and `attacks` for predicted damage and return fire. Batch independent orders to save requests. After moving into range or resolving combat, read the returned brief for new choices.
4. Submit up to seven orders plus `end`. Each order is checked against the position **after** all preceding orders. If a move blocks another move, a target dies, the side changes or victory ends the game, subsequent invalid orders reject the entire batch. Use `end` alone to pass.

To guard against another agent advancing the game between observations, echo the brief's `side`, `turn` and `ply` in the response. The CLI, browser and server reject any mismatch before applying the batch. These fields are optional. The CLI performs the checks under the save's write lock. The following example applies to a fresh campaign.

```powershell
'{"side":"axis","turn":1,"ply":0,"ids":["X2.move.F8","X1.move.G5"]}' | node cli.mjs act desert.json -
```

`ply` counts all orders including `end`. The CLI accepts browser-exported saves and the browser can load the resulting JSON. The engine replays the order history to validate each file. Keep all save fields intact. JSON object key order is immaterial. The observation on stdout is a summary and cannot be loaded as a save.

## Connect a model

Start a compatible chat completions service or use a provider you trust. Replace the values below with your endpoint and its model identifier. The example targets a local service.

```powershell
$env:SANDFRONT_URL = 'http://127.0.0.1:11434/v1'
$env:SANDFRONT_MODEL = 'your-installed-model'
node server.mjs
```

Open [Sandfront on localhost](http://127.0.0.1:8765/classic.html) and select the model for the desired side or sides. Restart the server after changing its environment. For another port, use `node server.mjs 8766` or set `SANDFRONT_PORT`.

| Variable | Meaning |
| --- | --- |
| `SANDFRONT_URL` | A full chat completions endpoint, a base ending in `/v1`, or a server root. A root expands to `/v1/chat/completions`. Use HTTPS for remote services. HTTP is accepted on loopback. |
| `SANDFRONT_MODEL` | Model name to pass to the provider. |
| `SANDFRONT_KEY` | Optional bearer token, supplied through the process environment. Keep secrets out of save files and source code. |
| `SANDFRONT_AXIS_URL`, `SANDFRONT_AXIS_MODEL`, `SANDFRONT_AXIS_KEY` | Axis overrides. |
| `SANDFRONT_ALLIES_URL`, `SANDFRONT_ALLIES_MODEL`, `SANDFRONT_ALLIES_KEY` | Allied overrides. |

Each side inherits shared settings. A different URL needs its own key if authenticated. To configure only one side, set just its prefixed variables. To compare two models at a shared endpoint, set the shared URL and the two side-specific model names.

The CLI reads the same environment directly. It can run with the browser server closed.

```powershell
node cli.mjs new match.json 1942
node cli.mjs run match.json model human
node cli.mjs run match.json model bot
```

The first run stops for the Allied player. The second continues to game end. For two model players use `node cli.mjs run match.json model model`. With a paid service, check costs before running a campaign. A full match can last 36 side turns, and each may need several model calls.

### Model contract

The service receives a non-streaming JSON request with `model`, `messages` and `stream: false`. The user message contains the current brief, including the legal actions and recent events. The game sends no save file or private conversation history. Return a JSON string in `choices[0].message.content` such as the following.

```json
{"ids":["X2.move.F8","X1.move.G5"],"note":"Occupy Bir Hakeim and approach Tobruk."}
```

The note is optional. The bridge checks the entire sequence, retries invalid generated orders once, then reports a failure if necessary. It skips the model when `end` is the only legal choice. Each batch has a 90-second time limit including its retry. Provider failures leave the current side turn unsaved in the CLI.

The local server binds to `127.0.0.1`. `GET /api/status` returns the configured model names or `null` per side. `POST /api/plan` accepts `application/json` with a single `state` field holding a full campaign save and returns validated `ids` and `note`. Planning does not persist or mutate the game. Errors return an `error` field. Local software can use this endpoint while the server is running, so stop it when finished.

## Verify the bridge

Run `node --test test-bridge.mjs`. The suite exercises complete local play, save validation, rejected and stale orders, HTTP restrictions, two independent mock model endpoints, retry behavior and secret isolation. It uses no external inference service.

