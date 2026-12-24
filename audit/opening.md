# Opening, setup, strategic air, sea lanes and rations

I reviewed English auto-caption cues 1–999, from 0:00:04 through 2:06:56. Repeated descriptions share a row. Biography, history, travel footage, unrelated games, banter, props and estimated human play time carry no obligations for the engine. The improvised Brevity session is kept separate from official scenarios. Comparisons concern the default Combined operations game. Native source paths refer to the engine after applying all four Sandfront patches.

## People, map and scenarios

| Time | Video claim | Result | What the game does and how to check |
|---|---|---|---|
| 0:00:55 | Playing the campaign takes roughly 1,500 hours. | Context | This is an estimate of human table time. The computer waits for decisions and has no real-time requirement. |
| 0:02:37 | Ten participants form two staffs of five. | Partial | Two authority boundaries exist, Axis and Commonwealth. Each has one controller at a time. There are no five individually authorized posts per side. See land/src/App.svelte, seats and automatic. |
| 0:09:40 | Turns represent weeks, beginning September 1940 and ending at the start of 1943. | Match | tables/calendar.json maps GT1 to September week 3 and GT111 to January week 1. The period is a game calendar, not a simulation of individual dates. See examples/first-run.jsonl. |
| 0:12:42 | Different terms for the Commonwealth and the German and Italian coalition refer to the same two sides. | Match | Game views use cw and axis. Piece nation remains distinct from side in piece.rs and land/src/Counter.svelte. |
| 0:13:15 | Ground command, aircraft and supply transport can be delegated to different people. | Partial | App.svelte lines 159, 275 and 897 let one delegate support phases together. The separate decision windows exist but there is no enforced logistics vs air command split. |
| 0:13:40 | Operations take place on thousands of adjacent hexes. | Match | vendor/cna/data/map/hexes.json has 7,073 records. land/src/geom.ts places them. theatre3d/test-parity.py compares every polygon and transport path. |
| 0:13:53 | A physical counter may stand for more than one underlying organization. | Partial | counters.ts stacks and Counters.svelte show a top piece and stack count. setup.rs creates the component records. This aggregation differs from the original off-board formation trays. |
| 0:14:12 | Rosters distinguish arms, vehicles, supply, equipment and ammunition. | Match | setup.rs, piece.rs and tables/weapon-systems.json populate characteristics. logistics-game.js book and campaign.js payFire track stocks separately. This verifies the distinctions, not every printed equipment entry. |
| 0:29:30 | Smaller scenarios differ in forces, placement, logistical setup and victory. | Match | Nine selectable definitions under vendor/cna/data/scenarios feed setup.rs, victory.rs and the combined initializers. See test-logistics-game.mjs for deployment and stock cycles. |
| 0:30:22 | Five historical groups culminate in the full campaign. | Match | Group 5 includes campaign-game and short-campaign-game. The group 2 Desert Fox campaign also runs to turn 111. See scenario JSON group and end. |
| 0:30:44 | The two Alamein starts include a short battle and an extended pursuit. | Match | the-last-chance spans GT102. the-long-retreat spans 102–110. Both start in group 4. |
| 0:31:36 | Group 3 is the single Tobruk relief scenario, described as eight turns. | Partial | operation-crusader starts at GT57 stage 3 and ends at GT65 stage 1. There are 23 playable stages across nine numbered turns, not eight complete three-stage turns. |
| 0:32:28 | Group 2 introduces Rommel, including a shorter arrival game. | Match | rommels-arrival covers GT26/3 through GT38/3. desert-fox-campaign starts at the same stage and continues to the campaign deadline. |
| 0:33:09 | Graziani starts at GT1/1 and ends at GT6/3. | Match | grazianis-offensive.json specifies both endpoints. test-campaign.mjs plays through scoring. |
| 0:33:26 | Graziani is a teaching scenario covering the operations systems. | Partial | This is the default combined opening. The built-in guided replay is ground-only. Campaign production and many late events are absent in this short scenario. See StartScreen.svelte, App.svelte and production-game.js. |
| 0:34:15 | Unofficial Operation Brevity limits the map and runs GT32 stages 1–2 without air or logistical accounting. | Missing | There is no Brevity entry in the nine-scenario selector. Optional Land Game still enforces abstract supply. This omission concerns a fan exercise. |
| 0:37:21 | The Brevity session uses a die plus modifier for initiative and assumes the winner moves first. | Partial | phases.rs determine_initiative rolls a d6 per side, compares modified scores and repeats ties outside fixed grants. declare_initiative is a separate choice of Player A. The Brevity +3 cannot be tested as a setup here. |
| 0:38:55 | Motorized and nonmotorized routes use different costs, with separate roads, tracks and rail. | Match | tables/terrain-effects.json, movement.rs and rail.rs separate them. map.ts routesSvg gives each edge its own symbol. |
| 0:39:36 | The players hesitate over artillery groupings and morale. | Unclear | The captions do not define the four quantities or a rule for omitting morale in Brevity. Combined has barrage allocations and morale adjudication. See land/src/SealedPanel.svelte and combat/. |
| 0:40:26 | A saved game can be resumed later. | Match | test-storage.py checks desktop storage, recovery and exports. test-finish.py reopens the actual final position. |
| 0:41:11 | A game turn has three operations stages. | Match | clock.rs, phases.rs and the 333 stages in examples/first-run.jsonl agree for full turns. Some scenario endpoints truncate a turn. |
| 0:41:58 | Weather reads two dice and rain affects movement. | Match | phases.rs roll_weather uses sequential dice and another die for storm location. movement.rs lines 67–68 and logistics-game.js edgeCost check the affected sheet. |
| 0:42:12 | Rain grounds planes and leaves air and logistics commanders idle. | Partial | air-game.js storm and the launch eligibility check at line 674 are local to affected sheets. Rain alters truck costs and blocks some works. logistics-game.js still allows distribution and legal journeys elsewhere. A general loss of both commands is not enforced. |

