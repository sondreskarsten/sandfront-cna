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

## Immediate dismount after a transfer

**An eligible rider can give up its entire assignment in the same supply distribution window.** This remains a separate order from detaching the trucks from a formation. The rider must be at cohesion −4 or better. Detachment, remount, phase, loaded cargo and forced dismount handling are unchanged. The usual staff still chooses to finish.

The archived build used the original truck ID in the mount order but the current ID to detect a prior mount. The whole ten light points of T31 keep their ID, while five medium points taken from T34 become T44. Both carry the same 1 Saharan/Libyan Bn in C0716. Only the second could immediately dismount. The old JavaScript implementation at `bef9e88` and its Rust port at `9ce9005` shared that ID comparison.

The supplied 8.92, 8.95–97, 53.11 and 53.23 allow assigning and removing points in organization subject to the cohesion limit. Erratum 8.97 concerns a subunit leaving a parent during movement. It gives no special status to a split truck ID. Under 53.24 there is no additional load or unload CP during supply distribution. This check changes the allocation of carrying capacity, distinct from a motorized unit fighting dismounted while retaining transport under 8.94.

The reference at `0311d0d0121504ce8ebb7a83788c0328b8b4078b` provides additional evidence.

- `tests/testthat/test-y-rule-cases.R` for 8.92 checks immediate removal and restoration of the unit's walking allowance. `test-a-reserve-organization.R` checks the organization window, separation exception and voluntary cohesion limit. See `R/movement.R` in `split_trucks`.
- `reference.R` runs strict logistics in the actual supply distribution and reorganization segments. Transferring all three medium truck points from a three-point convoy or part of a five-point convoy gives 10 → 20 → 10 CPA and restores the donor's balance. At cohesion −4 the return works. At −5, in a different hex, or during ordinary movement, it fails.
- `R/supply.R` confirms the medium truck capacities, allowance and weather-dependent water costs. `R/derived.R` confirms that five or fifteen medium points cannot cover a pool of six five-point battalions. These are local controls. R returns the points to a named convoy in this example. Combined separately releases the rider and leaves the points attached to its unit. No depot stock is created by releasing the rider.

## Compatibility and reproduction

`return-before.json` captures the original packaged engine from `40baba657016c2031d558524b9a80708aca52917`. The 18 recorded opening commands are replayed on a fresh seed 7 deployment. The old command, event, mounted save, ordinary finish and next save are pinned separately for T31 and T34. Compare the original T31 view after removing only the new dismount offer. T34 already allowed this action and its complete view and dismount event and save remain pinned. Both mounted positions get reopened before the return. The proof also checks wrong-side rejection, refusal of late and repeated orders, the −5 threshold and truck, fuel and cargo conservation. There is no save migration.

The earlier packaged WASM was `b75946e0251127b10842573e2147ca738a8f1fffa71ab420634bba6ccf06accf`. With those bindings, run `node audit/2026-12-28-mounting/return-proof.mjs --prior` to reproduce the asymmetry. The ordinary regression should fail on T31 there. With the corrected engine, omit `--prior`.

Rebuilt WASM `82d2f34722dbcc98c489ade6b043e397d7aba0985cfaf3d603d5f55b93e8cbe7` passed the before-and-after proof. The nine archived deployments completed all 432 commands with trace digest `e58f456efe134abb493ff492435328a07e315a024efb6ba250f56821f7c39f56`. The replay prints one different staff suggestion relative to the historical orders. Its `changed` field counts suggestion differences while the replay applies the recorded command. None of the 432 commands mounts a rider, so the separate whole and partial cases are essential.

Run in the repository root with Node 24, R 4.6.1 and the supplied R checkout path in `$rules`.

```powershell
Rscript --vanilla audit/2026-12-28-mounting/reference.R $rules
node audit/2026-12-28-mounting/return-proof.mjs
node audit/2026-12-26-play/replay.mjs check audit/2026-12-26-play/open-choices-frozen.json 48 --open-choices
$env:SANDFRONT_MOUNT='1'
node --test --test-concurrency=1 tests/mounting-staff.mjs
$env:SANDFRONT_MOUNT=$null
```

Without the opt-in the quick check runs only up to the initial logistics decisions. For detailed JSON lines, run `node audit/2026-12-28-mounting/study.mjs` separately. This repeats the six full openings and checks the same pairs. No saved games are needed.
