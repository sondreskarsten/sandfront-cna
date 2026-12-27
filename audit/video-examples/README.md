# Video example replay

Source order follows [Valefisk’s video](https://www.youtube.com/watch?v=1FnyNfSdzEE) and its [correction sheet](https://docs.google.com/document/d/e/2PACX-1vQH5CTMboN5vgIyFM82dY8ZCrOuql1uDGY3XefA3p_7QxDRGpQ1eljKoSAJ_qXun7xB7fC4ccObPjhi/pub). Timestamps are transcript cue windows. Each row identifies what can actually be checked. The source transcript and screen captures stay outside this repository.

## 00:00–09:56 · Session length, sides and clock

Run `node --test tests/video-opening.mjs`.

| Cue | Given | Check | Boundary |
| --- | --- | --- | --- |
| 00:47–02:37 | 1,500 hours at 6 per weekend | 250 sessions. Starting 3 January 2026, weekend 250 begins 12 October 2030. | Human schedule only. No enforced delay. |
| 02:37, 09:31 | Five people per side | §2.3 describes four or five staff roles per side. Two human teams can share orders. The full campaign accepts an Axis air plan handoff followed by a Commonwealth handoff, then opens Commonwealth production. | Two acting sides. No claim of ten independent seats. |
| 09:40 | September 1940 through early 1943, roughly weekly turns | §5.1 and §64.2. Fresh combined campaign at seed 7 opens turn 1 stage 1. The supplied played position at turn 111 stage 3 ends on Axis patrol pass, leaving no actor. Both positions survive reload. | Independent endpoint tests. The engine clock advances to 112 after the terminal decision. No playable turn 112. No exact January 1 date inferred by multiplying turns by seven. |

## 13:40–14:34 · A battalion counter and its records

The 13:58 image identifies **1 KRRC**, infantry, battalion, stacking 1, in 7 Spt/7. The artwork supplies the identity. For the replay only, §60 deployment fixes the location at C3922. The 1st KRRC starts at 6 TOE under 7th Support Group and 7th Armoured Division. The motor brigade entry in the unit roster is a later replacement. Its stated arrival is turn 68 stage 2. This test covers the original chain only.

After the Axis finishes its air plan, the Commonwealth position contains the battalion, 3 Coldstream Guards, 4 RHA and 7 Medium at C3922. 4 RHA has 6 points of 18/25-pounders. There are 15 medium and 5 heavy first-line trucks at this hex. In the seed 7 opening, both groups are attached to 1 KRRC. The battalion holds 6 ammunition and zero stores while the depot holds 500 stores. These are engine observations and scenario inputs. The speaker asks about record keeping without specifying those amounts. The 14:18 and 14:24 frames show scrolling tables.

## 29:21–35:00 · Choosing a scenario

Run **node --test tests/video-calendar.mjs**. The catalog check covers the five groups, the start and end stages for their nine shipped variants and 7,073 map hexes. The play check starts Operation Crusader, submits a phase-end order and reloads. It does not play the intervening calendar.

| Cue | Observation | Result |
| --- | --- | --- |
| 30:22–31:36 | Full campaign and two El Alamein games | 333 stages, then 3 and 27 respectively. |
| 31:36–32:28 | Operation Crusader | §62.2 includes turn 57 stage 3, seven complete turns and turn 65 stage 1. That is 1 + 21 + 1 = 23 stages spanning parts of 9 turn numbers. Eight is a rounded turn equivalent. At 200–250 hours over eight nominal turns the range is 25–31.25 hours. Thirty is 2.22 times the earlier 1,500/111 estimate. |
| 32:28–33:09 | Rommel and Italian scenarios | Rommel's arrival scenario has 37 stages. The games continuing from that opening to 111/3 have 256. |
| 33:09–34:07 | Graziani's Offensive | §60.22 starts 1/1 and ends 6/3, 18 stages. Fifty hours over five weekends implies 10 hours each, above the opening illustration of 6. |
| 34:07–35:00 | Unofficial Operation Brevity | **Missing** from the nine shipped scenarios. The narration specifies a restricted area, turn 32 stages 1 and 2, no air and supplies assumed sufficient. The ordinary Land Game does not by itself establish those conditions. |

## 55:59–1:23:42 · Opening records

The campaign checks use the same native setup orders that the command interface submits. The printed scenario and the named counters correspond as follows.

| Counter | Opening hex | Cue |
| --- | --- | --- |
| 1st Libyan Infantry HQ | C4020 | 55:59, 57:04 |
| 2nd Libyan Infantry HQ | C3920 | 56:18, 57:04 |
| 3 RHA | C3721 | 57:10 |
| 11 Hussars | C3020 | 57:18 |
| 1 KRRC | C3922 | 57:18 |

The physical map demonstration at 58:10–59:18 joins five mainland sheets. The calendar test checks all four joins for valid endpoint IDs and checks that map E does not duplicate map D's column 33 as column 00. Malta uses separate geography. Log sheets and the optional requisition form in the 1:14:07–1:15:21 segment are examples of record keeping. The 100-gallon request includes no recipient or location. It cannot identify a completed transfer.

At 1:17:00–1:18:25 the two dice illustrate ordinary §7.2 arithmetic. A Commonwealth 2 plus 3 is 5. An Axis 5 plus 1 is 6. In the actual full campaign §64.4 adopts the fixed §60 initiative grant. The final deployment order reports an Axis holder with no initiative roll. Neither side has yet been named Player A. This resolves the opening outcome even for seeds that would give a different result under ordinary rolling.

At 1:23:14–1:23:42 the two figures concern mainland aircraft. Creator correction EF.1 links Group 5 to the Group 1 setup. At seed 7 the supplies and air records before either side issues assignments give these counts.

| Side | Squadrons | Mainland | Malta | On hand | Ready |
| --- | ---: | ---: | ---: | ---: | ---: |
| Axis | 36 | 394 | 0 | 394 | 127 |
| Commonwealth | 19 | 143 | 31 | 174 | 130 |

There are 45 Commonwealth aircraft entries in the supplied characteristics chart. The test also checks that both sides' strategic assignments precede strategic missions, convoy orders, lane assignments and weekly stores. It does not imply 45 flyable types at the opening.
