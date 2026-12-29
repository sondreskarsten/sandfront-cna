# Does the Axis spend movement points and keep fighting?

In [four full campaigns](https://github.com/sondreskarsten/sandfront-cna/actions/runs/52378781340) on main at `dd01d8ad8d6c84125c6d599033adac9f901af159`, the Axis won four strategic victories. Both computer commanders used the automatic September opening. The games lasted 333 stages each and involved 102,839 decisions.

| Seed | Movement CP | Stages with movement CP | Resolved assaults | Last assault stage | Final score |
| --- | ---: | ---: | ---: | ---: | ---: |
| 7 | 2,858 / 11,963 | 117 / 284 | 12 / 14 | 93 / 71 | 2,313 / 836 |
| 19 | 2,328.5 / 15,643.5 | 102 / 317 | 12 / 10 | 179 / 91 | 2,270 / 787 |
| 23 | 2,439.5 / 13,228 | 107 / 305 | 22 / 11 | 34 / 66 | 2,321 / 760 |
| 41 | 2,469 / 13,052.5 | 100 / 309 | 15 / 16 | 31 / 252 | 2,333 / 775 |

Each pair lists Axis first and Commonwealth second. CP sums the cost reported by movement events. A positive stage contains at least one paid move. The counter does not measure total legal opportunities. Zero resolved assaults can include other fighting, such as battery fire or surrender.

**The Axis spent 10,095 movement CP, but only moved at a cost in 426 of 1,332 stages.** The Commonwealth spent 53,887 in 1,215 stages. In turns 75–111, only the Commonwealth resolved an assault, once. Neither commander recorded a declined attack on the tracked assignment decisions. Earlier orders and supply determine whether targets become available.

Of 9,237 Axis points, 8,877 came from unused production under [§64.74](../2026-12-28-score/README.md). The Axis also held more geographic points in every game. A commander comparison must track contact separately from the victory verdict.

The last movement reports flagged 537 of 775 Axis combat units as dry, compared with 146 of 583 Commonwealth units. The Axis made 134 delivery orders. It took no Tripoli road order across 1,623 decisions offering one. Offers can recur in the same window. These observations identify constraints to test, without establishing that taking a particular job would sustain combat. See the [interrupted march trial](../2026-12-28-contact55/) and [previous supply reserve trial](../2026-12-28-campaign-comparison/).

## Verify

Run `node audit/2026-12-29-campaign55/results.mjs` from the repository root. The four gzip files contain the original stage JSON lines. The verifier checks the digest of each decompressed report, all stage numbers, cumulative totals and adjudication. [The manifest](run.json) records the published artifact digests and four source files. At collection each ZIP matched GitHub's digest, its provenance matched the pinned Git files, and the recomputed summary matched the uploaded outcome. The raw reports describe that revision before the map and formation changes. To repeat the experiment on another revision, run the full campaign diagnostics workflow for the same seeds and preserve the new provenance separately.