## Components and staff work

| Time | Video claim | Result | What the game does and how to check |
|---|---|---|---|
| 0:47:48 | The creator expects mistakes and points to a separate corrections sheet. | Context | See creator-corrections.md for the second pass. The transcript describes one interpretation of the game. |
| 0:48:39 | Human participants restrict digital assistance to a calculator. | Context | A voluntary restriction on the filmed session. Sandfront automates charts and accounting. |
| 0:54:39 | Procedures use one or two six-sided dice. | Match | rng.rs and campaign.js ctx provide seeded rolls. phases.rs distinguishes the ordered weather dice from a sum such as the Malta commitment in air-game.js. |
| 0:55:59 | The first and second Libyan formations are present at the opening. | Match | check-opening.mjs finds their HQs at C4020 and C3920 in the full deployment. |
| 0:57:18 | The opening includes 3 RHA, 11th Hussars and 1 KRRC. | Match | check-opening.mjs locates 3-rha at C3721, 11-hus at C3020 and 1-krrc at C3922. |
| 0:58:41 | Five overlapping map sheets make a continuous playing area. | Match | land/src/geom.ts sheetOffset aligns A through E at 33-column intervals. Malta is separate. |
| 1:00:09 | The box lists about 1,800 counters and two dice. | Context | The digital roster is scenario dependent. Counting a deployed roster would not measure the number of punched pieces. |
| 1:00:53 | Both sides consult terrain tables, with additional side-specific production, reconnaissance, naval and raid charts. | Match | vendor/cna/data/tables/terrain-effects.json, raid-on-rommel.json and the lookup code in convoy-game.js and production-game.js. |
| 1:02:37 | A land game can omit the detailed air and supply systems. | Match | land-runtime.mjs exposes Game.newGame for Land and Game.combinedGame for Combined. Land retains abstract supply. |
| 1:03:06 | Attached first-line trucks sit outside the organizational size calculation. | Partial | logistics-game.js tracks attachments and cargo separately from formation membership in attachment.rs. This separation alone does not establish every size exemption or stacking cost. |
| 1:03:38 | Players keep formation strength, prisoners, fleet, vehicle, squadron, ground support, mission and depot logs. | Partial | The native view, campaign.js state and support reports retain the underlying records. The physical forms and separate field commander notebook are not replicated. |
| 1:05:14 | A pair of people can play despite the five-per-side recommendation. | Match | Two human seats can issue both sides’ orders on the same device in land/src/App.svelte. |
| 1:05:45 | A captain sets strategy and arbitrates team disagreements. | Context | Social coordination is up to the players. The software has no veto or staff hierarchy. |
| 1:06:10 | Intelligence work and commando actions can fall to the captain. | Partial | Views filter information. raids-game.js and raiders.rs provide raids. The game assigns these to a side and has no dedicated captain. |
| 1:06:43 | The front commander directs movement and fighting. | Partial | movement.rs and combat/ handle those orders. Any current controller for that side can issue them. |
| 1:06:58 | Rear command manages arrivals, recovery, engineering, pipeline construction, security and captives. | Partial | arrival.rs, repair.rs, prisoners.rs, works-game.js and logistics-game.js cover the tasks without a distinct rear commander. |
| 1:07:58 | Logistics moves supplies through ports and dumps to formations. | Match | convoy-game.js unload and the transport and distribution orders in logistics-game.js connect these stages. |
| 1:08:15 | A failure to feed the troops has consequences. | Match | logistics-game.js handles consumption and shortages. See the ration and deprivation entries for differences in detail. |
| 1:08:23 | The air commander manages fuel, armament, sorties and fighter engagements. | Partial | air-game.js separates readiness and flight orders. Its decisions belong to the side, with optional support automation. |
| 1:08:55 | Every plane and pilot fights individually. | Partial | air-game.js lines 467–484 and 551–646 use rated pilots and individual pairings during air combat. Most aircraft are kept as squadron counts. There is no unique lifetime record for every ordinary pilot. |
| 1:09:20 | Several hundred to a thousand aircraft may need attention. | Context | A workload estimate. Opening aircraft counts are checked at 1:23:14. |
| 1:09:42 | Staff coordinate future tank arrivals and communicate shortages. | Partial | production-game.js booking and support reports expose future arrivals and needs. There is no in-game staff messaging or inter-role requisition approval. |

