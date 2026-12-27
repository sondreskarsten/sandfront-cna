# Initiative, weather and Commonwealth planning

Run [rules-parity-calendar.mjs](../../tests/rules-parity-calendar.mjs) from the game root with `SANDFRONT_RULES` pointing at a clean sandfront-rules checkout at `fdd2e4fbde75d9c5b3808c881b9653e82d9ffd96` and `RSCRIPT` set if Rscript is outside PATH.

```
node --test tests/rules-parity-calendar.mjs
```

The script uses [load.R](load.R) and the shipped WebAssembly. It checks the R revision and working tree before loading the oracle. The R calendar, scenario, sequence, replacements and both §20.72 records were unchanged from the earlier `293eaaf` pin. This comparison uses the newer checkout. It does not retest the air-model changes.

All six tests passed against the integration checkout at `5db1952c` with WASM blob `f10f7532db3f0278b80617b55888feb0d911360c`. The audit branch has a sparse checkout, so the test file was streamed to Node as a module in the integration `tests` directory. Both the Git revision and the blob above refer to the tested integration, not the older sparse branch. R on Windows issued startup locale warnings and returned the expected structured results.

## Initiative and declaration

| Input | Observed result | Scope |
| --- | --- | --- |
| Graziani and full campaign, GT1 | Both games emit Axis with `rolled: false` and no initiative dice. R resolves both by the group 1 grant. | Full campaign is listed under group 5 and uses the group 1 setup. Both games deployed from their normal starts. |
| Hypothetical Axis 5, Commonwealth 2 | Ordinary ratings +1 and +3 give 6 to 5. With Axis 1 and Commonwealth 6 the ordinary winner reverses and the R grant still holds. | The initial 5 and 2 are never consumed by either native grant. The arithmetic compares R with the shipped rating table. |
| GT32, Axis 1, Commonwealth 6 | 4 to 9 with German combat present. 2 to 9 with only Italian Axis combat. Commonwealth holds either way. | The two die faces at 38:49 motivate the inputs. Seed 70 reproduces this order. Neither force mix is inferred from the frame. |
| GT32 control, Axis 2, Commonwealth 6 | 5 to 9 with German combat. | Seed 32, a controlled example only. |
| GT32 control, Axis 3, Commonwealth 2 | 6 to 5 with German combat, 4 to 5 without it. The winner flips. | Seed 0 separates the ratings even though a 1 and 6 cannot. |

For all GT32 cases, capture the last Commonwealth deployment pass from Rommel's Arrival. Change the clock to GT32 stage 1 and remove Rommel. In the Italian branch remove every on-map German piece. The tests check the remaining combat nationalities, apply the pass and verify the raw dice, result, side to act and both legal first-player choices. These are edited in-memory fixtures for ordinary initiative. They establish neither the force mix in the footage nor an official Brevity scenario.

Native events give Axis first. R consumes the Commonwealth die first. The test checks both the raw order and the side. It compares the declared first side separately from initiative. R uses minimal states, a German tank or Italian infantry for the ordinary cases and the scenario list and setup group for the grant. No complete R deployment or turn simulation is implied.

The German presence tests differ in source. [R sequence](https://github.com/sondreskarsten/sandfront-rules/blob/fdd2e4fbde75d9c5b3808c881b9653e82d9ffd96/R/sequence.R#L395-L404) checks for any active on-map German unit. [The game](../../crates/cna-game/src/rommel.rs) requires a German combat piece when Rommel is absent. These fixtures contain no isolated German noncombat unit, so the practical impact remains open. The ratings comparison excludes raids, recall and changes after GT42.

## Weather

After declaring Axis first in Graziani, seed 1, the native events report 6 and 3 for weather and 6 for location. R takes 63 and 6. Both yield rain on B, C and D only. The full campaign control, seed 5, gives 21 and normal weather without a location die. This compares the weather decision and the rainstorm footprint. It leaves individual hex exceptions, flight, rain effects and movement costs open.

## Commonwealth production

The reader retains the printed two-month arrival-table instruction and the September 1979 override separately. Both records match the pinned structured inputs. The correction resolves F25 in favor of one month, four game turns, using the planning table. The live programs agree for all nine automatic samples below.

| Planning turn | Due turn | Purpose |
| --- | --- | --- |
| 2 and 3 | 6 and 7 | Infantry becomes available. |
| 30 and 31 | 34 and 35 | Both truck and infantry bands change. |
| 46 and 47 | 50 and 51 | Infantry changes. |
| 102 and 103 | 106 and 107 | Final infantry band begins. |
| 107 | 111 | Final automatic draw. |

At GT30 the truck dice 3, 4 and 5 produce 3 light, 15 medium and 3 heavy. Reading the GT34 arrival band instead would produce 9, 48 and 10. The test compares the four amounts with the pending R pool, the native production draw and the scheduled native lots. It compares the total across all types in each stage against `split_by_stage`. It does not infer that the R arrival routine releases each type on those stages.

The manual equipment check uses the same Commonwealth pool across planning turns. The Crusader Mk I becomes orderable on GT31. Both implementations refuse GT30, allow five on GT31 due GT35, refuse another on GT34 and allow one on GT35 due GT39. They accept GT76 for GT80 and refuse GT77. R rejects an explicit eight-turn request under §20.63, a shared error label for the two sides. Native purchase orders determine the due turn automatically.

**One difference remains at campaign end.** A 25-pounder point planned on GT107 is due GT111 on both sides. On GT108 the R `plan_replacements` helper still accepts a point due GT112. Native `SandProduction.options` omits that order. The [native allowance](../../crates/cna-support/src/pools.rs) checks the scenario's last turn. [The R planner](https://github.com/sondreskarsten/sandfront-rules/blob/fdd2e4fbde75d9c5b3808c881b9653e82d9ffd96/R/logistics.R#L1396-L1421) checks calendar eligibility and arrival restrictions without the same cutoff. The test pins that exact difference. It gives no evidence of delivery after game end, or of an R bot placing such an order.

The production comparison uses isolated Combined support contexts with real WASM decisions. R checks the convoy schedule step and uses a minimal logistics state. Native samples omit intervening movement, losses, arrival processing and equipment training. Only the tested functions and decisions are marked in [the ledger](functions.csv). No production, scenario or per-hex weather rule was changed.
