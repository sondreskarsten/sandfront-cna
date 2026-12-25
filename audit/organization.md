# Initiative through the Commonwealth Fleet

[Valefisk video](https://www.youtube.com/watch?v=1FnyNfSdzEE) · CC lines 1000–1800 inclusive, 2:07:08–3:49:38. Every cue was read. Rows combine repeated statements and distinguish the speaker’s interpretations from the [creator’s corrections](creator-corrections.md). Timestamps locate the start of each point. Excluded material includes filming conditions, jokes, running time estimates, travel, historical digressions about ships, the world wars and political motives, and archival footage except where the speaker draws a game conclusion.

This checks Combined operations. Land alone omits much of logistics, air and production. Native paths below start at [crates/cna-game/src](https://github.com/basmith7/cna-engine/tree/e6f2de4428b294604a456695cd4c7d6ed56231e1/crates/cna-game/src) in the pinned engine with the [local patches](../BUILD.md) applied. Data tables are under `vendor/cna/data/tables` unless otherwise identified. Match covers the stated interaction at the level of evidence given. Partial marks narrower conditions or incomplete verification. Context covers examples and commentary that impose no additional rule.

## Stage and weather

| Time | Mechanic or example | Status | Combined operations |
| --- | --- | --- | --- |
| 2:07:08 | Operations repeat within a game turn. | Match | `clock.rs:148–179` repeats three stages before advancing the turn. |
| 2:07:22 | Each stage has 12 phases, 22 segments and 10 steps. | Partial | `clock.rs:42–58` lists eleven letters A–L skipping I. `campaign.js:224–254` inserts air and support decisions. Several steps resolve automatically. There is no identical 12/22/10 sequence of prompts. |
| 2:07:47 | The initiative holder chooses who acts first in this stage. | Match | `phases.rs:28–46` accepts either side as player A in declaration, then advances. |
| 2:08:13 | §7.1 example assumes the Axis won initiative and wants the first attack. | Context | The declaration assigns the first movement and combat half. The advantage depends on losses, reserves and reaction. A roll in this example sets no universal outcome. |
| 2:08:42 | The holder may repeatedly choose first or switch order to get adjacent combat halves. Switching back can benefit the opponent. | Match | `clock.rs:148–179` plays A then B and returns to declaration. An A/B then B/A ordering gives B consecutive phasing opportunities separated by joint phases. |
| 2:09:29 | Axis first on turn 1, stage 1. | Match | A legal declaration under `phases.rs::declare_initiative`. The example assumes that choice. |
| 2:09:38 | Resolve weather every stage after declaration. | Match | `clock.rs:63–65` and `phases.rs:306–342` put the automatic weather roll between declaration and organization. |
| 2:09:51 | Read two d6 in order, e.g. 2 then 1 gives 21. | Match | `phases.rs:306–318` uses the first die as tens and second as units. The engine rolls for the players. Seed 7 actually rolled 41 in the probe. |
| 2:10:32 | The printed chart puts turns 1–12 in spring despite September 1940. | Match | `weather.json` preserves the printed spring row. The correction governs play. See also the creator’s note at 2:10:49. |
| 2:11:12 | Use the later errata when the charts disagree. | Context | `sandfront-rules/errata_1979.json` and `rulebook_addenda.json` preserve separate evidence. Individual rulings require separate checks. |
| 2:11:53 | Resolve remaining contradictions locally. | Context | Advice to players. Sandfront implements fixed choices documented in `land/NOT_SIMULATED.md`. |
| 2:12:40 | Allegedly missing three Italian organization charts and a §4.44B issue. | Unclear | `vendor/cna/data/oa/it.json` contains the Italian organizations. Supplied §4.44 concerns aircraft. Physical chart completeness cannot be inferred from the digital roster. |
| 2:12:57 | Rotate the four seasonal turn bands. | Match | E-025 in `weather.json` and `crates/cna-data/src/weather.rs:129` put autumn first, winter at 13, spring at 25 and summer at 37. The probabilities stay with each season. |
| 2:13:06 | The earlier page 45 addenda may already fix an error. | Context | The scenario uses the corrected calendar. The location of a note in a printed edition has no independent effect. |
| 2:13:56 | Four outcomes. Normal generally has no modifiers and is most common. | Partial | `weather.json` offers normal, hot, sandstorm and rainstorm. Summer favours heat at 24–55 over normal at 11–23. |
| 2:14:03 | Heat doubles drinking and vehicle water. | Match | `logistics-game.js:29,971–997` multiplies both issues by the hot daily rate and serves infantry first. |
| 2:14:12 | Heat increases breakdown and fuel loss. | Match | `breakdown.rs:278` and `logistics-game.js:1170` adjust breakdown. Lines 659–674,735,1063 apply a further 5% loss to eligible remaining fuel after regular losses. |
| 2:14:20 | Construction needs extra water in heat. | Partial | `works-game.js:68–80` charges 10 per site, with corresponding air and workshop charges at `air-game.js:322` and `logistics-game.js:2094`. The pipeline action at 1865–1874 charges stores only. |
| 2:14:28 | Storms are seasonal and less frequent. | Match | `weather.json` excludes winter heat and sandstorms and summer rain. Autumn sand occurs at 55–61 and rain at 62–66. |
| 2:14:41 | A third die under §29.7 confines storms to selected sheets A–E. Other areas stay normal. | Match | `phases.rs:319–342` stores the affected sheets from `foul-weather-location.json`. `movement.rs:62–71` returns normal elsewhere. |
| 2:15:23 | Sandstorms eliminate visibility. | Partial | `patrol.rs:277,445,468` excludes storm sites and targets. No universal zero-visibility check appears in the land combat routines. |
| 2:15:23 | Sandstorms stop construction. | Partial | `construction.rs:426,449` and `air-game.js:309,351` restrict projects. Dump and pipeline jobs at `logistics-game.js:1792,1865` explicitly exclude rain only. |
| 2:15:28 | Sand doubles movement costs and worsens breakdown. | Partial | `crates/cna-rules/src/movement.rs:307–309` doubles non-Delta movement. `breakdown.rs:98–110` requires at least half the CP in sand. Truck paths have separate calculations at `logistics-game.js:1102–1132,1170`. |
| 2:15:28 | No flying in or out of a sandstorm. Grounded aircraft can suffer damage. | Partial | `air-game.js:674,791,1234,1493` checks weather on missions. At 1929 a sandstorm removes one fifth of ready planes rounded up from readiness, leaving squadron quantity intact. |
| 2:15:37 | Sand affects land only and spares the Nile Delta. | Partial | The land step checks Delta explicitly. Air readiness checks the entire sheet at `air-game.js:1929`. A sheet flag alone cannot implement the terrain exemption. |
| 2:15:52 | Rain stops building and air activity. | Partial | `construction.rs:426,449`, `air-game.js:309,351,674,791` and `logistics-game.js:1792,1865` check local storms. This does not establish that every continuing project and flight is cancelled. |
| 2:15:52 | Rain increases movement and breakdown costs. | Partial | `crates/cna-rules/src/movement.rs:96,246–284` downgrades roads and restricts routes. More CP can increase wear. No separate rain modifier was identified in `breakdown.rs` or `logistics-game.js:1170`. |
| 2:16:00 | No water crossings in rain. | Conflict | `crates/cna-rules/src/movement.rs:168,246–284` allows qualifying roads over wadis and roads or rail over rivers. Motorized Delta movement also depends on connections. |
| 2:16:00 | Rain changes well and wadi water collection. | Partial | `logistics-game.js:1050` restores locally depleted wells. The draw action at 1005–1008 checks village/bir status and exposes no general wadi draw. |
| 2:16:10 | Opening roll 21 gives normal weather. | Match | The corrected autumn normal band in `weather.json` is 11–35. |
| 2:16:27 | Example storm die 6 affects the central sheets and disrupts the offensive. | Match | `foul-weather-location.json` selects B, C and D. The restrictions apply there. Whether every aircraft in the speaker’s particular game was grounded depends on basing. |

## Organization and water

| Time | Mechanic or example | Status | Combined operations |
| --- | --- | --- | --- |
| 2:19:59 | Phase C has seven segments with four subordinate steps in two segments. | Partial | `campaign.js:224–251` closes training and construction at the stage boundary. It queues replacement, training, logistics, works and harbour, then returns control to native organization. |
| 2:20:30 | Water precedes reorganization, attrition, construction, training, distribution and shipping. | Conflict | In the seed 7 opening, training precedes water. `logistics-game.js:1070–1083` hydrates on closing logistics. Distribution can happen before hydration and detachment can happen later. |
| 2:20:45 | Draw water each stage, separately from weekly stores. | Match | `campaign.js:238–244` queues stores once per turn and logistics every stage. `logistics-game.js:1070–1083` separates feeding from hydration. |
| 2:21:19 | Water scarcity makes local sources strategically important. | Context | `logistics-game.js:970–1001` permits stock, local sources and transported water and records unmet demand. |
| 2:21:51 | The author flags uncertainty about identifying water sources. | Context | The following checks separate the interpretation from the implementation. |
| 2:22:19 | Major cities give unlimited water. Villages and birs have limited draws. | Match | `logistics-game.js:195,681,950–965` bypasses stock for a connected source and caps finite output by remaining hex capacity. |
| 2:22:46 | Use the town row for a village. | Match | `logistics-game.js:952` uses the bir row only for a bir. The only other eligible type in `canDraw` is village. |
| 2:22:58 | The legend, terrain cost chart and similar town markers cannot always resolve classification. | Context | EI.1 corrects the chart identification. `land/src/map.ts::hexSvg` renders from map data. `logistics-game.js::edgeCost` is a separate cost calculation. |
| 2:23:24 | A Bir name or italic label might identify a well. | Context | EI.2 withdraws the typographic inference. The tag in the hex data controls play. |
| 2:23:53 | The speaker treats B3406, labeled Bir in his copy, as a bir. | Conflict | The deployed map tags B3406 as a **village** in `check-organization.mjs`. That directs a draw to the town row, without settling the intended printed classification. |
| 2:24:16 | House rule uses Bir prefix, otherwise village. | Conflict | `logistics-game.js:950–952,1005–1008` never parses the display name. The opening map contains three bir tags at C3419, C4108 and C4419. |
| 2:24:34 | Units occupying an oasis or major city can use its water without a die roll. | Match | `logistics-game.js:195,681,970–977` handles the stack in its own hex and skips a finite draw. |
| 2:24:42 | A secret d6 determines the yield of a local well, with 1 lowest and 6 highest. | Partial | `logistics-game.js:950–965,1005–1008` gives 100–500 for a town or 50–400 for a bir once per side and stage. Local output is logged. Concealment is explicit for depleted and poisoned status, without proving secrecy of every log. |
| 2:24:56 | The spoken low roll combines low yield and depletion. EI.3 separates the rolls. | Match | `logistics-game.js:960–965` issues water first. Chart 52.7 requires another d6 after town 5–6 or bir 4–6. Only a second 1 empties it. The §52.7 regression draws 500 on 6 then depletes on 1. |
| 2:25:04 | The other player discovers a dry well when drawing. Only rain over that sheet restores it. | Match | `logistics-game.js:954–958,1003–1008,1050` clears the secret on failure and restores depleted wells on affected sheets. Covered by §§52.7 and 52.14 in `test-logistics-game.mjs`. |
| 2:25:41 | Italian battalions need one cooking-water point in addition to drinking water. | Match | `logistics-game.js:19,721` charges one per Italian battalion when feeding. §52.6 tests the shortage. |
| 2:26:05 | A shortage prevents voluntary spending beyond CPA. | Match | `logistics-game.js:576` sets `noExcess` while the cooking-water flag remains active. |
| 2:26:13 | At cohesion −10 or worse the shortage makes the unit temporarily disorganized as though at −26. | Match | `logistics-game.js:582,721` and the patched `movement.rs:331` and `combat/assault.rs:735` use the flag and threshold. They preserve the numerical cohesion level. |
| 2:26:30 | Such a unit readily surrenders to enemy contact. | Partial | `combat/assault.rs:972–983` surrenders the affected defender on assault. Mere proximity is insufficient. |
| 2:26:58 | The author questions the cooking rule’s history. | Context | The implemented requirement follows §52.6. The historical explanation is independent. |
| 2:27:58 | Poison a village or bir well. Cities and oases are immune. | Match | `logistics-game.js:1845–1860` restricts eligible sources and attempts, spends 1 CP and succeeds on a 1. |
| 2:28:33 | Poisoning is hidden and denies water when discovered. | Match | `logistics-game.js:954–958,1003,1858` reveals a failed draw and delivers no water. There is no direct poisoning casualty. §52.14 tests the opponent’s view. |
| 2:28:43 | Sweeten the well for 5 CP with a 50% chance. | Match | `logistics-game.js:1846–1852` requires remaining CP and clears poison on 1–3. |
| 2:29:25 | An oasis also supplies unlimited stores. | Match | `logistics-game.js:606,681,1307` supplies local needs without consuming a finite stores stock. |
| 2:30:07 | Units can live off an oasis, but cannot start a pipeline from it. | Match | `logistics-game.js:681,925–929,1865–1868` grants local supplies. An extension needs adjacent live pipe or major city. |
| 2:30:23 | Trucking bulky water consumes transport fuel. | Match | `equivalent-weights.json` sets water to 1/6 ton per point. Truck legs use CP and fuel in `logistics-game.js:1102–1170`. |
| 2:30:40 | An engineer extends an unlimited, non-poisonable pipeline from a city. | Match | `logistics-game.js:917–935,1845,1863–1874` builds one hex per stage for 10 stores. Only connected sections supply water. |
| 2:30:55 | Air strafing, ground action and raids can sever a pipe. | Match | `air-game.js:1156,1277` needs at least two hits, `logistics-game.js:656,885` handles ground losses and `raids-game.js:137` tests raid success. |
| 2:31:03 | A cut deprives downstream extensions. | Match | `logistics-game.js:917–947` recomputes connectivity. The §§52.24–25 and 40.67 test preserves an uncut branch. |
| 2:31:11 | Commonwealth rail carries water and supports branches. | Match | `logistics-game.js:906–934` feeds connected components from E3613 or E3714. Rail damage can cut supply, tested under §52.25. |
| 2:31:20 | Axis has no equivalent at the start. | Partial | `logistics-game.js:906–924` gives Axis no rail-water source in the opening game. Group 4 starts with a line fed from C4807 independently of freight capacity. |
| 2:31:36 | Water is subject to evaporation. | Match | `logistics-game.js:659–674,735` applies rounded stock losses. The §49.3 test covers both water and fuel. |
| 2:31:45 | Dry vehicles cannot move or assault and defend at reduced strength. | Match | `logistics-game.js:569–582` sets movement and assault restrictions plus a 0.5 defence multiplier. |
| 2:31:53 | Dry infantry lose one TOE on each consecutive dry stage after the first. | Match | `logistics-game.js:978–987` increments dryness, charges when greater than one and resets on a successful issue. Tested under §§52.41–53. |

## Formations, counters and attrition

| Time | Mechanic or example | Status | Combined operations |
| --- | --- | --- | --- |
| 2:32:42 | Reorganization is optional and can change several units. | Match | Phase C accepts repeated orders or pass in `phases.rs:46` and `attachment.rs:153–220`. |
| 2:33:49 | Subordinates often travel under a single parent counter. | Match | `attachment.rs:21,56` attaches co-located subordinates and moves them with the parent. `campaign.js:45–49` expands nested membership. |
| 2:34:12 | The US First Division illustrates a chain of command. | Context | An analogy from a different war. It supplies no unit to the scenarios. |
| 2:34:45 | Command runs from division through brigades to battalions, including support. | Match | `vendor/cna/data/oa/cw.json` and the deployed Seventh Armoured Division contain subordinate brigade and support HQs with individual battalions. |
| 2:35:05 | Headquarters can incorporate combat assets. | Match | Seed 7 has 1 TOE at each of the three 1st CCNN HQs. The 219th Legion HQ has one 65/17 gun point. |
| 2:35:11 | Baggage trains have a first-line truck analogue. | Context | The concrete implementation is assigned carriage and stores at `logistics-game.js:1877–1941`. |
| 2:35:59 | Standard equivalents differ from national naming. A British regiment can be a battalion. | Match | Seed 7 gives 1 RTR a regiment name and `equivalent: battalion`. |
| 2:36:32 | A printed regiment size mark creates ambiguity. | Partial | `land/src/counters.ts:40–52` emits X, II or I for brigade, battalion or company. There is no independent regiment size glyph in that switch. |
| 2:36:49 | National organization can change over time. | Match | `reassign.rs:79,293` tightens dated limits and applies scheduled parent changes. Both modules are active in the opening game. |
| 2:37:00 | Organization at arrival establishes each unit’s initial state. | Match | National OA files under `vendor/cna/data/oa` store unit IDs, hierarchy, types, strengths, weapons and arrival. Live deployment is checked below. |
| 2:37:17 | Italian 1st CCNN has a divisional HQ and two legions with three infantry battalions apiece. | Match | Seed 7 at C4218 has legions 219 and 233 with battalions 129/133/146 and 114/116/118 respectively. |
| 2:37:34 | Machine guns, artillery, engineers, Bersaglieri and a tank unit support the division. | Match | The same stack includes four 201st support units and I(M). The Bersaglieri element is a company. |
| 2:37:55 | OA lines give morale, identifiers, abbreviation, equipment and arrival. D means deployed. | Match | `oa/it.json:1129–1147` gives I(M) code L, M11/39 strength 7 and deployed status. The live piece exposes its morale and abbreviation. |
| 2:38:18 | I(M) belongs to Libyan Tank Command but is attached to CCNN. The two listings mean one unit. | Match | `oa/it.json` names Aresca as parent and CCNN as starting attachment. Since `setup.rs` keeps the parent of the unit sheet, I(M) has Aresca as `parent` and CCNN as `attached_to`. It was both CCNN before, as were 33 more units in four scenarios. |
| 2:38:50 | Both sides can attach and detach subordinates. | Match | `attachment.rs:153–220` checks owner, co-location, phases and attachment limits. Non-assigned attachments require phase C. |
| 2:40:04 | Assigned means organizational parent. Attached identifies the current grouping. | Match | `attachment.rs:1–6` and `land/src/StackPanel.svelte:165–166` distinguish the two fields. The I(M) setup exception is above. |
| 2:40:45 | Attached units are represented through their parent or grandparent. | Match | `cycle.rs:99–135` groups stacks by top parent. `attachment.rs:56` expands movement to carried units. |
| 2:41:02 | A unit can serve a parent other than its assigned one. | Match | `attachment.rs:163–198` permits a co-located alternative parent after the extra checks and CP charge. The assignment can remain elsewhere. |
| 2:41:20 | A detached piece acts independently. | Match | `attachment.rs:205–220` clears attachment and substitute status while preserving assignment. |
| 2:41:28 | §19 permits exceptions to permanent assignment. | Match | `reassign.rs:26,196,293,415` covers orphans, new assignments, dated changes and Commonwealth battalion swaps. |
| 2:41:36 | Detaching the 219th Legion retains its CCNN assignment. | Match | A real phase C detach in `check-organization.mjs` leaves the parent in place, removes attachment, spends 1 CP and leaves the 129th attached to the legion. |
| 2:42:32 | A counter symbol can be misread. | Context | Artwork ambiguity has no separate rule. The digital unit type can be inspected independently. |
| 2:43:07 | Use NATO branch and unit size on the counter. | Match | `land/src/counters.ts:9–52` maps types to branch glyphs and equivalent to size. |
| 2:43:31 | Printed counters also communicate SP, unit identity and parent. | Partial | `land/src/counters.ts::label` and `StackPanel.svelte` present identity and attachment. `cycle.rs::stacked` computes effective SP separately. The paper layout is not reproduced field for field. |
| 2:43:47 | 4 RHA and 1 RTR are distinct battalion equivalents. | Match | The opening state shows artillery at C3922 with 6 TOE and tanks at C3520 with 7 TOE. |
| 2:44:02 | Both named examples trace to Seventh Armoured. A printed dash represents an unassigned unit. | Partial | They trace through 7 Support and 7th Armoured Brigade respectively. A top-level HQ uses a null parent in the digital state. The other unnamed examples cannot be identified from the captions. |
| 2:44:41 | Parentheses distinguish HQs. Airfield and mine counters follow other conventions. | Partial | Digital pieces encode `kind: hq`. Air bases and engineering works have separate state in `air-game.js` and `construction.rs`. The printed punctuation has no independent effect. |
| 2:45:31 | Italian, German and Commonwealth formations use different authorized components. | Match | `formation-organisation.json` supplies national components. `limits.rs:51,512` checks extra attachments and filled slots. |
| 2:46:05 | A semi-motorized Italian division has two infantry regiments, artillery, machine guns and engineers. | Match | `formation-organisation.json:778–824` lists these components and gives the formation 5 SP. |
| 2:46:13 | The unspecified-size company is anti-tank. | Conflict | The same table calls the additional unit **anti-aircraft**, with null SP. The opening 1st CCNN stack lacks a separate anti-tank company. |
| 2:46:21 | Either a motorized or motorcycle Bersaglieri battalion fills the last slot. | Partial | The chart permits a Bersaglieri battalion or motorcycle reconnaissance **company**. The deployed support unit is company-sized. |
| 2:46:33 | Extra attachments such as a tank use §19.5. | Match | `limits.rs:51` checks the parent’s `max-attachments.json` row. Explicit national and parent limits include zero for some units. |
| 2:46:49 | Italian infantry divisions get up to two extras, with only one infantry or tank battalion between them. | Match | `max-attachments.json:27` has maximum 2 and combined infantry/tank restriction 1. This uses the speaker’s correction at 2:47:09. |
| 2:47:28 | Missing regular components do not automatically expand the extra allowance. | Partial | `limits.rs:51,224–240` also recognizes substitutes. `attachment.rs:233` settles them when the missing unit arrives. An explicit substitute need not always count as an extra. |
| 2:48:24 | CP in the §59.2 glossary means corps. TOE means table of organization and equipment. | Context | Unit names and strength are separate from the operational CP budget. The abbreviation alone does not set a cost. |
| 2:49:16 | One strength point roughly represents 100 men, 5–8 armoured vehicles or 4–8 guns. | Context | `combat/strength.rs:168–201` uses the stored points and weapon ratings. These illustrative ratios are not exact headcount conversions. |
| 2:50:12 | OA is the starting record. Current TOE varies with losses, replacement and attachments. | Match | `attachment.rs:153–220`, `logistics-game.js:709–735,978–987` and the live `pieces` ledger maintain the changes. |
| 2:51:03 | Several paper forms track infantry, armour, brigades and higher command. | Partial | `land/src/StackPanel.svelte` and `campaign.js::situation` expose the electronic records. The EI.4 symbol error concerns a paper form. |
| 2:51:27 | Record CCNN’s nested roster and attached extras at setup. | Match | Seed 7 has 14 linked pieces including the top HQ. The I(M) assignment discrepancy is detailed above. |
| 2:51:56 | Track trucks by type and ownership, stocks of four resources and strength totals. | Match | `logistics-game.js:146,539–558,1877–1941` separates the truck ledger and unit balances. Piece TOE remains available for summing. |
| 2:52:13 | Derive unit data from OA, characteristics and weapon tables. | Match | `oa/it.json:1129–1147` and the deployed I(M) agree on type code, weapon and quantity. `combat/strength.rs:168–201` resolves the weapon values. |
| 2:52:41 | 129th Infantry Battalion is Italian type X under §4.46B. | Match | Seed 7 shows code `x`, 5 TOE, CPA 10 and attachment to 219th Legion. |
| 2:53:20 | Armoured and independent brigade formations need their own records. | Match | `formation-organisation.json` distinguishes their templates. The piece registry indexes each HQ separately. |
| 2:53:46 | Field command keeps a master list. | Partial | `campaign.js::situation` provides a digital overview. The underlying `pieces` registry provides detail beyond that summary. |
| 2:54:18 | Stacking rewards organization over detached units. | Match | `cycle.rs:99–135` counts a top-level attached formation once, and independent units individually. |
| 2:55:14 | Stacking represents all physical space occupied by personnel and vehicles. | Partial | `stacking-point-values.json` and `cycle.rs:99–142` exempt lone HQs and some pieces. Convoy truck SP chiefly decide road/track rate eligibility. |
| 2:55:48 | Clear terrain permits 6 SP, mountains 3. | Match | `terrain-effects.json:27,32` sets those limits. |
| 2:56:04 | Battalion 1, brigade 2–3 and full division 5 SP. | Partial | `stacking-point-values.json` distinguishes super-brigades at 3. `cycle.rs:99–135` prices a normal brigade at 2 and division at 5 with reduced shell values. See EI.5. |
| 2:56:16 | No exceptions to the stacking cap. | Conflict | `cycle.rs:141–181,482` allows stops that add no SP to an already overfilled hex. A limit at a stop differs from an absolute ban on any excess. |
| 2:56:24 | Six independent infantry battalions fill one clear hex. | Match | Six times 1 SP exhausts the clear limit. Extra support can fit only if its effective cost allows. |
| 2:56:41 | One CCNN formation with three HQs, six infantry and five support elements takes less space. | Partial | The deployed roster matches the count, and a full division costs 5. Its Bersaglieri element is a machine-gun company in the game, whereas the example calls it a reconnaissance battalion. |
| 2:57:03 | Grouping could double manpower in a hex. | Context | A tactical illustration. `cycle.rs::stacked` grants no fixed multiplier. |
| 2:58:00 | Reorganize reinforcements, replacements, unassigned units and trucks. | Partial | `attachment.rs:153`, `reassign.rs:196` and `logistics-game.js:1915–1982` support those operations across multiple windows. Replacements restore strength through a separate process. |
| 2:58:43 | Form German anti-tank batteries or augment Commonwealth units with anti-tank capability. | Match | `gun_points.rs` lets Axis infantry headquarters and Commonwealth infantry battalions take anti-tank points (19.8, 19.9). `production-game.js` offers them in the Replacement Stage. |
| 2:58:51 | Assemble German and Italian ad hoc battle groups from available components. | Match | `battle_groups.rs` forms a battle group headquarters from units in one hex and disbands it (19.7). The stack panel offers it in the Organization Phase. |
| 3:00:17 | Apply attrition for short stores and water. | Match | `logistics-game.js:709–735,970–1001` applies effects during feeding and hydration. No separate manual attrition step is required. |
| 3:00:29 | The simplified explanation deducts one strength point. | Conflict | That fits consecutive dry infantry stages only. Stores shortages add a cohesion effect and on even misses infantry lose a rounded percentage. A first miss can cost zero TOE. |

## Construction and minefields

| Time | Mechanic or example | Status | Combined operations |
| --- | --- | --- | --- |
| 3:01:20 | Complete existing engineering and training before starting or continuing new jobs. | Partial | `campaign.js:224–244` closes both at the stage boundary and queues new training before new works. The video puts construction first. |
| 3:01:36 | Mines, pipelines, air facilities and supply dumps can be constructed. | Match | `works-game.js:68–80`, `logistics-game.js:1791,1865` and `air-game.js:272–328` implement these separately. |
| 3:02:17 | Multi-stage jobs occupy scarce workers. | Match | `campaign.js:164–166` collects workers. `air-game.js:293–310,336–359` blocks double use and checks continued availability. |
| 3:02:22 | Engineers can be battalions, companies or engineering-capable HQs. | Match | `construction.rs:257–275` and `air-game.js:297–312` distinguish engineer status, equivalent and HQ nationality. Eligibility varies by job. |
| 3:02:36 | Engineers speed up work or are mandatory. | Partial | `construction.rs:177–194,275–289` requires engineers for fortifications and mines. The airfield build has fixed duration for eligible workers. |
| 3:02:44 | Chart 24.17 gives required workers, terrain, time and supply costs. | Partial | Eligibility and cost logic are split between native construction, `works-game.js`, `air-game.js` and `logistics-game.js`. The examples below verify specific rows. |
| 3:03:00 | The Italian-only airfield statement is immediately withdrawn. | Context | Use the corrected eligibility statement below. |
| 3:03:11 | Engineers or Commonwealth squadron ground support can build a full airfield. | Partial | `air-game.js:297–312` accepts engineer battalions, eligible CW HQs and CW squadron crews. Companies and Axis crews cannot start a three-stage airfield. Crew is represented by squadron ID. |
| 3:03:34 | Clear, desert, sand/gravel or major city. Pay 50 fuel and 100 stores at the site. | Partial | `air-game.js:273,319–328` checks local quantities and deducts them, adds 10 water in heat and also allows rough terrain. |
| 3:03:42 | Start during C4-B and track work on a homemade log in the absence of a printed form. | Partial | `air-game.js:282–294,328` stores builder, place, type and remaining time and permits cancellation. It uses the digital works window. |
| 3:04:12 | Three stages to complete a full airfield. | Match | `air-game.js:273,336–359` and the construction regression in `test-air-game.mjs:607` confirm three rested stages. |
| 3:04:19 | The builder stays busy while work progresses each stage. | Match | `air-game.js:344–357` verifies worker presence and checks pins, storms and rest. A moved or unavailable builder can lose the job. |
| 3:04:27 | A completed field becomes available for operations. | Match | `air-game.js::completeWorks` updates the air facility after the last stage. The airfield test checks its resulting capacity. |
| 3:04:35 | §24.18 includes deliberate destruction of dumps and airfields. | Partial | `logistics-game.js:1827` offers dump demolition and `works-game.js:13` includes rail demolition. `air-game.js:272–294` offers air construction, repair and cancellation. No equivalent friendly airfield demolition order was found. |
| 3:04:48 | Heat slows construction. | Partial | `air-game.js:322,351–359` and `works-game.js:68–80` add water costs. No automatic extra hot stage appears for those air jobs. |
| 3:04:55 | Rail work has exceptions. Fortifications improve defence. | Match | `works-game.js:73–77,113` restricts specialist use. `combat/terrain.rs:37–69` takes the better terrain or fortification shift. Armour benefits only in a major city. |
| 3:05:15 | Mines became common by 1942. | Context | Historical context for a defensive obstacle. No universal 1942 unlock is implied. |
| 3:05:35 | Minefields primarily delay movement. | Match | `construction.rs:317–386` makes entry cost automatic and casualty checks conditional. |
| 3:05:43 | Build a real field with an engineer, ammunition and stores in one stage. | Match | `construction.rs:43–44,275–313` and `works-game.js:78–80` require eligible personnel and charge 15 stores and 15 ammunition. |
| 3:05:53 | Friendly forces cross freely. | Conflict | `construction.rs:317–343` charges an unescorted friendly unit +1 CP on foot or +4 motorized. An eligible escort removes that surcharge. |
| 3:06:01 | Enemy motorized entry consumes an entire stage allowance. | Partial | `construction.rs:317–343` adds the unit’s full CPA **on top of** terrain cost. The movement budget can therefore exceed a normal stage allowance. |
| 3:06:18 | An engineer escort reduces the penalty to that of infantry. | Match | `construction.rs:332–349` charges +4 CP for either and checks the moving stack. Formal attachment is not required for this test. |
| 3:06:25 | Crossing without engineers risks casualties. | Partial | `construction.rs:351–386` rolls once per motorized combat unit in an enemy real field. A 5 or 6 loses one TOE. Foot units and the native truck exception narrow this claim. |
| 3:06:49 | Dummy mines are much cheaper. | Match | `works-game.js:78` charges 3 stores and zero ammunition for a dummy versus 15 of each for a real one. Both take a stage. |
| 3:06:56 | Dummy and real fields look alike until an enemy enters. | Partial | `construction.rs:61–69,388–405` records real and revealed separately. `movement.rs:880` triggers revelation. The audit does not establish concealment in every UI and export. |
| 3:07:03 | Remove a discovered dummy at the end of the operations stage. | Conflict | `phases.rs:95–97` lifts revealed dummies on leaving movement/combat. `construction.rs:925–944` tests this earlier phase boundary. |
| 3:07:33 | A dummy still costs movement. | Match | `construction.rs:317–343` prices both kinds alike. Only real fields invoke the casualty roll. |
| 3:07:41 | Friendly fields give a combat bonus. | Partial | `combat/terrain.rs:71–90` grants one defensive shift for anti-armour and close assault if the defender or attacker stands in the defender’s field. Barrage is unaffected. |

## Arrivals, replacement production and training

| Time | Mechanic or example | Status | Combined operations |
| --- | --- | --- | --- |
| 3:07:50 | C5 completes training before its initiation or continuation step. | Partial | `campaign.js:224–244` closes old lessons before the next training window, ahead of work orders. |
| 3:08:17 | Replacements refill an existing unit. Reinforcements bring whole new units. | Match | `production-game.js:338–423` issues matching points against vacancies. `arrival.rs:1–13` brings scheduled units and their subordinate trees. |
| 3:08:30 | Commonwealth §4.43A schedules arrivals and withdrawals by turn and stage. | Match | `arrival.rs:1–13` and `withdraw.rs:1–15` use timed schedule entries including named, HQ-only and selected withdrawals. |
| 3:08:48 | Withdrawals can feel arbitrary. Axis has arrivals without the same rotating schedule. | Match | `withdraw.rs:110–195` implements Commonwealth selection and fallback for scheduled dates. The dates themselves are fixed. |
| 3:09:05 | Shared paper calendar on sheet E holds future counters. | Partial | `arrival.rs` and `production-game.js:154–195` automate due entries. There is no need to place future counters in calendar boxes. |
| 3:09:23 | Reinforcements arrive in D without booked convoys. | Match | `arrival.rs:1–13` uses Cairo, Tripoli and scenario-specific destinations, independently of replacement tonnage. |
| 3:09:31 | All can move and fight immediately. | Partial | Arrival itself does not spend movement. The Tripoli box, training status, garrison and scenario restrictions can still bar deployment. See `arrival.rs` and `land-orders.js:276`. |
| 3:09:49 | Each side’s available replacements are limited by production charts. | Match | `production-game.js:5–7,47–79` applies chart totals, date bands and reduced scenario allowances in the three campaign variants. The introductory scenario has no general production menu. |
| 3:10:21 | §20.66 sets truck totals, per-turn limits and convoy weight by type. | Match | `convoy-game.js:572–589` limits bookings by both period and total and reserves tonnage. The two-week truck test in `test-convoy-game.mjs:222` follows a delivery. |
| 3:10:37 | German and Italian infantry, guns and vehicles have totals, rates, earliest turns and tonnage. | Match | `production-game.js:47–79,219–248` uses item periods and shipping weights. Two locally sourced Italian items bypass the convoy. |
| 3:11:07 | German production begins around turn 38. | Match | The earliest German infantry booking is turn 38 and Pz II starts at 41, verified by `check-organization.mjs`. Landing follows booking. |
| 3:11:15 | All Italian types are available on turn 1. | Conflict | The same probe gives Italian light AA from turn 2, infantry 5 and ParaArt 96. Those dates concern the pool, independently of troops already deployed. |
| 3:11:22 | Commonwealth has separate truck, infantry and equipment tables. | Match | `production-game.js:50,117–127` reads §20.78 A/B/C separately. The intervening gag describes no additional procedure. |
| 3:11:38 | Commonwealth production needs no inbound convoy tonnage. | Match | `production-game.js:154–168,201–222` delivers directly into eligible cities and budgets convoy lift only for Axis bookings. |
| 3:11:47 | Some equipment limits apply monthly. | Match | `production-game.js:72–79` sums relevant bookings by month, two-week interval or turn according to the row. |
| 3:11:55 | Dice set truck and infantry receipts. Poor rolls might yield nothing. | Partial | `production-game.js:117–127` rolls 1d6 per truck type and 2d6 for infantry. §20.78 allows zero infantry in some periods. Medium trucks have minima of 10 then 30 during eligible turns. |
| 3:12:28 | Fresh points must reach the correct recipient and complete training. | Match | `production-game.js:89–95,338–349,441` records location, recipient and ready stage. Ordinary points travel as drafts. Tests cover truck and train carriage, absorption and a §20.77 waiver. |
| 3:12:43 | Some Commonwealth formations arrive untrained. Only Commonwealth formations receive this morale training. | Match | `production-game.js:678–698` restricts school selection to Commonwealth pieces with morale ceilings. Replacement-point readiness is a separate mechanic for both sides. |
| 3:12:58 | The narrator attributes the difference to prior experience or poor Italian morale. | Context | The code checks side and training status. It does not infer individual combat history. |
| 3:13:31 | Parts of Sixth Australian start in Egypt with a −3 rating. | Match | Seed 7 deploys Sixth Australian HQ at E1730, in training at −3 with a target of +1. The 16th and 17th HQs are also at E1730. |
| 3:13:43 | −3 is the worst morale and becomes +1 after training. | Partial | The verified example has those endpoints. `production-game.js:736–762` applies a unit-specific ceiling. A universal floor across every scenario and combat modifier was not established. |
| 3:14:45 | Replacements and untrained reinforcements must reach specified training areas under §§17.32 and 20.43. | Partial | `production-game.js:678–698,742–745` enforces schools for whole-unit training and commandos. Ordinary replacement readiness is instead stamped on intake at 89–95. |
| 3:15:00 | A functional trained combat battalion must be present. | Partial | `production-game.js:682–684` requires an idle, co-located battalion at maximum morale and at least half strength for morale lessons. There is no such general instructor gate in `canIssue` at 338–339. |
| 3:15:09 | Instructors must match infantry or armour. | Partial | The morale lesson checks for a tank instructor for a tank pupil and infantry otherwise. Ordinary replacement compatibility at `production-game.js:295–324` checks the recipient, a different condition. |
| 3:15:31 | Six productive stages raise morale one point. The Australian example needs 24 stages or eight turns. | Match | `production-game.js:736–762` checks each completed stage and credits one point per six. Interrupted stages retain progress. Four increases take 24 successful stages. |
| 3:15:56 | Replacement training takes one, three or six stages. | Partial | Supplied chart 17.6 gives guns 1, infantry 3 and tank/recce 6, checked by the probe. Commandos need 12 stages with the assigned unit, tested in `test-production-game.mjs:490`. |
| 3:16:04 | Mark training ongoing or complete. | Match | `production-game.js:685–729,736–762` records the pupil, teacher, location and current stage, supports release and updates morale on completion. |
| 3:16:14 | Commonwealth units rotate out and may return. | Match | `withdraw.rs:1–15` and `arrival.rs:5–13` implement scheduled removal and return, including transport references. |
| 3:16:57 | Reach Cairo or Alexandria by the due stage. | Match | `withdraw.rs:1–15,297–344` checks the returning group at the end of its scheduled stage. |
| 3:17:06 | Must have at least 75% of maximum strength. | Partial | `withdraw.rs:5–11` applies the threshold to combined maximum TOE for grouped rows. A chosen unit is tested individually. |
| 3:17:13 | Failure eliminates the force and prevents a scheduled return. | Match | `withdraw.rs` distinguishes eliminated and withdrawn states. Only withdrawn pieces return as they left under `arrival.rs`. |
| 3:18:08 | Voluntary Commonwealth removal can earn points. | Match | `voluntary.rs:1–14` limits this to eligible non-AA combat units in the rear cities with at least 75% strength in campaign games. |

## Victory

| Time | Mechanic or example | Status | Combined operations |
| --- | --- | --- | --- |
| 3:18:19 | Survival and historical comparison motivate the victory rules. | Context | The actual campaign result is determined by objectives and scoring. The historical eventual winner is not imposed. |
| 3:18:59 | Either side can win. Check automatic conditions before counting points. | Match | `campaign.rs:169–239` checks Axis then Commonwealth as the next stage opens. `victory.rs:343–365` computes the points result separately. |
| 3:19:21 | Axis wins by holding Cairo **or** Alexandria for a full turn. | Conflict | `campaign.rs:146–198` requires **every** objective hex of **both** cities, including both Alexandria objectives in `vendor/cna/data/scenarios/campaign-game.json`. A partial turn does not count. This agrees with supplied §64.71. |
| 3:19:29 | Continuous truck route to a dump, supplied from Tripoli or Tobruk, below 90 movement points. | Partial | `campaign.js:168–174` passes nonempty Axis stock locations. `campaign.rs:53–89,101–130` connects from Tobruk or the Nofilia approach to Tripoli and allows **up to and including 90** CP on the dump leg. |
| 3:19:37 | The supplied Axis objective can end play regardless of date. | Match | `campaign.rs:169–207` tests full-turn holding without a minimum campaign date for Axis. |
| 3:19:45 | Commonwealth wins after turn 35 if no Axis combat unit can trace within 60 truck points. | Conflict | `campaign.rs:35,134–144,204–216,397–417` uses 60 inclusive, but first checks at the **opening of turn 35**, after turn 34. It examines all on-map combatants. Supplied §64.72 agrees with the turn 35 start. |
| 3:20:06 | Town and village values differ by side and scenario. | Match | `vendor/cna/data/scenarios/campaign-game.json` gives Mersa Matruh 100 Axis/10 CW and Jalo 10 Axis/20 CW. `victory.rs` scores the selected scenario. |
| 3:20:21 | Require a functional occupying combat unit. | Match | `campaign.rs:243–249` and `logistics-game.js:587–608` check combat status, positive TOE and accessible stock for stores, ammunition, fuel and water. Presence alone is insufficient. |
| 3:20:28 | One point for every unused replacement point. | Match | `production-game.js:69–83` subtracts booked quantities from production limits. `campaign.js:196–199` passes the unused totals at game end. The opening full campaign has 2,493 Axis points in this component. |
| 3:20:37 | Exclude trucks, aircraft and Commonwealth infantry. | Match | `production-game.js:47–83` includes only finite ground-equipment and Axis personnel rows with totals. Rolled Commonwealth infantry lacks a fixed pool. |
| 3:20:52 | Commonwealth alone gains voluntary withdrawal VP. | Match | `voluntary.rs:1–14` credits ½ per complete turn away, capped at 3 per unit. `victory.rs:343–346` keeps half points. |
| 3:21:01 | Recall at will at the cost of the points. | Partial | `voluntary.rs:10–14,527–555` returns the unit to Cairo at a fixed cost of 2 and bars a new withdrawal for 26 turns. The penalty can differ from credit earned. |
| 3:21:11 | §64.76 grades the result. | Match | The campaign ratio ladder is stored in `campaign-game.json` and evaluated by `victory.rs:424–436`. |
| 3:21:27 | Release-era balance feedback and playing again. | Context | Commentary on testing the design, with no adjudication step. |
| 3:21:50 | Close scores are a draw. | Conflict | `victory.rs:815–845` specifies exact equality, including 0–0. A 101–100 result already awards a win. |
| 3:22:03 | Marginal through 1.5, followed by decisive and smashing. | Match | The ladder uses larger/smaller. Above 1 through 1.5 is tactical (marginal), above 1.5 through 2.5 decisive, above 2.5 strategic (smashing). A positive score over zero receives the top level. |

## Trucks, distribution, shipping and phase D

| Time | Mechanic or example | Status | Combined operations |
| --- | --- | --- | --- |
| 3:23:08 | Transport sustains the army. Trucks carry both cargo and personnel. | Match | `logistics-game.js:1675,1915,1982` supports supply routes and troop carriage. Successful supply also depends on fuel, access and local capacity. |
| 3:23:42 | First-, second- and third-line are jobs distinct from truck weight classes. | Partial | `logistics-game.js:1315,1915–1938,1982` tracks attachment, riders, cargo and routes. The two rear-area jobs share an unassigned fleet. |
| 3:23:51 | Attached trucks motorize units and carry their supplies. | Match | `logistics-game.js:1902–1938` computes the mounted CPA and records the carrier. The §§49.16/53.24 test checks attached supply loads. |
| 3:24:08 | First-line trucks travel with the parent until detached. | Match | The §§49.13/52.42/53.11 test in `test-logistics-game.mjs:359` moves attached trucks through interrupted moves. The ledger retains truck IDs for accounting. |
| 3:24:16 | Second-line runs serve the front from dumps. Third-line runs replenish dumps from ports. | Match | `logistics-game.js:1555–1675` supports both via the same route planner. The distinction arises from the chosen endpoints. |
| 3:24:31 | Truck movement comes later in a phase despite the segment label. | Match | `clock.rs:42–58` identifies H as a phase. `campaign.js:248–252` queues road convoy orders there. |
| 3:24:50 | Trucks use ordinary map movement with special §53.2 adjustments. | Partial | `logistics-game.js:1102–1170` independently prices hexes, routes, weather and breakdown. Native combat-unit movement is a separate implementation. |
| 3:25:14 | No relay of successive truck loads across the map in one window. | Match | `logistics-game.js:1040,1289–1295` reserves received quantities until the next stage. The §§53.24–25 test and retained cargo test in `test-logistics-game.mjs:197,403` exercise both cases. |
| 3:25:36 | Adjust movement cost to prevent leapfrogging. | Partial | Trucks pay handling and movement CP. The effective ban also relies on a received-goods ledger. It resets by stage, so a later stage in the same turn can move stock again. |
| 3:25:36 | Light, medium and heavy truck types. | Match | `logistics-game.js:44` reads chart 54.2 with supply CPA 40/30/30 and fuel capacities 8/6/6. |
| 3:25:52 | Cargo limits, troop carriage and fuel tanks vary by class. | Match | Chart 54.2 sets water capacity to 40/100/200 and infantry TOE to ½/1/2 per truck. `logistics-game.js:1566,1897–1938` applies class-specific limits. |
| 3:25:59 | Light trucks incur off-road penalties. | Match | `logistics-game.js:1110,1130` excludes desert entry and adds breakdown points on non-road, non-track legs plus relevant hexsides. |
| 3:26:07 | Sea delivery feeds ports, trucks, dumps and units. | Match | `convoy-game.js:425–461` handles landing. `logistics-game.js:1675,1791,1877` handles delivery, depot creation and refills. The chain is available without requiring every load to use every link. |
| 3:26:38 | C6 transfers supplies in-hex with capacity checks, without road movement. | Match | `logistics-game.js:1877–1897,1942–1982,2345–2359` offers local handling separately from convoy routing. Truck and depot validation is tested in `test-logistics-game.mjs:271`. |
| 3:26:55 | Load or unload supplies and troops in this segment. | Partial | The same window includes mounting, transfers and truck jobs. Route execution later also permits loading and unloading against CP. |
| 3:27:15 | Tactical shipping is the final organization segment for both sides. | Conflict | `campaign.js:243–252` has harbour engineering in organization, then Axis-only coastal movement in the truck phase. |
| 3:27:38 | Large cargo can move by sea between North African ports. | Partial | `convoy-game.js:704–741` implements Axis port pairs. The Alexandria–Tobruk example requires a Commonwealth transport option. |
| 3:28:01 | Commonwealth transfer needs no counters and depends on port capacity. | Missing | `convoy-game.js:757–767` gates the coastal action to Axis. No corresponding Commonwealth cargo transfer was found. Port efficiency itself is implemented at 125. |
| 3:28:20 | Axis coastal boats are individual tokens with limited capacity. | Partial | `convoy-game.js:20,704–710` tracks distinct A/B/C/D ships at 1,000/1,000/1,000/2,000 tons. They have ledger positions and sailing orders, separate from naval combat pieces. |
| 3:28:31 | Load, sail and discharge much like trucks. | Match | `convoy-game.js:704–741,797` uses one commodity per ship, 5 CP handling and 1 CP per sea hex. `test-convoy-game.mjs:160,198` checks port limits and split loads. |
| 3:28:39 | No direct CW land, sea or air attacks on coastal ships. | Match | Coastal records are separate from convoy raid manifests. `air-game.js:850–859` selects CW warships and `combat/plots.rs:49–60` limits barrage targets to combat pieces and eligible HQs. |
| 3:29:23 | Literal §56.3 puts Axis coastal traffic in truck movement. | Match | `campaign.js:248–252` queues the Axis coastal decision after truck orders. |
| 3:29:39 | Possible reconciliation would load in C and move in H. | Conflict | `convoy-game.js:704–741,762–767` makes loading, transit and unloading part of the same coastal window. |
| 3:29:58 | House rule ignores §56.3 and uses the C sequence. | Conflict | The implemented order follows the literal reading above. Harbour engineering and coastal shipment remain separate. |
| 3:30:06 | A player with little to reorganize can finish quickly. | Context | Empty windows can advance automatically. Native organization permits passing. |
| 3:33:32 | D brings scheduled cargo, replacement points and reinforcements to the appropriate port or city. | Match | `arrival.rs:1–13`, `campaign.js:245`, `production-game.js:154–195` and `convoy-game.js:425–461` use due stages. Lost ports, occupied destinations and transport losses can prevent delivery. |
| 3:33:43 | Axis plans replacement arrivals two turns ahead in D. | Partial | `convoy-game.js:572–589,765` books trucks in D for +2. `production-game.js:201,596` books ordinary Axis replacements at +2 in the earlier production window, with local exceptions. |
| 3:33:50 | Commonwealth orders on the first turn of a month, for two months ahead. | Conflict | `campaign.js:238–243` offers campaign production at each turn opening. `production-game.js:117–127,201,549–555` uses **four turns** of delay. The one-month lead follows supplied errata_1979.json §20.72. Monthly caps do not make ordering a monthly action. |

## Commonwealth fleet and chariot raid

| Time | Mechanic or example | Status | Combined operations |
| --- | --- | --- | --- |
| 3:34:02 | Phase E assigns ships and then repairs them. | Match | `fleet.rs:316–345,465–500` processes ships, can skip the choice when none may sail and automatically handles repair at phase close. |
| 3:34:17 | Commonwealth has actual ships but no general ship-to-ship combat. | Match | Seed 7 has 11 fleet entries after the first E. `fleet.rs:233–263` offers stations. `combat/plots.rs:49–60` excludes ships from ordinary barrage targets. |
| 3:34:37 | Italy lacks an equivalent mobile combat fleet. | Match | `fleet.rs:1–12` uses the CW schedule. Italian coastal freighters, convoy protection and the blockship have separate roles. |
| 3:35:01 | San Giorgio is the special Italian vessel at Tobruk. | Match | The opening has `unit:it:the-san-giorgio` as a blockship at C4807, with null CPA. |
| 3:35:18 | The vessel is a heavy flak platform. | Missing | `land/NOT_SIMULATED.md` R-151 identifies the unused AA 6. `air-game.js:850–867,892–905` sums ship AA for CW only. The opening blockship has zero land TOE. |
| 3:35:25 | The stationary vessel provides land fire support. | Match | `blockship.rs:66–104` permits a single adjacent barrage per stage with 2 actual points while accompanied by an Axis land unit. |
| 3:35:37 | It cannot sail away. | Match | `movement.rs:296` rejects movement and `fleet.rs:233–263` supplies no Axis station order. |
| 3:35:54 | The narrator disputes the timing and purpose of the scuttling. | Context | The game consequences and alternate rule are checked below. The ship’s history and the later newsreel identification are separate questions. |
| 3:36:56 | Initial port efficiency drops three levels from five to two. | Match | `convoy-game.js:106–108,125` assigns 3 blocked levels in groups 1 and 2. The opening probe confirms maximum 5, blocked 3, no other damage or mines. |
| 3:37:04 | Engineers remove the wreck and restore the port. | Partial | `blockship.rs` handles CW wreck clearance. `convoy-game.js:596–619` tracks port blockage separately. An owner’s engineers can clear one level at a time, at Tobruk for 25 ammo and 10 stores. Removing the piece and reopening the port are different operations. |
| 3:37:12 | Proposed variant imposes blockage only after British capture. | Conflict | `convoy-game.js:106` sets the penalty at setup even while the port is Axis-held. No variant switch was found. |
| 3:37:29 | Engineers can block or unblock selected harbours using supplies. | Match | `convoy-game.js:596–619` excludes five ports, checks workers and stock and applies one level. Benghazi clearance requires two engineers. Covered by the port engineering and marked-HQ tests. |
| 3:39:29 | Ships reposition directly for artillery support. | Match | `fleet.rs:149–214,507` checks legal sea/coastal stations reachable from Alexandria. It needs no player-plotted travel path. |
| 3:39:37 | Ships bombard enemy land units as artillery. | Match | `fleet.rs:14–22` and `combat/plots.rs:294` allow same-hex coastal fire. Battleships and heavy cruisers can reach an adjacent hex at half current guns, rounded up. |
| 3:39:45 | A ship fires once per game turn in a chosen stage. Land artillery fires without limit. | Partial | `combat/plots.rs:187–193` enforces one shot per stage and `fleet.rs:486–491` adds mandatory downtime. Ordinary artillery still faces position, CP and ammunition constraints. |
| 3:40:01 | Choose where to send ships during assignment. | Match | `fleet.rs:316–345,507` gates the Station order and respects the scenario’s first permitted sailing date. |
| 3:40:05 | Fleet schedule determines arrivals. Gun and AA ratings come from ships. | Match | `cw-fleet-schedule.json` and `fleet.rs:109–120,316–329` supply the schedule and current ratings. `land/combined.patch:1233–1240` exports both. |
| 3:40:22 | Use guns in barrage and AA during flak. | Match | `land/combined.patch:171` adds ship points to converted land strength. `air-game.js:893` sums the CW ship AA in the target hex. |
| 3:40:30 | Ship guns give actual barrage strength directly. | Match | The expression at `land/combined.patch:171` converts only the raw pool before adding ship points. |
| 3:40:38 | Return to Alexandria after firing, without a physical resupply debit. | Match | `fleet.rs:309,486–493,650–660` blocks another station for a fired ship, returns it to port and records rest. There is no naval ammunition bill. |
| 3:40:49 | Spend the next two stages in port. | Partial | `fleet.rs:486–493` takes the larger of two stages after firing or two per stage spent at sea. Longer deployments can require more rest. This abstraction does not grant infinite land supplies. |
| 3:41:08 | Repairs occur in E2. | Match | `fleet.rs:440–500` applies port repair after station decisions and before the chariot raid. |
| 3:41:16 | Axis shore-based aircraft and artillery can strike naval targets. | Partial | `air-game.js:1104–1118,1278` supports fleet bombing and torpedoes. `combat/plots.rs:49–60` does not allow a ship as an ordinary land barrage target. |
| 3:41:20 | San Giorgio can fire on CW ships. | Missing | `blockship.rs:1–7` expressly excludes §30.39. `combat/plots.rs:294–317` uses the land target filter. |
| 3:41:28 | Damage reduces gun strength point for point. | Match | `fleet.rs:109–120` subtracts damage from base guns, with AA reduced proportionally. `land/combined.patch:792–802` applies Combined hits and removes sunk vessels. |
| 3:41:37 | Damaged ships bombard less effectively. | Match | `fleet.rs::current_ratings` supplies remaining guns. `test-campaign.mjs:120` checks Combined effects against actual ratings. |
| 3:41:44 | Below half gun strength forces repair in port. | Match | `fleet.rs:122–124,309` uses strictly below half as the no-sailing threshold. Zero guns removes the vessel. |
| 3:41:51 | One point repaired per six consecutive stages in port. | Match | `fleet.rs:440–458` increments consecutive repair time and restores one gun per six. Sailing breaks the run. |
| 3:41:59 | EJ.1 corrects a 100-hex move allowance to a 100-sea-hex operating radius from Alexandria. | Partial | `fleet.rs:149–214` uses sea reachability and the Bxx29 western limit under R-019. It does not test every route numerically against 100. |
| 3:42:07 | Chariot raids provide an attack on ships at anchor. | Match | `chariot_raid.rs:108–134` damages vessels in Alexandria. The historical discussion of swimmers, harbour obstacles, salvage and individual crews supplies no additional player actions. |
| 3:46:49 | Raid terminology. | Context | EJ.2 concerns the origin of the English name. It does not alter the procedure. |
| 3:47:20 | The author clarifies that the historical ships were later salvaged and repaired. | Context | Historical clarification only. The game removes ships reduced to zero guns and repairs surviving vessels. |
| 3:48:58 | Axis may plan a raid on Alexandria from July 1941. | Match | `chariot_raid.rs:24–29,49–82` checks month, side, campaign, fleet and phase C eligibility. |
| 3:49:05 | Plan two weeks ahead, execute seven stages after planning. | Match | `chariot_raid.rs:24,108–114` compares absolute stage ordinals with a delay of seven. This operational count is the precise timing rule used. |
| 3:49:12 | Reveal and resolve in land-support air mission completion. | Conflict | `fleet.rs:498–500` calls the raid at the **close of E**, before the Combined air phase queued in `campaign.js:246`. The plan is private until resolution. |
| 3:49:12 | Roll once on §30.46, then roll the indicated number of damage dice. | Match | `chariot_raid.rs:117–134` and `chariot-raid.json` use 3 dice on 1, 2 on 2–3, 1 on 4–5 and zero on 6. The sum is the damage budget. |
| 3:49:23 | Axis chooses how to allocate the damage among ships there. | Conflict | `fleet.rs:409–436` allocates one point at a time to the ship with the most guns remaining, using ID to break ties. The player cannot distribute the hits. |
| 3:49:30 | Only one attempt is allowed. | Match | `chariot_raid.rs:49–82,124–128` rejects a second plan and records the raid as made even when damage is zero. |

## Reproducing the checks

Run from the game directory with Node.js. Both commands passed. The first uses the shipped game runtime and makes legal orders in throwaway games. Several assertions deliberately pin observed discrepancies. The second runs the existing five suites, including regression cases cited in the tables.

```sh
node audit/check-organization.mjs
node --test --test-reporter=dot test-air-game.mjs test-logistics-game.mjs test-production-game.mjs test-convoy-game.mjs test-campaign.mjs
```

The probe compares campaign and opening deployments, checks fleet and port records, validates production dates and training durations, and plays through the first phase C into air. Its actual weather roll was 41, hot. The video’s 21 example is evaluated against the corrected chart. Rust test references identify relevant cases read in source. These commands do not run the Rust suite or play a full campaign to adjudication.
