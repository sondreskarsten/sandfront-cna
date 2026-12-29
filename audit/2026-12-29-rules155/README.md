# Rules review through 155

The game baseline is [8f8d181](https://github.com/sondreskarsten/sandfront-cna/commit/8f8d18167a6869942083749cefb3bb7da08c386b). The [previous comparison](../2026-12-29-rules142/README.md) ended at 3899dbe in the separate rules repository. This review compares that tree with b57ee72, including all 13 first-parent integrations in between. The [ruleset note](https://github.com/sondreskarsten/sandfront-cna/issues/75) concerns catalogue compatibility. A matching catalogue key establishes which readings were compared. It makes no claim about equivalent simulations.

## What changed in the game

The four merges since the previous review affected 107 files. Compare [the commits together](https://github.com/sondreskarsten/sandfront-cna/compare/1b5f546...8f8d181).

| Integration | Player consequence | Where to check |
|---|---|---|
| [115](https://github.com/sondreskarsten/sandfront-cna/pull/115) | Choosing who can leave together and what the exit costs affects the next decision. | [Retreat travel](../../tests/retreat-fuel56.mjs) |
| [116](https://github.com/sondreskarsten/sandfront-cna/pull/116) | Reaching the coast with Layforce changes what can board. Keep the interrupted formation and its legal route. | [Boarding](../../tests/layforce-retreat58.mjs) |
| [117](https://github.com/sondreskarsten/sandfront-cna/pull/117) | The active commander can see the responsibility, consult a different role, and keep the report on the map. | [Role ownership](../../land/src/role-journal.ts), [map handover](../../theatre3d/test-command-room.py) |
| [118](https://github.com/sondreskarsten/sandfront-cna/pull/118) | Game entry, command and coordination are linked to the order panel and the map. A decision can survive review and retry. | [Staff controls](../../theatre3d/test-staff-orders.py), [retry](../../tests/assignment-retry.mjs) |

## Reference changes

[Definitions](functions.csv) compares parsed functions and three registries by name, including source locations, direct references to changed names, and any prior assessment in [the earlier ledger](../2026-12-27-functions/functions.csv). There are 1,793 current definitions, 31 additions, 134 changes and one removal. Of the 1,628 textually unchanged functions, 125 mention a changed name directly. This scan cannot resolve dynamic lookup, indirect calls or rules read from data. An old status is historical, even on a row with an unchanged body.

[Data](objects.csv) covers 36 package objects. The six changes are the open points, rule coverage, holders, points, readings and sentences. The source diff also covers 29 R files, two data generation files, seven history inputs, three variant files, 53 manual entries, twelve test files, NEWS and the README. Documentation changes include earlier internal callers, unused functions, and the standing of interpretations. They do not independently authorize new game behavior.

| Primary group | Rows | What to check |
|---|---:|---|
| Eligibility | 81 | Check that each actor, target and attachment can take part. The owning rules distinguish out of play, off map and in transit. [Case review](eligibility/) |
| History and first mover | 36 | [Dated orders and decision checks](history/). A historical move, casualty priority or roll is an input for reconstruction. A new player can make a different legal choice. |
| Local formation | 17 | [Attachment](../../crates/cna-game/src/attachment.rs) and [limits](../../crates/cna-game/src/limits.rs). Count the members present with the HQ when deciding whether the formation has enough strength. Separated units retain their administrative relationship. |
| Transit | 13 | [Roads](../../crates/cna-game/src/road.rs), [retreat orders](../../crates/cna-game/src/combat/retreat.rs), [reach](../../crates/cna-game/src/reach.rs). A home exemption ends on departure. A refused voluntary retreat leaves the position intact. The computer's route search and the reference random player's route search differ. |
| Air and local choices | 11 | [Divided fire](../../crates/cna-support/src/air/combat.rs), [arrivals](../../crates/cna-support/src/air/setup.rs) and [tests](../../tests/video-air-combat.mjs). Reserve whole guns against fighters. Charge each firing once. An underfunded battery fires fewer guns. The blank Italian delivery row supplies two aircraft per turn on turns 63–66. |
| Raid timing | 4 | [Alexandria](../../crates/cna-game/src/chariot_raid.rs). In Crusader, planning at turn 62 stage 3 fits exactly. Turn 63 stage 1 misses the last eligible stage. Scenario exclusions still apply. |
| Deployment | 3 | The removed area lookup became a label lookup. [F75](../../tests/rules-round31-readings.mjs) preserves the four-counter constraint on the larger supply row. Only reading A is selectable by the game. |
| Transport | 1 | [Monthly losses](../../crates/cna-game/src/convoy.rs). Draw first from eligible loose rear trucks, then loose on-map trucks, then attachments. At 200 Axis points a bill of four with one in each loose group consumes two attached points. |

The group names are review aids. A reference function can affect several subsystems. See the specific cases and limitations before relying on a row.

## Cases and limits

- The 16 source cases in [open-controls.R](open-controls.R) ran from the pinned source using a small assertion adapter, including cases normally skipped on CRAN. The simulated source player touched 24 distinct actor and target slots. With those counters taken out of play, zero of the previously successful orders was accepted. This measures the reference implementation. The [game probe](eligibility/check.mjs) tests a smaller set of decisions in the browser engine. It detected a release that would still succeed after the reserve unit was eliminated. The [new guard](../../crates/cna-game/src/reserve.rs) covers both release and the automatic change from Reserve I to II.
- In the convoy control a division HQ moved to column 20 without its subordinates no longer qualifies as a full division. The same test moves the attached branches with their own HQs and checks the original bombing column, 201 points, losses, arrivals and dummies. This exercises the interaction between the local formation change and §32.64.
- [Current starts](../../land/src/StartScreen.svelte) use the new F122 B default. In the [paired control](../../tests/rules-round31-readings.mjs), three hungry units of strength 12 in one hex lose one point together. Per-unit rounding loses none. The [profile check](../../tests/catalogue155.mjs) compares both sides' prisoner stores at 1, 3, 5, 6 and 12 points against the same five source controls. These take 1, 1, 1, 2 and 3 stores respectively. The separate rule for guard upkeep and the marching escort threshold should not be confused with the stores bill.
- [Catalogue generation](catalogue.R) verifies the 98-point comparison and 64 hashes from the reference package. The browser offers 16 combinations of four decisions. A stale reference in a save is recomputed from the actual choices. Existing starts retain their catalogue and recorded shortage rule. Old Land saves keep their previous monthly loss policy. This does not freeze all engine corrections in existing campaigns.
- The only selectable base here is the print and errata comparison. The other named versions, all alternative rulings and perfect reproduction of an arbitrary campaign remain open. F114 lets the player reserve fire in advance. Independent post-contact allocations to any number of groups and arbitrary shared day and night allocations remain outside that interface. F85 is the default delivery count only. Ethiopia's alternative F218 start remains unsupported.
- The Land game still excludes light trucks under §59.63 and rounds the abstract monthly rate down. The Commonwealth example at six percent of 30 loses one point in the game and two in the reference. See [the previous ruling](../2026-12-28-transport43/monthly.md). Within a category the loss assignment is automatic. Detailed logistics and the air campaign are separate from the abstract assessment.
- The earlier open issues with ammunition, surrender timing, random play and historical staff choices in the [previous review](../2026-12-29-rules142/README.md) are not closed by this inventory. The comparison does not establish that every combination of cases or every old unknown is resolved.

## Reproduction

Run from the game root with clean checkouts at the two revisions above. Replace OLD and NEW with their paths. Set `SANDFRONT_RULES` to NEW. The first command can write to an empty comparison directory instead of the tracked audit directory. Compare both CSVs byte for byte. The catalogue command verifies the checked-in files by default.

```sh
Rscript --vanilla audit/2026-12-29-rules155/inventory.R OLD NEW audit/2026-12-29-rules155
Rscript --vanilla audit/2026-12-29-rules155/catalogue.R
Rscript --vanilla audit/2026-12-29-rules155/open-controls.R
node audit/2026-12-29-rules155/eligibility/check.mjs
node --test --test-concurrency=1 tests/catalogue155.mjs tests/rule-reference.mjs tests/rules-round31-readings.mjs tests/video-prisoners.mjs tests/video-air-combat.mjs tests/video-flak-review.mjs
cargo test --locked --workspace --no-fail-fast
```

The [history directory](history/) includes its separate reproduction commands. The desktop role checks use [real orders](../../tests/staff-positions.mjs) with private temporary inputs, [browser journeys](../../theatre3d/test-staff-orders.py) and [staff consultations](../../theatre3d/test-command-room.py). Confirmed orders are compared against the engine save. A report must omit another side's projects even if a saved game still contains them.
