# Tactical air and the closing phases

English automatic caption lines 1801–2136 and 3031–3320 inclusive. Times identify the first relevant cue. Repeated descriptions share a row. The illustrative forces, chosen dice and alternatives are separate from an actual scenario opening. Corrections refer to [the creator’s notes](creator-corrections.md). A conflict can arise from a spoken slip, caption error, the supplied data or the implementation. No historical assertions were tested. Scenic interludes, filming, travel, banter, biographies, unrelated games and repeated opinions without a new interaction are excluded.

The comparison concerns Sandfront Combined. Evidence uses A for `air-game.js`, C for `campaign.js`, T for `test-air-game.mjs`, L for `logistics-game.js` and R for `raids-game.js`. Bare Rust filenames refer to `crates/cna-game/src` in the reference checkout with the local patches in [BUILD.md](../BUILD.md). Numbered charts and aircraft refer to the supplied data loaded by `sim-data.js`. Findings refer to source inspection unless a test is cited.

- `node --test audit/check-air.mjs` passed P1–P11. P1–P8 are now the Rust tests in crates/cna-support/src/air/probes.rs (`cargo test -p cna-support`). The line numbers of P1–P8 below refer to the JavaScript version at commit f6bbe5e. P1 uses the Crusader opening. P2–P8 use controlled participants, stocks or dice. P9–P11 load deployed Combined positions in memory with the bundled WebAssembly. They isolate the phase, player, dice seed and raider location. These checks address procedures, without estimating the odds of the full demonstration.
- `node --test --test-concurrency=2 test-air-game.mjs test-convoy-game.mjs test-logistics-game.mjs test-raids-game.mjs test-campaign.mjs` passed 137, skipped two optional long runs and failed none. Native source checks do not imply a separate Rust build.

## 5F planning and deployment

| Time | Video mechanic | Status | Sandfront evidence |
| --- | --- | --- | --- |
| 3:50:09 | Land support has seven consecutive segments. | Partial | C:247 inserts one paired order window before ground reserves. A:1651–1717,1951–53 automates engagements, strikes, landings and service without seven player stops. |
| 3:50:23 | Only aircraft left for land support after strategic operations can fly here. | Match | A:670–74,1625–27 excludes squadrons marked strategic this turn. C:235–47 schedules the two windows separately. T:76. |
| 3:50:40 | Manage individual aircraft and pilots through squadrons. | Partial | A:416–68,557–61,1653–58 holds counts and pilot ratings per squadron and creates individual combatants per wave. Airframes have no persistent serial numbers. |
| 3:50:49 | Aircraft charts govern fighter, bomber and other mission eligibility. | Match | A:45–55,1211–29 checks configurations, mission flags and errata separately for each model. T:311. |
| 3:51:00 | 5F1 assigns tactical missions for this operations stage. | Match | A:1583–1627 validates target, aircraft, strength, loadout and time, then records the order. T:44. |
| 3:51:15 | Twenty-three missions fall into three families, four noncombat and nineteen fighter or bomber tasks. | Partial | A:1202–10 subdivides cargo, patrols, strike targets and facilities into separate order names. The menu and counting scheme differ. |
| 3:51:24 | Transfer between fields and reconnoitre a chosen hex with capable aircraft. | Partial | A:1211–29,1281–85,1585–88 supports both. Recon needs a tagged enemy and excludes a simultaneous bombing order there. |
| 3:51:32 | Transport troops or supplies by air and parachute troops. | Match | A:1120–28,1281–82,1553–75 implements the three paths. T:178,541,565 exercise actual deliveries and personnel. |
| 3:51:48 | Transport foot infantry without trucks, motorcycle infantry or recce, and airborne troops. | Partial | A:1039–46 excludes truck attachments and checks motorisation, motorcycle wording, weapons and status. Recce alone gives no entitlement. T:565. |
| 3:51:55 | Dead camels can travel by air, live ones cannot. | Missing | A:1039–46,1202–08 has no live or dead camel payload or corresponding exception. |
| 3:52:14 | Transfer a ready plane to reinforce another squadron. | Partial | A:1214,1585–86,1594–1609,1693 rebases a squadron with sufficient fuel and space at extended range. There is no single-plane merge into the receiving squadron. |
| 3:52:23 | Recon survival matters. Roll once per four aircraft dispatched under §42.27. | Conflict | A:1096–98,1131–36 follows the chart using one d6 plus one per four surviving aircraft. P7 used eight survivors and consumed one roll. |
| 3:52:40 | Recon yields variable information up to the whole stack, potentially questionable. | Partial | A:1131–36 reports exact type and TOE of zero through all pieces, tanks then infantry first. No player disclosure or deception step. P7. |
| 3:53:02 | Hypothetical airborne landing behind enemy lines needs formation eligibility. | Match | A:1029–38,1562 recognises Folgore, Ramcke and SAS and explicitly rejects the Libyan parachute name. T:541. |
| 3:53:18 | Isolated paratroops risk supply problems. | Context | The risk is tactical advice. A:1047–57 tests landing geography and enemy presence. |
| 3:53:25 | Troops and supplies can drop into an empty hex without a destination airfield. | Partial | A:1047–57,1282,1553–63 allows eligible terrain near a feature, checks enemies and conditionally checks ZOC. The stores and ammunition menu requires a friendly presence. T:178,541. |
| 3:53:39 | Fighters scramble, patrol or strafe. | Match | A:1203–07,1215–24 offers those families and separates flak suppression and strike variants. |
| 3:53:51 | Scramble keeps fighters on the ground and saves fuel and ammunition if no raid arrives. | Conflict | A:1665–70 checks even an uncontested hex. A:728–35,1685–1714 charges all planned aircraft. P4 observed readiness, arms and fuel debited despite no enemy and a failed roll. |
| 3:54:10 | §40.4 favours short range and a high roll. | Conflict | The creator corrects the sign at 3:54:22. A:1217,1667–69 applies a d6 ceiling of 6, 5, 4, 3, 2 or 1 out to 15 hexes. Night adds two to the die. |
| 3:54:27 | A failed scramble lets the raid past that interception. | Match | A:1665–78 filters the failed flight out before combat. The expenditure issue above remains. P4. |
| 3:54:36 | CAP commits armed, fuelled planes to a patrol area. | Match | A:683–91,728–35,1678,1698 checks readiness and spends the flight. |
| 3:54:52 | Separate offensive patrol and defensive protection of an asset. | Match | A:578,1205–06,1269 distinguishes offensive CAP from defensive escort. Both enter the local fighter screen. |
| 3:55:32 | Offensive CAP automatically engages in its hex and adjacent hexes, including transit routes. | Partial | A:133–58,1662 recognises routes and adjacent targets by day. It requires three aircraft for zone interception, handles one interception per patrol and prioritises local targets. T:433. |
| 3:55:54 | Defensive CAP emits no zone and ignores passing flights. | Match | A:136,148–49 selects only offensive patrols as route interceptors. Escort flights can themselves be intercepted. |
| 3:56:10 | Defensive fighters may decline engagement even at the last moment. | Partial | A:582–620,1678 allows sealed escort recall subject to screening and manoeuvre. No interactive decision after seeing the enemy. T:770,796. |
| 3:56:24 | Strafing uses target-specific gun attacks, including infantry and water pipelines. | Match | A:1140–58,1177–87 uses different target branches. T:331. The comparison of effectiveness with bombs is qualitative. |
| 3:56:50 | Only a Hurricane IID may strafe armour. | Match | A:1222 requires the armour-strafe capability, which only aircraft 9 carries. T:311. |
| 3:57:06 | Bombing distinguishes troops from specific infrastructure. | Match | A:1202–10,1270–96 separates dumps, rail, roads, airfields, ports, works and troop targets. T:716. |
| 3:57:20 | The air commander coordinates individual missions with teammates. | Partial | C:20 and A:1622 support a side’s orders. Staff consultation and separate role permissions are external. |
| 3:57:47 | 5F2 displays plane-type counters at mission hexes so both teams can arrange engagements. | Missing | C:297–305 protects orders and A:1951–53 resolves automatically after sealing. No shared precombat deployment board. T:44. |