## Turn structure and setup

| Time | Video claim | Result | What the game does and how to check |
|---|---|---|---|
| 1:09:58 | Play proceeds in an ordered sequence. Each weekly turn contains three operational stages. | Match | clock.rs and phases.rs advance the native clock. campaign.js lines 221–254 insert support windows. |
| 1:10:13 | The stages loosely represent days within a week. | Context | The clock counts stages. No fixed conversion to individual days is required. |
| 1:10:21 | Weekly administration coexists with repeated movement and combat. | Match | campaign.js lines 235–252 schedule stores once per turn, arrivals and support flights per stage, trucking by side. phases.rs handles both halves. |
| 1:10:37 | Stages two and three largely repeat stage one. | Match | Native stage transitions repeat the land sequence. campaign.js lines 235–240 omit weekly decisions on later stages except at scenario opening. |
| 1:10:45 | The sequence can be counted as nine stages with 44, 69 and 30 nested subdivisions and over 150 procedures. | Partial | clock.rs and campaign.js combine several procedures, skip inapplicable ones and resolve others automatically. There is no one-to-one mapping of the counts to player prompts. |
| 1:11:12 | A weekly turn may require hours of human effort. | Context | Estimated play time is distinct from clock progression. |
| 1:12:46 | Scenario setup determines units, supply positions and aircraft before normal play. | Match | setup.rs and campaign.js setup initialize native pieces and separate support books. See check-opening.mjs. |
| 1:13:28 | Scenario group five is the full campaign. | Match | Select campaign-game for this comparison. The initial menu highlights Graziani’s six-turn scenario. Group five also contains a shortened campaign. |
| 1:13:35 | Air and logistics can each be omitted independently. | Partial | The two exposed modes are Combined and Land. There is no independent switch for just one subsystem. |
| 1:14:07 | Setup prepares unit, depot and squadron records and players may customize the sheets. | Partial | The save initializes the underlying state, but fixed views replace the customizable paper sheets. See campaign.js setup and land/src/App.svelte. |
| 1:14:41 | A unit can send a written commodity request and location to the logistics commander. | Missing | This optional staff workflow has no separate inbox. Supply balances and local orders are available directly in the side view. |
| 1:15:56 | Full play begins on turn one, stage one. | Match | check-opening.mjs verifies both clock fields after deployment. |
| 1:16:11 | Initiative is determined before the strategic air sequence. | Match | phases.rs determines the holder. The opening native clock waits at declaration while campaign.js runs the support queue. |
| 1:17:00 | Each side normally rolls one die and adds its rating. | Match | phases.rs determine_initiative compares modified d6 scores and rerolls ties outside scenario grants. |
| 1:17:24 | Commonwealth ratings rise from 3 to 4 to 5 as the campaign advances. | Match | tables/initiative-ratings.json sets the intervals to turns 1–42, 43–90 and 91–111. |
| 1:17:45 | Axis initiative is 1 without German forces, 3 with them and 6 with Rommel. | Match | rommel.rs and phases.rs test eligible German ground presence on the map. raiders.rs can restrict the rating following a successful raid. |
| 1:17:52 | A rating of six almost guarantees Axis initiative each turn. | Partial | The advantage shrinks over time. With a rating of six against five, 21 of 36 pairs win and five tie. With rerolls, the chance is 21/31 or about 68% outside fixed grants. See phases.rs:275–296. |
| 1:18:00 | Rolling a Commonwealth 2 and Axis 5 gives the Axis the first initiative. | Conflict | The result coincides, but phases.rs:252–268 honors scenario grants and grazianis-offensive.json grants Axis initiative through GT1/3, inherited by campaign-game. An opening random contest cannot change it. |
| 1:18:16 | The holder normally keeps initiative for the three stages. | Match | phases.rs retains the holder until redetermination or the end of a scenario grant. |
| 1:18:25 | The initiative holder is always the phasing player. | Conflict | phases.rs:28–46 lets the holder name either side as Player A. The phasing side changes between halves in zoc.rs. |
| 1:18:50 | Truck movement has a designated slot among the repeated phases of each half. | Match | clock.rs and campaign.js lines 249–253 schedule truck-convoy by acting side. The video alternates between F–L and F–M. The native clock uses named phases. |
| 1:19:54 | Player B repeats the entire F through M sequence after A, including tactical air. | Partial | clock.rs:166–174 restarts B at reserve designation. campaign.js:247 runs a single paired air-planning window on half A, with no second air window on B. |

