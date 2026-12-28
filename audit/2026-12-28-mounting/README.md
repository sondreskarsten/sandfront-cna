# When would the commander benefit from mounting infantry?

**Leave the ordinary opening alone.** The first-ranked commander moves both sampled columns into enemy adjacency on foot, at exactly the same CP cost and to the same hex as when mounted. The independent battalion has many more choices when mounted. The commander has no reason to use them in these positions. This is an opening experiment in Combined, with no change to normal games.

## Why the offers stay unused

At the last logistics decision of each side, after automatic distribution orders and before ending the window, the engine lists every eligible pairing. Both seeds give the same inventory.

| Side | Offers | Distinct riders | Independent movement leaders | Attached riders, by offer | Attached truck offers | Within two hexes of visible enemy | In staff menu |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Axis | 77 | 50 | 13 | 69 | 33 | 12 | 1 |
| Commonwealth | 53 | 21 | 9 | 39 | 16 | 8 | 1 |

- `crates/cna-support/src/orders.rs`, `mount_jobs`, requires empty, stationary parked trucks and compatible carriage. The donor must be unassigned or attached to the rider or its chain of command. Each mount has priority −1 and each dismount −2.
- `land-orders.js` ranks positive support commands first, followed by finishing, optional jobs, then examples including one per section. A top choice will therefore skip motorisation even if a player can order it. The ordinary controller in `test-computer-play.mjs` takes that top choice.
- Many listed choices compete for the same points. The six Libyan battalions at C3920 have six offers against T9, a single 15-point pool of medium trucks. A battalion here requires five. One order leaves five other foot battalions in the same column. Under §19.4x the engine rejects a solo move from an attached battalion until detachment. The trial leaves command intact and queries the actual leader.

## The paired experiment

For each seed, play three fresh deployments of `Game.combinedGame('campaign-game', seed)` with `LandOrders.deploy`. Take the usual orders in one, insert a single Axis mount in the second and a single Commonwealth mount in the third. No modifications to pieces, supply, orders, weather or opposition. A mount is eligible for sampling only at a normal finish choice. The selector sees the active player's view and transport report. It rejects unassigned trucks, freight, stale seats, pinned, engaged, dry, ration-short and unarmed troops. Choose an armed unit two hexes from a visible enemy, preferring fewer slower companions, fewer points, medium over heavy at equal count, then order ID. The attached Axis case is an intentional test of the constraint. Exposure of translated display terms through `situation()` limits this selector to research.

Use the ordinary staff again after that intervention, including opposition, declarations, reactions, loss allocation, convoy orders and the next logistics. Check the engine preview and apply every movement order, even a sealed preview. Tally actual movement steps. Read ledger balances solely for measurement. All four paired runs left the recorded opposing metrics identical. Only these two independent samples were followed through movement, while the opening inventory counts all offers.

| Seed | Column | Reachable hexes | Adjacent destinations | Adjacent with zero DP and no shortage | Same cheapest clean CP | Same route CP | Same army CP |
| --- | --- | --- | --- | --- | ---: | ---: | ---: |
| 7 | Axis | 95 → 95 | 16 → 16 | 16 → 16 | 2 | 3 | 24 |
| 53 | Axis | 95 → 95 | 16 → 16 | 16 → 16 | 2 | 3 | 21 |
| 7 | CW | 121 → 666 | 21 → 37 | 13 → 31 | 1 | 1 | 32 |
| 53 | CW | 138 → 713 | 24 → 37 | 15 → 31 | 1 | 1 | 30 |

Each arrow runs from ordinary to mounted. Reach is the engine quote at the first free movement decision of the side. Adjacency uses visible enemy combat hexes and the same sheet geometry as the staff. Interruptible paths remain included. The count excluding interruptions among the clean adjacent hexes was 3 → 3 for Axis and 2 → 5, 1 → 1 for CW respectively. A quote alone establishes neither arrival nor an attack. CP totals sum actual moved events once per step.

- Axis II Libyan Bn rides five medium points from T9, now T44, with the 2nd Libyan Infantry HQ. C3920 → C4020 → C4021 costs 2 + 1 CP. It spends 5 additional fuel.
- Commonwealth 1st RNF MG Bn rides three medium points from T6, now T39. C3721 → C3821 costs 1 CP. It spends 3 additional fuel. Its highest clean CP quote rises from 8.5 to 20.5, unused.
- Both reach adjacency in both arms. The remaining T9 and T6 trucks are left for lack of water in both treatments. The mounted portion travels with a water issue already paid. Escort messages confirm the carrier movement. The movement command fuel bill by itself omits the carrier. See `crates/cna-support/src/routes.rs` in `escort`.

