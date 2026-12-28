# Does a supply reserve lead to more fighting?

**The Axis won all eight full campaigns at the strategic level.** Holding back supplies for shipments through Nofilia more than doubled Axis movement expenditure. Across the same four seeds it produced two more Axis assaults and four fewer Commonwealth assaults. Only three assaults by either side occurred in the last 37 turns across all eight games.

Keep this supply policy experimental. A higher delivery count does not establish sustained contact. A more direct experiment is to compare continuing a legal interrupted march with stopping, while keeping the same units, objective coverage and supply limits. The [contact study](../2026-12-28-contact32/README.md) has examples of both outcomes.

## What changed

Each game ran for 111 turns and 333 operations stages. The two campaigns for each seed first differed in the fifth stage when comparing cumulative game reports without the experimental counters. All four standard campaigns also matched an earlier control at every stage on these measures.

| Seed | Axis assaults | Commonwealth assaults | Axis points | Commonwealth points |
| --- | ---: | ---: | ---: | ---: |
| 7 | 16 → 15 | 16 → 18 | 2,367 → 2,273 | 830 → 784 |
| 19 | 12 → 9 | 10 → 8 | 2,270 → 2,168 | 787 → 810 |
| 23 | 23 → 27 | 13 → 11 | 2,317 → 2,461 | 776 → 807 |
| 41 | 15 → 17 | 16 → 14 | 2,333 → 2,280 | 775 → 803 |

Arrows run from standard play to the reserve experiment. The two commander builds used the same simulation, order generator and campaign script. This comparison predates the subsequent changes to captures and reinforcement records. Four seeds do not establish a general win rate.

| Axis totals | Standard | With reserve |
| --- | ---: | ---: |
| Movement CP spent | 10,311.5 | 20,792.5 |
| Deliveries | 128 | 786 |
| Resolved assaults | 66 | 68 |
| Assaults in turns 75–111 | 0 | 1 |
| Production purchase orders | 631 | 784 |
| Geographic objective points | 380 | 560 |
| Unused production credit | 8,907 | 8,622 |
| Victory points | 9,287 | 9,182 |

## Why the Axis still wins

The movement counter sums the CP paid on moves. It cannot tell how much movement capacity went unused. The [scoring comparison with R](../2026-12-28-score/README.md) explains a separate credit under §64.74. The starting eligible production pools are worth 2,493 for the Axis and 958 for the Commonwealth. The Axis total includes infantry. Commonwealth infantry earns no such credit. One purchase order can spend more than one point.

In these games, unused production accounts for about 96% of Axis points with standard play and 94% with the supply reserve. The Axis also had the higher geographic score in each pair. The counters recorded no declined attacks. They do not establish that the commanders pursued every possible attack. Movement and earlier commitments determine which attacks become available.

## Evidence and reproduction

[Standard run](https://github.com/sondreskarsten/sandfront-cna/actions/runs/52283031287) at [db520d3](https://github.com/sondreskarsten/sandfront-cna/commit/db520d36b0098a0d1de955ebd67d90cbbb435723) and [reserve run](https://github.com/sondreskarsten/sandfront-cna/actions/runs/52284222709) at [37f5101](https://github.com/sondreskarsten/sandfront-cna/commit/37f5101a4fc2453aea854c660d3df53a3877a388) used Node 24.22.3. [The extracted results](campaigns.json) retain each side’s counters, the supply experiment settings and the SHA-256 digests of the inputs. The recorded final totals were compared with independent aggregation of all 2,664 stage records.

For each build and seed, run the matching play-campaign workflow. For local reproduction use its recorded commit, set `SANDFRONT_CONVOY_COUNTS=1`, and set `SANDFRONT_RELAY=reserve` only for the experimental build. Replace `7` with each of the four seeds.

```sh
node test-computer-play.mjs campaign-game 333 7 > stages.jsonl
node audit/2026-12-27-play/summarize.mjs stages.jsonl 7 > outcome.json
```

Run `node audit/2026-12-28-campaign-comparison/check.mjs` on the present checkout to check the arithmetic and paired build identities from the recorded counters. This last command does not simulate a campaign.