## Strategic aircraft and Malta

| Time | Video claim | Result | What the game does and how to check |
|---|---|---|---|
| 1:20:26 | Strategic air follows initiative determination and precedes the land sequence. | Match | campaign.js lines 236–239 enqueue strategic-air before convoys. At the opening with seed 7 there is no eligible Malta commitment and the first live decision is Commonwealth production. |
| 1:21:11 | Strategic air has four separately planned steps. | Partial | Commitment, mission selection and resolution are present. Eligibility and role assignment are folded into flight orders. Convoy activity has its own window. |
| 1:21:19 | Ready, armed and fueled aircraft can be earmarked for strategic use, land support or neither. | Partial | air-game.js canUse and flight eligibility check availability and equipment by mission. The tactical and strategic locks belong to the squadron and turn. There is no initial plane-by-plane allocation sheet. |
| 1:23:14 | The opening has 394 Axis and 143 Commonwealth aircraft. | Partial | check-opening.mjs confirms 394 Axis and 143 mainland Commonwealth aircraft. Another 31 are on Malta, making 174 Commonwealth in 19 squadrons. Counts on hand are distinct from readiness. |
| 1:23:35 | The Commonwealth chart lists 45 aircraft types and differentiates their capabilities. | Match | check-opening.mjs counts 45 Commonwealth entries in SimData.aircraft.aircraft. air-game.js uses type properties for range, maneuver and weapons. |
| 1:24:15 | Land support occurs per operational stage, strategic air once per week. | Match | campaign.js lines 236–247 run tactical air on half A of each stage and strategic air on the weekly boundary. |
| 1:25:14 | Five Commonwealth and four Axis strategic mission types divide between Malta and shipping. | Partial | air-game.js lines 1545–1546 offer Malta attack, suppression, patrol or defense, with conditional ship options. convoy-game.js airOrders handles reconnaissance, escorts, interception and strikes. The menus do not impose a fixed count of five and four. |
| 1:25:21 | Convoys take four Commonwealth mission types and one Axis type. Malta takes one Commonwealth and three Axis types. | Partial | convoy-game.js:340–421 covers search, fighters, suppression and strike versus Axis cover. air-game.js:1545–1546 lists defense versus attack, patrol and suppression with conditional ship missions. |
| 1:25:34 | Axis material and troops depend on shipping. | Partial | production-game.js reserve and convoy-game.js schedule shipments. Calendar formations and local sources are exceptions, also acknowledged later in the video. |
| 1:25:50 | Shipping attacks and defense occur in the weekly convoy procedure. | Match | campaign.js lines 236–239 and convoy-game.js airOrders, strike and finish. |
| 1:26:32 | Malta-based aircraft threaten the shipping lanes. | Match | convoy-game.js airDistance and flights permit eligible Malta-based sorties within range. |
| 1:26:49 | Raids on island facilities can curtail operations. | Match | air-game.js islandFields, base strikes and flight availability tie operations to functional airfields. The invasion discussion supplies historical context. |
| 1:27:32 | Aircraft committed strategically cannot fly tactical support that week. | Partial | air-game.js canUse checks q.strategic and q.tactical against the turn. The restriction operates on the squadron even for a smaller flight. |
| 1:28:00 | Axis commitment draws additional abstract air support from Italy and Sicily. | Partial | air-game.js lines 1456–1467 require available aircraft in those bases, spend a commitment level and roll 2d6 for availability and extra support. air-game.js:249–260 and 1653–1658 attach extras for combat and payload. Players cannot direct the extras independently. |
| 1:28:55 | Specific mission assignment follows general designation, with convoy missions resolved later. | Partial | air-game.js assigns the mission and locks the role together. convoy-game.js retains the separate shipping procedure. |
| 1:29:24 | A mission records its squadron, base, task and destination. | Match | air-game.js flight order records and squadron base identify all four, with lane numbers used at sea. |
| 1:29:47 | Resolve Malta missions before attacking convoys. | Match | campaign.js enqueues strategic-air first, then production where active, then convoys. |
| 1:30:02 | Strategic Malta attacks are limited to ground facilities and exclude ships in Valletta. | Partial | air-game.js lines 1472–1476 and 1545–1546 explicitly allow a fleet or torpedo order if an eligible ship is at M0805. The native fleet cannot normally reach that position. |
| 1:30:15 | Land support can attack ships in Valletta. | Missing | air-game.js military excludes Maltese fleet locations from ordinary land-support targets. fleet.rs supplies no playable transfer to Valletta. Bombing a fleet elsewhere is a different case. |