## Supplies and the next decision

The table records successful immediate road deliveries in the stage-one convoy phase from the amounts after breakdown in `routes.rs`. It excludes the convoy's own fuel bill. It also shows tank and cargo balances just before that side closes its following logistics window.

| Seed | Side | Delivered fuel | Delivered water | Truck fuel left | Cargo water left | Army water at next issue, release → keep |
| --- | --- | --- | --- | --- | --- | --- |
| 7 | Axis | 0 → 0 | 155 → 155 | 4170 → 4165 | 1674 → 1664 | 273 → 278 |
| 53 | Axis | 31 → 31 | 81 → 101 | 4146 → 4141 | 1825 → 1820 | 273 → 278 |
| 7 | CW | 16 → 16 | 86 → 86 | 1884 → 1881 | 562 → 556 | 93 → 96 |
| 53 | CW | 16 → 16 | 124 → 124 | 1888 → 1885 | 706 → 703 | 94 → 97 |

Seed 53 sent 71 water from C4707 to C4021 instead of 51. Both arms still ended with identical aggregate depot stocks. The measured differences in army inventories were the carrier fuel and water shown above. Ammunition, stores, truck counts, unit stock and fuel cargo remained the same in each pair. The two riders both had zero ammunition before the second water issue, with or without trucks. At that check the Axis rider had four strength points and five truck points, CW two and three.

For the last column, fork the mounted position twice in stage two. On one fork, actually order dismount and end logistics. On the other, just end logistics. Both mounted riders could dismount and neither suffered a forced drop. Keeping them cost five or three more water, as expected from `water_need` and `hydrate` in `crates/cna-support/src/run.rs`. The number of dry unit records was unchanged between release and retention (Axis 0 and 4, CW 2 and 1, seeds 7 and 53). Releasing removes the rider, leaving the truck attached to that unit. It does not immediately create free depot transport.

These two seeds cannot estimate a drop probability. In other positions, remaining mounted puts transport at risk from water shortage, withdrawal over a blocked route, salt marsh, breakdown and combat losses. Check `routes.rs` in `escort`, `events.rs` in `settle` and `orders.rs` for the cohesion restriction at −5. A low-risk policy would first require a specific objective that an independent unit or entire column cannot already reach cleanly. Only consider attached, empty trucks with a local water and fuel margin and a subsequent supply plan. Require renewed movement approval when movement actually opens. A lack of a live formation quote at the earlier logistics decision is a reason to abstain. Recheck the next issue before retaining trucks. Avoid pre-playing sealed replies or reading future outcomes to decide. This opening supplies no positive evidence for automatic reassignment.

## A separate inconsistency in immediate dismount availability

Under seed 7 the Axis partial T9 → T44 and CW partial T6 → T39 offer an immediate dismount. Whole T31 → T31 for 1 Saharan/Libyan Bn at C0716 does not. The same-window check in `mount_jobs` looks up the prior action by the current truck ID. `split` in `routes.rs` changes this ID for a partial allocation, while the action history uses the original ID. The difference is reproducible in `tests/mounting-staff.mjs`. The test reports it and checks that an available reverse order cannot duplicate trucks, fuel or continually remount the same rider.

The supplied R revision `0311d0d0121504ce8ebb7a83788c0328b8b4078b` permits both full and partial three-point transfers and their immediate return in a small, non-strict inventory example. See `R/movement.R` in `split_trucks`. These are transfers between designations, whereas Combined dismounts retain attachment, so the R probe does not settle the intended timing of Combined's reverse action. Align those semantics explicitly before changing a default. If the same-window restriction is retained, key it to the rider. For the manual controls, `R/supply.R` confirms medium transport numbers, first-line allowance and weather-dependent water. `R/derived.R` confirms that five or fifteen medium points cannot carry a pool of six five-point battalions. The R controls do not simulate the complete campaign.

## Reproduce

Base `40baba657016c2031d558524b9a80708aca52917` with its packaged WASM, Node 24 and R 4.6.1. Run in the repository root with the supplied R checkout path in `$rules`.

```powershell
Rscript --vanilla audit/2026-12-28-mounting/reference.R $rules
$env:SANDFRONT_MOUNT='1'
node --test --test-concurrency=1 tests/mounting-staff.mjs
$env:SANDFRONT_MOUNT=$null
```

Without the opt-in the quick check runs only up to the initial logistics decisions. For detailed JSON lines, run `node audit/2026-12-28-mounting/study.mjs` separately. This repeats the six full openings and checks the same pairs. No saved games are needed.
