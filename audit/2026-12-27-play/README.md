# How often the armies engage

[The original calendar](https://github.com/sondreskarsten/sandfront-cna/actions/runs/52168193063)
and [the corrected calendar](https://github.com/sondreskarsten/sandfront-cna/actions/runs/52169018817)
each ran four games to the end of stage 333. The commanders and campaign
adapter stayed the same. The second run also records orders that produced a
surrender. The same order can include a rolled result.

| Seed | First difference | Final VP, Axis / CW | Unused production VP, Axis / CW | Movement CP, Axis / CW | Assault orders, Axis / CW | Longest gap without assault or battery order, Axis / CW |
| --- | --- | --- | --- | --- | --- | --- |
| 7 | None | 2360 / 814 | 2265 / 814 | 2422 / 11913.5 | 20 / 28 | 159 / 159 |
| 23 | None | 2329 / 791 | 2254 / 781 | 2495.5 / 9699 | 31 / 27 | 264 / 159 |
| 41 | 268 | 2330 / 764 | 2235 / 764 | 2765.5 / 9052 | 18 / 12 | 248 / 238 |
| 19 | None | 2276 / 798 | 2201 / 788 | 2912 / 11423.5 | 29 / 40 | 197 / 14 |

The table uses the corrected calendar. Seed 41 originally ended with 765 CW VP,
all from unused production, and 8926.5 CW movement CP. The Axis won all eight.
The gap counts stages and only tracks those two kinds of order. Movement CP
excludes combat expenditure. Neither measure establishes that a side passed
up a legal attack.

Under §64.74 orders from the production charts reduce the balance that scores
at the end. Movement CP have a separate ledger. Unused production accounts
for most of each result. Check deliveries, readiness and legal orders before
drawing conclusions about incentives.

## Reproduce

Use Node 24. Download the four campaign artifacts from each run into separate
directories, retaining campaign-7, campaign-23, campaign-41 and campaign-19
subdirectories. After artifact expiry, use the workflow with the recorded source
commits. Run these commands from the repository root.

```sh
node --test audit/2026-12-27-play/test-*.mjs
node audit/2026-12-27-play/compare.mjs calendar original corrected
node audit/2026-12-27-play/compare.mjs commander corrected changed-commander
```

The comparison checks the seed, build identity, recorded result and continuity
of each report. It allows the known reporting change only for the calendar pair.
A missing surrender measurement stays unknown. The first difference refers to
shared report fields. It cannot rule out earlier differences in unreported state.

| Run | Source commit |
| --- | --- |
| Original | f5a34aa30d0c16849f44bc83800f694ab70c72aa |
| Corrected | 08ff7c27eef80168f3540b60f9e00c98323236ed |