## Supply chain and scheduling

| Time | Video claim | Result | What the game does and how to check |
|---|---|---|---|
| 1:32:20 | Charts determine the availability of equipment, replacements and newly arriving units. | Match | production-game.js items, allowance, rollAutomatic and scheduled use separate pools and calendars. Basic cargo uses shipping capacity. |
| 1:32:52 | Shipping from Europe differs by side. | Match | convoy-game.js planTurn and production-game.js arrivals distinguish shipping from direct rear-area intake. |
| 1:33:08 | Supplies enter at ports from Tripoli to Cairo. | Partial | Tripoli is an off-board port. Cairo is a land supply center, absent from convoy-game.js create’s port list. See creator correction EG.1. |
| 1:33:16 | Players carry cargo from the rear to supply dumps they build. | Match | logistics-game.js handles fixed dumps and convoy unloading. test-logistics-game.mjs line 683 distinguishes built dumps from loose cargo. |
| 1:33:24 | Troops at a dump can draw from it, or trucks can bring cargo to them. | Partial | logistics-game.js meals, available and issue orders draw eligible supplies locally. Availability depends on the commodity, phase and carrier. Units cannot take arbitrary quantities at any time. |
| 1:33:48 | Forecasting demand for armies and aircraft affects the ability to move and fight. | Match | logistics-game.js restrictions, campaign.js payFire and air-game.js launch checks consume finite stocks beyond the rear. Forecasting is a planning task. |
| 1:34:21 | The Axis sends naval convoys and Commonwealth aircraft try to stop them. | Match | convoy-game.js sail, airOrders and strike. test-convoy-game.mjs line 240 verifies a reduction in all three imported cargo types. |
| 1:36:11 | The Commonwealth fleet moves along the coast and bombards targets. | Match | fleet.rs and the naval support combat paths implement warship actions. See the fleet chapter for movement limits. |
| 1:36:27 | Italy has no equivalent warship counters. Naval protection is abstracted. | Match | fleet.rs covers the Commonwealth force. convoy-game.js models Axis shipping and its defense. Its coastal transport craft have a separate role. |
| 1:37:27 | Axis imports are finite. Commonwealth basic supplies are unlimited at Cairo but still require inland transport. | Match | logistics-game.js lines 52, 196, 243 and 256 include Alexandria as well as Cairo. This exemption is for commodities, not replacement troops, aircraft or trucks. |
| 1:37:57 | Axis replacements have a two-turn lead time. | Match | production-game.js booking uses turn + 2 for Axis imports. convoy-game.js replacements also books trucks two turns ahead. |
| 1:38:05 | Commonwealth replacements take two months to arrive. | Conflict | production-game.js lines 117–125 and 201–203 use four turns, one game month. check-opening.mjs confirms a GT1 order cycle due GT5. The supplied errata_1979.json §20.72 explicitly overrides the two-month wording with one month. Training time is separate. |
| 1:38:19 | Only incoming Axis shipping is exposed to the strategic convoy attack procedure. | Match | convoy-game.js airOrders offers search and strike to the Commonwealth against Axis shipping. Commonwealth arrivals bypass this procedure. |
| 1:38:40 | Planning cargo and routes is separate from planning replacements. | Match | campaign.js enqueues distinct production and convoy windows. production-game.js reserve earmarks space before freight. |
| 1:39:31 | Surviving shipments unload after organization in each operational stage. | Match | campaign.js line 246 and convoy-game.js lines 481–487 process cargo due by that stage and keep any remainder. |
| 1:39:46 | Axis troops are booked after arrivals in each of three stages for the corresponding stage two turns later. | Conflict | campaign.js lines 236–244 schedule production weekly before convoys. production-game.js lines 201–209 allow a choice of landing stage. No automatic same-stage rule applies. |
| 1:40:10 | Turn 5 troops for turn 7 reserve space when the turn 6 shipping forecast becomes concrete. | Match | booking adds two turns. convoy-game.js begin plans the next turn and planTurn calls reserve before additional cargo. The phase of booking differs as noted above. |
| 1:40:36 | Next turn’s shipping capacity is determined before filling leftover space with ordinary supplies. | Match | convoy-game.js lines 186–201 reserve pool orders and trucks, then planning and autoLoad can fill the remainder. |
| 1:40:52 | Turn 7 convoys are attacked in turn 7 and survivors appear later that turn. | Match | convoy-game.js sail, strike, begin and unload separate sealed plans, current shipping and staged arrivals. |
| 1:41:16 | The Commonwealth places orders only in the first arrival phase of the month. | Conflict | campaign.js lines 236–244 and production-game.js begin open weekly production. There is no first-monthly-arrival gate. |
| 1:41:25 | Commonwealth replacements are divided as evenly as possible among the three stages. | Match | production-game.js lines 128–145 distribute successive items round-robin across the three stages. |
| 1:41:59 | Scheduled new units enter in the listed stage without using a planned shipping slot. | Match | arrival.rs and production-game.js scheduled distinguish the reinforcement track from purchased replacements. Specific truck parks and the Tiger event also bypass ordinary lift. |
| 1:42:23 | Each port has a capacity per stage. Dividing deliveries avoids exceeding it. | Match | convoy-game.js room, unload and begin use per-port capacity, efficiency and stage usage. Some cargo also consumes stacking room. There is an exceptional lane 2 level G provision. |
| 1:42:51 | Enemy aircraft and special forces threaten trucks, water pipes and dumps. | Partial | air-game.js military and mission handlers, raids-game.js and test-logistics-game.mjs line 1207 cover multiple targets. This finding does not establish every attacker, target and effect combination. |
| 1:43:07 | Forward ports trade higher air exposure for a shorter and cheaper supply route. | Match | convoy-game.js airDistance and logistics-game.js edgeCost depend on actual origins and distances. The advantage varies with the current front. |
| 1:43:29 | Spreading deliveries across stages avoids a single hit on concentrated land stocks. | Context | A tactical inference. At sea convoy-game.js laneMass aggregates multiple stages in one lane. |
| 1:43:45 | A manifest identifies lane, turn, stage, tonnage and cargo. | Match | convoy-game.js planTurn and addOrder preserve turn, lane, stage and quantities. mass computes weight in 24ths of a ton. |
| 1:44:08 | A historical monthly rating and die roll govern lift. | Match | convoy-game.js printedRates, level and planTurn use charts 56.4 and 56.5. The optional calendar order can exchange eligible future months. |
| 1:44:31 | The calendar covers the whole game and gives a monthly tonnage. | Partial | Monthly letters drive separate weekly rolls. The schedule ends December 1942, leaving GT111 in January without fresh shipping. See test-convoy-game.mjs line 121. |
| 1:44:46 | After correcting himself, the narrator ranks G highest and A lowest. | Match | Chart 56.5 gives level G 32,000 plus 3,000 per pip, A 6,000 plus 1,000 per pip. |
| 1:55:06 | September 1940 starts at B, with 7,000 plus 1,500 per pip. | Match | convoy-game.js tonnage also rounds upward to a thousand. check-opening.mjs verifies the September result. |
| 1:56:01 | Rolling 2 gives 10,000 tons. | Match | check-opening.mjs fixes the roll at 2 for both opening plans and obtains 10,000 each. |
| 1:56:23 | Six lanes link western Sicily to Bizerta and Tripoli, and Italy and Greece to Benghazi and Tobruk. | Match | Table 56.18 has those six routes. convoy-game.js lanes permits only 2, 3 and 6 initially. Greek routes require GT32 and Bizerta requires GT35 and a successful opening roll. |
| 1:56:50 | Port efficiency limits the volume unloaded per stage. | Match | Chart 55.3 feeds convoy-game.js capacity and unload. test-convoy-game.mjs verifies the opening 680-ton Tobruk delivery. |
| 1:57:38 | One ammunition point weighs four tons and fuel weighs one eighth of a ton per point. | Match | Table 54.5 and convoy-game.js weight use 96 and 3 units of one twenty-fourth of a ton. check-opening.mjs reads the data. |
| 1:57:54 | Allocate tonnage until full and count troops against shipping space. | Partial | Lift limits apply to purchased points, while scheduled formations can bypass them. convoy-game.js finish permits sealing a partially empty plan. |
| 1:58:15 | The schedule concerns next week. Resolution concerns this week’s earlier plan. | Match | convoy-game.js begin and finish distinguish current sailing from future sealed plans. |
| 1:58:30 | Opening cargo is planned during setup. | Partial | convoy-game.js lines 475–479 create turn 1 and 2 plans together in the first Axis shipping window. Both are editable before turn 1 sails. |
| 1:58:37 | The scenario supplies initial stocks and depots. | Partial | logistics-game.js initializes them, including discretionary extra opening cargo at line 534. Equality of every starting balance with the printed setup was not established. |

