# Campaign replacements

The combined Campaign Game, Short Campaign and Desert Fox Campaign use [the production rules](crates/cna-support/src/pools.rs). [Training](crates/cna-support/src/training.rs) has its own file, and production-game.js passes calls to both. All combined scenarios include Commonwealth morale training. The source data are the supplied [§17 rules](sandfront-rules/sandfront_rules_16-18.json), [§20 rules](sandfront-rules/sandfront_rules_19-24.json), [production and training tables](sandfront-rules/tables_01.json), [1979 corrections](sandfront-rules/errata_1979.json), [campaign adjustments](sandfront-rules/scenarios.json) and [§64 objectives](sandfront-rules/sandfront_rules_59-65.json).

## Commonwealth training

Under §17.3, some new Commonwealth formations begin at the lower of two morale ratings. In **Commonwealth training**, choose individual units or **Train all eligible units**. Eligible hexes include Cairo, Alexandria, Helwan, Amiriya, Aboukir and Dekheila. A battalion in the same hex must have its full basic morale and at least one third of its assigned strength. For example, two of six points suffice. Units carrying tanks need a tank instructor. Other units use an infantry instructor. One instructor can teach several units.

Keep the instructor and trainees together and spend zero CP with them until the stage ends. Each six completed stages raises a trainee’s morale by one, up to its basic rating. An interruption costs the current stage and preserves earlier progress. Units leave training automatically at full morale. **Release** lets a unit deploy early and return to study later. Existing saves retain their prior morale ratings.

## Reinforcement track

The [reinforcement track](sandfront-rules/reinforcements.json) sends light, medium and heavy trucks to the Tripoli or Cairo truck parks in the specified stage. This also applies in shorter scenarios except The Last Chance. Trucks can be assigned from the parks and are not preattached to named arrivals. In the three production campaigns the Tiger convoy lands at Alexandria on turn 32, stage 3. Its four Mk VI Light, thirteen Crusader I, twenty-seven Matilda and three A13 points train for six stages. These scheduled arrivals do not spend production points or use a regular supply shipment.

## From order to unit

1. **Production planning** runs before the naval convoys. Each equipment order shows its size, delivery date, available pool and victory points spent. Choose a single point or a larger batch. Repeating single-point orders permits intermediate quantities. Each purchase is final. End planning to conserve unused production for victory scoring.
2. **Axis** orders normally arrive two turns later. Change the landing port, lane and stage before buying. Tripoli is the default. Working Axis-held Benghazi and Tobruk accept replacements within their stacking limits. French guns are available locally in Tunisia. Axis trucks are ordered separately in the arrivals window. When the shipping roll occurs, the [convoy module](CONVOY-GAME.md) reserves replacement tonnage before general supplies. Clearing supplies leaves the reservations intact. A convoy attack can destroy personnel or equipment. No points are refunded for losses at sea or failure to land.
3. **Commonwealth** infantry and truck rolls occur automatically. Equipment is optional. Choose a Cairo or Alexandria hex for new equipment and for all that turn’s infantry. Truck arrivals default to Cairo. **Split truck arrivals** sends up to a quarter of each type to Alexandria. Four turns later the arrivals are spread across the three stages. Trucks join the real transport parks.
4. **Training** can count from the landing stage. Keep a trained infantry battalion with infantry for three stages or reconnaissance for six. Tanks need a tank battalion for six stages. The instructor must have full basic morale and at least one third of its assigned strength. Keep it in the same hex or the Tripoli box at stage close. A missed class delays readiness by one stage. Commonwealth points use the schools listed above. Axis points use Tripoli or a major city. Guns take one stage to unpack without an instructor, including the two French types issued locally in Tunisia. Infantry taught throughout turn 7 can join a unit in turn 8 stage 1. Arrivals are earmarked for eligible formations, with preference for losses and local units. Unassigned points wait for a recipient.
5. **Earmark** in Unit replacements lets you split a group or change the receiving unit. A withdrawn or eliminated recipient triggers reassignment at the next organisation or replacement transport window. Transfers retain ordinary training progress. For commandos such as the SAS, each restored TOE needs three infantry points and twelve stages under the assigned unit at a training centre. The unit must remain there at zero CP to earn each stage. Changing the recipient resets this specialist instruction. Stock at an enemy-held site is lost, including points still in training.
6. **Replacement transport** runs during truck movement. Select a trained group and choose a reachable friendly dump or unit. A declared enemy zone of control blocks movement unless a friendly combat unit occupies the affected hex. Infantry uses available trucks under the carrying and movement limits. Vehicles can move independently. Commonwealth guns, tanks and reconnaissance can use **Rail** to move up to ten points via the working railway. The train shares the traffic restrictions and directional capacity of the logistics ledger. The draft becomes available for absorption at a later organisation step. Trips from Tripoli or Tunisia enter at Nofilia.
7. **Unit replacements** offers recovery when trained points share a hex with their recipient below strength. The engine reserves space for equipment already in repair, increases the receiving unit’s TOE and charges one CP per two points rounded up. It also charges a parent in the same hex. The points leave the local stock immediately. Heavy weapons battalions need one infantry point and one gun. Folgore and Ramcke battalions need two infantry points per TOE and their headquarters accept the light anti-tank gun of their nationality.
8. **Malta** can receive trained Commonwealth anti-aircraft points through strategic air orders. One light point adds one AA and one heavy point adds four. The transfer consumes the same stock used for mainland replacements.