## 5F3 fighter engagements and pilot management

| Time | Video mechanic | Status | Sandfront evidence |
| --- | --- | --- | --- |
| 3:58:10 | Expanded §40.25 example uses opposing C4028 and C4029 units, a supporting Axis raid and Commonwealth defence. | Context | The names, strength and location are invented for the example. P5–P7 use C4029 as a controlled target, independent of the scenario front. |
| 3:59:36 | Usually send a squadron of the same broad type under one ground support unit (SGSU). | Partial | A:416–48,1594–1609 permits split flights but holds one specific aircraft model per squadron. |
| 3:59:49 | An SGSU contains aircraft, pilots and maintenance crews and receives supplies. | Partial | A:416–68,1725–36 combines squadron data with local stock and crew service costs. No individually tracked mechanic roster. T:159,660. |
| 4:00:04 | Correction to chart §35.23. Use chart capacities over conflicting rulebook text. | Match | `limits` in crates/cna-support/src/air/mod.rs follows the chart for the sizes and the dates. P1 verified the actual caps. |
| 4:00:11 | Italy has nine active plus three reserve, Germany sixteen total, Commonwealth sixteen or twenty-four by period. | Match | P1 found 9/12, 12/16 and Commonwealth 12/16 to 18/24 at turn 63. The case gives July 1941, the chart 1942. The 1979 erratum prefers the chart, so the switch is January 1942. |
| 4:00:38 | Active capacity is a ceiling. A ready plane must also be fitted, fuelled and armed. | Match | A:683–91 limits operations by those stocks, active capacity and already flying planes. T:248. |
| 4:01:02 | Two Ju 88D squadrons escorted by Bf 109E and CR32 defensive patrols. | Context | A:1205,1651–58 supports orders for these types. P1 found no starting CR32 in Crusader. P2 used a controlled one. |
| 4:01:25 | Mission log identifies the assignment and target hex, here a troop bombing run to 4029. | Match | A:1622,1714 stores the mission code and hex, then records the flight. The notation is digital. |
| 4:01:41 | Two Hurricane I squadrons defend the target. Both sides can choose defensive CAP without route zones. | Match | A:136,578,622–42 lets both sides use escort at the same destination. Local combat follows any sealed recalls. |
| 4:01:58 | The escort must clear the British screen unless the defenders decline. | Partial | A:584–620,638–42 resolves screening after conditional withdrawal. There is no separate live British choice. |
| 4:02:12 | Resolve fighters, flak, bombing, return, then tactical maintenance. | Match | A:1678–1716,1951–53 preserves that order, resolving day and night separately. |
| 4:02:30 | Twelve Bf 109E and nine CR32 face twenty-four Hurricanes. | Context | A:56–59 allows these nominal flight strengths with multiple Commonwealth squadrons. The exact opening forces differ. P1. |
| 4:03:00 | More patrol fighters makes that side attacker, initiative breaks ties. | Match | A:635–38 compares fighter screen lengths and reads the initiative when equal. |
| 4:03:18 | Optional individual counters and manual pairing for every dogfight. | Partial | A:632–38 creates individual combatants, then assigns opponents cyclically with no pairing board. |
| 4:03:48 | Reveal defending aircraft models before pairing but keep pilot identity hidden. | Missing | A:622–46 and C:297–305 have no intermediate model-only reveal. Assignment and combat are automatic. T:44. |
| 4:04:08 | Rated pilots span one to four, plus one German six for Marseille. | Match | A:467–84 and P1 confirm these skill values and one German six in group three. No named pilot identity is required by the combat calculation. |
| 4:04:28 | Pilots belong to squadrons, can transfer and are not tied permanently to an airframe. | Match | A:1375–1435,1655–58 allocates ratings from the squadron to the flight. T:834. |
| 4:04:46 | A model switch, even between fighters, requires three operations stages of retraining. | Match | A:1375–1435,1903–11 compares models and schedules release. T:834. |
| 4:05:01 | Fighter recovery under §45.6 saves both on 1, the pilot alone on 2, neither above that. | Match | A:649–64 and P8 confirm all three outcomes for a rated fighter pilot shot down in flight. Ground and bomber losses have distinct paths. |
| 4:05:25 | Survivors return after three stages without tracking a stranded pilot on the map. | Match | A:652,1920–26 queues return to the squadron. The aircraft also needs fuel and stores. P8. |
| 4:05:44 | Land vehicle recovery is more involved. | Context | The closing discussion below distinguishes towing and repair. |
| 4:05:52 | Group three has 41 Commonwealth pilots for 628 aircraft, more ready aircraft than pilots. | Match | P1 found ratings 20/15/5/1 for 628 outside Malta. With Malta there are 702 aircraft. T:29 checks 530 ready across both pools. |
| 4:06:21 | Any trained squadron pilot can fly. Unassigned planes get unlimited zero-rated pilots. | Match | A:557–61,1655–58 uses an implicit zero for each unfilled slot. P2. |
| 4:06:44 | Players can spread pilots or concentrate elite pilots. | Partial | A:467–84 initially distributes ratings automatically. Transfers are available under A:1375–1435, while individual seat assignment uses array order. |
| 4:07:01 | Crusader is a winter baseline. Allocate roughly half rated pilots evenly, including the German six. | Context | This is a demonstration assumption. P1 checked opening totals. A:1655–58 assigns the squadron’s available ratings in order. |
| 4:07:31 | Three surplus fighters can stay in reserve or double up on three Bf 109Es. | Partial | A:638 automatically wraps extra attackers onto the first defenders. No manual reserve or target selection once committed. |
| 4:07:56 | A fighter under multiple attacks only fires back once. | Match | A:572–76,638 grants return fire against the first attacker. P3 counted 18 escort shots against 21 attackers in the surviving-force example. |
| 4:08:04 | Hurricane I and level four versus Bf 109E and zero, TacAir 4 + 4 versus 6 + 0. | Match | A:553–61, aircraft 5 and 65, P2. The raw differential is +2 for the Hurricane and −2 for the Bf. |
| 4:08:49 | Giving the Hurricane a zero pilot reverses the raw advantage. | Match | A:555,561 computes 4 − 6 before the manoeuvre shift. |
| 4:09:00 | Manoeuvre 32 versus 34 gives a one-point §45.4 shift to net +1 and −1. | Match | A:553–56 applies the signed difference. P2 checked the resulting +1. |
| 4:09:43 | Weaker plane shoots first in the duel. §45.5 gives sequential d66 limits 13 and 15. | Match | A:549–52,563–76. P2 missed with 61 and 41, then the Bf killed on 13 before return fire. |
| 4:10:11 | Resolve every individual fight. | Match | A:632–46 loops through pairs automatically. P3 counted individual rolls. |
| 4:10:33 | The speaker recomputed an earlier example after a base number proved wrong. | Unclear | The discarded number is unspecified. P2 verifies the aired calculation only. |
| 4:11:05 | Three Hurricanes and three CR32s lost, eighteen of twenty-four engagements without a kill. | Context | A:563–76 can roll both attacks, so a matchup need not consume a single d66. The complete dice stream was not given. |
| 4:11:29 | Most German matchups gave the Commonwealth −3 or worse. | Unclear | A:555 depends on individual pilot pairings. The full pair list and rolls cannot be reconstructed from these cues. |
| 4:11:45 | The Italian roster has only skill one and two, unlike German and Commonwealth flyers. | Match | P1 found eleven ones and five twos for Italy in group three. A:467–84. |
| 4:12:01 | CR32 has TacAir 3 and manoeuvre 28. | Conflict | Aircraft 45 and P2 (audit/check-air.mjs:50–65) give 3 and 25, changing the §45.4 comparison. |
| 4:12:09 | One-third of nine Italians lost, but even a weak fighter can kill on double ones. | Partial | The losses are illustrative. Chart 45.5 and A:549–52 allow 11 at −12 through −5 and no kill at −13 or worse. P2. |
| 4:12:24 | Later Hurricane Mk II or III can reach TacAir 8. | Partial | Aircraft 8 and 9 include Mk IIC and IID with 8. The supplied aircraft list has no Mk III Hurricane. A:45–55. |
| 4:12:32 | Check all six losses individually. A Hurricane pilot alone survived on 2. | Match | A:1699–1703 calls casualty once per hit. A:649–64 and P8 verify that result, independent of the invented six rolls. |
| 4:13:18 | Several engagements may occur per stage, limited by available squadrons. | Match | A:683–91,1660–83 groups flights by time and target, resolving each group and any route interceptions. |


