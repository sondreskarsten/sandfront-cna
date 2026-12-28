# Axis control at the start of a scenario (§54.41, F207)

**The combined engine implements reading A.** The supplied rules checkout f12ea7437c367747acb0814c368a6b9841635979 also selects A by default. Its change 39f7b15 (#126) makes an alternative B executable. Native play has no corresponding opening switch at 3f9e541. This review covers ownership and connectivity only. It leaves train timing (F206, R-072) and water service alone.

## Evidence and classification

The supplied data-raw/map/sentence_map.csv entries for §54.41 require five contiguous hexes and last passage by a land combat unit. Prior passage before setup is unspecified. The supplied inst/variants/points.csv and readings.csv identify A as inferred and B as an alternative. On leaving setup, R/sequence.R start_game calls R/logistics.R start_rails. A sets no extra marks. B starts with passage marks on intact rail sites **strictly west** of the easternmost Axis combat unit. The boundary uses R/hex.R hex_column, without a stagger adjustment. Occupied Axis rail sites count in both readings, including those at the boundary. Commonwealth occupation excludes a site.

Native [rail_hexes](../../crates/cna-support/src/rail.rs) uses current friendly combat and HQ positions plus existing passage records, excluding the enemy and broken rail. The first Axis [stage opening](../../crates/cna-support/src/run.rs) records occupied rail sites. [Movement events](../../crates/cna-support/src/events.rs) then update possession. In both GT102 starts the Axis ledger includes broken D3133, which contributes nothing to the intact network. Check ownership after that exclusion. The [separate railway water comparison](../2026-12-26-functions/rail-water.md) explains why Axis water access in group 4 cannot establish a train route.

## Opening observations

The [native test](../../tests/rules-round26-rail.mjs) deploys each combined scenario at seed 7. The [R probe](openings.R) uses the same seed, printed map, logistics and air, places the free setup, executes the setup player and starts each listed scenario twice on copies of that placement. It records [all eight openings](openings.jsonl) with their occupied hexes, held hexes and longest connected stretch. Each cell below counts **intact held sites**. The final column is a controlled calculation on the native board.

| Combined start | R scenario | R default A | R selected B | Native | Native board under B |
| --- | --- | ---: | ---: | ---: | ---: |
| grazianis-offensive | Graziani's Offensive | 0 | 0 | 0 | 0 |
| italian-campaign | The Italian Campaign | 0 | 0 | 0 | 0 |
| rommels-arrival | The Race for Tobruk | 0 | 0 | 0 | 0 |
| desert-fox-campaign | No separate scenario in scenario_list | — | — | 0 | 0 |
| operation-crusader | Operation Crusader | 0 | 0 | 0 | 0 |
| the-last-chance | The Last Chance | 5 | 206 | 7 | 89 |
| the-long-retreat | The Long Retreat | 5 | 206 | 7 | 89 |
| campaign-game | Full campaign | 0 | 0 | 0 | 0 |
| short-campaign-game | Short campaign | 0 | 0 | 0 | 0 |

Only the two GT102 deployments distinguish A from B. On these native starts, C3226 is the first site in sorted order added by B. The printed E3133 for 12th Bersaglieri places the easternmost Axis combat unit far to the east in both engines. [The scenario data](../../vendor/cna/data/scenarios/the-last-chance.json) flag this placement as uncertain. These results retain E3133. R also uses railway lines in the Delta outside the native Alexandria–Matruh network. The full R alternative gives a longest component of 129. A gives four.

## First difference and controlled comparison

In sorted order, the first default discrepancy is D3231. R places III/133 Fanterie at D2606 while the native player places it at D3231. The second is D3714, where native artillery and flak stand. For example, 528 Artillery starts at D2610 in R and D3714 natively. In B the additional occupancy difference on the shared network is E3004, occupied by the R 94th Heavy AA Regiment. That unit starts at E3102 natively.

The [matched R probe](matched.R) isolates these three location changes on The Last Chance, projects the map onto the native military line, and invokes start_rails and axis_rails directly. [Both sets of results](matched.json) agree exactly with the native locations in both GT102 starts. Under A the same seven sites are held, with a longest stretch of four. Under B the same 89 sites are held and 87 are on stretches of at least five, the largest containing 76.

To observe actual connectivity the test calls the production logistics refresh on disposable copies, using 900 tons of trial rolling stock per site. With unmodified ownership it retains none. With a supplied B ledger it retains exactly the 87 qualifying sites. These markers isolate the five-hex test. They do not represent starting stock or establish that a train can depart. The original save is checked byte-for-byte and round-tripped.

## Reproduction

Run `node --test tests/rules-round26-rail.mjs` from the repository root. The nine native runs and the scenario inventory passed against the checked-in R results. To regenerate and compare both R outputs, set `SANDFRONT_RULES_127` to the clean pinned checkout and optionally `RSCRIPT` to the Rscript executable. Full setup takes several minutes. The probes were run with R 4.6.1 on the desktop.