## Upgrades

- Under §20.5, an eligible zero-anti-armour reconnaissance unit can use one trained Stuart, Pz II, Italian L6/40 or Italian armoured recce point, according to nationality. An upgrade restores a missing point when there is room. At full strength it converts an existing point. Each upgraded point has anti-armour 1 and offensive close assault 3. The native engine tracks the number upgraded. Commonwealth units in infantry divisions are excluded, including the Australian 18th Brigade exception.
- The printed German code in §20.51 conflicts with both rosters. Code gg identifies an engineer. The game uses ff, the actual zero-anti-armour German reconnaissance code. Reconnaissance upgrades open in turn 39, stage 1 (July 1941), under §20.55. The unit still needs eligible trained equipment in its hex. The chart has no M11/39 production line.
- From turn 87, July 1942, §20.77 allows Commonwealth infantry with 1/2 ratings to spend one infantry point per current TOE in a single order. These points can be used before training finishes, once they have arrived at the unit. The new rating is 2/2 with unchanged TOE. Later replacements cost one point per TOE.

## Victory and planning limits

Under §64.74 every unspent chart point is worth one victory point. The rule excludes aircraft, trucks and Commonwealth infantry. Axis infantry counts. A confirmed order reduces the balance immediately, even if the shipment is subsequently lost. The end-of-campaign score uses this balance once. Earlier sudden victory conditions still apply.

| Starting stock eligible for §64.74 | Axis | Commonwealth |
| --- | ---: | ---: |
| Full campaign | 2,493 | 958 |
| Short and Desert Fox campaigns | 2,401 | 878 |

The charts impose a lifetime pool, planning dates and a rate per turn, calendar month or two-week period. Two-week limits apply to the current and previous planning turns together. Shared rows use one pool. When the chart gives two numeric periods, the first caps early orders and both contribute to the lifetime total. Short-campaign adjustments reduce the pools before any orders. The Desert Fox Campaign uses the same adjustment as the Short Campaign because it also starts from the Rommel setup and uses campaign victory.

The correction to §20.72 gives a one-month lead and the planning month’s chart. The game uses four turns per month and the four-turn delays in §20.78. Axis requests cannot schedule a naval shipment beyond the final printed shipping month.

## Staff recommendations

The computer checks current losses before planning, including the opening turn. The native engine reserves space for equipment held in repair. The staff then deducts points already landed, in transit or ordered, including cargo on scheduled convoys. A unit still on the map at zero strength can receive points if the land engine permits it. The staff looks first for a model the unit already uses. If no match exists it uses the compatible equipment class.

To conserve victory points, the staff recommends purchases up to six points per side each turn, counting purchases already made by hand. It ignores requests that would finish training beyond the last turn. For Axis shipping, truck bookings and equipment recommendations together should use at most half the lowest possible convoy tonnage. The computer also checks truck stacking at Tripoli. These are planning preferences. Human commanders can make larger orders under the normal chart limits.

The Short Campaign opens with Commonwealth equipment requests. Axis shortages are in German units whose replacements are still unavailable. The staff may finish a planning round without ordering anything. For replacement transport it prefers the receiving unit’s own hex, then a nearer stop with stores, fuel and water. For example, stock Nofilia at A2703 to enable onward journeys from Tripoli.

## Scope

The system covers 23 German, 20 Italian and 24 Commonwealth finite rows plus the Commonwealth dice tables. The [native equipment list](vendor/cna/data/tables/weapon-systems.json) provides matching combat names. Broad gun classes and visible unit types determine eligibility when detailed model limits are unavailable. Special conversion costs use identifiable unit descriptions. Actual unit rebuilds use the native strength ceiling.

Replacement groups use one leg per stage, a four-store allowance per point per turn of movement, map routes from the logistics module and fixed off-map distances. Transit is recorded as a destination and availability date. Independent close-assault defence by replacement counters and discretionary battalion withdrawals under §64.75 are outside this module. The native reinforcement and repair tracks remain separate.

Run `node --test test-production-game.mjs test-convoy-game.mjs` for deterministic checks including opening purchases, real unit recovery, training and early release, scheduled arrivals, rail and truck movement, convoy losses and save/reload. The Alexandria upgrade fixture advances the production calendar separately while keeping the 11th Hussars and 1 Buffs in their original hex.
