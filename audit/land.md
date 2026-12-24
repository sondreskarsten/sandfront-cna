# Ground operations and combat

English automatic captions 2137–3030 inclusive, from 4:32:31 through the cue starting at 6:27:38. Real counters are relocated, extra trucks assumed and dice sometimes selected for illustration. Example arithmetic and the standard opening are separate checks. Production stories, travel, banter, history and recaps without new rules are excluded. The time marks the start of a relevant caption.

Bare Rust files are in crates/cna-game/src of the patched engine described in [BUILD.md](../BUILD.md). The prefix rules/ denotes crates/cna-rules/src. Table filenames refer to vendor/cna/data/tables. A conflict can reflect a video or recognition error. Findings are source checks except where a probe is named. Run `node --test audit/check-land.mjs` for the combined checks on the shipped WASM and JavaScript. The probes run in memory on Graziani's Offensive, seed 7.

- O checks the opening forces, terrain, transport and breakdown tables. R tests reserve designation and release.
- C follows 84 accepted orders and also tries a rejected HQ position and a forked retreat. Its actual battle at C3922 differs from the video. It checks the withdrawal and cohesion consequences without changing the deployed game.
- B checks weapon ratings, pricing and the illustrated barrage and anti-armour rolls. D checks the default rulings, morale and +2 assault chart. Dice lookups are conditional calculations, not a replay of the narrated battle.

## Sequence and the two example forces

| Time | Video mechanic | Status | Sandfront evidence |
| --- | --- | --- | --- |
| 4:35:10 | The phasing player selects reserves before movement and combat. | Match | reserve.rs:20 checks own on-map combat units and HQs. The engine calls this F and the next phase G, one letter earlier than the full sequence. Probe R. |
| 4:35:45 | Movement, breakdown, six combat steps, then reserve release. | Partial | cycle.rs:321 and combat/segment.rs:71 preserve combat order. movement.rs:928 checks breakdown at movement stops. Probe C. |
| 4:36:32 | Each stage permits successive complete movement and combat cycles. | Match | cycle.rs:321–371 allows another movement segment from reserve release, or passing. Unresolved attacks block exit in combat/segment.rs:330. Empty steps can skip. |
| 4:38:41 | The demonstration relocates real opening counters. | Context | Probe O locates 1 RTR at C3520 and the 1st Libyan HQ at C4020. The example positions are not a selectable scenario. |
| 4:39:20 | 1 KRRC, 3 Coldstream, 4 RHA and 7 Medium count as battalions despite names. | Match | Probe O checks each equivalent field. |
| 4:39:56 | 3 RHA is an anti-tank company. | Conflict | Probe O gives a battalion equivalent with six 2-pounder TOE. The anti-tank role agrees. |
| 4:40:28 | 1 RTR brings seven A9 cruiser points. | Match | Probe O checks weapons and TOE. |
| 4:40:43 | 1st Libyan fields two regimental groups, six infantry battalions, artillery and AT support. | Match | Probe O traces parent IDs, six five-point infantry battalions, one artillery regiment and one AT company. |
| 4:40:59 | XXI light tank battalion lends nine CV33 points. | Partial | Probe O verifies nine CV33s. Attachment is hypothetical here. attachment.rs:179 and limits.rs:51 restrict transfers. |
| 4:41:19 | Full supplies and motorization at C3824 and C3922. | Context | Both hexes are clear. Readiness is assumed. Probe O checks the example map links. |

## Stacking and capability

| Time | Video mechanic | Status | Sandfront evidence |
| --- | --- | --- | --- |
| 4:41:47 | Size and terrain determine stacking. Clear holds six points. | Match | rules/stacking.rs:9, cycle.rs:104–154 and terrain-effects.json:27 allow six independent ordinary battalions. |
| 4:42:41 | Unfinished roads act as tracks until completed. | Match | rules/movement.rs:91–100 and built.rs distinguish finished links. Probe O checks the example edges. |
| 4:43:23 | Road or track traffic has a simultaneous five-point ceiling including trucks. | Missing | Printed in terrain-effects.json:18,39. cycle.rs:143–168 checks underlying terrain at stops. movement.rs:516 has no shared five-point limit. |
| 4:43:45 | Ordinary transit may exceed capacity. The end position must fit before combat. | Match | cycle.rs:168,290 checks final occupancy including special setup allowances. |
| 4:44:42 | Off-road markers let a six-point stack forgo the lane benefit. | Missing | No off-road march choice in order.rs. rules/movement.rs:91 picks the mode from the link and weather. |
| 4:45:42 | An HQ can group a division and its attachment for five points. | Partial | cycle.rs:45–138 groups co-located attachments. An empty HQ costs zero. Subordinate organization drives the two- or five-point count without checking full divisional strength. |
| 4:46:17 | Elevation edges do not change clear-hex stacking at C3922. | Match | C3922 is clear. Map edges include slope and escarpment. The caption also says ridge but map/hexsides.json has no ridge there. Probe O. |
| 4:46:31 | Units can move or stay. Terrain, ZOC, CP, fuel and breakdown constrain them. | Match | movement.rs:212,369,516,759 and campaign.js:406. Probes C and R. |
| 4:47:33 | Movement, firing and engineering consume a stage CP allowance. | Match | movement.rs:86,653, combat/cp.rs:33 and works-game.js charge activities. The toilet joke describes no order. |
| 4:48:06 | Patrol, poisoning wells and changes of attachment also cost CP. | Match | patrol.rs, logistics-game.js:1854 and attachment.rs:144–179. Assigned and nonassigned transfers differ. |
| 4:48:23 | Exceeding CPA can cost cohesion but does not remove supply requirements. | Match | movement.rs:653–668 charges whole excess points. campaign.js:160–192 and test-accounting.mjs constrain fuel and rounds separately. |
| 4:49:04 | Foot/motor costs are mountain 4/6, major city 1/½ and clear 2/2. | Match | terrain-effects.json:27,32,35 and rules/movement.rs:125. Probe O checks table pairs. |
| 4:49:54 | Road supersedes terrain. Track halves it. Two clear track steps cost two CP. | Match | rules/movement.rs:190–196 prices entry, with edge and weather exceptions. Probe C checks two one-CP steps. |
| 4:50:27 | The slowest attached infantry caps the HQ at CPA 10. | Match | movement.rs:86–123 recursively takes the lowest positive attached allowance. Each piece pays the highest step price. Probe O checks infantry CPA. |
| 4:51:13 | Ten light and fifteen medium trucks cannot motorize thirty infantry TOE. | Match | Probe O verifies the initial assignment and capacity for at most twenty infantry TOE before cargo. |
| 4:51:54 | Tanks need no lift. Artillery has integral transport consuming fuel and water. | Partial | logistics-game.js:59–77,140 rates integral vehicles. organisation.rs selects carriable classes. No explicit permanent truck counter per battery. |
| 4:52:19 | The presenter assumes AT and AA pieces may require trucks and flags uncertain capacity. | Unclear | Creator’s 4:52:54 correction leaves AT capacity open. logistics-game.js:1898 assigns one eligible gun point per medium/heavy truck. Probe O finds no carriable flag for this AT company. |
| 4:53:01 | Fifteen heavies lift thirty infantry TOE. Two mediums carry two gun points. | Partial | Heavy capacity is two. logistics-game.js:1929 rounds per rider. Six separate five-point battalions need eighteen heavies. AT eligibility is also uncertain. |
| 4:53:18 | Motorization raises the formation minimum to 15. | Partial | movement.rs:95–123,172 and logistics-game.js:1902 support actual riding rates. The narrated assignment is not reproduced. |
| 4:53:38 | Each unit carries one salvo. Additional rounds require transport. | Partial | logistics-game.js:87,145 computes ammunition from TOE and highest shot rate. Local dumps and truck loads can supplement it. |
| 4:53:47 | The example varies between 20 and 15 mediums, ending with 13 carrying 64 ammo. | Conflict | Creator corrects 20 to 15 at 4:53:55. After assigning two, thirteen mediums hold 52 ammunition at four each. Probe O. |
| 4:54:03 | Twenty light trucks carry 300 fuel, 40 stores and 280 water. | Match | At 50, 6 and 40 per point, separate loads require 6 + 7 + 7 trucks. truck-characteristics.json, probe O. |
| 4:54:30 | After two steps, 13 of 15 CP remain, enough for a five-CP assault. | Partial | Arithmetic works given assumed lift. combat/assault.rs:1585 charges five for assault, two for a probe. combat/cp.rs accounts for previous charges. |
| 4:55:13 | Tanks cannot freely cross major rivers. | Match | rules/movement.rs:256 requires a road or railway for vehicles. |
| 4:55:28 | The caption gives a universal ten CP wadi surcharge with rain blocking passage. | Conflict | terrain-effects.json:46 gives +1 foot or +4 motor. rules/movement.rs:245 halves track costs and allows rain crossing by road for +2. Possible ASR error. |
| 4:55:35 | Wadi Natrun is treated as a salt marsh. | Unclear | Movement reads mapped terrain. No unambiguous name match in map/places.json or individual hex identified by the caption. |
| 4:56:02 | Slopes, ridges and escarpments alter movement and fire by direction. | Match | rules/movement.rs:212–244 and combat/terrain.rs apply direction and link exceptions. The high-ground joke is not a guaranteed outcome. |

