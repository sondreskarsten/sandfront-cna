# Water and the first ammunition load at contact

A truck carrying water can keep a tank in action at the next issue. If its opponent attacks sooner, the tank also needs ammunition. With only two medium truck points available, the old bulk order delivered water and stores. In the controlled Axis defence below, every tank point surrendered before the water issue.

## Campaign observations

The private contact runs at 593e4296 record stage aggregates. [measure.mjs](measure.mjs) takes the contact directory and reads stages 223–333, GT75.1 through GT111.3. The observation counts come from movement close. They can include the same counter in successive stages. The order counts subtract cumulative totals at stage 222 from those at stage 333.

| Seed, side | Adjacent | Dry | Empty ammunition | Empty fuel | Auto-logistics | Auto-convoy | Named deliveries | Empty returns |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 41 Axis | 777 | 777 | 777 | 333 | 38 | 0 | 0 | 0 |
| 41 CW | 415 | 414 | 0 | 0 | 66 | 110 | 62 | 0 |
| 23 Axis | 0 | 0 | 0 | 0 | 38 | 24 | 6 | 0 |
| 23 CW | 0 | 0 | 0 | 0 | 42 | 111 | 41 | 0 |

The action counters measure selected high-level orders. A single bulk order can send multiple deliveries. The traces omit truck inventories, routes, specific menus and saves. Neither side made an assault or recorded a rearming move in these 111 stages. Seed 23 also recorded zero combat observations two hexes away. Ammunition ranking cannot restore contact in seed 23 or make a legal route appear in the stalled Axis tail of seed 41. This is an earlier opportunity to prevent the loss of a defence. No full campaign was rerun for this check.

## Scope of the change

* [LandOrders](../../land-orders.js) presents up to twelve support choices and can select an urgent water run or a local objective need ahead of the bulk order. Movement has its own search budget. At contact a single exposed defender normally holds. A dry vehicle cannot move under the [supply restrictions](../../crates/cna-support/src/events.rs).
* [Native convoy jobs](../../crates/cna-support/src/orders.rs) require a legal route and a parked, available truck. They retain two offers per destination and commodity. Bulk dispatch reranks after each job and requests each ID at most once, up to 128. The [routing code](../../crates/cna-support/src/routes.rs) excludes enemy hexes and declared hostile zones, pays water and fuel, observes the driving allowance and excludes transit and already moved trucks. A direct delivery can reach an engaged stack outside a declared hostile zone.
* The change raises an existing ammunition job above routine stores and below water. It requires a visible adjacent enemy combat position, no ammunition among ordinary combat recipients or in local issue stock, a delivery covering at least one shot and enough water for the next issue including staged loads. The estimate uses today's weather. No enemy stocks, identities, future rolls or combat orders enter the ranking. The original legal offers and their dispatch procedures remain intact.
* On this fixture water stays aboard at the field location, ammunition unloads for immediate use and [distribution](../../crates/cna-support/src/run.rs) clears thirst later. Stores and fuel can still lose a scarce truck to ammunition. Next-stage heat, losses and intervening combat can exhaust the delivery. An explicit auto-convoy logged in an older game is a policy order whose internal choices may change under this build.

## Order comparisons

[The tests](../../test-computer-sustain.mjs) deploy campaign seed 41, then isolate XXIL and 1 RTR. They set a GT1 half A convoy window, two medium truck points at C3424, the friendly dry tank at C3426, the opponent at C3427, controlled supplies and the seed-41 dice offset 55. The force, clock, enemy readiness and supplies are controlled inputs. Support unrelated to distribution and truck transport is declined. Both commanders make the movement, commitment, loss and assault decisions through the next convoy window.

Compared WASM ecd67494 with 0fdadc8f, using the same controller. The two-truck baseline dropped 28 water and 15 stores for the Axis or 21 water and 15 stores for CW. The revised bulk order kept the water and delivered four ammunition instead. Each truck spent one fuel and one water in transit.

| First side | Opponent at the convoy | Earlier policy | Revised policy |
| --- | --- | --- | --- |
| Axis | Ready | All nine XXIL points surrendered | CW assault at C3426, 21 raw vs 2. Seven Axis points survived. |
| Axis | Dry | Rehydrated but no assault | Four ammo issued and Axis assaulted C3427, 2 raw vs 21. Eight Axis points survived. |
| CW | Ready | 1 RTR surrendered | An assault resolved first. 1 RTR still surrendered before the next convoy. |
| CW | Dry | 1 RTR surrendered | An assault resolved and six CW points survived. |

For each side, hidden opposition, opposition two hexes away and one ammunition point already carried gave identical menus, decisions, events and saves across both builds in paired traces. Explicit water then ammunition orders gave identical events and saves. Only the second menu ranking changed. An independent three-truck control with four rounds and no stores at source delivered 28 water, four ammunition and 45 fuel. After hot-stage evaporation, distribution left 43 fuel, four ammunition and zero dry stages.

Run `node --test test-computer-sustain.mjs`. The suite passed eight checks on 0fdadc8f. Another 19 checks passed across test-computer-contact, test-computer-nofilia, test-computer-relief, test-computer-reserve and test-computer-stalls. To verify the campaign counts against the original local artifacts run `node audit/2026-12-28-front-supply/measure.mjs <contact-directory>`.
