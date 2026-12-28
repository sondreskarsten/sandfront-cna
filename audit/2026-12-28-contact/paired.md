# Covered garrison guns across four paired campaigns

Each cell runs from `65bc713` (policy) to `4cdf06f` (stall). These runs predate
the minimum ammunition check in `55e7991`, aircraft evacuation and the later
crew upkeep and shared fuel rules. They measure the original garrison change only.

| Seed | Side | Assault orders | Resolved | Longest gap | Closing gap | Score | Unused production points |
|---|---|---:|---:|---:|---:|---:|---:|
| 7 | Axis | 26 → 26 | 15 → 15 | 298 → 298 | 298 → 298 | 2322 → 2322 | 2247 → 2247 |
| 7 | CW | 18 → 18 | 9 → 9 | 170 → 170 | 170 → 170 | 783 → 783 | 783 → 783 |
| 19 | Axis | 29 → 32 | 11 → 13 | 197 → 228 | 197 → 228 | 2276 → 2282 | 2201 → 2207 |
| 19 | CW | 40 → 31 | 7 → 9 | 302 → 186 | 302 → 186 | 798 → 760 | 788 → 750 |
| 23 | Axis | 34 → 39 | 13 → 17 | 183 → 149 | 183 → 81 | 2315 → 2305 | 2240 → 2230 |
| 23 | CW | 19 → 19 | 11 → 16 | 191 → 183 | 191 → 183 | 826 → 825 | 816 → 815 |
| 41 | Axis | 20 → 20 | 13 → 13 | 314 → 314 | 314 → 314 | 2303 → 2303 | 2208 → 2208 |
| 41 | CW | 10 → 10 | 3 → 3 | 175 → 175 | 175 → 175 | 806 → 806 | 796 → 796 |

Gaps count consecutive stages without a resolved assault by that side. Other
fire or orders can occur. A surrender and a rolled result may coexist on one
order. Across both sides, orders fell from 196 to 195 while results rose from
82 to 95. All eight games reported Axis strategic victory. Within each pair
objective points stayed fixed. Every score difference came from §64.74 unused
production. Four seeds cannot establish balance or sustained contact.

* Seeds 7 and 41 matched at every recorded stage.
* Seed 19 first differed at report 14 (5.2), with one extra Axis move and
  12 more movement fuel. Both sides resolved two more assaults by the end.
  The Axis closing gap grew by 31 stages. CW barrage fire entries fell from
  120 to 28. Axis and CW spent 303 and 2762 more movement fuel respectively.
* Seed 23 first differed at report 51 (17.3), with two extra Axis moves and
  one more Axis assault order involving surrender. The Axis closing gap
  shrank by 102 stages. Axis and CW spent 39 and 1011 more movement fuel.
  Stage summaries cannot identify the moving unit or isolate later causes.

## Reproduce

From the repository root with Node 24 and the two campaign artifact directories, run

```sh
node audit/2026-12-28-contact/paired.mjs verification/campaign20/policy verification/campaign20/stall
```

The verifier checks all eight provenance files against the commit IDs, Node
version and SHA-256 values of the four Git blobs in each build. Only
`land-orders.js` differs among those files. It reduces all 333 ordered reports
per run with [summarize](../2026-12-27-play/summarize.mjs), matches every
`outcome.json`, reconciles both scores, then checks [paired.json](paired.json).
Stage hashes use trimmed JSONL with LF endings. Append `--print` to emit
the recomputed comparison instead of checking the recorded comparison.
