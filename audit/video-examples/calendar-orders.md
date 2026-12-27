# Calendar and order checks

Run `node --test tests/video-calendar-orders.mjs` from the game checkout. The combined and Land Game runs start at the first campaign placement using seed 5. Neither edits the save, forces the dice or changes the deployment. They use early passes, live legal suggestions for mandatory answers and a separate check for refusals. The weather and Malta cases use selected inputs. They do not claim to replay an unavailable training scenario.

| Video | Evidence in this file | What to check |
| --- | --- | --- |
| [1:02:22](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=3742s) | 2 and 3 | Land uses abstract supply. Combined adds actual logistics and air orders. Both play all six halves. |
| [1:10:13](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=4213s) and [1:18:33](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=4713s) | 2 and 3 | Three operations stages, one declaration and one weather reading per stage. Two truck windows per stage in Combined. The checks include automatic skips of inapplicable phases. |
| [1:21:11](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=4871s), [1:24:07](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=5047s) and [1:30:25](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=5425s) | 2 and 4 | Strategic planning, mission resolution, convoy scheduling and lane handling are turn windows. Land support recurs in each stage. A selected Malta raid verifies the four strategic operations even when the default campaign skips empty choices. |
| [1:39:22](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=5962s) and [3:07:50](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=11270s) | 2 | Commonwealth 2/3 Australian enrols in each of three training windows. A duplicate order fails without changing the position. The third completion is visible before GT2 planning. The arrival windows precede land support, and distribution is separate from transport. Individual reinforcement schedules are outside this test. |
| [2:08:05](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=7685s) | 2 and 3 | The Axis chooses itself as first player three times. The opponent cannot declare out of turn. The next turn's holder is Commonwealth, even when the first strategic assignment still belongs to Axis. |
| [2:10:22](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=7822s) and [2:12:46](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=7966s) | 1 | The September opening is autumn under §29.1 and E-025. The printed spring row would also give normal weather for 21. Readings 36 and 55 together discriminate all four seasons on 21 boundary turns. January I of 1943, GT111, uses winter beyond E-025's last explicit band. |
| [6:35:51](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=23751s) and [6:36:31](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=23791s) | 2, 3 and 4 | Both sides recover strategic aircraft before GT2 planning. The separate controlled GT27 sortie leaves twelve A20 aircraft away for three land support windows. They return to Sicily and eight are serviceable at GT28. |

## Phase letters

The combined game inserts land support air at F. Its ground orders follow §48.0. The standalone Land Game follows §5.2. The independent R rules source at `c62ff7e`, [data-raw/sequence.R](https://github.com/sondreskarsten/sandfront-rules/blob/c62ff7e52f1923270bcadf5a9d7b40dfd5faf295/data-raw/sequence.R), lists both. The native game uses the same phase keys across modes. The display selects the correct letters for the active rules.

| Decision | Land | Combined |
| --- | --- | --- |
| Land support air | — | F |
| Reserve designation | F | G |
| Movement and combat | G | H |
| Truck convoy | H | J |
| Commonwealth rail | J | K |
| Repair | K | L |
| Patrol | L | M |