## Breaking through the screen, 5F4 flak and 5F5 results

| Time | Video mechanic | Status | Sandfront evidence |
| --- | --- | --- | --- |
| 4:13:34 | Only the surviving fighter advantage gets through to screened bombers. | Match | A:639–42 subtracts surviving patrols after the fighter pass. P3 gives three bomber fights from 21 against 18. |
| 4:14:13 | Three fighters can select separate targets among 24 Ju 88Ds or concentrate on one. | Partial | A:642 cycles across targets. P3 produces the three separate duels, with no player control over concentration. |
| 4:14:45 | A bomber returns fire against every fighter attacking it. | Match | A:572–76,642 allows repeated defensive fire by a surviving ordinary bomber. Dive bombers are an exception. |
| 4:15:01 | Hurricane 4 plus pilot 2 versus Ju 88D 5 plus formation bonus 2 at more than 22 aircraft. | Conflict | A:627–31 gives eligible day bombers +1 at six and +2 already at eighteen. P3 verified threshold behaviour. Twenty-four still gives the example’s 6 versus 7. |
| 4:15:17 | A 32–25 manoeuvre gap shifts two back to the fighter. The bomber defends at −1 and the fighter has +1. | Match | A:553–56,572–76,642 and P3. The creator’s EK.2 clarification fixes the return-fire sign. |
| 4:15:42 | Two of three attacks succeed and leave 22 bombers. | Context | The specific rolls are unstated. A:644–46 passes survivors on to flak. P5 starts with 22. |
| 4:16:16 | 5F4 ground fire needs an actual anti-aircraft capability. | Match | A:863–68,895–912 uses unit and weapon ratings, handles heavy weapons and restricts some units to low attacks. |
| 4:16:41 | An attached regiment contributes six 40 mm Bofors. | Context | This assumed attachment is not a starting roster claim. P5 uses six points of the Commonwealth light AA weapon. |
| 4:16:56 | Divide incoming aircraft into target groups by mission, type and count. | Partial | A:884–89 groups automatically by patrol, low, fleet or mission. Different models can share a group. No manual size split. |
| 4:17:08 | Defenders see counts and models, not missions, then choose firing order. | Missing | A:890–915 iterates groups in insertion order without a defender disclosure or sequencing decision. |
| 4:17:17 | Apply corrected §46.3 notes instead of the obsolete §46.4 adjustment chart. | Match | A:539–47 uses only §46.3. T:94 checks d66, density and night. |
| 4:17:41 | Six TOE times AA rating one gives six points, with fighter and bomber targets. | Match | A:801–15,863–68 sums rated strength. P5 measured six from six Bofors points. |
| 4:18:14 | Proposed bombers-first order. Correction requires dividing the available AA strength across groups. | Conflict | A:890–915 recomputes all eligible strength for every group, subject to ammunition. P5 logged six against both patrol and bombers from the same six points. |
| 4:18:48 | Each complete additional dozen nonfighter aircraft shifts one column right. Twenty-two misses the 24 threshold. | Match | A:542 computes floor of count divided by twelve less one, bounded below by zero. T:94. |
| 4:19:11 | At six AA against 22, rolling 46 kills one. EK.3 adds one abort, leaving 20 to bomb. | Conflict | A:545–46 uses separate d66 rolls. P5 produced one kill and zero aborts on 46 then 11, one of each on 46 then 46. The video’s original 21 is only one possible implementation result. |
| 4:19:34 | Guns must have ammunition to fire. | Match | A:897–902 checks and spends §50.2 ammunition per TOE per group when logistics is present. P5 isolates strength without that stock constraint. |
| 4:19:41 | Observe stacking restrictions. | Unclear | A:881–912 reads the live stack. No specific stacking limit is given in this aside to compare with ground or air eligibility. |
| 4:19:49 | 5F5 resolves the remaining missions, with abort opportunities at several points. | Partial | A:584–620 records a contingency at first combat, A:916–22 removes forced aborts and A:1679–82 resolves the survivors. No fresh post-flak choice. T:770,796,818. |
| 4:20:04 | Bomber routes and target types face restrictions including hostile zones. | Partial | A:133–58,1267–96,1583–92 checks route encounters by day, targets and timing. The cue leaves the individual exceptions unspecified. T:433. |
| 4:20:13 | Twenty-one Ju 88Ds deliver 33 each, totalling 693. The original unit of measure was corrected. | Match | A:1098 and P6 give 693 bomb points, as clarified at 4:20:25. There is no mass conversion. |
| 4:20:22 | Ju 88D is used as a bomber despite a later historical aircraft note. | Context | The creator’s 4:20:27 note distinguishes historical reconnaissance use. Aircraft 77 and A:1223–24 permit the supplied game role. P6. |
| 4:20:33 | Chart 41.5 uses the shared trucks, flak suppression, troops and fleet result row for this target. | Match | A:926–34 maps the troop mission to that row. Other target families have distinct rows. |
| 4:20:49 | The payload is described as beyond the table. | Partial | Chart 41.5 has an open-ended final column starting at 471. A:930–34 still resolves 693 in that column. P6. |
| 4:21:12 | A scarcity of named or rated pilots need not prevent flights. | Match | A:561 defaults to zero. P1–P2 show the limited roster and a zero pilot in use. |
| 4:21:50 | Bombers, flying boats, transports and recon flights need no rated pilot. | Match | A:467–77,557–61,1655–58 allows flights with empty crew lists. The creator points to §41.1 for bombers at 4:22:14, correcting the claimed omission. |
| 4:22:30 | The maximum column yields 4–7. A roll of 15 gives four. | Match | Chart 41.5 assigns 11–16 to four and 65–66 to seven. P6 (audit/check-air.mjs:113–26) got four at both 693 and the EK.3-adjusted 660. |
| 4:22:54 | Four points pin up to four battalion equivalents. Some targets cost more. | Partial | A:1168–76 spends two per tank, artillery or gun piece and one otherwise. P6 pinned a tank and artillery with four. Piece costs approximate battalion equivalents. |
| 4:23:07 | Allocate pins like an artillery barrage, including the battalion and its attached AA. | Partial | A:1170–75 sorts companies last and spends on individual pieces automatically. It does not call the artillery allocator or ensure attached weapon entries receive separate pins. |
| 4:23:34 | Apply §41.9’s specific bombing pin definition over the earlier generic definition. | Match | C:129,183–85 and reserve.rs:162–63 distinguish bombing pins and immobilisation. T:44 confirms a pin effect. |
| 4:24:09 | The phasing side’s pinned unit gets half CPA and cannot enter or leave hostile ZOC voluntarily. | Match | C:183–85 routes the current side’s pin to reserve.rs:163 and movement.rs:566–67. EK.4 clarifies the example changes which side is phasing. |
| 4:24:25 | No voluntary combat initiation while pinned. | Match | C:423,486,517 rejects offensive orders and initiating a stack assault. |
| 4:24:34 | Even a huge payload against this target pins without direct casualties. | Match | A:1168–76 emits only pin effects for that mission. P6 and T:44. |
| 4:24:42 | A pinned unit can defend, allegedly less well. | Unclear | C:183–93 separates the bombing pin from the logistical half-defence flag. No numerical defence penalty is stated or established by the pin branch. |
| 4:24:50 | Initial claim that the nonphasing side only loses voluntary attacks is withdrawn. | Conflict | C:183–85 sets the second side immobile as well as pinned during the first half. The following correction matches. |
| 4:24:58 | Corrected sequence keeps the second side pinned through its own half, now with the phasing restrictions. | Match | C:183–85 drops immobilisation for side B on its half, retains its pin, releases side A and resets stage pins at C:234. |
| 4:25:35 | Possible connection to continuous movement. | Context | The speaker offers a conjecture. No additional condition accompanies the pin in C:183–85. |

