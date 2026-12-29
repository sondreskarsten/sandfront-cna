# A field battery for an unarmed position

This is a second, tactical change on top of [the skip-only optimization](README.md) in `3ddee3f`. It uses a route the field commander previously never considered. It does not order an attack, change a rule or adjust scoring.

## Boundaries

Only after all seven ordinary checks and the four original reserve checks would fail §52.5, and when no existing garrison battery suggestion has priority, reuse those last four slots. Keep the normal reserve ordering. Consider only detached artillery and anti-tank units outside enemy contact, with ammunition for a §50.2 gun shot and fuel remaining for at least the cheapest further quoted movement charge. Require a legal arrival within five CP, with no carrier fuel, interruption, disruption or enemy zone.

The recipient must already face one visible enemy combat position. Every friendly fighting unit there must report zero ammunition and no ammunition may be displayed at the site. Require at least equal visible strength after reinforcement. This comparison does not predict actual combat odds or assume the defender will stay. The order uses the existing battery route ranking and stack legality check. The opposing side keeps all reactions and choices. No hidden enemy stocks or future die results enter the search.

## Paired observations

[Results](relief.jsonl) compare the original commander at `b3ac1f7` to the candidate. Both use the same game module, setup choices and archived starts. The short GT20 record in the earlier report is a separate run ending at the first stage boundary. Both GT20 branches here include the next stage.

| Trial | Original | Candidate |
|---|---|---|
| GT20.3 first Axis move | Ariete to A2407 | Same |
| GT20.3 second Axis decision | End movement, eleven empty checks | One quote for 4/1AR, 55 destinations, C4028 selected |
| GT20.3 on-map Axis movement | 8 CP, 146 fuel | 23 CP, 149 fuel |
| GT20.3 outcome at C4029 | No contact order | Five opposing strength surrendered, two combat CP charged |
| GT20.3 Axis breakdowns | 3 | 3 |
| GT21.1 4/1AR | C3926, mobile | C4028, dry and immobile |
| GT30.2 and 30.3 combined | 115 checks | 84 checks, same orders and final save |
| Fresh seed 97 stage 1 | 42 checks | 30 checks, same orders and final save |

At GT20.3 the battery at C3926 had three ammunition and six fuel. A dry 2-strength infantry garrison at C4028 had none of either and was next to a visible 5-strength Commonwealth unit. The gun battalion's three strength completed the local cover estimate. The trip cost three CP and three fuel. Ordinary play then moved the foot garrison to C4020 for 12 CP and no fuel. The ensuing C4029 assault order caused a surrender before a rolled assault event. The logs record zero resolved rolls and preserve the separate surrender and combat debit. The garrison recovered water by 21.1 but the battery went dry, leaving it with no routes despite three ammunition and five fuel. This traded one scarce supply problem for another.

The broad alternatives were rejected. Removing the eleven attempts outright changed earlier rankings, sending the same artillery to C4019 at its entire fuel cost. Permitting any nearer watered destination on an exhausted search spent 86 extra fuel for two GT30.2 advances. II/5 dropped from 14 to 12 strength through breakdown, still 96 hexes from the nearest visible enemy. The shipped search leaves that decision alone. It also leaves the Commonwealth's five-leader stop intact. A quote for 3 RHA to C3826 would put four strength beside seven with no friendly unit there to cover.

## Runtime and reproduction

[Whole-ranking samples](relief-timing.json) alternate the original and candidate ranker, eleven repetitions after warm-up at the original decisions. At the GT20.3 fork, ending the segment took a median 21 ms and selecting the battery took 156 ms. At the GT30.2 final decision the medians were 144 and 128 ms, both passes. [A separate comparison](incremental-timing.json) of the skip-only and tactical commits, seven repetitions, measured 28 and 245 ms at the GT20.3 fork. These are individual decision times with variable host load. The new decision pays for actual route and stack checks. Additional later orders also cost time.

```sh
node --test tests/commander56.mjs
node audit/2026-12-29-commander56/measure.mjs 97 1
node audit/2026-12-29-commander56/measure.mjs checkpoint20/stall-axis.json 2
node audit/2026-12-29-commander56/measure.mjs checkpoint30/stall-axis.json 2
```

Set `SANDFRONT_COMMANDER_SAVES` to the parent of the two external checkpoint directories for native tests. They confirm the original rejected leader lists and unchanged first orders, exercise the real extra move, and verify the later surrender against engine events. Negative cases use report or quote copies and never alter saved state. See [the first report](README.md) for full output and benchmark commands. These trials establish one local interaction. Full campaigns are still needed to evaluate long-term effectiveness and supply consequences.
