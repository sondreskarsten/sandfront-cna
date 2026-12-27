# Following an R decision into Sandfront

This inventory compares the game at 400a5429 with [sandfront-rules at 293eaaf](https://github.com/sondreskarsten/sandfront-rules/tree/293eaaf86708ce81132a053bf2dec3045e32f530). The rules checkout must be local. No book or chart text is required in this report.

## Read a row

[functions.csv](functions.csv) lists every loaded R function, including hidden helpers, S3 methods and the two lists of player callbacks. Filter by `name` for a specific function, by `step` to examine a decision, or by `area` for related calculations. [steps.csv](steps.csv) preserves repeated uses of one action in different windows. For example, `move_unit` changes state. The callback `random_orders$move_sgsu` constructs an order using that function. The two have different review questions.

* `site` is file, line and column of the declaration under R/. `alias` points to the original binding if the same source closure appears twice. The pinned version has no such duplicates. A repeated label in the play sequence is not an extra function.
* `review` is a **candidate** to inspect. A capitalized name is an Order variant in crates/cna-game/src/order.rs. The paths g/, r/ and s/ expand to crates/cna-game/src/, crates/cna-rules/src/ and crates/cna-support/src/ with .rs appended. The UI column names a panel under land/src/ to check. These are review directions. They do not certify that the panel offers the action or that the computer selects it.
* [areas.txt](areas.txt) describes when to explain the decision. Apply the same actor and phase restrictions to a 3D callout or simulation brief. If no legal action needs a location, leave it in the current decision panel. Never derive locations from the other side's save data.
* `cases` carries the R registry's references as strings. `dependencies` comes from codetools global references intersected with loaded functions. This can include callbacks and does not resolve dynamic dispatch. `direct_test` is the first parsed call site under tests/testthat/test-*.R. A matching call token says nothing about whether it ran or what an assertion proved.
* `R_idle` and `R_unplayed` refer to sandfront-rules' own two exception lists. They apply to R alone. Example, the R pilot rating helper is a lookup, and a kill history is optional in the game.
* [closures.csv](closures.csv) separates nested, anonymous and auxiliary declaration sites. Local lambdas are attributed to their enclosing named function. Auxiliary means an R script outside R/, including data preparation, tests and audit utilities. Data objects, package imports, prose in vignettes and snippets inside strings are outside the function count.

## Evidence

A row starts at **unknown**, including every row for which the only evidence is an analogous module, a cited case, or an R test call. **Sampled** covers just the inputs compared to live WASM. **Partial** means a documented choice or behavior differs. **Unsupported** requires positive evidence of omission. See [evidence.txt](evidence.txt) for the specific scope. No pass rate should be inferred from source matches or test counts.

## Reproduce

Run from the game root with Python 3.10+, Node 24, Git and R with the Imports from the pinned package plus codetools and jsonlite. Set RSCRIPT to the Rscript executable if it is outside PATH. The scripts source this checkout in an isolated environment, including its bundled tables. The :: resolver keeps explicit self-references to sandfront::terrain on the same revision. The full R testthat suite is separate.

```powershell
$env:SANDFRONT_RULES = (Resolve-Path ../sandfront-rules).Path
$env:RSCRIPT = (Get-Command Rscript).Source
$d = "audit/2026-12-26-functions"
& $env:RSCRIPT --vanilla "$d/inventory.R" $env:SANDFRONT_RULES
python -X utf8 "$d/ledger.py"
node --test tests/rules-parity.mjs
```

The inventory cross-checks the runtime bindings with parsed function and backslash declarations. The Python pass checks the manually delimited source groups in [routes.txt](routes.txt), all planned action names in [actions.txt](actions.txt), paths and evidence labels. Domain boundaries are in source order. Every new binding needs review, including insertions inside an existing group. Regeneration alone never upgrades a status.

## First paired run

The 1,380 namespace bindings comprise 699 exports and 681 internal functions. Another 145 random decision builders cover all distinct planned action names and 12 callbacks cover setup. The 1,537 bindings point to distinct closure sites. There are also 103 nested named sites and 636 anonymous sites under R/. The 731 auxiliary sites are accounted for separately. See the source site before assuming a local label is a public callable operation.

The numbered R steps include 11 actions implemented solely by builders. For instance, move_sgsu issues move_unit and does not have a second independent adjudicator. An idle builder can deliberately decline an action. The ships setup callback returns an empty list.

Run [the paired checks](../../tests/rules-parity.mjs) against the [R oracle](../../tests/rules-parity.R). Land scenarios use the shipped WASM. A synthetic one-unit view isolates the fuel calculator and does not count as campaign play. The Graziani fixture exercises a real movement and rejected follow-up, including unchanged save bytes. The test matches eligibility and the 8.4 family. R reports 8.42 and the engine uses 8.4x.

* R retains the last of two Short campaign rows in scenario_list(). Compare the eight distinct names. Desert Fox Campaign is the ninth client entry, outside this pairing. The comparison uses the actual game clock. A support window can refer to a prior shipment turn.
* Compare both sides' aircraft totals and ready counts. The Last Chance has an explicit discrepancy. R lists 925 Commonwealth aircraft with 887 ready, including 118 on Malta with 80 ready. Sandfront excludes Malta here, leaving 807 with 807 ready. See AIR-GAME.md and crates/cna-support/src/air/setup.rs. R's scenario.R restricts the Axis attack on Malta. e-extra.R has a separate no-Malta row. Matching the remaining totals does not establish identical basing or aircraft use.
* Check maximum and starting level at five ports per R scenario. Compare all 24 off-map origin and convoy lane combinations including an unreachable origin. Compare the minimum shipping forecast and the lane calendar across 111 turns with the starting Bizerta gate held closed. This checks the forecast under opening conditions. It does not play those turns or exercise later capture and damage.

[Three corrections for commanders](reference.md) cover instructor strength, reconnaissance timing and the June weather transition.

## Decision boundaries

* Training compares 24 two-unit positions. The native study order accepts a full-morale infantry battalion at two of six points, rejects one of six, rejects the wrong type and refuses a second order in the same stage. The R test calls instructors() on matched unit data. It does not test the native training sequence against a complete R campaign.
* For a synthetic German armoured car with code ff, both implementations permit an otherwise eligible upgrade from turn 39. They disagree for a synthetic car given code gg. The pool implementation identifies gg as an engineer. No real German reconnaissance counter with that code was established. The check records this difference and does not change the roster.
* The **data** status compares all 111 R seasons with corrected game bands and the explicit winter extension in weather.rs. It does not execute WASM weather rolls.
* Land Game forks at the first organisation step check that an Italian placement fails, three Commonwealth dummy placements succeed, the same hex and a fourth placement fail, and the following player receives no Commonwealth dummy list. The R legality helper is evaluated with ten stores to isolate identity and count constraints. This Land Game branch cannot verify a Combined stores payment.

The separate Combined checks create a finite dump at C3919. They compare the R purchase transaction and the WASM supply filter, refusal and debit for 0, 9, 10, 11 and 20 stores. The patrol checks use one and two points, with exact supplies and a shortage of one ammunition or fuel point. The onboard load is explicitly emptied first. Testing a rear supply centre or leaving the opening load in place would hide the shortage. These probes do not test complete Combined order dispatch.

## Reaching functions in a real R stage

[playback.R](playback.R) instruments entry to each named R function and order callback in a temporary environment. Run the script twice from the game root with the same RSCRIPT and SANDFRONT_RULES variables as above.

```powershell
& $env:RSCRIPT --vanilla "$d/playback.R" $env:SANDFRONT_RULES land
& $env:RSCRIPT --vanilla "$d/playback.R" $env:SANDFRONT_RULES combined
```

Both runs use Graziani's Offensive on the printed map, seed 7, one stage, moves 2, budget 3 and max_units 12, following the bounded simulation in R's test-f-simulate.R. Combined enables combat, logistics and air. The Land sample leaves all three off. This is a reduced force by design. Each run compares its instrumented version against a second run with a fresh environment and no probes. The order resolver's asNamespace("sandfront") is directed to that environment. We check exact equality of event logs, unit state, strength, invariants and game RNG before saving counts. No saves or source excerpts are written.

The positive counts in [played-land.csv](played-land.csv) and [played-combined.csv](played-combined.csv) measure R function entries, including rejected attempts and read-only checks. A callback can decline an action. A nested helper can run more than once for an order. Neither table measures native behavior, and the two modes are not paired outcomes. Blank or absent counts mean unobserved on this prefix. Changed package versions can change call counts.

The Land trace reached 657 distinct bindings in 127 logged events. Combined reached 789 in 294 events. Both matched their uninstrumented controls on the five checks above and had no failed R invariants. See [unobserved.md](unobserved.md) for every binding absent from both traces. Run ledger.py after refreshing the two traces to update the per-binding counts in R_land and R_combined.

## Air roster differences to resolve first

**Two equipment substitutions affect both El Alamein starts.** Even after accounting for Malta, matching force totals conceal 32 different aircraft assignments in each scenario. The supplied scenario places 16 Hurricane IIE aircraft at the Amiriya complex and 16 Wellington II aircraft at Kabrit. Neither designation has an exact line on the aircraft chart. The following readings of the missing models disagree.

| Scenario model | R setup-air.R, ruling F201 A | Game air/setup.rs | Consequence in supplied configurations |
|---|---|---|---|
| Hurricane IIE | Hurricane Mk. IID | Hurricane Mk. IIB | TacAir changes from 8 to 6. IIB also has a bomb-carrying configuration. |
| Wellington II | Wellington Mk. I | Wellington Mk. IV | Fuel increases from 4 to 5. The available range and payload combinations change. |

The test compares all aircraft models' total and ready counts. It reports those precise differences and rejects any additional discrepancy. Set `SANDFRONT_STRICT_AIR=1` to require identical model assignments and expose the unresolved F201 comparisons as failed assertions. Before changing the runtime, check the intended proxy ruling, compatible refits, mission eligibility and existing saves with numeric model IDs. No rule or save migration is made here.

German pilot quality in the two turn-26 starts depends on a 2d6 arrival roll. Independent RNG draws cannot be compared by exact vector. For those issues the paired test checks membership in the full set of eleven possible R outcomes. For fixed pilot allocations the test compares rating counts by nationality and separates the Malta theatre. This does not test the distribution of rolls or pilot assignment to specific squadrons.
