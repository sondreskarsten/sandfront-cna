# Ground counter availability

Run from the repository root with the matching built Land Game module.

```sh
node audit/2026-12-27-units/inventory.mjs 19 > inventory.tsv
node --test tests/unit-availability.mjs
Rscript --vanilla audit/2026-12-27-units/check-return.R /path/to/sandfront-rules
```

The TSV contains one row for each of 1,045 unique IDs in [the three supplied ground rosters](../../vendor/cna/data/oa) per scenario. Counts go to stderr. Each deployment uses the actual combined game and automatic placement. Seeds 19, 37 and 83 gave the same counts for these 9,405 classifications.

| Scenario | Deployed | Later | Optional | Conditional | Eliminated | Absent |
|---|---:|---:|---:|---:|---:|---:|
| Campaign | 286 | 729 | 26 | 1 | 0 | 3 |
| Desert Fox campaign | 209 | 537 | 26 | 1 | 0 | 272 |
| Graziani | 286 | 21 | 26 | 0 | 0 | 712 |
| Italian campaign | 286 | 126 | 26 | 0 | 0 | 607 |
| Crusader | 347 | 54 | 26 | 0 | 0 | 618 |
| Rommel’s arrival | 209 | 158 | 26 | 0 | 6 | 646 |
| Short campaign | 209 | 537 | 26 | 1 | 0 | 272 |
| Last Chance | 528 | 0 | 26 | 0 | 0 | 491 |
| Long Retreat | 528 | 0 | 26 | 0 | 0 | 491 |

- **Deployed** means present in the engine after deployment, including boxes. The detail gives its location. Six eliminated Italian battalions in Rommel’s arrival have their own status.
- **Later** means the first eligible date in the scenario window from the [schedule](../../vendor/cna/data/tables/reinforcement-schedule.json), E-035, dated replacements or a scenario override. It includes arrivals in the opening stage after deployment. The scan expands descendants up to the date limit, respects exclusions and HQ-only rows, and gives scenario placements priority. It projects eligibility. It does not play every intervening stage, predict losses, or report subsequent withdrawals and returns for an already deployed counter.
- **Optional** covers battle groups and raiders formed by player action (§§19.71, 27.13). The necessary units, phase, capacity and morale still matter. **Conditional** is II/155 replacing I/75 on reassignment to 21 Panzer. See [arrival.rs](../../crates/cna-game/src/arrival.rs).
- **Absent** means no independent entry route found within the window. The TSV gives the sheet date when available. Dynamic guard and ground support counters, supplies, ships and aircraft are outside this roster.

### Three full campaign IDs without separate entries

The IDs below are absent as independent reinforcements. Each has a representation in play. The R check reads the supplied `order_of_battle` directly at `15c342c`. The WebAssembly tests use clock-isolated saves.

- **DAK HQ.** R unit 972 is Rommel, with the note “sheet name: Deutsches Afrika Korps HQ”. The [German roster](../../vendor/cna/data/oa/de.json) has two IDs and a commander note saying both arrive together. The schedule at 20/2 explicitly identifies the HQ counter as Rommel. The observed arrival is one commander in Tripoli. Adding a second HQ would contradict the schedule and R identity.
- **200 Guards.** R unit 143 has both designations in its sheet title. The [Commonwealth roster](../../vendor/cna/data/oa/cw.json) describes the January 1942 change of name. The 20/3 arrival in Cairo and the 97/2 withdrawal use 22 Guards. [Motor brigade logic](../../crates/cna-game/src/sheet_notes.rs) accepts either ID. There is no scheduled change of ID or second brigade.
- **11 RHA.** R unit 196 is the refitted form of unit 10. R `arrival_dates()` explicitly excludes 196. The towed regiment enters at 59/3. The schedule at 92/3 excludes an additional arrival. In a combined replacement window the existing regiment began its Cairo refit at 88/3. It could finish at 92/3 after twelve stages, but not at 92/2. All six guns changed to self-propelled under the existing ID. Both El Alamein scenarios start with the self-propelled ID alone.

The campaign’s “SP 25-pounder Gun” and El Alamein’s “SP 25-pounder” both [resolve](../../crates/cna-data/src/weapons.rs) to [weapon:cw:sp-25-pounder-gun](../../vendor/cna/data/tables/weapon-systems.json).

The confirmed availability error is the over-broad return below. Next priority is to compare all scheduled withdrawals and returns against R `formation_moves` at the individual counter level, including substitutes. A first-entry inventory cannot detect a wrong second appearance.

## Fifth Indian Division at turn 75, stage 3

The supplied R tables at `15c342c` withdraw IDs 293–297 and 306–308 at 46/3. ID 307 returns at 73/1. Only 293–297 and 306 return at 75/3. This agrees with the chart 4.43a row marking only the division headquarters as `hq_only`, separately naming the 9th Brigade and 144 Field. The 1st Duke of York’s Cavalry (308) must remain away.

The original module at `c32027e` returned 16 division members in an isolated save with the entire division absent. That fixture exposes ten unwanted counters, including cavalry. A played campaign can have fewer extras because existing pieces block duplicate entries. The native regression lands the original units, executes the scheduled withdrawal, then checks the returned and withdrawn ledgers. The WebAssembly test advances through two legal passes from organisation after adjusting the clock, checks exact IDs and Cairo placement, and tests an ordinary 14-counter Sirte arrival at 10/3 as a control.