## Return, service and the omitted air topics

| Time | Video mechanic | Status | Sandfront evidence |
| --- | --- | --- | --- |
| 4:25:52 | Aircraft try to return to origin unless transferring or forced elsewhere. | Match | A:1685–1715 retains origin by default, changes transfer base, diverts or crash-lands. T:342. |
| 4:26:08 | 5F7 restores tactical readiness for the next operations stage. Land support recurs each stage. | Partial | C:247 and A:1951–53 run tactical service after resolution. A:1719 skips the scenario start stamp. T:159. |
| 4:26:29 | Refitting, fuelling and arming are distinct requirements subject to squadron capacity. | Match | A:683–91,1722–56 checks ready capacity and all three counts, plus available service slots. T:159,248. |
| 4:26:37 | Fuel required per aircraft comes from its characteristics. | Match | A:728–34,1743–49 records the flown configuration’s fuel debt and clears it as stocks permit. T:159. |
| 4:27:00 | Refit after missions by one §38.37 die per squadron, yielding a percentage. | Match | A:729–31,1736–41 debits readiness and applies a rounded-up percentage to unfit aircraft. P8. |
| 4:27:17 | A ground unit can attempt to service a plane from another squadron. | Missing | A:1722–43 iterates owned squadrons only. No other servicing squadron can be chosen. |
| 4:27:26 | Some planes may require repeated attempts over later stages. | Match | A:1736–41,1756–59 retains the remaining unfit balance. T:159 and P8 both leave aircraft unfit. |
| 4:27:34 | German Bf 109E squadron rolls 1, adds 1 and refits 80%, consuming a store. | Match | A:1737–41 charges one store for the attempt. P8 restored ten of twelve at the German modifier with off-map supply. T:159 checks stock use. |
| 4:28:06 | Maintenance requires facility capacity and foreign servicing incurs penalties. | Partial | A:1724–38 checks slots and working crews, with nationality modifiers only. The unassigned-aircraft penalty in §38.37 is unused. T:660. |
| 4:28:14 | Capture grounded enemy aircraft, reuse them and apply +1 to a Commonwealth Bf 109E refit. | Missing | A:1852–63 removes remaining aircraft and queues on overrun. There is no captured aircraft pool or re-use procedure. T:276 covers emergency departures. |
| 4:28:31 | Sandstorms force refitting one-fifth of aircraft. | Partial | A:1927–29 subtracts one-fifth of the currently fitted count rounded up, not of all aircraft. T:64. |
| 4:28:42 | The weather cross-reference to §38.5 is corrected to §38.37. | Match | A:1929 reduces readiness and A:1739 uses chart 38.37 to restore it. |
| 4:29:08 | Optional §38.39 resolves refit individually for every aircraft. | Missing | Chart 38.37 contains individual 2d6 data, but A:1736–41 only uses the squadron method. |
| 4:29:40 | Rearming consumes ammunition. Aborted bombing still expends bombs. | Match | A:733–34,1750–55 carries the bomb debt through recall. T:159,770. |
| 4:30:10 | Night sorties have tradeoffs. | Match | A:1590–92 limits eligible targets, A:1668–74 checks interception, A:542 weakens flak and A:1100 halves bombing power. T:94,374. |
| 4:30:17 | Airfields and flying boat basins are different facilities. | Match | A:266–68,315–21,446 separates land and water slots, including a second site. T:607. |
| 4:30:26 | Range constrains routes. | Match | A:67–76,1211–17,1654 checks routed distance, configuration and double-range transfers. T:76,433. |
| 4:30:33 | Bombing a major city has special rules. | Match | A:1267–96 restricts troop and truck attacks. A:1589–92 permits certain night strikes. T:374,716 check city limits. |
| 4:30:33 | Convoys can face bombs and torpedoes. | Match | A:696–713,736–47 exposes both payloads and consumes aircraft. convoy-game.js handles convoy attacks separately from A:1104–08 fleet attacks. |
| 4:30:33 | Aircraft can lay mines. | Match | A:1145–48,1289–90,1609 implements harbour mining in groups of six. This finding concerns harbour mines only. |
| 4:30:42 | Axis aircraft use off-map bases in Italy and Greece. | Match | A:67–76,1583–84 models off-map distance and escort restrictions. P1 opens with Sicily and Crete flights available in the roster. T:505. |
| 4:30:50 | Malta has its own Axis air raid system under §44.22. | Match | A:1595–97,1938–43 implements strategic strength and separate island facilities. T:121,468,680. No detailed sequence was presented here. |
| 4:31:03 | The presenter corrects the number of skipped topics from five to six. | Context | The count refers to presentation topics. |
| 4:31:38 | Special missions share ordinary flight constraints and add target-specific effects. | Match | A:1211–29,1583–1610 shares loadout selection. A:1089–1199 branches by mission. |
| 4:31:56 | Sites can start on the map or be built by engineers, with different squadron limits and possible repair facilities. | Partial | A:266–82,315–62,1722–25 models construction, upgrades, level repairs and capacity. Service checks open slots, without a general separate flag for repair-equipped sites. T:607,660. |


