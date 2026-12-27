# Field water and supply accounting

Run [rules-parity-water.mjs](../../tests/rules-parity-water.mjs) with Node from the game root and a clean `SANDFRONT_RULES` checkout at `55b3aee28af5a06aa90682e9f28a034c3d5df2e4`. Set `RSCRIPT` if Rscript is outside PATH.

```
node --test tests/rules-parity-water.mjs
```

The original 13 probes ran against integration `c18f3d22` with WASM blob `684d2df29c4aec556859ea1a074ea48290c6c960`. The sparse audit checkout streamed the test file as a Node module from the integration `tests` directory. R on Windows emitted startup locale warnings and returned the expected JSON.

The 14 updated R comparisons and all three [pipeline timing checks](../../tests/pipeline-timing.mjs) passed with the current R pin, integration `b4806a1c8d544d7488f250bb10613145d396de26` and WASM blob `664043ccd59e47ab6f09cc3988aed57297793fab`. The game checks run without R using `node --test tests/pipeline-timing.mjs`. They cover save and load at declaration and before work begins, a saved pending job, a completed legacy pipeline, voluntary and automatic water issue, interrupted stages and both armies.

## What was compared

The timestamp ranges identify topics in the replay. The places and unit strengths below are controlled inputs. The script reads the pinned R map, exercises the R state transitions and calls the shipped WASM support module on a matching isolated board. Each test starts with empty dumps and trucks except for the stocks it explicitly deposits. The R states select the relevant phase directly. These probes skip the intervening turn sequence and combat. They do not establish what forces were visible in the video.

| Replay topic | Observations |
| --- | --- |
| 2:03–2:05, §51 | An Italian 25-TOE infantry battalion uses 100 stores, or 50 on half rations. Both reject half rations at full stock. The six missed weeks cost 0, 1, 0, 1, 0, 1 points in sequence. Each loss is applied to the unit before the next issue. Replenishment resets the shortage count. |
| §51.22 control | At the second miss, two 24-TOE units lose zero each. Two 25-TOE units lose one each. Rounding after pooling would give one in both cases. |
| 2:05–2:06, §49.3 | From 100 fuel and 100 water the Commonwealth retains 91 of each on GT46, 87 after heat. GT47 and Axis GT1 retain 94, then 90. Both use whole losses on the remaining amount. No off-map stocks are involved. |
| 2:22–2:25, §§52.13–15 | All six first dice at B3406 and C4020 with potential second dice of 1 and 2. R evaluates the second die only when the helper requests it. WASM uses the equivalent dice queue. Both check depletion on bir 4–6 and village 5–6. A second 1 depletes the well. A first 1 alone never does. |
| Rain control | B3406 gives 400 on 6 then 1 and goes dry. Rain over C/D leaves it dry. Rain over A/B allows 100 more on a 2. Existing stock remains. This check holds ownership fixed. |
| 2:25–2:26, §52.6 | A four-point battalion uses 16 stores and needs one cooking water. Missing that point blocks voluntary excess at −9, −10 and −11. At −10 and −11 R temporarily sets cohesion to −26. Native marks disorganization while preserving the underlying value. Restoring water clears the effect. |
| 2:27–2:29, §§52.16–17 | At C4020 a 1 denies the well for one CP. The opposing draw yields zero. A 4 fails and a 3 restores the well at five CP each. A 1 now yields 100. The hidden native offer is checked independently. The R helper alone does not prove what an opponent can see. |
| 2:31, §§52.4–5 | Foot units consume per unit. Two units of 4 and 25 TOE together use two water, four in heat. With no water the four-point unit retains 4, 3 and 2 points over three dry stages. Both bar assault and excess, permit foot movement and halve defense. |

## Delivery control

The road from C4020 to C4021 costs 0.5 CP. A two-medium-truck delivery moves 16 stores, uses two water at origin and two of the 12 fuel carried by the trucks. Loading, driving and unloading together take 4.5 CP. Origin dump fuel is unchanged. The R code explicitly tries to reload a delivered store and receives §53.25. Native records the receipt and offers no immediate onward trip to that truck. No second eligible destination is staged, so the absence alone does not establish native enforcement of the full relay rule.

## Sources, access and timing

