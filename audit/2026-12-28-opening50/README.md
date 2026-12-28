# Automatic deployment and the first decision

Compare the integrated opening to 0dd5740 with the same scenario, seed, rules and side. This check calls the same engine used during deployment. It records every placement offer in order, each accepted placement and its events, and the final save. The hashes are sensitive to ordering and exact serialisation. They do not cover manual placements outside this sequence.

From the root of each checkout, run the same copy of `placements.mjs` with Node 24 and argument `83`. Compare its 18 output lines with `prior.jsonl`, produced using 0dd5740. Both modes across nine scenarios returned the same 1,725 queries with 1,493,665 candidate hexes and 2,408 accepted setup orders. The Rust test separately exercises loose replacement points and repaired equipment in otherwise empty hexes.

## Desktop observation

Seed 53, Chrome offline at 1280 × 720 with SwiftShader. One observation per side and scenario per build. The timer runs from clicking Play through the first visible deployment confirmation and first order button. The numbers include machine load and are not a speed guarantee.

| Scenario | Seat | Operations | Before | After | Reused WebGL frames |
| --- | --- | --- | ---: | ---: | ---: |
| Graziani’s Offensive | Commonwealth | Combined | 53.98 s | 44.01 s | 12 |
| The Long Retreat | Axis | Land | 21.35 s | 11.68 s | 0 |
| Operation Crusader | Commonwealth | Combined | 23.00 s | 19.24 s | 11 |

The autosave bytes, player settings, field log, guide and available controls matched for all three. Both Combined screenshots were identical. The Land captures differed at 11 pixels in the Save button. The field, units and first choice matched.

The 3D scene reuses only its preserved WebGL buffer for identical inputs while automated orders run. Counters, reports, order history, markers and picking still update. The renderer tests exercise changes to geometry, visible matrices, lights, camera, viewport, context, ownership and missing reports. The Chrome launch test also checks that a fresh solo start does not mount the manual placement tray. Manual placement, partial deployment and the option to pause or step during delegated orders remain separate.
