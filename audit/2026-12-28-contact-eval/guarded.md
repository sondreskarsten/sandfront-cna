# Garrison reinforcement with a payable gun attack

Across four paired seeds the guarded commander issued 180 assault orders
against 170 in the base runs. Resolutions rose from 114 to 124. **Both
seeds 7 and 19 lost resolutions** (four and five respectively). Seeds 23
and 41 gained ten and nine. Battery fires fell from 427 to 342. Recorded
movement fuel rose from 78,730 to 85,397. This is a tradeoff across four
games, with no evidence of a change to the strategic Axis result.

The closing stretch without a resolution shortened for Axis in every pair.
For CW it lengthened in three pairs. Seed 19 warrants particular scrutiny.
CW went from 49 to 298 closing stages without a resolution while moving
more often and spending more movement fuel. Seed 41 went the other way
with 302 to 46. These reports cannot attribute the change to a particular
gun, route, water supply or missed target.

## Base / guarded

Both sides used the same commander within each game. The comparison covers
the whole garrison change (4cdf06f plus 55e7991) on c6b535d versus 814fe21.
It predates shared-ammunition retries. The only gameplay file changed
between these builds was land-orders.js. The first difference is the first
unequal stage report, which need not identify the first different order.

| Seed | First difference | Decisions | Axis score | CW score | Axis unused | CW unused | Axis objectives | CW objectives |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 7 | 15 | 25845 / 25727 | 2340 / 2323 | 766 / 770 | 2245 / 2228 | 756 / 770 | 95 / 95 | 10 / 0 |
| 19 | 3 | 25535 / 26138 | 2312 / 2292 | 791 / 799 | 2217 / 2197 | 791 / 789 | 95 / 95 | 0 / 10 |
| 23 | 10 | 25552 / 25409 | 2323 / 2332 | 791 / 793 | 2228 / 2237 | 791 / 793 | 95 / 95 | 0 / 0 |
| 41 | 3 | 26358 / 23433 | 2305 / 2323 | 777 / 819 | 2230 / 2248 | 777 / 819 | 75 / 75 | 0 / 0 |

| Seed and side | Orders | Surrender | Resolved | Longest gap | Closing gap | Fires | Moves | Fuel | Final dry / reported (base → guarded) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 7 axis | 27 / 27 | 11 / 10 | 18 / 18 | 192 / 153 | 192 / 153 | 45 / 45 | 228 / 248 | 3246 / 3189 | 133/189 → 133/194 |
| 19 axis | 18 / 20 | 5 / 8 | 14 / 12 | 211 / 162 | 211 / 151 | 40 / 40 | 210 / 232 | 3018 / 3657 | 137/196 → 146/206 |
| 23 axis | 19 / 23 | 5 / 5 | 13 / 17 | 311 / 153 | 311 / 153 | 44 / 34 | 231 / 216 | 3204 / 3477 | 144/204 → 138/195 |
| 41 axis | 32 / 33 | 10 / 12 | 19 / 23 | 281 / 183 | 281 / 183 | 60 / 42 | 282 / 273 | 3435 / 3461 | 136/192 → 128/181 |
| All axis | 96 / 103 | 31 / 35 | 64 / 70 | — | — | 189 / 161 | 951 / 969 | 12903 / 13784 | 550/781 → 545/776 |
| 7 cw | 28 / 26 | 11 / 14 | 21 / 17 | 141 / 183 | 141 / 183 | 66 / 59 | 1054 / 1011 | 17837 / 17950 | 30/141 → 41/142 |
| 19 cw | 20 / 10 | 11 / 4 | 10 / 7 | 210 / 298 | 49 / 298 | 61 / 14 | 877 / 1216 | 15606 / 18390 | 50/155 → 30/152 |
| 23 cw | 11 / 18 | 6 / 10 | 8 / 14 | 263 / 81 | 49 / 81 | 83 / 23 | 861 / 1071 | 15265 / 17932 | 38/149 → 31/146 |
| 41 cw | 15 / 23 | 6 / 12 | 11 / 16 | 302 / 112 | 302 / 46 | 28 / 85 | 1079 / 964 | 17119 / 17341 | 36/143 → 44/134 |
| All cw | 74 / 77 | 34 / 40 | 50 / 54 | — | — | 238 / 181 | 3871 / 4262 | 65827 / 71613 | 154/588 → 146/574 |

Normalized stage SHA-256 (base then guarded)

~~~
7 e9a08f37bb5920031ada36dac438ff442caf0d6178f319eeee9ab1ee9c680492 65c8283af2c5e475c7fb352be2c3a4b68a524000b6b880436d12c75913dade5b
19 395de8a1b4464fff130eef84156d50c8105a11650cd5bff9712299cdd88f0843 dd0d25ab47b56456db3e87d012a30a2e78b51399d2f1af1231525678646799ec
23 4993e009bb64fb0f0d5e4dd58876fd391768b6b06aa2594d92c6cd8593edeeb4 7d31c6fb6df402ba841e50dee7000ddfb8dbf248ce7189417a7f9864783df3bf
41 34ef5574aeadee379851ebe716ded5efe7122af04579045ad84540160b5147dd 357d5fa0ae02d0763dfe1e7f9bddfb43133f3acebaa9316fc8189dd4aa534a13
~~~

Gaps count consecutive stages with no assault resolution for that attacker.
Orders with surrender can also yield resolutions. Fires count individual
barrage entries. The runner counts fuel from movement receipts only.
Readiness is the first movement observation in a stage. Each campaign has
116 CW stages with incomplete loads (301 missing observations each, 302
in guarded 41). All Axis stages and all final observations were complete.
These runs lack the earlier contact probe. Dry counts cover all reported
combat loads, including units away from the front.

## Reproduce

~~~sh
node audit/2026-12-28-contact-eval/guarded.mjs verification/campaign20 --verify
~~~

Use --json for every outcome, including all cumulative counters, score
components, gaps and missing coverage by build and side (stages, observations).
Use --tables to regenerate the tables. Verification checks each recorded
commit, Node version and four file hashes against the pins in guarded.mjs.
The file pins were checked against the corresponding Git blobs. The script
checks all 333 stages per game for ordered reports, cumulative counters,
readiness dates and counts. It rebuilds each outcome from stage reports,
checks score arithmetic and compares tables and SHA-256 hashes of trimmed
LF-normalized stages.jsonl. There is no independent order replay.