## 5J–5M and the end of a turn

| Time | Video mechanic | Status | Sandfront evidence |
| --- | --- | --- | --- |
| 6:28:22 | The phasing side moves second- and third-line trucks in the convoy phase. | Match | C:249–52 and L:1675–1715,2357–60 offer unattached on-map freight, repositioning and off-map road traffic. The ground clock labels this H. |
| 6:28:31 | Prisoners and their guards move during the same phase. | Match | prisoners.rs:1–5,21–24 and guards.rs:37 allow guarded marches in truck convoy. Prisoners have eight movement points and require one guard per five. |
| 6:28:39 | Commonwealth rail moves units and supplies after truck convoy. | Partial | clock.rs:70–73, rail.rs:215–21,369–420 handles Commonwealth troop rail in native J. C:249–50 and L:2357–59 schedule freight in the preceding convoy window. test-logistics-game.mjs:524. |
| 6:28:46 | Axis skips rail entirely. The creator’s later correction puts Axis freight in naval convoy. | Conflict | L:1732–77,2357–59 offers Axis freight in truck convoy after acquiring rolling stock on five connected hexes. C:239 separates naval convoys. test-logistics-game.mjs:564. |
| 6:28:59 | Repair has towing first and maintenance second. | Partial | C:248 inserts truck repair at native K. L:2248–55 lists tow and repair orders together. facility.rs:175,309–25 checks the same phase for both without forcing two subphases. |
| 6:29:07 | Tow damaged or destroyed vehicles toward a workshop. | Partial | facility.rs:303–411 supports broken vehicles and L:2221–45 supports truck wrecks. destroyed.rs:11–15 explicitly omits towing combat-destroyed tank markers. |
| 6:29:16 | Newly towed vehicles cannot be repaired that stage. | Match | facility.rs:1–5,429–58 distinguishes arrivals from starting stock. L:2253–55 excludes freshly towed trucks. test-logistics-game.mjs:890–94. |
| 6:29:20 | Patrol is the final phase of each side’s sequence. | Match | clock.rs:70–74,169–83 ends the half after native L, then changes player or advances the stage. |
| 6:29:37 | Counters give hints. Probes, full attacks and patrols improve intelligence. | Match | combat/assault.rs:966–70 identifies opposing units before distinguishing probes. patrol.rs:585–86 identifies reported pieces. A:1131–36 separately provides aerial reports. |
| 6:29:45 | Patrols commit abstract TOE points, consult tables and return without moving a counter. | Match | patrol.rs:493–634 records sources, target, three results and losses in place. P9 exercised all three dice. |
| 6:29:58 | Motorised or mechanised infantry, recce and light tanks are eligible. | Partial | patrol.rs:29–36,154–76 requires combat pieces above cohesion −8. Actual opening CV33 weapon text differs from the light-tank list. P9 found an Italian CV33 tank battalion ineligible. |
| 6:30:06 | Exclude units already in combat. EM.1 raises the individual-versus-side interpretation. | Partial | patrol.rs:129–44,233–36,390–94 bars the phasing side after any qualifying anti-armour fire or close assault. It also blocks previously barraged targets. |
| 6:30:13 | Spare CV33 attached to Aresca HQ could not join the attack but may patrol. | Conflict | P9 confirmed one CV33 at the HQ and a §16.11 refusal even without earlier fighting. patrol.rs:402–06 accepts only combat pieces. The HQ has its own piece kind. |
| 6:30:26 | A fleeing enemy stack within five hexes can be targeted with a single point. | Match | patrol.rs:21–26,330–70,396–98,465–87 requires a clear path, enemy-held destination, normal weather and no prior barrage. P9 used one point from a legal source. |
| 6:30:41 | A patrol consumes fuel and ammunition. | Missing | Supplied §16.16 charges one ammunition and two fuel per patrol point. P9 compared the entire Combined logistics ledger before and after the patrol. It was unchanged. patrol.rs:502–15 records points but charges neither stock. |
| 6:30:50 | On the §16.6 survival table an unmodified 4 captures one patrol point. | Match | patrol-survival.json row 4 and patrol.rs:523–50 assign one capture, limited by available points. |
| 6:31:08 | Recce subtracts one, so a 4 becomes safe. The example applies this to the CV33. | Partial | patrol.rs:154–58,526–38 requires every source to have the OA vehicle classification. P9’s eligible scout survived 4. The HQ’s CV33 could not be sent. |
| 6:31:18 | If the last CV33 is lost, the HQ survives at zero strength in a noncombat role. | Conflict | P9 found no such HQ patrol path. combat/losses.rs:121–48 eliminates a piece reduced to zero by ordinary TOE losses, with no HQ exception there. |
| 6:31:35 | Roll §16.7 after survival. One surviving point and a 4 reveal one battalion equivalent. | Match | patrol.rs:552–82 uses net survivors and skips recon if wiped out. P9’s 4 returned one battalion. |
| 6:32:00 | Two points from one unit or three from different units in a single hex. | Conflict | patrol.rs:21–24,399–64 limits the source hex to two in total and the destination to three. Three therefore require distinct source hexes. |
| 6:32:07 | Three surviving points and a 6 reveal the whole stack. | Partial | patrol-reconnaissance.json row 6 gives all at three. patrol.rs:562–77 still filters excluded units and omits HQ and AA when ordinary combat units are present. |
| 6:32:15 | The defender chooses which unit to describe, here the Third Coldstream Guards. | Missing | patrol.rs:562–82 selects battalions first, then ID. P9 automatically identified 1 KRRC in C3922 without an opponent’s choice. |
| 6:32:22 | The report names a motorised infantry battalion with seven TOE. EM.2 removes the size requirement. | Partial | patrol.rs:66–72,578–86 returns ID and exact TOE, with no size or motorisation field. P9 found the opening Coldstream unit at six. The demonstration can use a different position. |
| 6:32:31 | The defender may overstate or understate strength by two points. | Missing | patrol.rs:578–81 copies true TOE. P9 gave six for 1 KRRC. The reporting side cannot enter an estimate. |
| 6:32:39 | §16.55 lets the patroller ask about another unit if one is already known. | Match | land/src/PatrolPanel.svelte:29–49 supplies exclusions before the roll. patrol.rs:565 filters them. P9 excluded 1 KRRC and a different unit appeared. |
| 6:32:53 | §16.8 objective loss can damage the target as the patrol returns. | Match | patrol.rs:588–616 resolves target casualties or capture, converting captures to kills if the patrol was wiped out. |
| 6:33:13 | The initially announced 3 would do nothing. Correction to 6 means damage. | Match | objective-loss.json gives zero on 1–4 and one killed on 6. P9 (audit/check-air.mjs:174–98) reproduced survival 4, recon 4 and objective 6, costing the target one point. |
| 6:33:39 | Camouflaged props, inflatables and jeeps explain dummy armour. | Context | Physical construction and movement anecdotes do not create alternative dummy equipment classes. |
| 6:34:12 | A dummy tank formation costs ten stores in construction. | Conflict | Supplied §16.42 supports this charge. P10 placed three during organisation with no change in either side’s logistics. dummy_tanks.rs:40–83,111–27 checks eligibility and records the hex without a debit. |
| 6:34:12 | Each player may maintain three dummies simultaneously. | Match | dummy_tanks.rs:30,57–82 adds one per hex and excludes Italian formations. P10’s fourth placement failed under §16.43. |
| 6:34:20 | Dummies have no map counter. | Match | dummy_tanks.rs:110–27 stores secret hexes. land/src/PhaseControls.svelte:144–49 lists the acting side’s notes. |
| 6:34:24 | A decoy allows unrestricted false patrol or recon reports. | Missing | patrol.rs:515–16,562–86 describes actual pieces. A:1131–36 does the same for aerial recon. Neither offers a fabricated report. |
| 6:34:32 | Impersonate an existing unit elsewhere, even inventing an enormous TOE for 4 RTR. | Missing | patrol.rs:223–30,578–81 restricts results to local eligible pieces and their real strength. Neither identity nor strength is free text. |
| 6:35:03 | A dummy collapses in real combat. | Partial | dummy_tanks.rs:11–17,142–73 specifies close assault, anti-armour fire without remaining real armour or an abandoned formation. A:1153 also exposes a dummy during armour strafing. |
| 6:35:17 | Operations stages two and three repeat stage one as turn stages six and seven. | Match | clock.rs:159–83 cycles both halves three times. C:236–47 keeps the early strategic windows distinct from recurring tactical orders. |
| 6:35:51 | Stage eight first returns surviving strategic aircraft flown in stages two and three. | Conflict | A:1685–1715,1951–53 handles landings when strategic orders resolve. A:736–47 spends convoy aircraft directly. No deferred common return step. |
| 6:36:03 | Strategic aircraft then refit, refuel and rearm for the next turn. | Match | C:235 enqueues maintenance for the prior turn at rollover. A:1936–45,1722–55 services that turn’s strategic squadrons. |
| 6:36:31 | Stage nine ends a complete game turn. | Match | clock.rs:174–83 increments the turn when the second side finishes stage three. C:227–40 closes services and schedules the next turn automatically. |
| 6:37:00 | The speaker acknowledges omitted exceptions and possible mistakes. | Context | This caption audit cannot establish conformity with clauses omitted from the explanation. |


