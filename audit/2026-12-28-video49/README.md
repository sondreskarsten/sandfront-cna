# Who does the staff work?

The [opening ledger](../video-examples/coverage.md) at 0:09:31, 0:12:34 and 1:05:14 concerns five staff duties on each of two sides. [§2.3 and §4.51](../../sandfront-rules/sandfront_rules_01-04.json) recommend four or five people per side and permit sharing the record sheets. The [opening review](../opening.md) distinguishes operating the game from settling disagreements between players.

[The regression](../../tests/video-automation49.mjs) starts Combined campaign-game, seed 7, with the naval rail window enabled and the ordinary opening readings. It runs the [desktop deployment function](../../land-batch.js), repeats the 24 Axis and 14 Commonwealth orders on the original game, compares both saves byte for byte and loads the automatic result. No counters, clocks or dice are edited.

| §2.3 duty | Axis example | Commonwealth example |
| --- | --- | --- |
| Commander | Reads the Axis situation report and brief | Receives the Commonwealth report and brief on handover |
| Air | Sets A36 aside for strategic missions | Sets the four Malta squadrons C16 to C19 aside |
| Logistics | Local issue draws fuel and increases the 10th GAF artillery regiment's fuel | Local issue draws fuel and increases 2 NZ CV's fuel |
| Rear area | Designates 131st Artiglieri Battalion as a reserve | Designates 1 Ches as a reserve |
| Front line | Orders the 1st Libyan HQ from C4020 towards C4021 | Orders 1 KRRC from C3922 towards C4021 |

The moves each stop before entry. The opponent can exert control or decline. The pending decision survives reload, a generic pass fails under §10.16, and a batch that tries to order both sides leaves the original position intact. Exerting control returns authority to the moving side. The air orders also check rejection of a wrong commander and a stale brief.

**The three ledger rows remain partial.** This demonstrates one task per role for each side. These orders exercise the public game interface. They were chosen to test staff duties and do not document a filmed move sequence or the computer's preferred tactics. Automatic setup and the recommended local supply command are exercised directly. The scenario has two active side controllers. Separate staff identities, a command hierarchy and arbitration between ten people remain outside the test.

Run from the repository root with Node 24.

```sh
node --test --test-concurrency=1 tests/video-automation49.mjs tests/video-opening.mjs
```