## Repeated movement, reserves, fuel and control

| Time | Video mechanic | Status | Sandfront evidence |
| --- | --- | --- | --- |
| 4:56:59 | A repeat normally requires ending within two hexes of the enemy. | Match | movement.rs:251 checks the last movement segment against enemy combat units, not the end of an entire game-turn. |
| 4:57:21 | A march beyond CPA could in theory reach Cairo immediately, then the narrator qualifies it. | Context | Not a free win. movement.rs:331 bars collapsed units. Fuel, breakdown and ZOC intervene. campaign.rs:automatic_win also tests control and supply. |
| 4:58:19 | The phasing player repeats before control passes to the other side. | Match | cycle.rs:321–371 keeps the same player across cycles. reaction.rs:115 and sealed combat create intervening decisions. |
| 5:00:10 | Released reserves bypass the two-hex requirement on the next move. | Match | reserve.rs:69, movement.rs:251 and the regression at reserve.rs:387. Probe R reopens movement. |
| 5:00:51 | All start in Reserve I. Unreleased units flip to II at first release. | Match | reserve.rs:20,131. Probe R designates two, releases one and verifies both resulting states. |
| 5:01:23 | A released Reserve I cannot voluntarily overrun CPA. Forced retreats are different. | Match | reserve.rs:175 and movement.rs police voluntary movement. combat/retreat.rs handles compelled movement and excess CP. |
| 5:01:41 | Only one offensive close assault after release. | Match | combat/segment.rs:298,724 records and checks prior participation. |
| 5:01:53 | Reserve II halves allowance and charges one disorganization point for entering combat. | Match | reserve.rs:175 and combat/segment.rs:165,753 cover the reduced ceiling and voluntary combat. Leg infantry have a five-CP exception. |
| 5:03:13 | CV33 consumes one fuel per TOE per started five movement CP. Two CP for nine points costs nine. | Match | logistics-game.js:59,100 rates weapons and cumulative movement. Probe O checks rate. test-accounting.mjs exercises split moves. |
| 5:03:47 | A vehicle spends its carried tank first before drawing from trucks. | Conflict | logistics-game.js:253 consumes local dump first, then attached cargo, then participant holdings. |
| 5:04:02 | CPA × rate ÷ 5 gives five fuel per CV33 and four after the move. | Conflict | Probe O finds weapon CPA 25 but XXI counter CPA 30. logistics-game.js:145 uses the unit figure, giving 54 initial fuel for nine points instead of 45. |
| 5:04:27 | Truck capacity 8 light, 6 medium or heavy. Each burns one per block. | Match | truck-characteristics.json and logistics-game.js:221. Probe O checks capacity and rates. |
| 5:04:49 | Vehicle transfers wait for a later phase. Trucks may use own cargo. Emergency siphoning exists. | Partial | campaign.js:523–528 can spend attached cargo on movement immediately. logistics-game.js:1946–1971 offers deliberate transfers from wrecks and other units. |
| 5:05:13 | Foot infantry do not carry gasoline. | Match | logistics-game.js:59–76,145 gives ordinary unmounted infantry zero engine rate and tank capacity. |
| 5:05:41 | Entering a hostile ZOC stops movement. Leaving later costs CP. | Match | movement.rs:481–519,735 applies contact and disengagement with exceptions for friendly combat presence. Probe C sees a ZOC interruption. |
| 5:06:13 | A stack with at least one stacking point generally projects a ZOC. | Conflict | rules/zoc.rs:7–14 requires more than one combat SP and at least ten raw defense. zoc.rs:39–77 excludes ineligible pieces. |
| 5:06:31 | Phasing troops under enemy control must attack or hold off by barrage, otherwise retreat three hexes. | Partial | combat/assault.rs:1667–1707 checks eligible unpinned non-gun combat troops and declared sources. A qualifying probe can also hold off. Failure orders the three-hex retreat. |
| 5:06:54 | Control does not reach every bordering hex or sea. | Match | zoc.rs:77–110 and rules/zoc.rs:18 filter terrain and edges. |
| 5:07:13 | A later repeat can break contact and fall back. | Match | movement.rs:735 charges break-off, subject to legal path and remaining eligibility. |
| 5:07:21 | Before battle, the defender may make a reaction move, paying movement without the usual disengagement charge. | Match | reaction.rs:1–9,115,219 offers eligible motorized units a choice. Rommel has an exception. Probe C observes the offer. |
| 5:08:01 | Contact at movement start differs from engagement following assault. | Partial | zoc.rs:266 computes contact. combat/assault.rs applies engagement by result, not every assault. Probe C sees engagement. |
| 5:08:09 | Reaction differs from retreat before assault. Both can withdraw a force. | Match | reaction.rs:115 and combat/retreat.rs have separate triggers, paths and costs. |
| 5:08:20 | Repeated reactions depend on prior ZOC and relative CPA. A fast vanguard can pin slower units. | Match | reaction.rs:24–107 requires declared assault, six extra CPA and size eligibility for speed pinning. Prior control, contact and Reserve II can bar reactions. |

## Rail, mechanical attrition and recovery

