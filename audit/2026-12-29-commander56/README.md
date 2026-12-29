# Combined movement searches

Measured on the bundled runtime at `b3ac1f7` with Node 24.22.1. This first change preserves the search order. It avoids asking the native engine to enumerate a formation's destinations when the acting side already knows an accompanying vehicle is out of water. A skipped slot still counts for the rotation, reserve threshold, garrison battery and suggestion ID. No fuel, readiness or scoring values change.

## Why the skipped calls have no destinations

- [Campaign presentation](../../campaign.js#L396) shows the acting side's dry counter or engine-dry flag. [The ledger](../../crates/cna-support/src/ledger.rs#L116) uses either. A shortage of stores and a pin are different conditions.
- [Vehicle classification](../../crates/cna-support/src/view.rs#L223) includes headquarters, motorised units and non-foot types. Infantry, engineers and construction troops on foot may still move within [their water margin](../../crates/cna-game/src/movement.rs#L463). A hidden carrier cannot be inferred. Unknown foot status still receives an ordinary quote.
- [Restrictions](../../crates/cna-support/src/events.rs#L531) and [the Combined handoff](../../crates/cna-support/src/land.rs#L793) bar dry vehicles. [Voluntary movement](../../crates/cna-game/src/movement.rs#L711) enforces §52.5 on every moving piece. [Attachments](../../crates/cna-game/src/attachment.rs#L122) follow the local chain only. A dry vehicle in another formation at the same hex or attached across a split has no effect on this group.
- Apply this only in normal Combined movement. Leave withdrawal decisions, excess stacking, pauses, reactions, retreat, rail, later movement cycles and the manual formation search alone.

## Same legal options with fewer calls

The three one-stage pairs in [skip.jsonl](skip.jsonl) matched the **exact orders and final serialized position**. Counts cover free movement decisions in the tested portion of each stage. An engine destination is a route returned to a single leader query. The same hex or unit can appear more than once. This is separate from the number of ranked suggestions or legal moves on the whole map.

| Start | Queries before → after | Destinations before and after | Result |
|---|---:|---:|---|
| Fresh seed 97, both sides | 42 → 30 | 5,481 | Two resolved assaults each |
| GT20.3 Axis checkpoint | 19 → 1 | 38 | Ariete still moved first, then end |
| GT30.2 Axis checkpoint, both sides | 62 → 37 | 2,703 | Same two Axis and five Commonwealth moves |

[Timing samples](skip-timing.json) use milliseconds on the same local Windows host. Seven alternating fresh rankings per side of each comparison followed a warm-up pair. At the final GT20.3 decision the medians were 33.3 → 27.4 ms. At GT30.2 they were 250.6 → 338.6 ms with wide variation across trials. In isolation the batches of eleven removed empty calls cost 4.85 and 8.81 ms respectively over 21 repeats. The call reduction is repeatable. These samples do not establish a consistent wall-clock speedup for a whole decision.

## Reproduce

```sh
node --test tests/commander56.mjs
node audit/2026-12-29-commander56/measure.mjs 97 1
node audit/2026-12-29-commander56/measure.mjs checkpoint20/stall-axis.json 1
node audit/2026-12-29-commander56/measure.mjs checkpoint30/stall-axis.json 1
node audit/2026-12-29-commander56/bench.mjs checkpoint30/stall-axis.json
node audit/2026-12-29-commander56/bench.mjs checkpoint30/stall-axis.json original/land-orders.js 7
```

Use the original archived saves and the original ranker from the base checkout where paths are shown. The saves are outside the repository. Set `SANDFRONT_COMMANDER_SAVES` to their parent directory to include native replay checks in the test. To compare current and older rankers, keep the runtime fixed. Run the same measure command at each revision and append `--full` for individual probes and confirmed movements. The ranker benchmark alternates ordinary ranking calls on the same view, using a new top-level object to avoid cached answers. The survey measures paid on-map movement per stack step, separately from off-map travel and combat CP.
