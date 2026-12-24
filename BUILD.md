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

On Windows with both npm dependency trees installed, run `./build-engine.ps1` to build Rust, generate bindings and refresh both offline games.

The five engine crates now build directly from this checkout. The tested toolchain uses Rust 1.100.1, the wasm32-unknown-unknown target and wasm-bindgen-cli 0.2.130. The original patches are already applied. Keep the pinned data revision in `vendor/cna/REVISION` paired with its tables and map.

```powershell
cargo test --locked -p cna-game --lib command::tests
cargo test --locked -p cna-web --lib
$cargoHome = if ($env:CARGO_HOME) { $env:CARGO_HOME } else { Join-Path $HOME '.cargo' }
$env:CARGO_PROFILE_RELEASE_OPT_LEVEL = 's'
$env:CARGO_PROFILE_RELEASE_CODEGEN_UNITS = '16'
$env:CARGO_PROFILE_RELEASE_DEBUG = 'false'
$env:CARGO_TARGET_WASM32_UNKNOWN_UNKNOWN_RUSTFLAGS = "--remap-path-prefix=$cargoHome=cargo --remap-path-prefix=$PWD=engine"
cargo build --locked --release --target wasm32-unknown-unknown -p cna-web
wasm-bindgen --target web --out-dir land/src/pkg target/wasm32-unknown-unknown/release/cna_web.wasm
npm.cmd --prefix land run build
node bundle.mjs
npm.cmd --prefix theatre3d ci
node theatre3d/build.mjs
```

Install the land dependencies as described above before running Vite. See [Rust integration](RUST-INTEGRATION.md) for remaining module responsibilities, save compatibility and the comparison against the original game. Run `python package-game.py` followed by `python theatre3d/package.py` to create the new archives under `target/distribution/`. The root Sandfront.zip remains the original v1 comparison build.

## Tests

```powershell
$env:LAND_LONG_TEST = '1'
$env:LAND_BRIDGE_LONG_TEST = '1'
$env:CAMPAIGN_LONG_TEST = '1'
$env:COMBINED_BRIDGE_LONG_TEST = '1'
node --test --test-concurrency=2 (Get-ChildItem -Filter 'test-*.mjs').Name
node --test tests/combined.mjs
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
