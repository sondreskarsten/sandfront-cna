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

## Protecting aircraft before combat

The comparison above used the gun policy alone (4cdf06f). The follow-up changes only the air decision. A ready-aircraft marker can be absent even when an entire squadron is present. Before issuing flights at 30.3 the Axis situation report showed A86 at Buq Buq, C3926, with 11 aircraft, none ready, three fuelled and none flying. The field had no combat troops or ground support. At C3427, five hexes away, a reported tank unit was adjacent to the line.

The commander treats five hexes as a warning distance. It cannot know in advance whether the enemy will retreat, what route will be legal or where the enemy will go. When the native air menu would otherwise finish with no flights plotted, it checks the nearest friendly airfield with combat cover more than five hexes from reported combat troops. It tries one sector on a copy, requiring a matching native transfer for a squadron at risk. It leaves higher-priority missions alone. It uses the acting side's own roster and never opens the opponent's retreat menu.

A86 transferred three aircraft to Tobruk, C4807. The new detachment reported three aircraft there after the air orders. Buq Buq still held eight without fuel. At the later decision the Bardia anti-tank unit could not reach Buq Buq. The 8th Artillery had a route for 32 CP with 17 projected disruption points and an interruption warning. On a trial it stopped at C3426 for reaction. Neither route provided reliable protection at the field.

The independent [opening test](../../test-computer-stalls.mjs) changes dispositions in a seed 19 campaign. It moves Fort Maddalena's defenders and ground staff, sets up nearby tank contact, and leaves only A7 fuelled. No squadron is ready for a strike. The same ordinary 11th Hussars route into the field led to 70 aircraft lost without the transfer and 58 with the transfer to B4921. This is an imposed overrun to measure exposure, not a claim about historical dispositions or what the opponent would choose. Restoring ground support at the origin prevents the transfer.

At the first Axis air decision from the separate turn 20 and turn 30 stall saves (21.1 and 30.3), both policies finished. On unmodified campaign openings the first Axis air choices stayed D3701, E3613 and D3701 for seeds 19, 37 and 83 respectively. None of these checks measures campaign outcomes or longer-term servicing costs.

The paired trace recorded 2,959 legal retreat options at the Commonwealth decision, only two of which ran through Buq Buq. Both times the Commonwealth chose C3527, C3626, C3727, C3826, C3926. A one-hex retreat requirement permitted that longer path. The five-hex warning flagged an exposure but could not predict that choice. Losses at the airfield fell from 11 to eight. The assault rolls (35 and 31), strength losses and next guard surrender stayed the same.

To isolate the transfer using the current checkout, run the following two commands. Use a checkout at 4cdf06f for the earlier guns-only comparison above.

```sh
git show 4cdf06f:land-orders.js > guns.cjs
node audit/2026-12-28-contact/trace.mjs "$SAVE" guns.cjs C3926
```
