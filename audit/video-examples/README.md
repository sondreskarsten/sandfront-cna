# Video example replay

The [timestamp index](coverage.md) links each worked example to its checks and lists outstanding gaps.

Source order follows [Valefisk’s video](https://www.youtube.com/watch?v=1FnyNfSdzEE) and its [correction sheet](https://docs.google.com/document/d/e/2PACX-1vQH5CTMboN5vgIyFM82dY8ZCrOuql1uDGY3XefA3p_7QxDRGpQ1eljKoSAJ_qXun7xB7fC4ccObPjhi/pub). Timestamps are transcript cue windows. Each row identifies what can actually be checked. The source transcript and screen captures stay outside this repository.

## 00:00–09:56 · Session length, sides and clock

Run `node --test tests/video-opening.mjs`.

| Cue | Given | Check | Boundary |
| --- | --- | --- | --- |
| 00:47–02:37 | 1,500 hours at 6 per weekend | 250 sessions. Starting 3 January 2026, weekend 250 begins 12 October 2030. | Human schedule only. No enforced delay. |
| 02:37, 09:31 | Five people per side | §2.3 describes four or five staff roles per side. Two human teams can share orders. In the current full campaign, finishing the Axis air plan and then the Commonwealth air plan opens [Axis naval convoys](../2026-12-28-opening38/README.md). | Two acting sides. No claim of ten independent seats. |
| 09:40 | September 1940 through early 1943, roughly weekly turns | §5.1 and §64.2. Fresh combined campaign at seed 7 opens turn 1 stage 1. The supplied played position at turn 111 stage 3 ends on Axis patrol pass, leaving no actor. Both positions survive reload. | Independent endpoint tests. The engine clock advances to 112 after the terminal decision. No playable turn 112. No exact January 1 date inferred by multiplying turns by seven. |

## 13:40–14:34 · A battalion counter and its records

The 13:58 image identifies **1 KRRC**, infantry, battalion, stacking 1, in 7 Spt/7. The artwork supplies the identity. For the replay only, §60 deployment fixes the location at C3922. The 1st KRRC starts at 6 TOE under 7th Support Group and 7th Armoured Division. The motor brigade entry in the unit roster is a later replacement. Its stated arrival is turn 68 stage 2. The opening test covers the original chain. [Two controlled campaign checks](../2026-12-28-video33/README.md) exercise the later replacement with the old headquarters in play and eliminated.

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

## 1:37:27–2:06:23 · Replacements, convoy reconnaissance and stores

Run `node tests/video-supply.mjs`. These are isolated native support-module replays. They use controlled rolls and stock. The lane orders and ration decisions must be available before submission. This set does not advance a full campaign through seven turns.

| Cue | Source interpretation and tested effect |
| --- | --- |
| 1:37:27–1:37:41 | The five Cairo and two Alexandria hexes all provide unlimited basic supplies. Outside the source at E1729 the isolated battalion starts with zero stores. Two medium trucks from E1730 deliver 24 at 5.5 CP each, including 1.5 for driving. Onboard fuel falls from 12 to 10. |
| 1:38:05, 1:41:08, 3:33:50 | September 1979 erratum §20.72 and ruling F128 A give the Commonwealth **four turns**. On GT5, five dice set to two produce 15 infantry and 2 light, 12 medium and no heavy trucks. Order two armoured recce points and route three medium trucks to Alexandria. Nothing arrives at GT8/3. GT9 brings 11, 10 and 10 points over its stages. The Axis order on GT5 uses GT6 shipping for GT7 arrival. |
| 1:41:08 | The production module assigns the CW points to stages automatically. F156 A allows the owner to choose types within the even totals. A manual split is unverified. F129 A places combined planning in the arrival phase. The campaign opening queues production before convoy orders. |
| 3:10:21–3:11:47 | The Italian pool opens by item. Light AA starts GT2 and infantry GT5. German infantry first books at GT38. Twelve points cost 360 tons and are due GT40. Commonwealth heavy AA allows one during GT11–14 and another at GT15. The lowest GT11 dice give zero infantry and ten medium trucks. |
| 1:41:59, 1:57:59 | §56.24 charges space for planned pool replacements. Listed reinforcements and scheduled replacements are exempt. The unqualified instruction to count every arrival would overcharge the convoy. |
| 1:44:08–1:56:16 | Level B in September 1940. The chosen die of 2 gives 7,000 + 1,500 × 2 = **10,000 tons**. Applying the same die to both the opening plan and the following plan isolates the difference between this week's sailing and next week's sealed plan. |
| 1:56:23–1:58:37 | Six printed lanes, only 2, 3 and 6 available to the opening force. Submit a forward shipment and a rear shipment. In the first arrival, check Tobruk capacity used against four tons per ammunition point, one eighth per fuel point and one ton per stores point. The ledger keeps twenty-fourths of a ton. The dispatch choices are controlled inputs. |
| 1:59:45–2:01:44 | Lane 6 from C4807 costs 21 + 38 = 59. The video names no type. The test limits an eligible Sunderland squadron to four ready aircraft. §42.53 gives 32. A zero cannot occur on a d6. Reading 4 then 1 gives **41, missed**. Reading 3 then 2 succeeds at the boundary. Reading 3 then 3 misses. Only a size band is reported for a sighting under §42.53. |
| 2:01:44–2:02:40 | No strike while still searching. Only the successful search of the loaded lane unlocks the strike there. The test submits the strike and checks that more than the four reconnaissance sorties flew. |
| 2:03:28–2:05:16 | A controlled 25-TOE infantry unit consumes 100 stores or, when short, 50 on half rations. Half rations block excess movement and entry into enemy control. Six missed turns produce six cohesion effects. Infantry losses occur at 2%, 4% and 6% of remaining strength, rounded to whole points. Restoring stores ends the streak. Other rates apply to HQs, engineers, guards and prisoners. |
| 2:05:31–2:06:23 | From 100 fuel and 100 water, Commonwealth turn 46 leaves 91 after weekly losses and 87 after one hot stage. Turn 47 and Axis turn 1 leave 94 then 90. The game floors each loss separately on the remaining stock, including any further hot stages. Adding percentages alone would predict 86 and 89. The test also reopens the same stage to rule out double deductions. |

## 38:27–38:55, 1:17:00–1:20:06 and 2:07:39–2:16:46 · Initiative and weather

Run **node tests/video-initiative.mjs**. The [Brevity calculation](brevity.md) uses a controlled turn 32 position and native dice with seed 70. Closing placement grants the Commonwealth initiative. The Axis cannot make the declaration on its behalf. Forking that same state shows the Commonwealth may select either team to act first.

For ordinary rolls with Rommel present, enumerate 36 pairs. Against a Commonwealth rating of 3 there are 30 Axis wins and 3 ties. Against 4 there are 26 wins and 4 ties. Against 5 there are 21 wins and 5 ties. Rerolling ties gives probabilities 30/33, 26/32 and 21/31. A rating of six does not ensure first choice.

Two Land Game starts isolate the native clock.

* Graziani, seed 1, rolls 6 then 3. A further 6 selects the rainstorm over B, C and D described at 2:16:20. The first pair is a selected input because the weather story gives only the storm and location.
* Full campaign, seed 5, declares Axis first. The weather dice 2 then 1 give 21, normal on the corrected autumn row. Reopen the start and declare Commonwealth, Axis, Commonwealth at the three stage boundaries. Reserve designation starts the six halves in order CW, Axis, Axis, CW, CW, Axis. This checks the consecutive opportunities on both sides. Reactions and contested decisions remain possible.

## 42:02, 1:27:32–1:30:25 and 2:15:23–2:16:35 · Air exceptions

Run **node tests/video-air.mjs**. Both checks use controlled support-module positions with actual air orders. The ship and tactical target are test inputs.

* Place Valiant in Valletta. Land support at M0805 permits a fleet attack and produces a damage report. In a second position with the same target, assign the Italy and Sicily groups before rolling for Malta. With level 3 and die 3 the available and extra percentages are both 100. A strategic facility attack can be flown, while the fleet order is rejected. This checks attack eligibility independently of sailing to Valletta.
* C4021 is a valid target under normal weather and under rain limited to A and B. Both rain and sand over B, C and D block that target. Sand also removes a fifth of a local squadron's ready planes, rounded up. Rain does not cause that reduction. A storm in one area does not imply that all commanders lose every action.

## 2:20–2:29 · Water and cooking

Run `node tests/video-supply.mjs`. Controlled infantry positions exercise the native support orders. A change of owner is a test input. The tests do not play out a battle for the well.

| Cue | Check |
| --- | --- |
| 2:22:19–2:24:24 | The map identifies B3406 as a bir. C4020, Fort Capuzzo, is a controlled village comparison. The engine uses settlement data, so the spelling and typography of labels do not determine the chart column. |
| 2:24:42–2:24:56 | The first die sets output. For 1 through 6, B3406 yields 50, 100, 150, 200, 300, 400. The village yields 100, 150, 200, 300, 350, 500. **An initial 1 does not dry the well.** Under §52.7 and erratum §52.13, a second die of 1 depletes a bir after 4–6 or a village after 5–6. Each of the twelve cases is checked with a possible second die of 1 and again with 2. Organization draws are free under §6.3. |
| 2:24:56–2:25:13 | A dry B3406 remains dry after rain on C. The opponent discovers the condition on drawing. Its 400 captured points remain stock and the dry draw adds nothing. Rain on B restores supply and a 2 then adds 100. |
| 2:25:41–2:26:30 | A four-TOE Italian infantry battalion consumes 16 stores per turn. Missing cooking water bars excess CPA. At cohesion −9 it remains organized, at −10 and −11 it is disorganized. Providing one point with the next issue clears both penalties. This checks supply restrictions only. |
| 2:27:51–2:28:59 | A 1 at C4020 spends 1 CP to deny the well. The other side cannot order sweetening before discovering the condition. Its roll of 4 fails, its 3 succeeds, and each costs 5 CP. A subsequent yield die of 1 gives 100 water. |
| 2:29:17–2:30:15 | C4807 and the oasis at C0919 supply unlimited water, and neither presents a poisoning order. The oasis sustains the battalion and its cooking water for two weekly issues while leaving zero stores available for construction. |
| 2:30:40–2:31:20 | Build out from Tobruk to C4707 then C4607. Nine stores are insufficient, ten buy each hex. A controlled cut at C4707 disables C4607 until C4707 is rebuilt. The engineer's location is set for each stage. The cut uses the support operation directly, without resolving a raid or sortie. |
| 2:31:03–2:31:20 | Commonwealth rail water at D3714 is lost after a raid cut at D3133. The line remains open to traffic under the §27.52 addendum. A ten-store repair restores water. |
| 2:31:36–2:31:53, 3:00:17 | Dry vehicles cannot move, dry infantry remain mobile. Both lose offensive assault and halve defense. Infantry lose one TOE on dry stages 2 and 3. In heat, one infantry battalion and four vehicle points require (1 + 4) × 2 = 10 water. Early issue restores readiness and prevents a second issue that stage. |

## 1:03:06, 1:41:59, 2:12:40 and 3:09:23 · Trucks and corrected Italian rosters

Run `node tests/video-organisation.mjs`. A combined campaign control moves infantry onto C2020. With 15 medium and five heavy trucks attached to 1 KRRC, plus ten first-line trucks on 2 Rifle Brigade, the sixth battalion fits and the seventh exceeds the six-point limit. The exact same boundary holds when those 30 trucks stay behind detached.

The notes on the supplied Italian roster identify the three omitted §4.44b charts. All 13 Marmarica entries start at C3918. All 14 Cirene entries start at C4120. Sirte has 14 scheduled for GT10/3. In a Land Game copy advanced to that date without intervening turns, ending organization brings the entire formation to Tripoli without a replacement order. All 14 can start for Tripolitania in the same stage. The HQ spends eight CP to advance one stage along that route.

## 2:37:17–2:47:45 · Organization and assignment

Run `node tests/video-organisation.mjs`. The full campaign supplies the order of battle. The Land Game supplies the organization decisions. Under §32.8 the latter removes two Heavy AA points from the 201st Artillery Regiment, so comparing it directly to the combined game's 11 points would give a false mismatch.

| Cue | Checked position |
| --- | --- |
| 2:37:17–2:40:38 | 1 CCNN at C4218 has morale 0. Its 219th Legion contains 129, 133 and 146. The 233rd has 114, 116 and 118. All 13 assigned entries start deployed. The extra I(M) tank battalion carries seven M11/39 points. Its assigned chain runs through Aresca to Libyan Tank Command. Its current host is 1 CCNN. Only one roster owns it. |
| 2:41:20–2:41:52 | Detach 219th Legion for 1 CP each from the legion and division. The three battalions stay with the legion. Its assignment survives the order and reload. A control order reattaches it for another 1 CP each. No destination is given in the example. |
| 2:43:47–2:44:18 | 4 RHA at C3922 is assigned to 7 Spt. 1 RTR at C3520 belongs to 7th Armoured Brigade. Both trace to 7th Armoured Division. The opening strengths are six 18/25-pounder points and seven A9 points respectively. |
| 2:45:31–2:47:45 | The semi-motorised division chart allows an anti-tank slot that the deployed 1 CCNN list does not fill. The Bersaglieri entry is a motorcycle reconnaissance **company**. A division may take two extra units but only one of those may be infantry or tanks. Bringing 129 directly under the division leaves it within its own assigned structure. With an outside VIII Libyan Battalion placed in the hex as a control, attachment fails under §19.5 while I(M) is attached. Detaching I(M) makes the same order legal. Both units retain their assignments. |

At 2:51:27–2:53:03 the full campaign group has 55 TOE across the 13 assigned records and the attached I(M) tank battalion. This is a sum of records including HQs. It is not a combat strength. The 129th Infantry Battalion has code x. The Italian row gives 5 TOE, CPA 10 and close assault factors 1 and 1. A dash supplies no barrage or anti-armour rating.

At 2:55:48–2:56:56 the limit binds at movement segment end under §9.14. The tests set starting locations for detached infantry, issue actual moves, then fork the position. One branch ends the segment successfully at capacity. The other moves in an extra battalion and cannot close by either pass or end-segment. Failed closes preserve the save.

| Destination | Base | Cost per final move | Result |
| --- | --- | --- | --- |
| C2020, clear | Four detached British battalions | 2 CP from C2021 | Six allowed, seven rejected |
| A0623, mountain | One detached British battalion | 4 CP from A0624 | Three allowed, four rejected |
| C4218, clear | Deployed 1 CCNN including I(M) and three dummy supply markers | 1 CP from C4219 | Formation counts five. VIII Libyan Battalion fits. Adding IX exceeds six. |

All added units and the first two locations are controlled inputs. The recording specifies no British unit names in this stacking comparison. The arithmetic concerns occupied space. There is no automatic two-to-one combat modifier.

## 3:02:52–3:07:41 · Construction and minefields

Run `node tests/video-air.mjs` and `node tests/video-mines.mjs`. The costs come from §24.17. Locations, workers, seed and crossing units are controlled choices unless otherwise indicated.

* **Airfield.** A free engineer battalion can start a full airfield for 50 fuel and 100 stores on clear, desert, sand/gravel or major city terrain. One missing point of either resource prevents the order. The engine follows the chart on two differences with §§24.72–73. Commonwealth ground crews qualify and rough terrain does not. An engineer company and an Axis ground crew can make strips. Work takes three productive stages. Heat adds 10 water to start. One stage spent on other activity delays the project by one stage. Capacity is six on completion, zero after the owner's demolition order.
* **Minefield.** Use the combined Graziani opening and the 201st Engineer Battalion at C4218. Seed 7 gives heat. A real project deducts 15 stores and 15 ammunition, a dummy deducts three stores and no ammunition. Both spend 10 extra water. The two alternative starts survive reload. Entry is tested separately in a Land Game movement window.
* **Entry.** The base move C2021 to C2020 costs 2 CP. 2 Camerons pay 3 total entering a friendly field and 6 entering an enemy field. For 1 RTR the respective totals are 6 and 27. Its CPA is 25, so enemy entry adds two excess CP and costs four fuel. A friendly engineering HQ in the target hex lowers the enemy entry cost to 6 and eliminates the mine die. The narration understates the friendly surcharge without an escort.
* **Losses.** At seed 5 both enemy fields initially show the same information and charge the same CP. In the real field a 6 costs one A9 point, then breakdown reading 41 costs another. In the dummy there is no mine die and breakdown reading 64 costs two. Each started at seven and ends at five. Checking the final total alone would miss the distinction.
* **Timing.** At 3:07:03 and 3:07:29 the explanation gives the operations stage as the cleanup boundary. Case 26.14 and chart 24.18 suggest movement segment end. Ruling F125 B follows the specific §26.23 at the end of the **movement and combat phase**. After 2 Camerons reveal the dummy, 2 Queens still pay 6 to enter. The dummy survives segment close and reload, then a single removal event occurs as the phase closes, while the first operations stage is still in progress.

## 3:13:31–3:37:21 · Training, truck relays and shipping

Run `node tests/video-training.mjs` and `node tests/video-supply.mjs`.

| Cue | Check |
| --- | --- |
| 3:13:31–3:15:39 | In the actual combined campaign, 2/3 Australian belongs to the 6th Australian Division and can train at E1730. The study order and selected instructor survive reload. An isolated copy of those records then spends 24 quiet stages in school. Its morale goes from −3 to −2, −1, 0 and +1 at stages 6, 12, 18 and 24. That is eight turns or 80 hours using the speaker's 10 hours per turn. Repeating stage close never awards another point. A tank instructor cannot teach this infantry unit. |
| 1:37:27–1:41:25, 3:15:47, 3:33:34 | Controlled supply windows book five Italian infantry points in turn 5. Turn 6 reserves lane 6 for turn 7 stage 1. At 30 tons each they leave 9,000 − 150 = 8,850 tons in this plan. A separate rear shipment lands in Tripoli. After three training stages the forward pool can replace two casualties at C4807. No enemy strike is ordered in this case. |
| 3:25:14–3:26:55 | Two medium trucks leave C4020 with 12 fuel and deliver 16 stores to C4021. The drive costs 0.5 CP, loading and unloading another 4. The trucks have 10 fuel left. Source water drops from 10 to 8. A fresh pair waiting at C4021 cannot carry the 16 received stores onward. Adding 16 independent stores permits a delivery to C3921 and leaves 16 at the relay. |
| 3:27:53–3:28:20 | With Tobruk controlled by the Commonwealth and cleared, ship ammunition from Alexandria. Its supplies are unlimited in this scenario. The 1,700-ton receiving capacity permits 425 ammunition points at four tons each. Both ports record the tonnage. There is no change to the Axis ship list. |
| 3:28:20–3:29:58 | The speaker follows the tactical shipping outline for Axis ships. Ruling F110 A gives §§56.32 and 56.34 priority. Ship A becomes available during truck convoy movement, with no order at port engineering or arrivals. Tripoli to Nofilia costs 5 CP to load, 25 in transit and 5 to discharge, leaving 15. The 1,000-ton ammunition load cannot be mixed with fuel. Nofilia accepts 100 tons, leaving 225 ammunition points afloat. |
| 3:35:25–3:37:21 | San Giorgio at C4807 has two gun and six AA points. Tobruk starts at efficiency 5 − 3 = 2. After a controlled change of ownership, one engineering order per stage restores a level for 25 ammunition and 10 stores. The third produces the wreck removal effect. The later-scuttling suggestion would be a historical variant. |

## 3:39:53–3:49:30 · Fleet repair and chariot attack

Run `node tests/video-fleet.mjs`. These controlled Land Game cases reuse native fleet windows. Values for the attack roll, damage and allocation are controls because the speaker gives the procedure only.

| Cue | Check |
| --- | --- |
| 3:39:53–3:41:59 | §30.24 gives the ship a firing opportunity per stage subject to §30.25, including two stages of rest after firing. Valiant has 6 gun points and 12 AA. Start repairs at four damage with two guns left. Six consecutive repair stages restore the third gun. The crippled ship still cannot leave at exactly half. Six more restore the fourth and the order to station at C4807 succeeds. The test carries the ship's actual repair record across otherwise independent windows. |
| 3:48:58–3:49:30 | §30.41 permits execution from July 1941. Booking in turn 36 stage 2 fails. Stage 3 succeeds and a second order fails. Keep the booking, change the date, and the attack occurs in turn 39 stage 1, seven stages later. In the Land Game this is at fleet close. The combined game has a separate air mission window. |
| 3:48:58–3:49:30 | §30.46 on a 1 gives three dice totaling 12 at seed 5. The Axis must allocate exactly 12 without exceeding the ratings. Five on Valiant, five on Queen Elizabeth and two on Barham persist through reload. |

## 3:58:28–4:29:45 · Peterhead air engagement

[Air duel, flak, bombing, pilot recovery and maintenance](air-combat.md) covers the worked case at C4029 and the [4:07:26 fighter pairing](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=14846s). Run `node tests/video-air-combat.mjs`.

## 4:38:41–6:22:20 · Ground engagement

[Combined deployment, movement, breakdown, barrage, anti-armour, close assault and retreat](ground.md) uses the augmented 1st Libyan Division against six Commonwealth battalions. Run `node tests/video-ground.mjs`.

## 6:24:01–6:25:07 · Guard strength, marching and escapes

Run `node tests/video-prisoners.mjs`. The speaker gives rules and no named camp, so each position is a controlled Land Game example. Move 1 KRRC to E2020 and use actual guard orders.

* One guard costs one infantry TOE. It can hold 40 standing prisoners. The §28.17 correction E-029 permits five moving prisoners per guard. A march with six fails, five pass. A destination of 41 fails and exactly 40 succeeds.
* Prisoner CPA is 8. The E2020–E2024 path costs 7. Adding E2025 gives 9 and fails. A remaining unguarded point escapes. In a separate position 40 unguarded prisoners rejoin an adjacent friendly unit immediately.
* Declining reserve release opens the convoy phase. Two controlled groups of 40 and 19 in the desert lose four and two respectively. Another eleven reach C3020 without loss. A separate production control in `tests/video-supply.mjs` registers the eleven at GT5/2. They enter training at E1730 exactly once at GT9/2 and are due ready at GT10/2.

## 6:26:56–6:34:56 · Patrol after the illustrated withdrawal

The combined case in `node tests/video-ground.mjs` continues after the withdrawal by declining reserve release and passing through convoy, coastal shipping and repair. §16.21 with F59 A applies to the phasing side. The actual attack makes the engine skip patrol even though Aresca HQ stayed out of combat. A controlled attempt at that window is explicitly refused. This settles the two interpretations in creator note EM.1 for the current build.

| Control | Outcome |
| --- | --- |
| Remove the battle record, preserving positions | No legal five-hex path from Aresca at C3919 to the chosen withdrawal at C3825. The video does not fix these coordinates unambiguously. |
| Put Aresca at C3822, seed 9 at draw 171 | Its sole CV33 can patrol. F126 A reserves the survival bonus for recce units. A natural 4 captures this tank point. The HQ remains in its hex at zero TOE. |
| Aresca at C3822 with natural 3, then 4 | One ammunition and two fuel are consumed. 3 Coldstream Guards at five actual TOE may be reported as seven, motorized. Eight is rejected. Draw 875 gives the narrated objective 3 with no loss. Draw 42 gives the subsequent correction 6 and one loss which the test assigns to 1 KRRC. |
| Reverse the sides, draw 309 | 11 Hussars at C3825 against C3823 provide genuine recce. A 4 now survives. The next 4 reveals one unit. Objective 3 causes no losses. |
| Dummy in C3825 | 4 RTR arrives only in GT29 stage 2 in the roster. A hypothetical copy at C3520 and a preplaced dummy allow reporting 4 RTR with 1,300,000 points. The real counter stays at C3520. This exercises §16.45 reporting only. |

## 6:43:09–6:49:38 · Raiders, recall and the commando battalions

Run `node tests/video-raiders.mjs`. In Operation Crusader, 11 Hussars can form both LRDGs, dropping from six TOE to four. Only German donors are offered for the single DSA. Despite the narration at 6:43:25, §27.31 places the new raider in the donor hex. Concealment begins when it moves, demonstrated from C3410 to C3411.

* The I/104 battalion shares Rommel’s C3919 and gains five CPA. Its commander’s data assigns a morale bonus of one. Two controlled turn transitions use identical initiative rolls of 3 vs 3. On a recall roll of 6 + 6 the Commonwealth wins. On 4 + 6 in the next copy Rommel returns and the Axis wins.
* The chart headed 27.54 corresponds to §27.92. The tests place LRDG 1 in the guarded hex and exercise all eleven totals through the raid order. Two at GT57 sets the initiative limit through GT59. Three, nine and eleven eliminate the raider. Four through eight and ten leave both pieces in play. Twelve removes Rommel. A separate unguarded three spares the raider. Each same-hex raid costs ten CP and reveals the party. Using the last ten eliminates it. Starting with nine left prevents the attempt.
* Crusader denies a second attempt. A controlled Short Campaign Game position with three prior attempts permits a fourth at A1816 and refuses a fifth. “Short” in that scenario name still denotes a campaign.
* The optional §27.65 adjustment is an arithmetic comparison only. Eleven plus one changes the target lost. There is no family connection input in the native order. Both commando units are rated as battalions. Their arrival stages are checked separately from the untested supply exemption.

## 3:51:15–4:07:25 · Flight orders, pilots and survival

Run `node tests/video-air-orders.mjs`. This uses the production air service with a controlled GT57 stage 3 air roster and stores. The test chooses two nearby bases to isolate examples that give no hex. Flak and weather interference are absent. Transport clearance for the destination field C4108 and the non-field drop at C4415 is supplied to the service. Checks stop at the requested ground effect or credited stores.

* Nine strategic mission types split five and four, including four Commonwealth and one Axis convoy mission. The land-support list has four non-combat, ten fighter and nine bombing types.
* A scramble four hexes away succeeds with five and fails with six. Standing by and declining gives zero sorties. Passing through an offensive patrol at C4409 triggers an interception en route to C4029. A defensive patrol can ignore the crossing. The Hurricane IID alone can strafe armour.
* §42.27 adds one per full four survivors to a single reconnaissance roll. Compare three, four, seven, eight, eleven and twelve. The report can show five tank TOE while three remain on the board.
* Unmounted infantry, motorcycle recce and airborne troops may board. Motorised infantry and camel recce may not. Twelve ready fighters transfer intact from C4414. A drop delivers six airborne TOE or thirty stores.
* §35.23 separates ready and reserve aircraft. The Commonwealth limit changes from 12 plus 4 to 18 plus 6 at GT63. The checks use a full roster at the readiness service and never launch excess aircraft.
* A grade-four pilot changes from Hurricane I to Beaufighter IF. Neither squadron can use him until GT58 stage 3. In a separate single-fighter duel the downed plane and pilot both return after three stages on a 1. A 2 saves the pilot alone. A 3 loses both. A synthetic duel with identical aircraft and no rated pilots shows that changing the initiative holder reverses the outcome with the same d66 of 13.

## 4:27:17–4:32:14 · Maintenance and facilities

In the service tests in `tests/video-air-orders.mjs`, a borrowed crew gets nine of twelve captured Bf 109Es ready on a die of 1. Under F116 A, German manufacture and borrowing each add one. The 70% result rounds up and the next attempt recovers the remaining three. A crew already working on ten repairs and eight fuel fills has six refit and eight fuel slots left. The optional individual method is separate arithmetic. Of 36 equally likely dice pairs the national success counts are 26, 21 and 15, falling to 15, 10 and 6 with a borrowed crew.

A sandstorm takes five of 24 ready aircraft out of service when they share a field. The effect rounds once per hex and exempts delta terrain. A Bf 109E at C4414 can fly defensive patrol to C0314 at distance 41. C0214 at 42 is beyond reach even though the CR32 can still take the order. Repairing a damaged six-slot land field restores a single capacity point in one stage. A coastal flying boat basin takes three stages for three slots. The deployment test also checks that the shared log first reports one fighter class and then both aircraft types, with no ace rating revealed.

## 5:09:36–5:12:36 · Railway use

Run `node tests/video-rail.mjs`. The deployed network, works and supply services run on controlled records. Existing Rust comparisons for movement and loading are [indexed by function](native-cases.md). The tests supply local stocks and control of a five-hex stretch. They do not take the railway by force or deliver stock from Europe.

* The B-sheet railway cannot carry supplies. E3613 to D3714 is available. The unbuilt extension from D3615 to D3515 becomes usable when complete, then stops serving the damaged hex. Only the two New Zealand railway companies can build at the supplied railhead. General engineers of either side can repair broken line. The service issues completion after one rested stage and one store.
* Ten replacement points occupy two SP. Eleven are refused, and using one direction still permits the other. The next stage restores both. Combat-unit eligibility and unloading with an intermediate pickup have separate Rust checks.
* The Axis requires five connected hexes. Each 250 stores plus 100 fuel at a working rail hex adds 300 tons. One set carries 75 ammunition points. Three sets meet the 900-ton threshold for one troop SP. Loss of the fifth hex destroys the stock.
* The speaker describes importing rolling stock by sea at 5:12:36. F206 A concerns when trains run. The test uses the truck convoy window of the operations stage for freight. The rules represent the equipment by consuming stores and fuel at the controlled railhead.

## 5:19:07–5:21:24 and 6:29:07 · The broken CV33

The combined case in `tests/video-ground.mjs` keeps the actual breakdown at C3823. At the repair window, give a copy a temporary facility in C3822 with one fuel and one store. A normal tow order brings the CV33 there with its four retained fuel. The engine refuses a same-stage repair under §22.31. Both the refused order and a reload leave the save unchanged.

To exercise the hypothetical later attempt, six separate copies clear the two arrival flags and use different positions in the seed-9 die sequence. This isolates the repair without simulating intervening turns. A die of 1, 2, 3 or 4 produces one CV33 replacement point and releases the four fuel to the dump. A 5 or 6 leaves the wreck and its fuel at the site. All six attempts cost one store and one fuel. Recovery of four fuel from the vehicle explains why a successful repair leaves more in the dump than it held before the order.

The restriction on destroyed tanks at 5:19:35 has a mobile workshop exception in §22.62. Commonwealth recovery squadrons can attempt selected destroyed tanks in the field. The German squadron excludes Italian and captured tanks. Scenario repair lists can also override the general list of major sites under R-099.

## 2:42:46 and 4:24:09–4:25:21 · Counter and pin checks

The enlarged inset identifies the 1 CCNN infantry counter with XX and (5). The board image does not resolve a handwritten correction or prove the absence of a dash. The 7 Medium unit has a regimental name but uses the Commonwealth artillery battalion characteristics under code x. The printed symbol remains unresolved.

The two cases in `tests/video-air-pins.mjs` start with the pin applied to 1 KRRC in the first stage of Graziani’s Offensive, seed 9. This is a controlled substitute for the fictional Peterhead battalion. The aircraft checks are separate. Starting on either side of the initiative choice, the pinned battalion retains six TOE and may spend five CP. Its pin ends after its own half. A second comparison uses C4020’s declared zone. The pinned unit can neither enter nor leave that zone. In the unpinned copies the approach costs eight CP and leaving costs six plus two to break contact.

## 5:06:31–5:09:07 · Movement, contact and reactions

Cases 7–9 in `tests/video-ground.mjs` branch from the same mounted forces as case 6. The movement and barrage alternatives change orders only. The tests use the existing seed 9 sequence.

* With the whole stack declaring an assault at C3823, the engine uses five stacking points and 15 CPA. All six British units can leave C3824. They spend one CP on the road to C3825. The guns and 1 RTR spend 32 fuel in total, plus nine on the carriers.
* A separate XXI(L) assault uses one stacking point and 25 CPA from the CV33 pace. The three guns are pinned. Both mounted infantry units and 1 RTR can still leave. Without the assault declaration, all six can react twice. The second step costs two CP and 1 RTR loses one A9 to breakdown on 33.
* Three non-gun battalion equivalents defend C3824. Four Italian gun points give 24 raw and two actual barrage points. Five give 30 raw and three actual. Both roll 65 and pin, but only the second covers the obligation under F143 A. With no assault, the weaker barrage results in a three-hex withdrawal to C4021 and three DP. F144 still leaves the voluntary omission question open. The stronger barrage permits a new movement segment and a return to C3822 for two contact CP plus one movement CP.

Case 8 repeats the original approach, declines reaction and leaves the stationary defenders unmarked. These units can stay or pay two CP to break contact and one for the road to C3825. The original engine refused the withdrawal because the attackers had just entered the adjacent hex. The corrected order costs three CP as for pre-existing contact. Prior engagement raises the total to five. The fuel charge covers only the road step, as in the immediate reaction. A sideways withdrawal to C3924 is refused because both hexes are enemy-controlled. A barrage pin on 1 KRRC also bars a full-stack withdrawal. Both refusals leave the save unchanged.

## 6:32:00–6:35:09 · Patrol limits and dummy formations

The first case in `tests/video-patrol.mjs` moves 11 Hussars and 6 Australian Cavalry into controlled positions at C4021 and C4022. A copy together in C4021 cannot send three points. From the separate origins, four against C4020 are refused and three are accepted. A controlled seed-9 window of 4, 6, 4 gives three survivors, a full report on seven battalions and no objective loss. Excluding the already-known IX Libyan reduces the report to six.

The second case uses the deployed Commonwealth formations in the first organisation phase. C3922 and D3714 pay ten stores each. Alexandria is an unlimited source and keeps its local three. Another order in the same hex or a fourth anywhere is refused. A separate copy at nine stores cannot build. The abstract supply module waives the cost under R-178. The combat tests linked in the index distinguish immediate exposure in a close assault from anti-armour fire where surviving real armour still conceals the dummy.

## 5:08:09, 5:25:53–5:47:18 · Withdrawal routes and alternate barrages

Cases 10–12 in `tests/video-ground.mjs` add three controls.

* The reversed attack changes the phasing half, the sealed order and which side declares a zone. The numbered infantry target changes from slot two to four. A 7 Medium barrage on IX Libyan rolls 65 at the original draw count, costing IX one infantry TOE and one heavy truck. The same fire on a controlled 46 pins IX without losses. Both collateral rolls are 24 with zero additional losses. Only IX is pinned. The division cannot carry it away under §12.44. F113 A lets unpinned VIII Libyan withdraw independently to C3822, still attached to 1st Regimental HQ, while IX and both HQs stay. The active rule costs VIII one CP and preserves that relationship after reloading.
* The Italian player can split six forward gun points between the two British infantry targets and add one regimental gun to each. That gives 23 raw each and two actual each. Concentrating all 46 instead gives five. A gun in back cannot split, and the players cannot change positions once barrage opens. Moving the artillery regiment to C3924 produces separate barrages from two hexes under §12.14.
* Direct movement from C3824 into the zone at C3924 is barred. A detour through C3925 is available, with four movement CP and two contact CP. The order burns 32 unit fuel, plus nine on the carriers. Three A9s break down on 65, retaining 21 fuel. Of the 64 held by 1 RTR, 14 went to movement and 29 remain operational. The original preview counted the two contact CP as movement. The corrected preview quotes the same 32 unit fuel and nine carrier fuel that the order spends.

## 4:55:28–5:05:13 · Wadis, repeated combat and fuel

In the terrain chart the 10 beside a wadi is the identifier of a weather note. At C0822–C0821 the wadi adds one CP for infantry or four for the CV33s to the two CP for clear terrain. A track halves those totals. Rain bars both unbridged crossings in the test, while a road still allows passage for three CP. On the map, the village named Wadi Natrun is clear E2418. Its neighbour E2417 is salt marsh. The edge between them adds one for the slope to the three for the marsh on foot. Off-road vehicles are refused.

After the original assault, case 6 now forks again. One branch keeps the narrated decision to end the phase. The other repeats movement and combat with no changes to the save or dice. At seven CP spent, the 1st Libyan pursues across C3824. The six infantry battalions commit the remaining 28 TOE against C3825 and attack at +1. The second engagement leaves the HQ on 13 of 15 CP.

In case 13 a supply-phase copy of the starting position has room for nine fuel in XXI(L). The artillery regiment gives nine of its 17 to fill the tanks to 45. Donor and recipient each pay three CP. The unmounted infantry cannot request fuel. On a separate copy with all twenty light truck tanks empty, one road step draws 20 of the 300 fuel in cargo.