The [R correction](https://github.com/sondreskarsten/sandfront-rules/blob/55b3aee28af5a06aa90682e9f28a034c3d5df2e4/data-raw/json/errata_1979.json) for §52.13 is compared directly with the native reference entry. In addition to the depletion check, both systems give unlimited water in a major city (C4807) and an oasis (C0919). Neither place allows the well denial order. A unit with no stores misses its meal in the city and receives upkeep in the oasis. No transferable stores appear there.

The field pipeline samples C4707 and C4607. A separate Commonwealth railway sample cuts D3133 and checks D3714. For both, nine stores are insufficient and ten suffice. Cutting the upstream connection shuts off the downstream water and restoring it returns service. Units are placed directly at each controlled work site. No movement, raid success or rail freight throughput is inferred.

In heat, one foot unit and four tank points need ten water. R debits the two foot points and marks eight due on vehicle use. Native reserves the eight immediately. The test compares water net of the reservation, then checks that the native convoy phase refunds the eight for a stationary tank. R's vehicle debit is exercised separately with the explicit charging helper.

## Remaining differences in well use

1. At B3406 the R [draw helper](https://github.com/sondreskarsten/sandfront-rules/blob/55b3aee28af5a06aa90682e9f28a034c3d5df2e4/R/logistics.R#L468-L485) accepts two first-die 1 draws in the same water step for 100 total. The [native order](../../crates/cna-support/src/run.rs) disappears after the first 50. This compares callable operations. It does not show that an R bot would actually choose two draws.
2. On an empty stock at that same bir, invoking only R `spend_water` leaves an infantry unit dry. Closing native logistics draws automatically and retains 49 after one point of drinking water. The ledger records the standalone behavior of each operation.

The ledger marks only the sampled arithmetic and operations. The tests pin both differences explicitly.

## Construction timing

[The Combined regression](../../tests/pipeline-timing.mjs) uses the standard campaign deployment at seed 5, GT1, stage 1, normal weather. The 64th Engineer Battalion already stands at C4707. The ledger starts with 764 stores, 188 dump water and 141 water on attached truck T17. The game's supply window precedes its field engineering window. Both the pipe order and immediate water issue are offered in the supply window.

| Controlled branch | Before the fix | Required after a pipe order |
| --- | --- | --- |
| Issue water with no pipe | T17 retains 116 | T17 retains 116 |
| Extend first, then issue | T17 retains 141 | T17 retains 116, stores fall to 754 |
| Clear the local dump and truck water, then extend before issue | Zero dry units, 517 issued across the army | The same 13 units go dry as in the no-pipe control, 492 issued |
| A crew spends one CP | Water already available | Work remains pending |

The dump balance alone concealed the problem. The issue consumed attached cargo first. The dry control alters water only. The ordinary branch retains the actual deployment and stock. The test also loads a completed connection in the previous save format. It must still supply water and must never charge for construction twice.

The supplied chart 24.17 and §52.24 set the crew, one-stage duration, one-hex limit and stores cost. §§24.11–16 and 24.21–23 control completion, payment, interruption and cancellation. §48.0 permits different orders within organization. A newly ordered pipe cannot supply the current issue. Both games count the completed stage first and release the connection in the next construction segment. Timing of the next issue still depends on segment order.

R [spends water](https://github.com/sondreskarsten/sandfront-rules/blob/55b3aee28af5a06aa90682e9f28a034c3d5df2e4/R/sequence.R#L185) before construction. [The end of stage](https://github.com/sondreskarsten/sandfront-rules/blob/55b3aee28af5a06aa90682e9f28a034c3d5df2e4/R/sequence.R#L460-L467) calls [count_construction](https://github.com/sondreskarsten/sandfront-rules/blob/55b3aee28af5a06aa90682e9f28a034c3d5df2e4/R/construction.R#L503-L523). At [the next construction segment](https://github.com/sondreskarsten/sandfront-rules/blob/55b3aee28af5a06aa90682e9f28a034c3d5df2e4/R/sequence.R#L381) `finish_construction` releases completed jobs through `complete_construction` and `finish_project`. The test exercises `work_projects` and `progress_construction` on separate copies. Each standalone helper counts and releases together. It also exercises cancellation and a stage interrupted by CP expenditure. The two new functions for counting and release are absent from the earlier catalog.

The native [campaign](../../campaign.js) marks the project ready at the next initiative declaration, then releases it on entering organization before the supply window. R's default sequence places the water step before construction, so a unit relying on this new pipe may have to find another source for the following issue in R. The paired probes compare the same construction boundaries. They do not claim identical timing relative to the default water issue.

A separate branch cuts C4707 while the next section at C4607 is still under construction. The completed downstream section stays dry. Restoring C4707 supplies C4607 again without a second payment for that downstream section.

Sandfront uses the existing [engineering projects](../../crates/cna-support/src/engineering.rs), [worker rest checks](../../crates/cna-game/src/construction.rs) and [network refresh](../../crates/cna-support/src/rail.rs). Completed legacy connections need no migration. The new job survives save, load and a missed stage. Stopping releases the crew and leaves the supplies spent. R's general construction counter allows certain adjacent positions. Existing native engineering requires remaining at the site, as does the standalone R helper. Coverage is limited to the named same-site builds and repairs.
