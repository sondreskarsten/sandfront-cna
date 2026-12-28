# Historical test cases on two later R revisions

From the repository root, point each invocation at a clean checkout. Set `RSCRIPT` to Rscript if it is outside PATH.

```powershell
$env:SANDFRONT_RULES = (Resolve-Path ../../../rules28).Path
node audit/2026-12-28-legacy-parity/compare.mjs 3a7317f
$env:SANDFRONT_RULES = (Resolve-Path ../../../rules127).Path
node audit/2026-12-28-legacy-parity/compare.mjs f12ea74
```

[compare.mjs](compare.mjs) checks the full R hash and cleanliness before and after running. It checks the 17 source files against HEAD and creates disposable copies below this directory. For 14 comparisons originally pinned to de6548af and two originally pinned to 15c342c the copy checks exact equality to the selected revision. Only the pin, two test labels and module-relative paths change. The guidance control runs without an R pin. The original suites remain separate gates.

Measured on Sandfront `b7086a7`, tracked WASM SHA256 `2768a72efa57a5413c19e45e03c3a99760831ff2cd1cc55d032d1cb133a615b9`, Node 24.22.1 and R 4.6.1. Windows R emitted locale warnings for C.UTF-8.

Both `3a7317f801a2e5466500f9679fcfa5083a1d14fc` and `f12ea7437c367747acb0814c368a6b9841635979` passed all 125 checks with zero failures and zero skips. No assertion changed outcome between the two.

## Differences that passing tests preserve

These tests include control assertions, recorded results and comparisons of deliberately different behaviors. Counts refer to tests, not equal function outputs. Examples useful for triage follow.

| Input | R behavior | Sandfront behavior |
| --- | --- | --- |
| [recce_upgrade_ok](../../tests/rules-parity.mjs#L187), German ff and gg at GT38, 39 and 40 | Both eligible on 39 and 40 | Only ff eligible then |
| [plan_replacements](../../tests/rules-round20.mjs#L130), CW one 25-pounder | GT107 and 108 give due turns 111 and 112 | GT107 allowed, GT108 unavailable beyond campaign |
| [rail_water](../../tests/rules-parity-rail-water.mjs#L67), The Last Chance | CW includes D3714 and E0127. Axis line empty on C4707 track damage | CW uses narrower network. Axis retains C4807 as isolated endpoint, still a city well in both |
| [sail_coastal and ship_supplies](../../tests/rules-parity-ports.mjs#L241) | Nofilia lands 50 ammunition charging zero tons. Mersa Matruh allows a full outbound load after full inbound traffic | Nofilia unloads 25 using 100 tons. Both directions share capacity |
| [fire_at_ships and chart_column](../../tests/rules-parity-fleet.mjs#L235), 9 Italian 105/28 points, Valiant, R roll 66 | 40.5 falls outside bands, zero damage, supplies unchanged | Uses 41 and consumes ammunition. Native roll checked against R for the rounded input |
| [draw_from_well and spend_water](../../tests/rules-parity-water.mjs#L338), B3406 | Two calls produce 100. Automatic spending alone leaves one dry unit | One draw produces 50. Automatic issue leaves 49 and no dry unit |
| [begin_construction and start_project](../../tests/rules-parity-construction.mjs#L210), minefield at storm site | First rejects, alternate helper accepts | Both preview and submission reject, preserving state |
| [tow_vehicles](../../tests/recovery-round20.mjs#L47), A2703 to A2802 | Refuses under 21.67 using repair distance 64 to 65 | Allows approach, still bars immediate onward trip |

The [convoy policy probe](../../tests/rules-parity-convoy.mjs#L223) also records R's treatment of a water-only convoy. Policy and alternative readings do not establish failures of a player's legal orders.

## Outside the historical inputs

R change 1278fd5 adds player decisions under §19.24. Compare R `tests/testthat/test-n-organisation.R` lines 108–133 with [automatic assignment](../../crates/cna-game/src/arrival.rs#L315) and its [GT58 regression](../../crates/cna-game/src/arrival.rs#L390) at b7086a7. In R the attached 104th and 155th may independently join 21st Panzer in November 1941. Only the 155th transfer replaces I/75 by II/155. Sandfront automatically transfers both with the new division HQ. A historical start listing these assignments is a separate case.

R change 37e5d6e adds F127 reading B for anti-tank and anti-aircraft guns in `R/derived.R`. R `tests/testthat/test-n-open-readings.R` lines 80–92 compare four German 5cm Pak 38 points bare and with four medium truck points. Only B brings bare gun CPA to zero. A is still the default. The new variant and its cache isolation are outside these historical comparisons.
