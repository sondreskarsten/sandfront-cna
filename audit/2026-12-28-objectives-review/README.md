# Which objectives reach adjudication at 0:29:21?

Evidence for the [scenario overview](../video-examples/coverage.md) on `900af86`, seed 7. All nine official starts have at least one scheduled ending in the table below. Eight were played from new games here. The ninth uses an earlier combined campaign and an exact replay of its final decision. This supports a narrower gap than the previous statement that only The Last Chance has a full playthrough.

| Scenario | Mode and stages | Orders observed | Decision and scope |
| --- | --- | --- | --- |
| Graziani’s Offensive | Land, 18 | 596 total | Axis tactical. Supplied holdings at Fort Maddalena, Giarabub, Sidi Barrani and Sollum. No unchecked entries. |
| Italian Campaign | Land, 60 | 1,675 total | Axis tactical 90–0. Tobruk 50, Derna 20, Giarabub 10 and Benghazi 10. The Italian cut-off override did not fire. |
| Rommel’s Arrival | Land, 37 | 706 total | Commonwealth tactical. Tobruk satisfied the tactical test. Bardia prevented a strategic win despite holding Benghazi. The report evaluated all 11 conditions across five levels with no unchecked entries. |
| Desert Fox Campaign | Land, 256 | 3,983 total | Commonwealth strategic 0–200. Tobruk and Benghazi each scored 100. |
| Operation Crusader | Land, 23 | 713 total | Commonwealth tactical 0–5. Tobruk 4 and Giarabub 1. The single modeled Halfaya location C3922 had no holder. |
| The Last Chance | Combined, 3 | 162 after deployment | Axis tactical 15–0 on sheet strength. The Axis strategic objective at Alexandria failed. No unchecked entries. |
| The Long Retreat | Land, 27 | 806 total | Axis tactical 1–0 from Mersa Matruh. The special Commonwealth award for a zero total was not exercised. |
| Short Campaign Game | Land, 256 | 3,983 total | Commonwealth strategic 0–200. Same two scoring places as Desert Fox. Both extend Rommel’s Arrival, with different group numbers. |
| Campaign Game | Combined archive, 333 | 18,486 total in resumed save | Axis strategic 2,322–870. Benghazi 75 plus 2,247 unused production against 870. Zero net withdrawal half-points. |

Points are Axis–Commonwealth. Counts for land games include setup. [Graziani](../../test-land.mjs) uses a fixed script with movement and combat. [The Last Chance](../../tests/video-scenario-replays.mjs) closes optional combined windows and resolves required combat. Counting accepted calls to its `play` helper after deployment gave 162 on this build. Its final save contains 384 land entries and 38 combined actions, including deployment. The [previous 156](../video-examples/scenarios-weather.md) is not a fixed assertion in that test.

The [six extended tests](../../tests/video-objectives-review.mjs) deploy through the commander, choose Axis as Player A, pass or end movement and use the first available suggestion for required decisions. Each verifies every stage declaration against the scenario dates, the terminal report against the actual game-over event, the first clock beyond the endpoint, and save and view stability after reload. Order counts for this policy are diagnostics. These are low-activity examples of scheduled scoring. They say little about tactical competence, force balance or the likelihood of any outcome.

## Archive cross-check

The [first trace](../../examples/first-run.jsonl) covers GT1.1 through GT111.3 and enters GT112.1 after scoring. Its final cursor is 18,411, including 38 deployment orders. The [resumed trace](../../examples/finish-run.jsonl) shares the cursor 17,965 at GT109.1 and records 521 subsequent decisions. The lengths of the two histories differ by 75 decisions and agree on the entire victory report, as described in [COMBINED.md](../../COMBINED.md#replaying-the-full-campaign-finish).

The new default test verifies continuity within each trace, 333 initiative declarations in the saved log and identical reports. It issues the final Axis pass from the [last patrol](../../examples/campaign-game-7-last-order.json) and compares the result byte for byte with the [saved ending](../../examples/campaign-game-7.json), including 9,579 land orders and 8,907 combined actions. Only this last decision was re-executed from that archive. The [later contact comparisons](../2026-12-28-contact-eval/README.md) document further 333-stage campaigns under different policies. They are separate observations.

## Limits on coverage

- Land games use abstract supply. The [end scoring implementation](../../crates/cna-game/src/victory.rs) tests occupation and supply under the scenario’s settings. The two 256-stage land games omit the combined production ledger. Their result cannot predict the combined score.
- The engine retains scenario notes under `unchecked` even for calculations visible in the report. Italian Campaign retains three notes, Crusader four and Long Retreat two. [Crusader’s scenario data](../../vendor/cna/data/scenarios/operation-crusader.json) leave the second Halfaya hex unresolved. These examples cannot settle the printed interpretation.
- All three campaign endings retain notes for §§64.74–64.76. Production and the winning ratio can be checked directly in the combined ending. No nonzero withdrawal balance or early automatic win is demonstrated.
- Keep the overview partial for full combined coverage. It now has a completed example of each objective family. There is no fresh combined replay here of all nine starts, every scoring branch, or the unofficial reduced exercise.

## Reproduce

Run from the repository root in PowerShell with the matching browser engine. The first command includes the archive cross-check. The second opts into the six longer land games, which take several minutes.

```powershell
node --test --test-concurrency=1 --test-name-pattern "29:21|Graziani.s Offensive runs|the campaign awards" tests/video-calendar.mjs tests/video-scenario-replays.mjs test-land.mjs tests/video-victory.mjs tests/video-objectives-review.mjs
$env:SANDFRONT_OBJECTIVES='1'
node --test tests/video-objectives-review.mjs
Remove-Item Env:SANDFRONT_OBJECTIVES
```
