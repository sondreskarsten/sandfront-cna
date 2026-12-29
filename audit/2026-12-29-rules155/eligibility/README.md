# Eligibility review

[Trace](trace.csv) covers all 81 rows marked eligibility in the parent inventory. I compared the R changes from 3899dbe through b57ee72, including deletions, and checked the previous function inventory against the game at b213d92. Source references are relative to R. Game paths beginning with g/ and s/ are relative to crates/cna-game/src and crates/cna-support/src respectively. Case numbers identify the change in the reference, including inherited default checks. They do not predict the game error code. Local attachment references come from the parent lookup.

67 functions add activity checks alone. Three more combine activity with departure size or local attachment. Four define the activity checks. Four change how a nearby parent affects a counter, one counts the recorded brigade hierarchy, one changes retreat sizing and one changes naval targets. Only the naval unit branch adds the enemy and target-class checks.

## Evidence at b213d92

- **3 control** rows have paired orders against loaded positions. The runtime refused an eliminated donor, an eliminated reserve nominee and an eliminated raider. A separate absent commander control also failed as expected. All four refusals preserved the save. These checks cover eliminated pieces only.
- **1 gap** reproduced in the runtime. After designation, a zero-strength eliminated unit with a surviving Reserve I marker could release, or flip to II on a pass. The release emitted a normal event. See g/reserve.rs lines 69–145 and the removal logic in g/combat/losses.rs lines 145–149. The controlled copy models the removal without playing through a casualty.
- **31 static** rows describe specific game logic inspected, including partial checks. No execution or equivalence claim follows from a static review.
- **46 unverified** rows point to the nearest operation or indicate that no common helper was identified. A pooled transfer, generated stack offer or automatic resolution may lack the individual choice in the reference. Inspect how the game selects participants before assuming those checks transfer.

## Reproduction

Run `node audit/2026-12-29-rules155/eligibility/check.mjs` from the game root with the packaged land runtime. The script follows the opening in Operation Crusader with seed 5. It copies saves to vary location, places the raider in the same hex as the commander, and models zero remaining strength for the reserve casualty. It compares preview and execution, checks unchanged saves for refusals and reloads successful orders. It asserts the repaired behavior, so the original package fails the pass assertion and also fails the release assertion when run separately. This is a game probe, not a cross-engine replay.

The rebuilt package at source revision 991ef90 passed this probe. Its local WASM digest was 39dfa84121da76b6f94fce40ea325ad2638a19365378c23daf42cc8c813fa8fc (SHA-256), identical in src/pkg and dist, pending commit at the time of the run. Four active orders succeeded and five eliminated-piece controls refused, including release under 19.62. Passing left the casualty eliminated without flipping to Reserve II.

Further checks should distinguish an active unit in a legal off-map box from an eliminated unit. In particular s/sea.rs line 1740 filters on any recorded attachment before g/operations.rs line 155 computes party size. Try a separated child at a port under the applicable reading. For naval fire, exercise numbered targets separately from the named unit guard in g/combat/plots.rs line 351.
