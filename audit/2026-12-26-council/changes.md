# Change ledger

Order follows `git log --reverse 9b19b09..400a5429`. The first row predates PR 1. The right column identifies a boundary to inspect or a regression to keep. It does not assert that each commit passed an individual test. Run [coverage.py](coverage.py) for the full hashes, changed source and separate check filenames. Check counts and observed actions are in [README.md](README.md).

| PR | Commit | Change and play consequence | Review boundary |
|---|---|---|---|
| – | 98ccb12b | Retreat, HQ eligibility, patrol costs and dummy prices affect force survival and stores | `audit/check-land.mjs`, `audit/check-air.mjs` |
| 1 | 9b280490 | Separate original parent from attachment and form temporary forces | `battle_groups.rs`, `StackPanel.svelte`, AI formation gap |
| 2 | 9ce90059 | Native ledger now owns payments | `ledger.rs`, `test-accounting.mjs`, do not pay again in UI |
| 3 | f6bbe5ea | Repaired deployment and anti-armour shifts | `place.rs`, `combat/terrain.rs`, opening legality |
| 4 | becb437f | Moved flight, convoy and production decisions to native support | `air/orders.rs`, `test-production-game.mjs`, JS adapter remains |
| 5 | 9576b9a7 | Linked engineering, raids and ground payments | `engineering.rs`, `raids.rs`, check rejected spend |
| 6 | a580cbbf | Road congestion and morale can redirect movement or end a fight | `road.rs`, `combat/assault.rs`, dispositions are historical |
| 7 | a6c57458 | Captures, escapees, coastal guns and refit affect multiple phases | `coast.rs`, `guards.rs`, distinguish loss from later return |
| 8 | 411fe83e | Added sea transport and revised air responses | `sea.rs`, `test-convoy-game.mjs`, guard transport capacity |
| 9 | 0d1b5f63 | Mixed weapons constrain formation speed | `movement.rs`, `reach.rs`, quote and charge the same path |
| 10 | d872ed60 | 3D maps force state and order effects | `field-state.js`, distinguish unknown supply from zero |
| 11 | 37a3eada | Per-unit travel costs and Valletta transfers | `offers.rs`, `fleet.rs`, avoid stack-wide fuel assumptions |
| 12 | 6b3d63cd | Strategic air commitments constrain later lane action | `air/turn.rs`, `sea.rs`, test search before allocation |
| 13 | 27659b54 | 3D adds control zones, strength, pending marks and turn information | `field-overlay.js`, only some interrupts have marks |
| 14 | ffa99b64 | Revised stacking, retreat and special cases after rule review | `cycle.rs`, `zoc.rs`, watch shared footprint rules |
| 15 | db135fc9 | Later starts, partial rations, split aircraft and lost cargo | `air/orders.rs`, `sea.rs`, conserve totals on split |
| 16 | e36d8262 | Transit now shows endpoints and progress | `journeys.js`, avoid implying a current hex |
| 17 | b53781bd | Storm and coastal movement costs depend on phase | `cp.rs`, `phases.rs`, test weather boundaries separately |
| 18 | d6440a67 | Recovery units, training, transport weights and air ammunition | `facility.rs`, `test-production-game.mjs`, see reference drift |
| 19 | 3fc4c933 | Replacements use stack space and a last training stage can count | `cycle.rs`, separately check arrivals into occupied cities |
| 20 | af8dfc84 | Storms restrict work and truck use, Crusader initiative can recur | `phases.rs`, `engineering.rs`, phase reset |
| 21 | 56657d77 | Commandos land from ships and pay to drop | `commando.rs`, `raids.rs`, ensure visible transport assignment |
| 22 | 65ba2b69 | Later forces, HQ replacements and engineers use revised setup and costs | `arrival.rs`, `construction.rs`, scenario-dependent capacity |
| 23 | 06ab9bee | Withdrawals, parent changes and supply transfers interact with location | `attachment.rs`, `test-unit-state.mjs`, stale focus after transfer |
| 24 | 162ffaf2 | Squadron withdrawals have a size floor | `air/setup.rs`, test both sides of twelve |
| 25 | 4728cb5b | Initial harbour and Alexandria raid choices | `chariot_raid.rs`, `pending.test.ts`, conceal unannounced plans |
| 26 | 8a1e3b47 | Off-map prisoners and other journeys join 3D reporting | `test-journeys.mjs`, off-map is a state |
| 27 | 39532bc9 | Strike timing, repairs and shorter scenario replacements | `fleet.rs`, `pools.rs`, avoid receiving excluded drafts |
| 28 | 9140f8ee | Decline, select targets, jettison, hold fire | `air/combat.rs`, distinguish choice from automatic pairing |
| 29 | 06b2006a | Unarmed flights, scrambles, terrain shifts and pinning | `air/validate.rs`, check phase and fuel consequences |
| 30 | 992612c2 | Acting commander gets a lane strip | `LaneStrip.svelte`, `test-lane-rows.mjs`, maintain seat isolation |
| 31 | f61904f4 | Combat results alter reaction, prisoners and repair | `combat/losses.rs`, `prisoners.test.ts`, keep damage choice visible |
| 32 | ddb900a7 | More reaction and repair interactions | `blind.rs`, `breakdown.rs`, protect hidden information |
| 33 | 6fc13f9b | Axis lanes become announced information | `convoy.rs`, `view/events.rs`, separate announcement from hidden cargo |
| 34 | 26bbe289 | Owner answers patrols and strategic aircraft return | `patrol.rs`, `pending.test.ts`, command can change mid-action |
| 35 | 7488f795 | Further patrol and mission resolution adjustments | `view/state.rs`, `audit/check-air.mjs`, return only visible results |
| 36 | f5f2f2ef | Patrol entry, interception and weekly stock constrain raids | `raiders.rs`, `test-raids-game.mjs`, formation precedes raid |
| 37 | 32b7fd06 | Commandos and raiders interact with retreat and exits | `commando.rs`, `off_map.rs`, preserve embarkation state |
| 38 | 338c06e9 | Ground support and guards have physical counters | `test-naval-reader.mjs`, `audit/check-dispositions.mjs`, ledger still has open rows |
| 39 | e9239440 | Rail, road, engineers and sea transfers revised | `audit/check-limits.mjs`, lexical audit cannot establish play |
| 40 | b3bc61cb | Bot retains previously selected withdrawal substitute | `test-orders.mjs`, guard against choice loops |
| 41 | 2d572f99 | Bot tests legal end-of-move stacking | `land-orders.js` fits, do not reject transient moves by sight |
| 42 | 52c8010b | Captured equipment becomes useful after repair | `captured.rs`, `repair.rs`, repaired points still need recipients |
| 43 | ed6c49f0 | Extensive chart, setup, sheet-note and ruling changes | `sheet_notes.rs`, `audit/limits.csv`, verify interpretations individually |
| 44 | e51e2c29 | Road and rail arrivals avoid full destinations | `off_map.rs`, `rail.rs`, separate production arrivals remain a question |
| 45 | 105613f6 | Surrender, prisoner transport, rebuilding and western exits | `surrender.rs`, `rebuild.rs`, avoid accidental voluntary surrender |
| 46 | 9daee119 | Formation composition and guard exceptions revised | `organisation.rs`, `reassign.rs`, check slots in both directions |
| 47 | 400a5429 | Bot prefers a nearby friendly dump or city on retreat | `land-orders.js`, `test-orders.mjs`, ranking is distinct from legality |
