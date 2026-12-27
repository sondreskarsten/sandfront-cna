# Ground counter availability

Run from the repository root with the matching built Land Game module.

```sh
node audit/2026-12-27-units/inventory.mjs 19 > inventory.tsv
node --test tests/unit-availability.mjs
Rscript --vanilla audit/2026-12-27-units/check-return.R /path/to/sandfront-rules
```

The TSV contains one row for each of 1,045 unique IDs in [the three supplied ground rosters](../../vendor/cna/data/oa) per scenario. Counts go to stderr. Each deployment uses the actual combined game and automatic placement. Seed 19 produced these 9,405 classifications.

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

Three full campaign entries warrant separate readings. The schedule at 92/3 identifies 11 RHA as a refit of the existing regiment. The 200 Guards sheet calls it the second counter for the same formation. The 20/2 schedule uses Rommel as the DAK counter, while the commander sheet note describes him arriving with HQ. The supplied R roster lists Rommel at 20/2. These discrepancies do not establish three extra formations.

## Fifth Indian Division at turn 75, stage 3

The supplied R tables at `15c342c` withdraw IDs 293–297 and 306–308 at 46/3. ID 307 returns at 73/1. Only 293–297 and 306 return at 75/3. This agrees with the chart 4.43a row marking only the division headquarters as `hq_only`, separately naming the 9th Brigade and 144 Field. The 1st Duke of York’s Cavalry (308) must remain away.

The original module at `c32027e` returned 16 division members in an isolated save with the entire division absent. That fixture exposes ten unwanted counters, including cavalry. A played campaign can have fewer extras because existing pieces block duplicate entries. The native regression lands the original units, executes the scheduled withdrawal, then checks the returned and withdrawn ledgers. The WebAssembly test advances through two legal passes from organisation after adjusting the clock, checks exact IDs and Cairo placement, and tests an ordinary 14-counter Sirte arrival at 10/3 as a control.