| Time | Video mechanic | Status | Sandfront evidence |
| --- | --- | --- | --- |
| 5:09:15 | The Benghazi railway is unusable. The operational route runs west from Alexandria. | Match | rail.rs:51–78 restricts use to the Matruh route and its westward extensions. Delta branches also excluded. |
| 5:10:08 | Unfinished rail toward Tobruk can be extended but gives no track bonus. No free railway building elsewhere. | Match | works-game.js:140 and operations.rs:164 restrict the extension edge. rules/movement.rs:91 ignores an unfinished railway for track pricing. |
| 5:10:33 | Only the two New Zealand railway companies extend the line. Other engineers can restore damaged links. | Partial | works-game.js:11,140 restricts extension crews. Repair permits other engineers but excludes Axis HQs. test-operations.mjs exercises repair and extension. |
| 5:10:56 | Rail transfer occurs later and can span the available line in one direction. | Match | rail.rs and logistics-game.js:1732–1771 use separate rail orders, connected segments and direction limits. |
| 5:11:21 | Two stacking points at a time. No leapfrogging rail traffic. Opposite directions can coexist. | Partial | rail.rs:24,408,550 checks SP and logistics-game.js:1762 checks direction. Train allocations abstract traffic rather than modeling a queue of blocking trains. |
| 5:12:01 | Axis can use a captured railway under the later exception to Commonwealth-only use. | Match | logistics-game.js:1744–1756 supports Axis freight on a controlled segment with rolling stock. This does not confer all Commonwealth troop movement. |
| 5:12:44 | Rolling stock has to travel by naval convoy from Europe. | Conflict | logistics-game.js:1749–1751 purchases 300 tons of capacity for 250 stores and 100 fuel at the line. No intervening sea passage. |
| 5:13:53 | Breakdown applies to trucks, tanks, armored reconnaissance and SP guns but spares motorcycles. | Match | breakdown.rs:52,265 and logistics-game.js:1165 split vehicle groups and trucks. Probe C observes actual CV33 failures. |
| 5:14:14 | Breakdown points accumulate with movement and persist through repeated cycles of the stage. | Match | breakdown.rs:64,265 and logistics-game.js:1165 accumulate BP. Stage boundaries reset the running total. |
| 5:14:27 | Check after each move. | Partial | rules/breakdown.rs:99 requires over three points AND a higher unshifted column than at the previous check. The truck test uses a shifted column. |
| 5:15:05 | BAR shifts a sequential two-dice table. CV33 is two columns right. | Match | rules/breakdown.rs:68,79 and weapon-systems.json. Probe O confirms the rating. |
| 5:15:35 | Two clear track hexes add four BP. Up to three needs no check. | Match | rules/breakdown.rs:23,99 and terrain-effects.json. Probe O recomputes 2 × 4 ÷ 2. |
| 5:16:36 | Heat shifts right, rain treats roads as tracks and sandstorms shift for heavy exposure. | Partial | rules/breakdown.rs:17,58 and breakdown.rs:100 use at least half the move’s CP in storm conditions. A general half-CPA stage rule would differ. |
| 5:17:04 | Roll 33 at four BP and 2R causes 10%. Nine tanks lose one. A 25% result loses three. | Match | Probe O reads the 21–30 column. rules/breakdown.rs:90 rounds up except a lone point at 10%. This is a lookup, not a forced roll. |
| 5:17:46 | Light trucks add one BP per off-road hex. Six or four BP with a 2L shift leaves no risk. | Match | truck-characteristics.json and logistics-game.js:1165 below the first live column. The extra also applies to qualifying hexsides. |
| 5:18:25 | Broken vehicles leave the fighting strength and are tracked by type and position for towing. | Match | breakdown.rs:265 and repair.rs:76 track wrecks. Probe C verifies losses from the moved formation. |
| 5:19:07 | Enemy can capture disabled and destroyed equipment and reuse repaired points. | Match | breakdown.rs:206, destroyed.rs:152, repair.rs:281 and captured.rs enforce capture eligibility and conversion. |
| 5:19:27 | Broken tanks can get field repairs. Destroyed tanks require workshops. | Match | repair.rs:48,149 and destroyed.rs:225,270 separate the procedures. Field repairs also cover some other vehicle types. |
| 5:19:41 | Major facilities at Tripoli, Tobruk, Alexandria and Cairo. Field construction adds temporary workshops. | Partial | facility.rs:48–97 uses scenario overrides, major Egyptian facilities and controlled Tobruk. Tripoli box wrecks are not modeled. Temporary sites come from combined support. |
| 5:19:48 | Repaired vehicles enter type-specific replacements, sparing inbound convoy tonnage. | Match | repair.rs:281 credits matching types with an assigned wreck exception. production-game.js:106–111 accounts for transported replacements. |
| 5:20:19 | Repair depends on die, vehicle, site and supplies. Fractions round up, ignoring 10% for a singleton. | Match | vehicle-repair.json, facility.rs:210, repair.rs:149 and logistics-game.js:2046. Some vehicle types recover a fixed count instead. |
| 5:20:48 | A temporary facility needs four or less to recover one CV33. | Match | Probe O confirms 4 yields 25% and 5–6 yield the ignored 10% before modifiers. |
| 5:21:00 | Three Commonwealth delivery groups and a German-only mobile repair squad have special powers. | Missing | facility.rs:48 enumerates sites and land/NOT_SIMULATED.md:206 excludes §22.6 mobile tank delivery procedures. |
| 5:21:24 | Italian and German repairs and captured equipment use distinct categories. | Partial | destroyed.rs:270 distinguishes Italian tank results. repair.rs:281 tracks type and captured status. Mobile national repair restrictions remain absent. |
| 5:21:31 | Repairs wait until after combat. | Match | campaign.js:248 inserts truck repair at the engine repair phase, after combat. The reduced engine alphabet labels it K. |

## Positions, targets and barrage

