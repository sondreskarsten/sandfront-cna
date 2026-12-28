# R changes through #135 and the Crusader tank battalions

[update135.csv](update135.csv) compares R `f12ea7437c367747acb0814c368a6b9841635979` to `fb6ee2800846183cc8c0ea66e2fec4f9807ddc3c`. Six function entries were added and 16 changed. No entry was removed and 1,688 were unchanged under the [same parsed definition inventory](update127.md). Changes to tables, imported functions and unchanged callers are outside those counts. Column scope classifies the functionality without assuming parity.

From the repository root with clean R trees, [run the R probe](update135.R) to regenerate only this CSV. The [native checks](update135.mjs) require a build containing `4709b90`. The optional fixture contains three accepted orders in a new combined game.

```powershell
Rscript --vanilla audit/2026-12-28-functions/update135.R ../../../rules127 ../../../rules135
node audit/2026-12-28-functions/update135.mjs --fixtures ../proof135
```

## §62.41 at GT57 stage 3

The supplied R source `data-raw/json/scenarios.json` group 3 Axis land entry at line 1146 and [the native scenario](../../vendor/cna/data/scenarios/operation-crusader.json#L752) specify an Italian infantry division, with both III(M) and LII(M) starting attached. Each battalion has a free choice of eligible host. Neither acquires a permanent parent. The 1979 addition for §62.41 concerns another unit.

| Independent check per battalion | R #127 | R #135 | Native |
| --- | --- | --- | --- |
| Pavia C4407, Bologna C4608, Brescia C4804 | Attached | Attached | Attached |
| Ariete C4108, an armored division | Hidden from candidates but direct order accepted | Refused | Refused |
| Empty A1816 | Refused | Refused | Refused |

R now uses the same host predicate for candidate generation, direct placement and automatic placement. With seed 7 R put III(M) at C3819 with Savona and LII(M) at C4706 with Trento. Native put both at B4432 with Trieste. All are eligible. Exact automatic locations are policy choices.

**Undo defect.** On the earlier engine, placing Trieste and a tank at B4432, returning Trieste to setup, placing it at C4303 and completing deployment left the tank detached. [Unplace](../../crates/cna-game/src/place.rs#L196) now requires another eligible host in the same hex or returning the affected tanks first. The native unit test `crusader_tanks_keep_an_infantry_host_when_undoing_setup` includes a controlled co-location for the alternate host. The desktop fixture `tanks135.json` starts with Trieste and both tanks at B4432. Try returning the HQ first, then after returning one tank, then after returning both. Only the last attempt succeeds.

The pre-fix preview accepted the first undo. WASM `9417e827c9ecaeeb20ab5f8cf1ddb2048cc59d78f74c46c806e1ba528f3bd39e` passed both land and combined checks for rejection without mutation, return and relocation, attachment, automatic placement and reload. Saves without `dated_division_assignments` retain the previous undo behavior. The flag already exists on recent builds, so an earlier log with the flag on and the now-invalid undo may replay differently. The [48 Crusader orders](../2026-12-26-play/open-choices-frozen.json) still ran on both the archived and fresh openings, with 27 Axis and 21 Commonwealth decisions. All 49 archived saves and 48 event results matched their hashes.

## Reenactment and other changes

* **#128** ranks goals using travel cost near the goal. In a seed 1 example-map probe all 54 near destinations matched reachable costs. The distant fallback returned 1006. Native [reach](../../crates/cna-game/src/reach.rs) is separate from this script policy. The formed HQ rule affects ordinary legal movement too.
* **#131** keeps 39 original orders unchanged. Opting into continuation appends 24 unique orders, including one each at GT11 and GT12 and the remainder through GT20. Both script directories were resolved inside the supplied checkout. [Native replay](../../tests/replay-parity.mjs) exercises player orders and does not implement this R dispatcher.
* **#132** uses the zero-stage opening only. Initially no truck orders qualified. Setting the medium count of Commonwealth convoy 332 to 10 as in the R control produced ten accepted allocations totaling 30 at E3613, then none. In another copy, mining the neighbors of E1829 invalidated the original supply 14 path under §32.58 and reduced the accepted route from 29 to 23 locations including the origin. Removing local fuel withheld the order. [Native motorization and movement](../../crates/cna-game/src/organisation.rs#L370) are separate from R's choices to dispatch a truck, follow a scripted unit or send supplies along with movement. No full reenactment was run.
* **#129, #133 and #134** change [flak loss selection](../../crates/cna-support/src/air/combat.rs), [raider movement](../../crates/cna-game/src/raiders.rs) and [construction](../../crates/cna-support/src/engineering.rs) comparisons respectively. R has F150 allocation choices and F219 dump-counting choices. These rows identify review areas, not executable evidence for the corresponding native variants.