## Raiders, special units and Rommel

| Time | Video mechanic | Status | Sandfront evidence |
| --- | --- | --- | --- |
| 6:37:24 | Both sides can use §27 desert raiders behind enemy lines. | Match | raider_forming.rs:137–59 offers side-specific formation. R:92–119 and test-raids-game.mjs:38 cover both sides. |
| 6:38:16 | The commander-in-chief runs special forces. ED.1 also mentions intelligence. | Missing | land/src/App.svelte:100,275,888–902 offers side controllers and staff automation with no dedicated command or intelligence permissions. |
| 6:38:31 | The designer includes raiders for play interest despite a claimed minor operational effect. | Context | The claim concerns motivation. There is no specified global cap on operational impact here. |
| 6:38:48 | Raiders strike supply dumps and convoys, relying on players to keep movements secret. | Match | R:126–34,154–59 implements raids on real or dummy stocks and exposed trucks. test-raids-game.mjs:38,69,172,198. Visibility is qualified below. |
| 6:39:01 | Axis has the Almasy special detachment. | Match | vendor/cna/data/oa/de.json:3366–86 defines DSA as one raider counter. raider_forming.rs:62–75 validates its ownership. |
| 6:39:11 | The historical intelligence mission and later biographical corrections differ from the game portrayal. | Context | This discussion through 6:43:01 adds no espionage or nationality procedure. The playable counter is German. |
| 6:43:09 | The Axis detachment uses the same long-range patrol system as the LRDG. | Match | raiders.rs:50–85 and R:92–119 share the raider class. Both OA definitions give CPA 50 and recce movement. |
| 6:43:25 | Form raiders from reconnaissance or armoured-car TOE. | Match | raider_forming.rs:90–134,165–85 removes one point, checks nationality and training, and leaves at least one point behind. land/combined.patch:930–38 adjusts training eligibility. |
| 6:43:32 | The new unit is immediately off the visible map. | Conflict | raider_forming.rs:189–92 initially places the counter visibly in its source hex. movement.rs:863 hides it upon movement. Some scenario counters already start hidden. P11. |
| 6:43:40 | Opponents should not see a concealed patrol’s route. | Partial | view/state.rs:450–54 strips hidden units from opponent views. A raid reveals the counter, as P11 confirms. Local saves contain both sides, so user trust remains necessary. |
| 6:43:48 | Sabotage enemy airfields and aircraft on the ground. | Match | R:71–80,141–52 and A:973–1000 separate runway capacity from grounded aircraft, including restrictions on strips and flying boats. test-raids-game.mjs:83,106. |
| 6:43:48 | Destroy unescorted trucks. | Partial | R:85–90,154–59 targets unattached trucks without riders, with protected class and load selection. It checks no separate hex-wide escort here. test-raids-game.mjs:172. |
| 6:43:56 | Damage a supply dump on a successful raid. | Match | R:126–34 and test-raids-game.mjs:38,69,198 cover a guard check, a 10% loss on 1–2 and a live LRDG raid through save and reload. |
| 6:44:05 | Axis may field one raider and Commonwealth two at a time. | Match | OA de.json:3366–86 and cw.json:9324–69 provide one DSA and two LRDG identities. raider_forming.rs:72–88 bars duplicates and delays re-formation after loss. |
| 6:44:12 | Only German points can form the Axis raider. | Match | raider_forming.rs:99–114 requires the source and raider to have the same nation. The Axis counter is German. |
| 6:44:21 | Two more Commonwealth commando units exist in addition to the patrols. | Partial | The SAS has its own unit and raid handler in R:120–24. Layforce is a scenario note. The corrected unit names and supply conditions appear below. |
| 6:44:30 | Only Commonwealth LRDG may raid Rommel. | Match | raiders.rs:119–42 limits the order to a Commonwealth raider in its movement segment. P11 used LRDG 1. |
| 6:44:43 | §31 provides a mobile independent commander counter. | Match | OA de.json:1819–38 assigns Rommel CPA 60 and no combat ratings. rommel.rs:19–28 tracks his map location. P11. |
| 6:44:59 | Friendly troops in his hex gain one morale. | Match | rommel.rs:31–42 adds the OA stack bonus to qualifying Axis participants. combat/assault.rs:639 includes it in adjusted morale. |
| 6:44:59 | Sharing the commander’s hex raises CPA by five. | Partial | phases.rs:139 and rommel.rs:100–46 grant the bonus to Axis combat units and HQs starting the stage with him. Separation can revoke it and impose excess movement costs. |
| 6:45:07 | At the start of each turn with Rommel present, roll two dice for recall to Germany. | Match | phases.rs:135–38 calls rommel.rs:80–98 at the opening stage. The method emits both rolls and requires him to be on the map. |
| 6:45:24 | A total of 12 removes his benefits and sets Axis initiative to three for the turn. He returns next turn. | Match | OA de.json:1834–37 and rommel.rs:47–60,80–97 clear the recall before testing again. The counter remains registered at its hex during absence. |
| 6:45:31 | No corresponding named commander counters for other generals. | Match | rommel.rs:19–23 and the three OA files supply a single commander entry. Other named formations are distinct from that class. |
| 6:45:49 | The LRDG moves secretly into Rommel’s own hex to raid. | Conflict | raiders.rs:146–57 requires adjacency to a present, unrecalled Rommel. The supplied §27.62 requires entry. The implementation explicitly applies ordinary enemy occupancy instead at raiders.rs:115–119. P11 rejected an A1816 raid from A1816 and accepted one from A1817. |
| 6:46:05 | Use the two-dice Raid on Rommel chart labelled 27.54. | Match | raid-on-rommel.json cross-references §27.92 and the printed 27.54 heading. raiders.rs:167–73 charges ten CP then adds two d6. P11 covered totals 2–12. |
| 6:46:17 | Four attempts in a campaign or once in shorter games. | Match | raiders.rs:44–48,159–68 checks the cumulative count. data.rs:133–36 classifies every slug containing campaign, including short-campaign-game. P11 refused a second attempt in Rommel’s Arrival. |
| 6:46:26 | Permanent success is unlikely. | Match | raid-on-rommel.json assigns removal only to 12. With two fair d6 this is one combination in 36. P11 (audit/check-air.mjs:208–30) checked every possible sum. |
| 6:46:35 | A roll of 2 temporarily lowers Axis initiative to three after a wound. | Match | raiders.rs:189–93 and rommel.rs:47–54 set that override. P11’s turn-26 attempt set the expiry through turn 28. No separate injury counter. |
| 6:46:43 | A 4 has no lasting effect because the commander is away. | Match | P11 and raiders.rs:180–95 produced no result. The anecdote does not cause a Berlin recall. The raider still spends CP and is revealed. |
| 6:46:50 | A 10 produces no capture because of a disguise. | Match | P11 (audit/check-air.mjs:208–30) verified the no-effect row and ten CP spent. raid-on-rommel.json omits the descriptive story. |
| 6:47:02 | A 12 captures Rommel and removes him permanently. | Match | raiders.rs:181–85 moves him to eliminated and clears contact. P11 verified the saved location. This differs from temporary recall. |
| 6:47:17 | Remaining outcomes either do nothing or eliminate the patrol. | Match | P11 found guarded losses on 3, 9 and 11 and no effect on 5–8. raiders.rs:174–204 exempts an unguarded target from those losses and separately removes a raider exhausting its CPA. |
| 6:47:29 | §27.65 gives +1 for a Commonwealth player related to specified authors or actors. | Missing | raiders.rs:167–73 uses the unmodified dice total. No personal relationship option or modifier is exposed. |
| 6:47:36 | The corresponding Axis friendship joke grants no benefit. | Context | raiders.rs:167–73 applies no Axis adjustment. Film anecdotes through 6:48:14 add no procedure. |
| 6:48:22 | Repeated battalion description is corrected at 6:49:14 to two unassigned Commonwealth infantry units. | Partial | OA cw.json:1948–62 places the SAS outside a parent formation. vendor/cna/data/scenarios/rommels-arrival.json:948 mentions the absence of a printed Layforce counter. |
| 6:49:30 | A Battalion is Layforce and the SAS Brigade is battalion-sized despite its title. | Partial | Supplied §§27.71 and 27.81 describe both. OA cw.json:1953–55 fills the infantry battalion slot for SAS. There is no equivalent playable Layforce OA entry. |
| 6:49:38 | Both can land behind enemy lines. | Partial | A:1029–38,1553–63 supports SAS airdrops. R:120–24 handles its airfield raid. No Layforce or dedicated commando sea landing was found in fleet.rs or A:1059–70. |
| 6:49:38 | A full turn of free supply after landing. | Missing | Supplied §§27.74 and 27.84 specify three stages including landing, with SAS limited to sea or air. land/combined.patch:810–19 records landing and C:179–82 checks movement, with no such exemption in L. |