| Time | Video mechanic | Status | Sandfront evidence |
| --- | --- | --- | --- |
| 5:22:20 | Positions, barrage, pre-assault retreat, assignments, anti-armour and close assault run in order. | Match | Probe C follows the visible steps. combat/assault.rs:269 resolves anti-armour automatically after assignments. |
| 5:23:19 | After combat comes reserve release and possible renewed movement and combat. | Match | Probes C and R reach release and reopen movement. |
| 5:23:34 | Both sides secretly choose gun positions for this combat. | Partial | combat/mod.rs:29 and combat/plots.rs:64–90 seal one decision per side. Only combat counters can go forward, excluding the two gun HQs here. |
| 5:24:05 | Both positions can barrage. Only forward guns fight in later steps. | Match | combat/plots.rs:97 checks a barrage rating without checking position. may_commit at 468–505 excludes back guns from both later roles. |
| 5:24:28 | Rear guns roll separately even in a single stack. | Partial | combat/plots.rs:219–250 forces distinct targets for rear guns in one hex and one target per rear gun. They cannot separately attack the same target from there. |
| 5:24:44 | Forward guns coordinate across hexes adjacent to the target. | Match | combat/plots.rs:112 checks adjacency. combat/barrage.rs:70 pools by target across eligible firing hexes. |
| 5:24:52 | Italian guns coordinate only from the same hex. | Match | combat/barrage.rs:70 keys fire by origin hex for Italians even when forward. |
| 5:25:10 | Forward guns risk losses even if they sit out close assault. Rear guns are safer unless overrun. | Partial | combat/assault.rs:1473 exposes forward guns in attack hexes. Back guns can still be independently barraged under combat/plots.rs:49. |
| 5:25:53 | Positions persist through that combat. | Match | combat/mod.rs:29 and combat/plots.rs:64 set the list once. Later assignments consume that list. |
| 5:26:09 | Regimental HQs can use integral guns like other forward guns. | Conflict | combat/strength.rs:282 classes an all-gun HQ as guns. combat/plots.rs:79 requires kind Combat to go forward. Probe C confirms rejection under §12.1x for the first regimental HQ. It may barrage from the rear. |
| 5:26:28 | An HQ can lose its guns and remain as a command counter. | Conflict | combat/losses.rs:127–145 eliminates a counter at zero TOE without an HQ exception. Each of these HQs has just one gun TOE. |
| 5:26:42 | Six 75/27s, two 47/32s and one 65/17 in each of two Italian HQs. | Match | Probe B checks all four counters. |
| 5:27:24 | Versions of the 75/27 are abstracted into a single weapon line. | Match | weapon-systems.json and combat/strength.rs:152 resolve the listed gun by nation and name. The 75/27 rating depends on the turn. |
| 5:27:33 | Bring eight barrage TOE forward and the AT company alongside. | Conflict | combat/plots.rs:79,220 prevents the HQs going forward or sharing the regiment's target. |
| 5:27:49 | 7 Medium has six 60-pounders, 4 RHA six 18/25-pounders and 3 RHA six 2-pounders. | Match | Probe B checks all three batteries. |
| 5:28:21 | A 60-pounder has twice the barrage rating of a 75/27. | Match | Probe B compares 12 with 6 in weapon-systems.json. |
| 5:28:38 | Players normally lack full enemy rosters. | Partial | blind.rs:59,143 hides target identity in blind orders. Both rosters remain available in a local save and the game view used by probe O. |
| 5:28:45 | Britain keeps artillery back and AT guns forward. | Match | combat/plots.rs:64,79 permits a forward list containing just 3 RHA. Other guns default to back. |
| 5:29:24 | Both players secretly plot, spend ammunition and resolve fire. | Match | Probe C observes sealed plots and fire. campaign.js:476–499 checks payment and combat/barrage.rs:34 resolves after both plots. |
| 5:29:45 | Announce truthful counts by class with exceptions. | Match | blind.rs:59–93 groups eligible unknown units by hex and class, including dummy tanks. Known units are named separately. |
| 5:30:00 | Trucks are not primary unit targets. | Match | combat/plots.rs:49 accepts combat counters and qualifying HQs. logistics-game.js:372 handles collateral. |
| 5:30:17 | Six British targets comprise two infantry, three guns and one armoured unit, numbered by class. | Match | Probes O and B, combat/strength.rs:126,161 and blind.rs:59 given the example stack without prior identification or dummies. |
| 5:30:40 | Twelve Italian counters include nine non-HQ units and three HQs. | Match | Probes O and B count six infantry, two specialists and the added XXI tanks alongside division and two regiment HQs. |
| 5:30:56 | Exclude empty counters and administrative HQs. HQs with usable guns count. | Match | combat/plots.rs:49–61 requires positive TOE and, for HQs, a plain assault rating on at least one part. |
| 5:31:53 | Six infantry, four guns and one armoured unit remain as Italian targets. | Match | combat/strength.rs:153–168 classes both integral guns as guns. The administrative HQ drops out under combat/plots.rs:49. |
| 5:32:15 | Patrol or prior fighting can allow aimed fire on a named target. | Match | blind.rs:121,143,186 accepts identified enemies. Patrol and close assault provide identification. |
| 5:33:52 | The presenter disputes the original and corrected mathematical operators in §11.32. | Context | The audit checks the interpretation used in the demonstration. The printing history is outside the simulation. |
| 5:34:31 | Multiply strength by rating and divide by ten, rounding to nearest. | Match | combat/strength.rs:190,255 computes raw strength. rules/strength.rs:11 rounds halves upward with 0–4 raw yielding zero. |
| 5:35:26 | An annotation casts doubt on whether a brigade needs an attached HQ to count in a division. | Unclear | No definite override is adopted. combat/assault.rs:560–608 follows the attached-HQ requirement for size. |
| 5:36:45 | Neither AT gun can barrage. A JJ regiment's 12-point limit does not give it 12 guns. | Match | Probe B checks both AT weapons and six guns. combat/plots.rs:97,205 checks barrage strength and current TOE. |
| 5:37:02 | A barrage does not by itself prevent close assault. | Match | combat/plots.rs:468 checks pins, withdrawal, cohesion, TOE and position. Ammunition is separate under campaign.js:476. |
| 5:37:18 | Six 75/27s at 6 give 36 raw and 4 actual. | Match | Probe B, combat/barrage.rs:73–109 and rules/strength.rs:11. |
| 5:37:34 | Add ten raw for the two 65/17s before rounding, yielding 46 raw and 5 actual. | Conflict | Probe B verifies the arithmetic. combat/plots.rs:79,219 prohibits pooling these HQ guns as played. |
| 5:37:57 | Split forward fire by assigning TOE across targets before conversion. | Match | combat/plots.rs:197–249 checks totals against TOE. combat/barrage.rs:72 computes raw points per allocation, then pools by target. |
| 5:38:30 | Separate British attacks yield 72 raw → 7 and 48 raw → 5. | Match | Probe B verifies both weapons and arithmetic. combat/plots.rs:219 requires distinct targets for these rear units. |
| 5:39:19 | Illustrative numbered targets resolve to 1 KRRC and IX and X Libyan battalions. | Context | blind.rs:59 uses seeded numbering. Deployment and seed can change identities. |
| 5:39:42 | Sequential dice 62 at 5 and 46 at 7 pin infantry. 32 at 5 misses. | Match | Probe B checks all three unshifted barrage-results.json cells. combat/barrage.rs:121 reads sequential dice. |
| 5:40:13 | A pin lasts for the rest of combat. | Match | combat/mod.rs:93 holds pinned IDs for the segment. |
| 5:40:25 | An air pin has distinct restrictions. | Match | campaign.js:160–184,423,486,517 applies air restrictions separately from ground pins in combat/plots.rs:481. |
| 5:40:54 | Pinned troops cannot withdraw before assault or add assault strength, but can suffer losses. | Match | combat/retreat.rs:127 and combat/plots.rs:481 reject the actions. combat/assault.rs:150–184 includes pinned defenders in loss shares. |
| 5:41:38 | Some barrages take one or two TOE and pin before assault. | Match | combat/barrage.rs:121–142 and barrage-results.json apply this to infantry and armour with exceptions for guns and pin-immune sites. |
| 5:42:09 | Barrage on motorised infantry triggers a separate truck roll even without infantry losses. | Match | logistics-game.js:372–406 checks each positive-strength barrage against attached trucks. |
| 5:42:33 | Also lose one truck point per lost infantry TOE aboard. | Match | logistics-game.js:389–402 caps additional losses by remaining trucks and infantry. |
| 5:42:50 | Carried ammunition covers one barrage at four per firing TOE. | Partial | logistics-game.js:79–95,119,145 sets a maximum shot allowance and role charge. Probe B finds 24 in a six-gun battery but only 1 in each gun HQ. |
| 5:43:12 | Estimate a little over 24 Italian points, roughly 96 tons, and 48 British points. | Partial | Probe B and logistics-game.js:128 price 24 for the Italian regiment, 32 including both HQs and 48 for Britain. The estimate covers only 24 at four tons each. |
| 5:43:35 | Terrain and fortifications can shift barrage columns. Clear ground has no intrinsic shift. | Match | combat/barrage.rs:115, combat/terrain.rs:27,38,62 and rules/barrage.rs:10 combine terrain, fortification and side effects. |

## Withdrawal, assignments, probes and anti-armour fire

