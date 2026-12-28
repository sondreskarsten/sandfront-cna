# Guns for an empty line

A campaign save at 30.3 showed two reasons the Axis missed a counterattack. Six leaders had arrived from the boxes, enough to stop the ordinary search after five. The search also excluded all garrison counters. A garrison has free stacking at home under [9.16](../../crates/cna-game/src/cycle.rs). The movement rules still decide whether it can leave.

The commander can send one mobile anti-tank unit to a friendly combat stack next to reported tanks. The fighters there must all report zero ammunition, with none visible in the dump. An independent armed defender must remain at the post. The guns must have ammunition and no reported water shortage. They can be short of stores. The route must reach the stack without projected disruption or interruption and pass the ordinary movement and stacking checks. The combat menu still decides what can fire.

This uses at most the last of eleven route queries on a stalled march. After five leaders have moved it can make one query where the previous policy made none. It leaves positive off-map orders alone, skips later cycles and does not send another garrison unit after one has moved. Once away, the guns use ordinary movement priorities. A failed gun search can displace the eleventh reserve check.

## Two stages from the same save

Both seats chose the first suggestion on the engine in 65bc713. Starting from the private dry30.json save, the 30th GAF anti-tank battalion left Bardia at C4321 for C3426. It paid 11 movement CP and all 18 fuel, then 12 of its 18 ammunition. The assault at C3427 used six raw points against six. The battalion lost two strength points. The 3rd Royal Tank Regiment lost none and retreated to C3926, where the Commonwealth captured **11 Axis aircraft**. This overrun did not occur in the earlier run.

| Through 31.1 | Earlier policy | With anti-tank support |
| --- | ---: | ---: |
| Axis map moves | 3 | 2 |
| Axis movement CP | 49 | 21 |
| Axis movement fuel | 18 | 18 |
| Axis assault orders / resolutions | 0 / 0 | 1 / 1 |
| Commonwealth assault target | C3426 | C3821 |
| Axis counters surrendered | 6 | 1 guard |
| Dry Axis fighters at the second movement report | 44 of 149 | 44 of 152 |

A discarded artillery variant moved the 10th GAF guns to the same hex for 11 CP and 21 fuel. Its seven-point barrage cost 28 ammunition and rolled no effect. Six Axis counters still surrendered at C3426 next stage. The anti-tank policy deliberately leaves these batteries at home.

The separate stall-axis.json save at 30.2 retained both ordinary moves, 55 Sav to A1715 and 25 Bol to A1912, followed by Finish. The [reduced test](../../test-computer-stalls.mjs) uses opening units and a different tank regiment. It checks the fuel, ammunition, accepted assault and Axis loss decision. The full result depends on the checkpoint. Reloading an intermediate position during exploration produced a different defensive assignment and a retreat for withholding. The table uses uninterrupted play from dry30.json.

This is evidence of one missed opportunity and its cost. It does not establish that the 159–264 stage gaps occur for this reason, that the position improves overall, or that the move solves the supply shortage.

## Reproduce

Run from the repository root with Node 24. Set SAVE to the private dry30.json checkpoint. The tests need no checkpoint. The trace prints local events for the two stages.

```sh
node --test test-computer-stalls.mjs test-computer-contact.mjs test-computer-reserve.mjs test-computer-relief.mjs test-computer-nofilia.mjs
git show 65bc713:land-orders.js > earlier.cjs
node test-computer-play.mjs --compare earlier.cjs "$SAVE" 2
node audit/2026-12-28-contact/trace.mjs "$SAVE" earlier.cjs
```