## Online play and closing observations

These are comparisons of player workflows. External services, subscription terms, credits, upload dates and the accuracy of the language-learning comparison are outside the rules check.

| Time | Video mechanic | Status | Sandfront evidence |
| --- | --- | --- | --- |
| 6:49:55 | The simulation is presented as an experience and source of information. | Context | This is a design aim. It introduces no additional order or victory requirement. |
| 6:51:12 | Use modern tools in place of paper sheets and calculators. | Match | C:106–13 serialises game state and land/src/App.svelte:929 opens the digital field book. P1–P11 demonstrate automated calculations. |
| 6:52:23 | Remote play avoids assembling ten players in the same room. | Partial | land/src/App.svelte:247–53,819 has a network client path and local side controllers. The bundled server.mjs:210–26 supplies model endpoints. No hosted ten-seat session was established or tested. |
| 6:53:04 | Coordinate over private team channels with roles shielding enemy information. | Missing | land/src/App.svelte:888–902 offers local seat control and a handover screen. It explicitly describes open local information. No built-in role chat. |
| 6:53:10 | All participants need board access and editable TOE logs. | Partial | land/src/FieldBook.svelte:46 and C:106–13 provide live data and portable saves. There is no shared free-edit TOE worksheet. |
| 6:53:49 | Tabletop-style online board with draggable pieces, counters and reference charts. | Partial | README.md:21–25 describes selection and destination orders plus rule lookup. The application validates moves. There is no free physical placement or external module import in this path. |
| 6:54:20 | Many counters and external logs make tabletop handling cumbersome. | Context | This is the speaker’s usability judgement. The game supplies an in-app field book in land/src/App.svelte:929. |
| 6:54:43 | A downloadable Vassal module offers online hex play. | Context | The example describes another platform. Sandfront uses its own save format and engine. |
| 6:55:34 | The board starts with counters already positioned. | Partial | LandOrders.deploy in land-orders.js:439 can automate legal setup. P9–P11 started with deployed scenarios. Some opening positions involve choices. |
| 6:55:41 | Buttons give immediate chart and rule access. | Match | land/src/App.svelte:707,984,1007,1038 supports manual search and direct phase, objective and raid references. README.md:48 describes the supplied index. |
| 6:56:02 | Shared chat shows dice and players can annotate counters. | Partial | P9 and P11 expose dice in order results. rommel.rs:86–93 logs both recall dice. No general chat roller or arbitrary counter-writing tool was found in land/src/App.svelte. |
| 6:56:18 | Premade shared spreadsheets are possible, though the speaker prefers making custom logs. | Context | A recommendation about record keeping. C:106–13 stores structured saves. |
| 6:57:19 | Print archived paper forms, fill them at setup, then convert the workflow into digital sheets. | Context | Optional learning method. README.md:48,54 distinguishes indexed data from archived scans and printed forms. |
| 6:57:43 | Teammates anywhere can edit the same sheets and redesign them over time. | Missing | land/src/App.svelte:749–58,789–808 provides local autosave and JSON export. Live collaborative spreadsheet editing is external. |
| 6:58:14 | The tutorial closes with a recap of charts, rules and tools. | Context | No additional procedural requirement. |
| 7:01:39 | Time to play is compared with language study and other projects. | Context | These estimates concern time spent at the table. |
| 7:02:26 | Learning each rule alone does not demonstrate their interactions. | Context | The controlled probes isolate claims. test-campaign.mjs exercises integrated orders. Neither proves exhaustive conformity. |
| 7:02:59 | Some viewers might prefer a short sample of the campaign. | Context | README.md:39 documents a guided game. The remaining closing remarks through caption 3320 introduce no further rules. |
