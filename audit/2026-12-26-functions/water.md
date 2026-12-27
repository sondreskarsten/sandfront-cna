# Field water and supply accounting

Run [rules-parity-water.mjs](../../tests/rules-parity-water.mjs) with Node from the game root and a clean `SANDFRONT_RULES` checkout at `fdd2e4fbde75d9c5b3808c881b9653e82d9ffd96`. Set `RSCRIPT` if Rscript is outside PATH.

```
node --test tests/rules-parity-water.mjs
```

All 13 probes ran against integration `c18f3d22` with WASM blob `684d2df29c4aec556859ea1a074ea48290c6c960`. The sparse audit checkout streamed the test file as a Node module from the integration `tests` directory. R on Windows emitted startup locale warnings and returned the expected JSON.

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

The [R correction](https://github.com/sondreskarsten/sandfront-rules/blob/fdd2e4fbde75d9c5b3808c881b9653e82d9ffd96/data-raw/json/errata_1979.json) for §52.13 is compared directly with the native reference entry. In addition to the depletion check, both systems give unlimited water in a major city (C4807) and an oasis (C0919). Neither place allows the well denial order. A unit with no stores misses its meal in the city and receives upkeep in the oasis. No transferable stores appear there.

The field pipeline samples C4707 and C4607. A separate Commonwealth railway sample cuts D3133 and checks D3714. For both, nine stores are insufficient and ten suffice. Cutting the upstream connection shuts off the downstream water and restoring it returns service. Units are placed directly at each controlled work site. No movement, raid success or rail freight throughput is inferred.

In heat, one foot unit and four tank points need ten water. R debits the two foot points and marks eight due on vehicle use. Native reserves the eight immediately. The test compares water net of the reservation, then checks that the native convoy phase refunds the eight for a stationary tank. R's vehicle debit is exercised separately with the explicit charging helper.

## Three differences to preserve in review

1. At B3406 the R [draw helper](https://github.com/sondreskarsten/sandfront-rules/blob/fdd2e4fbde75d9c5b3808c881b9653e82d9ffd96/R/logistics.R#L468-L485) accepts two first-die 1 draws in the same water step for 100 total. The [native order](../../crates/cna-support/src/run.rs) disappears after the first 50. This compares callable operations. It does not show that an R bot would actually choose two draws.
2. On an empty stock at that same bir, invoking only R `spend_water` leaves an infantry unit dry. Closing native logistics draws automatically and retains 49 after one point of drinking water. The ledger records the standalone behavior of each operation.
3. At both cut sites R `start_project` consumes stores and `work_projects` restores supply at stage end. Native makes the water available on the pipe order. The sampled difference concerns when the resource becomes available. The endpoints agree.

The ledger marks only the sampled arithmetic and operations. The tests pin these differences explicitly so a green suite is compatible with remaining partial rows.