## Convoy reconnaissance and air attack

| Time | Video claim | Result | What the game does and how to check |
|---|---|---|---|
| 1:58:46 | Three sequential steps resolve reconnaissance, lane assignments and bombing. | Partial | convoy-game.js airOrders offers the tasks, but Axis cover is ordered before Commonwealth searches. Commonwealth search and attacks can interleave by lane. |
| 1:59:21 | Scouts must locate shipping before bombers can attack it. | Match | convoy-game.js lines 226–233 and 412–421 require a located target. check-opening.mjs confirms strike availability changes with the result. |
| 1:59:21 | A successful strike might sink everything in a convoy. | Partial | Chart 41.5 peaks at 50% for at least 471 points and a 64–66 roll. convoy-game.js:230–258 permits one attack per lane and rounds losses up per cargo type. Small loads can disappear entirely. |
| 1:59:45 | Reconnaissance aircraft should have been assigned earlier in strategic air planning. | Partial | convoy-game.js airOrders selects available strategic aircraft during the shipping window. There is no mandatory advance allocation list. |
| 1:59:56 | The aircraft needs reconnaissance capability and sufficient range. | Match | convoy-game.js lines 384–385 check recon and reconRange or ordinary range against distance. |
| 2:00:04 | Reach the nearest city, then add the chart distance from that city to the lane. | Partial | airDistance minimizes total via any of three rally points. From C4807 to lane 6 the code chooses 59 via Derna over 60 from Tobruk itself. Malta and other bases use distinct chart columns. |
| 2:00:26 | Fighter patrols cannot intercept naval reconnaissance. | Match | convoy-game.js lines 398–407 fly and resolve scouts without a fighter engagement. Patrol interception is part of strike. |
| 2:00:35 | Reconnaissance rolls two ordered d6 as a two-digit number. | Match | convoy-game.js dice computes ten times the first plus the second. The narrator retracts the impossible zero example. |
| 2:00:50 | Four scouts succeed on 32 or below. A 41 misses. | Match | check-opening.mjs runs a four-Sunderland search against an actual lane. A 41 misses and 32 locates shipping. |
| 2:01:34 | A successful search reveals presence and exact gross tonnage. | Conflict | convoy-game.js lines 215–224 provide empty, small, medium or large. Supplied §42.53 calls for an approximate answer. The first matching band wins when ranges overlap. Chart 42.53 permits a choice between overlapping answers. check-opening.mjs returns small. |
| 2:01:54 | Both sides know the search outcome when assigning protective aircraft. | Conflict | convoy-game.js airOrders and campaign.js phase order commit Axis fighter cover first. The Commonwealth searches afterward. |
| 2:02:11 | Axis air orders protect specific shipping lanes. | Match | convoy-game.js lines 373–382 offer fighter patrols for shipping lanes with cargo. |
| 2:02:19 | Commonwealth lane orders include fighter cover, flak suppression and bombing. | Match | convoy-game.js fighterOrders, airOrders and strike. Torpedo attacks are also possible. The creator flags a visual highlight error at this point. |
| 2:02:32 | Mission assignment ends before a separate bombing segment. | Partial | The strike order immediately resolves the lane, including cover and flak. A second raid on that lane is blocked by convoy-game.js bomb. |
| 2:02:48 | Air and logistics commanders can work concurrently at the table. | Context | The application serializes side orders, even if people plan together. Timing estimates and the running stage count add no procedure. |

