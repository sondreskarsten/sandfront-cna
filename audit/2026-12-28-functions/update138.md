# Supply setup, forward guns, hunger and recall through #138

The [function inventory](update138.csv) compares the user's `sandfront-rules` commits `fb6ee2800846183cc8c0ea66e2fec4f9807ddc3c` and `d7b9bb404b18a072f49b5802066b9c3b06ebba65`. Four definitions changed, four appeared and 1,706 were identical under the parsed inventory. No definitions were removed. The [probe](update138.R) includes named order and sheet functions. Of 36 serialized objects in `data` and `R/sysdata.rda`, only `rule_points` changed values. Exactly four flags moved from `none` to `code`. Existing callers can still change behavior when these functions change.

| Change | R result | Native check |
|---|---|---|
| #130 · §63.82 F75 | The Long Retreat, abstract supply. At D2833 A accepts “other dumps” and rejects “map D dumps”. B reverses those answers. | A matches both D2833 answers, counts dummies toward the quota and keeps the second pool independent. Launch and reload reject B. |
| #137 · §15.84 F118 | The fixed 11/66 assault leaves 4, 6 and 5 points for Riflemen, Sappers and Gunners under A. B leaves 6, 6 and 5. | A seeded land engagement loses one ordinary point plus one exposed gun point under A. With B the gun absorbs the single raw point. Moving the gun back leaves only one infantry loss under either reading. |
| #137 · §51.22 F122 | Three unfed 12-point units after their second missed issue keep 12/12/12 under A and 11/12/12 under B. Moving the third away, changing its side or putting it on an odd week removes that extra loss. | Both campaign settings survive reload. Two stores issues reproduce the tie and separate location results. With 12/62/13 points, B leaves 12/61/12 after assigning whole losses and then the largest remainder. |
| #138 · §31.0 F136 | Rommel returns to C2004 by default. Under B, naming Recce records C2006 even if it moves to C2005. Naming Pz later replaces that choice. An order under A, before recall or for an enemy fails with §31.0. | Native return orders are an Axis decision under B. The [reference checks](../../tests/rule-reference.mjs) test both settings through save and reload. |

The R and native assaults use different formations. They exercise the same accounting decision without asserting identical combat tables or dice. The hunger tests in the browser package use the selected campaign context with isolated troops and empty stocks. Ties follow the order of the units in each engine.

## Why the launcher omits F75 B

In R, B moves the pool of 14 real and two dummy counters to maps A–C while retaining a shared limit of four. After placing three real units and one dummy, attempts to place either type at C4121 fail. `setup_open_items()` marks the remaining 12 as **optional**. This does not prevent R play. Native abstract setup expects the whole pool to deploy. Detailed logistics uses separate supply setup and the R probe finds no §63.82 pool there. Sandfront keeps A in its [comparison table](../2026-12-28-versions/README.md) and rejects B at the API boundary until it can support this distinction.

## Automatic deployment

The [setup comparison](update138.mjs) launched each of the nine scenarios
with seed 7 and naval convoy timing on WASM
`26dc826433a52591614919b0549b6b661163bf22cdec4669645c76b6641687e7`.
All 18 deployments reached the ready state. Every save and commander view
survived reload. Across 3,325 pieces in the nine matched openings,
the old and new constructors yielded the same deployment history, pieces,
command queues, random state and remaining save fields. Only the four new
switches set to A and the comparison record were excluded. This checks
default setup on one seed per scenario. Alternate readings have separate
[combat and stores checks](../../tests/rules-round31-readings.mjs).

## Repeat the checks

Pass two clean checkouts to the function probe, then use the newer tree for the [edition checks](../2026-12-28-versions/editions.md). Set `RSCRIPT` if the executable is outside the search path.

```powershell
Rscript --vanilla audit/2026-12-28-functions/update138.R ../rules135 ../rules138
$env:SANDFRONT_RULES = (Resolve-Path ../rules138).Path
Rscript --vanilla audit/2026-12-28-versions/catalogue.R
node --test tests/rule-reference.mjs tests/edition-parity.mjs tests/rules-round31-readings.mjs
node audit/2026-12-28-functions/update138.mjs
```