| Time | Video mechanic | Status | Sandfront evidence |
| --- | --- | --- | --- |
| 5:44:00 | Non-phasing units may withdraw before assault unless pinned or collapsed. | Match | combat/retreat.rs:27,119 checks the withdrawing stack and pays for its path. Probe C reaches this window. |
| 5:44:42 | Other troops can leave a pinned battalion behind. | Partial | combat/retreat.rs:32,119 tests selected movers individually. attachment.rs:110 permits reorganisation only in organisation or own movement. |
| 5:45:21 | The corrected pin applies to the individual battalion only. | Match | combat/barrage.rs:132 records the victim's ID without propagating to a parent. |
| 5:45:46 | Can an attached battalion detach during withdrawal as during reaction? | Unclear | The presenter leaves this unresolved. attachment.rs:110 excludes a distinct detachment order during either reaction or withdrawal. |
| 5:47:18 | The presenter would sacrifice the pinned unit if necessary. | Context | A discretionary decision, with no compulsory loss simply for its peers withdrawing. |
| 5:47:40 | Secretly allocate strengths to anti-armour and assault. Resolve anti-armour first. | Match | combat/mod.rs:29, combat/plots.rs:341 and combat/assault.rs:269,904. Probe C observes assignment and assault. |
| 5:47:55 | Only rated weapons fire against protected vehicles. | Match | combat/plots.rs:373 and combat/assault.rs:269,505 check positive fire and absorb damage by protection. |
| 5:48:31 | Earlier losses weaken units before carrying out assault assignments. | Match | combat/assault.rs:58,118,191 limits allocations to surviving TOE after anti-armour losses. |
| 5:48:46 | Remove five pinned infantry from 30. Two AT and eight tank points remain after breakdown. | Match | Probe O checks 30, 2 and 9 initially. combat/plots.rs:481 excludes the pinned five. One breakdown leaves eight. |
| 5:49:17 | German 88s have both AA and AT ratings. | Match | weapon-systems.json heavy 88mm Flak lists AA 3 and anti-armour 13. combat/strength.rs:168 reads the turn-specific AT value. |
| 5:49:26 | The 65/17 has no AT effect. The 75/27 changes from zero to two on turn 63. | Match | Probe B checks weapon-systems.json including the before-turn condition. combat/strength.rs:168,210 reads the game turn. |
| 5:50:05 | Ammunition or model change suggested as the reason for the increase. | Unclear | The [creator's HEAT note](creator-corrections.md) points to 5:43:49 during the barrage discussion. The turn switch is encoded, the historical cause is undetermined. |
| 5:50:45 | Forward artillery may decline assault to conserve ammunition. | Match | combat/plots.rs:341 allows omissions. campaign.js:476–499 charges the additional allocations. |
| 5:51:09 | Disregard the supply consequences for this example. | Context | An illustrative waiver. campaign.js:487–495 still checks supplies and spends ammunition in Combined operations. |
| 5:51:33 | Pinning leaves six of twelve British infantry, supported by seven A9s and six AT points. | Match | Probes O and B and combat/plots.rs:481 support these conditional counts. |
| 5:51:57 | Rear artillery sits out further direct combat unless overrun. | Match | combat/plots.rs:502 rejects back guns and combat/assault.rs:1547 includes them for vulnerability on overrun. |
| 5:52:07 | A unit may split whole TOE between anti-armour and close assault. | Match | combat/plots.rs:348–377 sums positive integer allocations across roles and rejects overcommitment. |
| 5:52:27 | Example infantry lacks AT fire. Both AT guns could assault but are assigned against tanks. | Match | unit-characteristics.json codes X and P and weapon-systems.json 2-pounder and 47/32. combat/plots.rs:373 rejects zero AT strength. |
| 5:52:42 | A9s could shoot at tanks instead of reinforcing the assault. | Match | Probe B checks positive values in both roles. combat/plots.rs:348 limits the combined commitment. |
| 5:53:10 | CV33s have zero AT strength so are switched to assault. | Match | Probe B and combat/plots.rs:373. A zero-strength AT order is rejected. |
| 5:53:34 | Attacker chooses which attacks are probes at assignment. | Partial | combat/assault.rs:645,968 infers probes from allocations. There is no separate per-attack declaration. |
| 5:53:53 | Barrage information informs the decision to probe an otherwise unknown force. | Partial | blind.rs:59,143 masks target IDs in plots. combat/assault.rs:956–967 reveals participants to each side. Full local state is still accessible. |
| 5:54:13 | A probe commits strictly less than half available TOE. | Partial | combat/assault.rs:645 tests twice each unit's largest allocation against its current TOE. At :968 every attacking unit must qualify. This is not an aggregate force test. |
| 5:54:21 | Resolve a probe through ordinary combat, then disclose it. | Match | combat/assault.rs:968,1121,1355 uses the assault calculation and reports the probe flag with the outcome. |
| 5:54:28 | Probes avoid engagement, contact and consequent disengagement costs. | Match | combat/assault.rs:1422–1438 skips both flags on probes and :1601 charges a two-CP assault cost. This does not cancel unrelated movement restrictions. |
| 5:54:50 | Probing can obtain intelligence without relying on patrol. | Match | combat/assault.rs:956–968 identifies both forces before the probe test. Relative reliability is a judgement. |
| 5:54:57 | Italy opts for a full attack after learning one of two infantry battalions is pinned. | Context | A tactical choice. combat/assault.rs:645 would classify full commitments as ordinary assault. |
| 5:55:43 | AT guns have vulnerability instead of protection and cannot themselves absorb AT hits. | Match | Probe B checks both protection fields. combat/assault.rs:505,1503 separates armour damage and gun losses. |
| 5:55:59 | Both forward AT units remain exposed during assault. | Match | combat/assault.rs:1473,1531 includes exposed guns even if previously assigned against armour. |
| 5:56:18 | Both tanks have protection 1. A9 AT and assault are 3 and 3/3, CV33 values 0 and 1/2. | Match | Probe B checks all six attack and defence ratings and both protection values. |
| 5:56:45 | Six 2-pounders at 4 produce 24 raw and 2 actual against eight CV33s. | Match | Probe B checks the intended figures. combat/assault.rs:344,404 converts pooled raw AT fire using rules/strength.rs:11. |
| 5:57:22 | Pool multiple units' raw fire before rounding. | Match | combat/assault.rs:269–344,404 groups attacks and computes actual strength once per pool. |
| 5:57:53 | Terrain can shift the AT column in either direction. | Match | rules/anti_armour.rs:12,30,38 and combat/assault.rs:428 apply the column and shifts. |
| 5:58:03 | At strength 2 the sequential reading 42 deals three damage. | Match | Probe B checks the 41–42 row of anti-armour-results.json. combat/assault.rs:428 reads damage. |
| 5:58:18 | Lose protection points until damage is covered. Eight CV33 TOE fall to five. | Match | combat/assault.rs:505 and combat/losses.rs:216 consume whole TOE until damage is covered. Probe B confirms protection 1. |
| 5:58:34 | The same hit would remove one M14/41 with protection 3, or one even with higher protection. | Match | Probe B verifies 3. combat/losses.rs:216 spends at least one eligible point for positive damage. |
| 5:58:58 | Both attacks are simultaneous. | Match | combat/assault.rs:428–475 collects all rolls before applying losses. |
| 5:59:05 | Two 47/32s at 4 yield eight raw, one actual. Reading 24 leaves the A9s intact. | Match | Probe B checks the 23–24 row at one point. combat/assault.rs:404,428 handles defender fire. |
| 5:59:21 | Three destroyed tanks stay in the hex separately from one breakdown. Recovery by either side is possible. | Match | destroyed.rs:46 records location, nation and type in a distinct marker. destroyed.rs:270 and repair.rs:281 handle recovery and captured equipment. |
| 5:59:53 | After assault and release come convoy movement, Commonwealth operations, repair and patrol. | Partial | Probe C reaches release. campaign.js:248 adds repair and support windows to the reduced land sequence. This ordering assumes Axis moves first. |

## Close-assault strength and combined arms

| Time | Video mechanic | Status | Sandfront evidence |
| --- | --- | --- | --- |
| 6:00:24 | A signed attacker differential indexes casualty rates and possible retreat or capture for both sides. | Match | combat/assault.rs:1121–1196 and rules/close_assault.rs:69,112 select the column and each side's result. Probe C sees assault and retreat. |
| 6:01:34 | Five unpinned infantry battalions, forward guns including HQs and five surviving CV33s attack. | Conflict | combat/plots.rs:79,468 allows the remaining foot, tanks and regiment. Probe C verifies the HQ position restriction. |
| 6:02:11 | Only the Coldstream Guards and A9s defend. Rear artillery, pinned infantry and committed AT guns add nothing. | Match | combat/assault.rs:191–247, combat/plots.rs:348,481,502 apply these restrictions to the illustrated allocations. |
| 6:02:34 | Phasing troops use offensive ratings, opponents defensive ratings. | Match | combat/strength.rs:68 and combat/assault.rs:1121,1240–1257 use the respective ratings. |
| 6:02:48 | Five full X infantry battalions at five each and offence 1 yield 25 raw. | Match | Probes O and B verify the five-TOE strength and unit-characteristics.json rating. |
| 6:03:14 | JJ capacity 12, six actual guns at 1 contribute six. Two HQ guns would add two. | Partial | Probe B verifies the numbers. combat/plots.rs:79 blocks the two HQs' forward position. |
| 6:03:40 | One unit with five CV33 TOE at 1 adds five per the creator correction. | Match | Probe B uses five surviving TOE rather than the starting nine. See [corrections](creator-corrections.md). |
| 6:03:44 | The Axis example sums to 38 raw, rounded to four. | Partial | Probe B verifies the arithmetic. Omitting the ineligible HQs gives 36, still four under rules/strength.rs:11. |
| 6:03:52 | Six defenders at 2 and seven A9s at 3 give 12 + 21 = 33, rounded to three. | Match | Probe B checks raw and rounded strengths before combined arms. |
| 6:04:16 | Without the infantry pin the defenders have 45 raw and round to five. | Match | An extra six times two adds 12 to probe B's 33. rules/strength.rs:11 rounds 45 upward. |
| 6:04:44 | Tank TOE needs at least equal infantry support to avoid a penalty. | Match | combat/assault.rs:1451 computes excess tanks per participating hex. It still permits unsupported tanks. |
| 6:05:01 | Twenty-five infantry support five Italian tanks. Six British infantry leave one of seven tanks unsupported. | Match | combat/assault.rs:1451 counts committed infantry and tanks by TOE in each example hex. |
| 6:05:07 | Subtract one actual strength per started three unsupported TOE. Britain drops from three to two. | Match | combat/assault.rs:1451 rounds excess thirds up and caps the penalty at four. At :1121 it subtracts after conversion with a floor of zero. |
| 6:05:24 | With twelve infantry there is no tank penalty, leaving five. | Match | combat/assault.rs:1451 gives zero for seven tanks supported by twelve infantry. |
| 6:05:39 | An early withdrawal may avoid this unfavourable outcome. | Context | Tactical advice, subject to combat/retreat.rs:119 and the pin restrictions. |

## Morale, cohesion and organisational size

| Time | Video mechanic | Status | Sandfront evidence |
| --- | --- | --- | --- |
| 6:06:13 | Morale represents starting effectiveness, separate from mutable cohesion. | Match | piece.rs:232 stores basic morale. rules/cohesion.rs:15–34 tracks current cohesion and DP independently. |
| 6:06:39 | The 1st Libyan division begins at morale −2. | Match | Probe D verifies the division HQ's opening value. |
| 6:07:08 | Training can raise a parenthesised Commonwealth value. Basic morale otherwise generally stays fixed. | Match | operations.rs:56,296–298 initialises alternate morale and handles training increments. combat/assault.rs:610 computes a temporary adjustment. |
| 6:07:47 | Roll on the morale table using current cohesion before assault resolution. | Match | combat/assault.rs:610–639,1169–1171 rolls sequential dice for each side and applies the difference. Probe C observes a morale roll. |
| 6:07:56 | Morale is bounded by −3 and +3. | Partial | The example basic ratings are within range. combat/assault.rs:639 adds table and leader modifiers without clamping adjusted morale. The captions do not distinguish the two bounds. |
| 6:08:05 | The cohesion table covers −17 or worse to +8 or better. Actual levels can exceed this. | Match | morale-modifier.json and rules/cohesion.rs:8,25,49 allow levels outside the table. The positive cap is +10 and collapse is separate. |
| 6:08:13 | Different pieces in a stack can have different cohesion. | Match | movement.rs:646–665 charges each piece separately. Probe D reads individual levels. |
| 6:08:30 | Mixed formations use the largest unit's cohesion or an average. | Partial | combat/assault.rs:610–626 selects a single piece by printed equivalent. It does not average or use the formation ranking applied to size. |
| 6:08:48 | Winning can raise cohesion. Losses and CP overspending can reduce it. | Partial | combat/assault.rs:1335,1404 and movement.rs:646 apply loss thresholds and excess CP. A forced retreat alone misses the victory award as shown below. |
| 6:08:56 | Rest restores cohesion. | Match | phases.rs:230 and rules/cohesion.rs:10,45 grant five recovery points for a stage without CP expenditure, up to zero. |
| 6:09:04 | Disorganisation from activity applies immediately, even before combat. | Match | movement.rs:664 calls rules/cohesion.rs:25 at expenditure. Probe C observes disorganisation events. |
| 6:09:28 | The example begins at cohesion zero on stage one. | Match | Probe D checks the four relevant opening counters. Subsequent movement can already change this. |
| 6:09:45 | At cohesion zero only extreme dice change morale, by one. The example assumes no change. | Match | Probe D checks morale-modifier.json. 11 adds one, 66 subtracts one, 12–65 are neutral on valid dice. The engine still rolls. |
| 6:10:06 | Four attacking points minus two defending gives a basic +2. | Match | combat/assault.rs:1121–1124 subtracts supported defender strength from supported attacker strength. |
| 6:10:14 | Simply reversing the difference would give −2, but changing sides also changes which ratings apply. | Match | combat/strength.rs:68, combat/assault.rs:1121 applies separate offence and defence. A reversed engagement needs a fresh calculation. |
| 6:10:31 | Uphill attacks and other terrain can change the result. | Match | combat/assault.rs:1126–1140 includes the target hex, mines and crossed hexsides. combat/terrain.rs:141 resolves the direction. |
| 6:10:41 | Only morale and size are assumed to matter for this example. | Context | combat/assault.rs:1125–1171 also tests fuel, pins, absent defence and two-to-one raw strength. A relocated stack can change the applicable shifts. |
| 6:10:49 | Subunits usually use parent morale. A reassigned unit should use the new parent. | Partial | piece.rs:232 stores unit or sheet morale. attachment.rs:145 and combat/assault.rs:610–626 do not replace it from the new HQ at combat. |
| 6:11:05 | The attached XXI tank battalion would use −2 like the 1st Libyan. | Conflict | Probe D finds basic 0 for XXI and −2 for the HQ. combat/assault.rs:624 reads the chosen piece's stored rating. A division-wide −2 is not assured. |
| 6:11:21 | The Coldstream Guards and 1 RTR have +1 and +2 respectively. | Match | Probe D checks both opening values. |
| 6:11:29 | Average equally sized participants and round 1.5 up to +2. | Conflict | combat/assault.rs:611–625 selects one largest equivalent. At :1170 the entire target hex is eligible. Probe C observes 7 Medium selected in a different battle. |
| 6:11:46 | The correction uses Axis −2 and Britain +2, cohesion zero. This shifts four columns toward Britain. | Match | Given those adjusted values combat/assault.rs:1169–1171 adds −2 minus 2. This arithmetic agrees with the [correction](creator-corrections.md) even though selecting the ratings differs. |
| 6:11:54 | Applying that morale shift alone turns basic +2 into −2. | Match | rules/close_assault.rs:135 and close-assault-results.json have consecutive columns from −2 to +2. The implementation applies net shifts together. |
| 6:12:09 | A larger organised formation can gain a column advantage. | Match | combat/assault.rs:564,1157–1168 compares largest formations using assault-size-shifts.json in either direction. |
| 6:12:24 | Severe depletion can reduce a division to shell status. | Match | combat/assault.rs:578–606 checks is_shell and lowers the size rank, including division to brigade. |
| 6:12:31 | Six independent battalions do not become a division just by stacking. Headquarters matter. | Match | combat/assault.rs:578 follows top_formation in the same hex. Independent counters retain their own ranks. |
| 6:13:04 | A full division against battalions gains four columns, cancelling the stated morale penalty. | Match | Probe D checks +4 in assault-size-shifts.json. This requires the illustrative command structure. |
| 6:13:37 | The worked result is +2 to the Axis. | Partial | The arithmetic gives +2 with the stated modifiers. The simulator's leader choice and gun eligibility prevent assuming an identical encounter. Probe D checks the +2 table only. |

## Dice, engagement and withdrawal after assault

| Time | Video mechanic | Status | Sandfront evidence |
| --- | --- | --- | --- |
| 6:13:44 | Both sides roll two dice separately on the same column, using sequential readings for casualty percentages. | Match | combat/assault.rs:1182–1195 generates separate readings. rules/close_assault.rs:112 resolves each on that column. |
| 6:14:02 | Italy rolls 34 at +2 for 5% losses. | Match | Probe D checks the 32–44 attacker interval. |
| 6:14:27 | A poor attack can cost additional prisoners. | Match | rules/close_assault.rs:112 uses the capture_attacker line. combat/assault.rs:1285 processes captures. Probe C observes prisoners taken. |
| 6:14:43 | Engagement makes withdrawal more expensive than ordinary contact. | Match | movement.rs:725 charges 4 CP for engagement, 2 for contact and 0 otherwise. Probe C sees engagement. |
| 6:15:00 | An attacker needs a sum of at least nine to engage at +2. | Match | Probe D verifies 9–12 in close-assault-results.json. |
| 6:15:07 | Use the same dice again as a sum. The 34 reading gives seven and no engagement. | Match | rules/close_assault.rs:112 computes the sum from the casualty reading. Probe D verifies the threshold. |
| 6:15:15 | A defender reading 42 at +2 also loses 5%. | Match | Probe D checks the 41–52 defender interval. |
| 6:15:29 | Defender snake eyes would cost 25% and capture. | Match | Probe D checks the 11 casualty cell and capture at sum two. |
| 6:15:36 | A sum of six avoids capture and orders one hex of retreat. | Match | Probe D verifies defender capture only at two and one hex on 5–7. |
| 6:15:45 | The presenter initially expects an extra disengagement cost if both results occur. | Conflict | combat/assault.rs:1411–1439 gives retreat precedence, agreeing with the [creator correction](creator-corrections.md). No new engagement is created. combat/retreat.rs:330 can still charge pre-existing contact. |
| 6:16:02 | Moving in a forced retreat costs CP and fuel. | Match | combat/retreat.rs:347–355 charges CP. campaign.js:519–531 collects fuel up to available stock on forced movement. Probe C observes movement. |
| 6:16:02 | The defender may stand in place instead of moving. | Match | Probe D confirms ruling R-012 option 2. Probe C passes a one-hex retreat in a fork. Must-attack retreat has stricter rules in combat/retreat.rs:237. |
| 6:16:11 | Refusing or failing one hex costs another 10% of strength. | Conflict | Supplied §15.82 charges an extra 10% per missing hex outside major-city exemptions. Probe C passes a one-hex order at 29 raw with no loss. combat/retreat.rs:276–281 measures distance from the attackers, already one hex. Only a remaining shortfall costs 10% of raw per hex at :392–411. |
| 6:16:20 | Pinned units normally cannot move through the rest of the stage. | Partial | combat/mod.rs:93 records a ground barrage pin for the combat segment. It is distinct from persistent air effects in campaign.js:160. |
| 6:16:38 | Forced retreat includes withheld, pinned and out-of-ammunition troops. | Match | combat/assault.rs:1391–1421 uses survivors in the hex without requiring assault eligibility. combat/retreat.rs:181 does not run the pre-assault pin check. |

## Ammunition, recovery and allocation of losses

| Time | Video mechanic | Status | Sandfront evidence |
| --- | --- | --- | --- |
| 6:17:00 | Record the ammunition spent by both sides after combat. | Partial | campaign.js:476–499,574–589 bills and reports at plot or assignment time. Losses before resolution need not reduce that bill. |
| 6:17:08 | Ignore Britain's supply situation in the demonstration. | Context | The presenter omits its bookkeeping. campaign.js:476 charges both players. |
| 6:17:15 | Ordinary infantry pays one per TOE, armour and guns two in close assault. | Partial | Probe B checks logistics-game.js:79,119. A five-point battalion costs 5, five CV33s 10 and six 75/27s 12. A gun inside an HQ prices as one. |
| 6:17:24 | The stated close-assault cost is 51 ammunition. | Conflict | The example gives 25 + 10 + 16 = 51. Probe B prices these hypothetical survivors at 49 from the two HQ exceptions, or 47 without those illegal HQ assignments. AT fire adds a separate six. |
| 6:17:41 | Use on-board rounds first. Only the guns need extra ammunition after barrage. | Conflict | logistics-game.js:253–266 spends from a local dump, then attached cargo, then unit stocks. The guns' first shot does reduce total available supply. |
| 6:17:55 | Eight guns use another 16 points and reduce the cargo from 64 to 48. | Conflict | Probe B prices the eight hypothetical TOE at 14. Probe O shows 13 medium trucks hold 52. The exact starting stock and expenditure cannot both be reproduced. |
| 6:18:03 | Forgo motorisation to move more ammunition. Whether artillery is worth a second shot is a tactical judgement. | Context | logistics-game.js:1897–1935 allocates truck capacity to riders. This preference imposes no ban on a second commitment. |
| 6:18:19 | The fully supplied Commonwealth takes no cohesion penalty here given light casualties and spare CP. | Match | combat/assault.rs:54–55,1335–1349 applies three DP at 30% or more of committed TOE. movement.rs:646 separately checks CP. Turn one gives no blanket exemption. |
| 6:18:34 | Forcing a retreat earns the Italians +3 cohesion. | Conflict | rules/cohesion.rs:12,49 defines +3, but combat/assault.rs:1391–1419 awards it for clearing the hex before retreat. Probe C sees an attacking battalion remain at zero after the defenders actually withdraw. |
| 6:18:49 | Calculate defender losses on raw strength including pinned units and forward guns. | Partial | Probe D verifies R-011 own raw. combat/assault.rs:150–184 counts pinned defenders. Uncommitted forward guns are separately vulnerable, without automatically entering the ordinary loss base. |
| 6:19:05 | Exclude rear artillery. Two infantry battalions and seven A9s give a loss base of 45. | Match | combat/assault.rs:150–184 includes 12 + 12 + 21 under the given assignments absent an overrun. This total also omits the AT guns named in the preceding explanation. |
| 6:19:13 | At 5%, defenders lose 2.25 raw rounded down to two. Attacker losses round up. | Match | combat/assault.rs:1197–1224 uses floor for defenders except during overrun, and ceiling for attackers. |
| 6:19:31 | Italy uses 30 infantry, five tank and eight gun raw points, totalling 43. | Conflict | combat/assault.rs:1197–1229 uses only attacking commitments. The pinned five do not count, leaving 38 by the video's earlier allocation or 36 without the HQ guns. |
| 6:19:41 | Italy loses 2.15 raw, rounded up to three. | Conflict | The ceiling rule matches. At 5% of 38 or 36 the engine's result is two. combat/assault.rs:1211–1218. |
| 6:19:49 | Guns can take ordinary losses if committed, and rear defenders become exposed on overrun. | Match | combat/assault.rs:150–184,1225–1258,1531 uses commitment and overrun in the two loss procedures. |
| 6:20:03 | Cover at least half of raw losses with vulnerable forward guns, minimum one vulnerability point after any positive loss. | Match | combat/assault.rs:1531–1558 takes the ceiling of half, minimum one, if exposed guns remain. These losses are additional to ordinary losses at :1269–1284. |
| 6:20:33 | The presenter doubts the printed example consistently includes forward AT guns. | Unclear | This is an interpretation dispute. combat/assault.rs:1503–1558 excludes flak, with no general AT exemption. |
| 6:21:15 | House interpretation would spare AT guns and apply the extra rule to artillery. | Conflict | combat/assault.rs:1271–1284 applies vulnerability to both sides' exposed guns including AT. The release has no switch for the proposed exemption. |
| 6:21:30 | Forward assault artillery always changes to vulnerability two. Italian ratings three and four both become two. | Partial | combat/assault.rs:1503–1526 halves attacking artillery vulnerability rounded up. Both illustrations produce two. Other ratings can differ. Anti-armour use has its own cap. |
| 6:21:45 | Ignore British AT guns and spend one Coldstream TOE at defence 2 to cover two damage. | Conflict | One such point could absorb two, but combat/losses.rs:242–267 normally favours higher ratings, including A9 defence 3. combat/assault.rs:1274 separately tests forward AT guns. |
| 6:22:03 | Take two Italian infantry TOE and one artillery TOE as the illustrative three-point loss. | Conflict | combat/assault.rs:1240–1284 absorbs ordinary raw losses first and adds gun vulnerability losses. The example treats a gun loss as part of the three. Its raw base also differs. |
| 6:22:53 | Several combats can occur in an operations stage and after renewed movement. | Match | combat/assault.rs:79–106 enumerates pending targets. Probe C resolves multiple assaults and probe R returns to movement. |

## Prisoners, guards and release

| Time | Video mechanic | Status | Sandfront evidence |
| --- | --- | --- | --- |
| 6:23:08 | Close-assault capture and outright surrender both produce prisoners. | Match | combat/assault.rs:973–1068,1285–1334 and prisoners.rs:122 create points. Probe C observes capture. |
| 6:23:16 | A captured infantry TOE yields one prisoner point. | Match | prisoners.rs:94–116 counts infantry TOE and distinguishes captured equipment. There is an exception for empty HQs. |
| 6:23:23 | Feed prisoners, keep them under guard and move them to departure points. | Match | logistics-game.js:696–712 draws one store per started five prisoners and two per guard, reporting shortages. guards.rs:178 checks custody. prisoners.rs:228 permits marching. |
| 6:23:35 | Form guards and prohibit direct killing of prisoners. | Match | guards.rs:71 details guards. The land orders in state.rs support guard handling and marching, with no direct order to kill prisoners. |
| 6:23:51 | Prisoners occupy map hexes and consume supplies. | Match | prisoners.rs:141 adds counts by hex, exposed in the view. logistics-game.js:696 feeds these counts separately from normal troop requirements. |
| 6:24:01 | A hex holds at most 40 prisoners. | Partial | prisoners.rs:24,326 checks the destination of a march. add_prisoners at :141–175 does not impose this cap on new captures in place. |
| 6:24:09 | More than five prisoners require a detention camp marker. | Missing | prisoners.rs:141 stores the count only. guards.rs:189–196 tests stationary custody regardless of the five-point threshold. |
| 6:24:17 | Departure removes the prisoners from play. | Match | prisoners.rs:30,141–181 removes them at Alexandria or Cairo. Axis prisoners travel via A2802 to the Tripolitania box before removal. |
| 6:24:26 | Convert an infantry TOE into a guard. | Match | guards.rs:35,68–116 transfers infantry strength during organisation or the captor's convoy phase. The source unit must retain one TOE. |
| 6:24:34 | Guard counters fight at 0 offence and 1 defence. | Missing | guards.rs:1–8,255 and land/NOT_SIMULATED.md:175 model guards as non-fighting points. Entering troops can free prisoners and capture guards. |
| 6:24:34 | One guard suffices for a stationary camp. | Match | guards.rs:188–198 keeps a stationary group if at least one guard is present. |
| 6:24:43 | Marching requires an equal ratio of guards to prisoners. | Conflict | guards.rs:24–29 and prisoners.rs:261 use one guard per started five prisoners under E-029. The video wording does not supply this ratio. |
| 6:24:43 | Insufficient guards cause escape. | Match | guards.rs:178–211 frees excess prisoners after the captor's convoy phase. Probe C observes one rejoining. A march itself requires adequate guards. |
| 6:24:43 | Escapees have CPA eight and move back to friendly lines. | Partial | prisoners.rs:22 sets eight. guards.rs:202–254 tests reachability within eight CP once. More distant escapees wait in place and can be recaptured. |
| 6:24:52 | Escapees reaching friendly troops disappear from play. | Match | guards.rs:203–207 increments a rejoined tally rather than leaving a marker for reachable escapees. Probe C verifies one rejoined. |
| 6:25:00 | Return recovered prisoners as replacements after one month. | Missing | guards.rs:205,278 credits escaped counts. No delayed conversion into replacement points appears in the land engine or combined production code. |
| 6:25:07 | Escapees need water alone and lose 10% each dry stage until eliminated. | Missing | guards.rs:202–211 tracks stationary escapees. logistics-game.js:696 addresses prisoners and guards only. There is no recurring escapee water or attrition calculation. |
| 6:25:24 | Prisoner supply obligations persist while in custody. | Match | logistics-game.js:696,711,969,1064 issues stores by stage and reports shortages. |
| 6:25:46 | §28.24 prohibits deliberate abandonment in the desert to cause deaths from thirst. | Missing | guards.rs:119–170 checks eligibility to recover guards but has no terrain or intent test. The escapee thirst mechanism is also absent. |
| 6:25:58 | The presenter flags discretionary interpretation of escape rules. | Context | An instruction to human players about judgement. The implementation has fixed guard, reachability and recapture rules. |
| 6:27:06 | The phasing player can activate eligible reserves and open another cycle, or end movement and combat. | Match | Probe R releases one counter, flips another and returns to movement. cycle.rs:321–371 handles the transition. |
| 6:27:38 | Four subsequent phases remain in the stage as presented. | Context | The count uses the video’s phase labels. campaign.js:248 interleaves support work with the reduced land phase labels. |