## Stores, starvation and evaporation

| Time | Video claim | Result | What the game does and how to check |
|---|---|---|---|
| 2:03:18 | Store expenditure follows the naval stage. | Match | campaign.js lines 237–240 enqueue stores after convoys for both sides. |
| 2:03:28 | Basic commodities are ammunition, fuel, water and general stores. | Match | logistics-game.js tracks all four. Food and ordinary supplies are represented within stores. |
| 2:04:02 | Consumption for subsistence, movement and combat occurs at different times. | Match | logistics-game.js feed, stage issue and movement checks are distinct from campaign.js payFire. |
| 2:04:10 | Each unit uses four stores per TOE point weekly. | Partial | logistics-game.js line 138 uses four times TOE except for HQ and engineers, which use one store. Prisoners and guards have separate requirements. |
| 2:04:26 | Failing to feed a unit adds one disorganization point. | Match | logistics-game.js lines 723–726 issue a one-point cohesion effect when stores cannot be paid. test-logistics-game.mjs line 111 checks two successive failures. |
| 2:04:34 | Two consecutive hungry turns cost 2% strength, then 4%, then 6% every other turn. | Partial | logistics-game.js lines 726–729 apply this to infantry, engineer and construction types matched by logistics-game.js:16, rounding the percentage of current TOE to the nearest integer. Small units can therefore lose nothing. A successful meal resets the counter. |
| 2:04:51 | Rationing halves the requirement from four to two and has penalties. | Partial | logistics-game.js lines 717–724 and 2331–2336 permit it by short stack for eligible pieces only. test-logistics-game.mjs verifies 25 TOE eating 50 stores and an enemy-zone movement restriction. |
| 2:05:07 | Feeding is a local distribution and consumption step with no truck movement. | Match | logistics-game.js meals and feed draw local supplies. Truck movement has a later convoy window. The short counter records hunger. |
| 2:05:31 | Weekly spillage and evaporation reduce water and fuel. | Match | logistics-game.js feed calls evaporate. Ammo is unchanged in test-logistics-game.mjs line 96. |
| 2:05:46 | Deduct 6% rounded down from each container except naval shipments. | Partial | logistics-game.js lines 659–674 round each affected balance down for the loss. The code skips ships, off-map dumps, source water and trucks in transit. |
| 2:05:55 | A hot week raises the loss from 6% to 11%. | Conflict | The hot stage deducts 5% of the remainder separately and only from eligible dumps and cargo. check-opening.mjs starts at 100 and leaves 90 after one hot stage, rather than 89. More hot stages can repeat it. Supplied §§49.3 and 52.44 separate weekly losses from heat. See the creator’s clarification. |
| 2:06:04 | Commonwealth liquid losses are 9% in turns 1–46 and then 6%. | Match | logistics-game.js line 735 and test-logistics-game.mjs line 96 cover both sides of that boundary. |
| 2:06:12 | Early Commonwealth hot-weather losses are a flat 14%. | Conflict | For 100 points the software takes 9, then 4 from the remaining 91, leaving 87. check-opening.mjs reproduces this at turn 46. A single 14% deduction would leave 86. |
| 2:06:39 | After weekly administration come three operational stages and later air maintenance. | Match | campaign.js lines 225–254 and clock.rs return to the land sequence and queue maintenance on turn change. |
