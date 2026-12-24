# Building Sandfront

The archive contains the playable standalone file, server, terminal clients, reference JSON, web source, production assets, compiled WebAssembly, engine patches and tests. No Rust or npm installation is required for ordinary play. The integrated client belongs at the root of the project. `land/index.html` is the internal Vite entry.

## Browser and offline build

Use Node.js 22.12 or newer. The tested release used Node 24.22.1. From the root, run `node bundle.mjs` to regenerate the offline game using the included production client. This also rebuilds `sim-data.js` from [the supplied JSON](sandfront-rules). To change the interface or replace the engine, first rebuild the production client.

```powershell
Set-Location land
npm.cmd ci --ignore-scripts --no-audit --no-fund
npm.cmd run check
npm.cmd test
npm.cmd run build
Set-Location ..
node bundle.mjs
node server.mjs
```

Open [the local client](http://127.0.0.1:8765/). The server uses only the local loopback address. The two editions share `land-orders.js`, `land-batch.js` and the same WASM. The static site loads the production copy from `land/dist`. `land-runtime.mjs` and the offline bundler load the module from `land/src/pkg`.

## Rebuilding the rules engine

This step is optional. Start with an unused checkout directory and Git, Rust 1.100.1 with the wasm32-unknown-unknown target, Cargo and wasm-bindgen-cli 0.2.130. The patches apply to [cna-engine e6f2de4](https://github.com/basmith7/cna-engine/tree/e6f2de4428b294604a456695cd4c7d6ed56231e1). Its submodule points to [CNA data d4fae30](https://github.com/basmith7/cna/tree/d4fae30aba400ea3a199aa20569b94c628dbb413). Keep this pin to preserve the save revision. The supplied JSON and the independently restated Living Rules are separate sources.

```powershell
$game = (Get-Location).Path
git clone https://github.com/basmith7/cna-engine.git ../sandfront-engine-build
Push-Location ../sandfront-engine-build
git checkout --detach e6f2de4428b294604a456695cd4c7d6ed56231e1
git submodule update --init
git -C vendor/cna rev-parse HEAD
git apply "$game/land/victory.patch"
git apply "$game/land/italian.patch"
git apply "$game/land/calendar.patch"
git apply "$game/land/combined.patch"
cargo test --locked -p cna-game --lib victory
cargo test --locked -p cna-data --lib weather::tests
$env:CARGO_PROFILE_RELEASE_OPT_LEVEL = 's'
$env:CARGO_PROFILE_RELEASE_CODEGEN_UNITS = '16'
$env:CARGO_PROFILE_RELEASE_DEBUG = 'false'
$env:CARGO_TARGET_WASM32_UNKNOWN_UNKNOWN_RUSTFLAGS = "--remap-path-prefix=$PWD=engine"
cargo build --locked --release --target wasm32-unknown-unknown -p cna-web
wasm-bindgen --target web --out-dir web/src/pkg target/wasm32-unknown-unknown/release/cna_web.wasm
Copy-Item -Path web/src/pkg/cna_web* -Destination "$game/land/src/pkg" -Force
Pop-Location
```

Then rebuild the browser and offline client as above. [Coverage](LAND-COVERAGE.md) explains the scoring and weather choices. The calendar patch also logs WASM panics to the developer console. The prebuilt client includes the license notices for the pinned dependencies. Review them when updating dependencies.

## Tests

```powershell
$env:LAND_LONG_TEST = '1'
$env:LAND_BRIDGE_LONG_TEST = '1'
$env:CAMPAIGN_LONG_TEST = '1'
$env:COMBINED_BRIDGE_LONG_TEST = '1'
node --test --test-concurrency=2 (Get-ChildItem -Filter 'test-*.mjs').Name
node land-soak.mjs
python test-simulation.py
python test-browser.py
python test-storage.py
python test-finish.py
```

The environment switches enable longer computer games and full matches against local mock model endpoints in both modes. The smaller unit tests run without them. The calendar exercise takes several minutes. Append scenario slugs to limit the run. It tries passes, then resolves required decisions, and checks the terminal clock and a byte-for-byte save round trip. An optional `LAND_CHECKPOINT_DIR` writes a position every 50 orders in an existing scratch directory. `LAND_RESUME_DIR` reads such positions for the selected scenarios. These test checkpoints contain full game state.

## Complete combined campaigns

Run the following from the extracted game directory. It uses the same suggested orders available to a commander. Omit the directory to run entirely in memory. Pick a new checkpoint directory for a separate match.

```powershell
node campaign-soak.mjs grazianis-offensive 7 .\checks
node campaign-soak.mjs campaign-game 7 .\checks
```

Every stage and at least every 150 decisions the runner reopens the save and compares its exact contents, displayed position and model brief. It also checks the terminal clock and absence of further orders. A checkpoint contains both armies. If interrupted, set `$env:CAMPAIGN_RESUME='1'` and repeat the same command to resume. Use `Remove-Item Env:CAMPAIGN_RESUME` before starting a new game. Set `$env:CAMPAIGN_LAST_ORDER='1'` with a checkpoint directory to also save the position immediately before the last order of a scheduled finish. Open the resulting `-last-order.json` file in the browser and select the suggested move to reproduce the result. An automatic victory before the final stage can end the game earlier. The full campaign may take an hour or longer. A failure snapshot is separate from the last verified save.

The finishing test uses the two files in `examples` from an automated match. Pass a different `-last-order.json` path to check another match. The final game must be in the same directory with the same base name and no `-last-order` suffix. The test plays the last order at desktop and phone widths with networking off, checks that the report fits, compares the downloaded save byte by byte with the terminal result and reopens the report from the browser autosave.

The Python scripts use Playwright and installed Chrome. They start their own test servers. Set `SANDFRONT_CAPTURE=1` to refresh the combined and Land Game screenshots. Run `python package-game.py` after building to check the archive, rebuild from its extracted contents, and verify the extracted CLI by playing its first order. Set `CHECK_RELEASE_BROWSER=1` to exercise the extracted game in Chrome as part of packaging.
