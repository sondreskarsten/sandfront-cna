# Checking the captioned campaign against Sandfront

Open the [searchable report](../audit.html) or [CSV](../audit.csv). The HTML runs offline. Timestamp links open [Valefisk’s video](https://www.youtube.com/watch?v=1FnyNfSdzEE) online. The creator’s [follow-up notes](https://docs.google.com/document/d/e/2PACX-1vQH5CTMboN5vgIyFM82dY8ZCrOuql1uDGY3XefA3p_7QxDRGpQ1eljKoSAJ_qXun7xB7fC4ccObPjhi/pub) have a separate filter. Use **Which differences affect play?** to start with the most consequential examples.

The implementation and the video disagree in several places. Of 918 grouped video entries, 525 match, 203 partly match, 72 conflict, 32 describe interactions we could not find, 12 are unclear and 74 are context. Of the 29 separate correction entries, 15 match, 5 partly match, 3 conflict, 2 are unclear and 4 are context. Counts describe rows, including worked examples and repeated topics. They cannot be interpreted as a fraction of rules implemented or a count of independent defects.

## What was checked

A subagent retrieved YouTube’s English automatic captions using the official Show transcript panel in Chrome. The captured track runs from 0:00:04 through the final cue at 7:05:08 of 7:05:13. It contains 3,320 nonempty cues in chronological order, with 83,624 whitespace-separated words. The longest interval between successive cue starts is 46 seconds. [Coverage](coverage.json) records 17 chapter intervals. [Timing](timing.json) retains the cue start seconds and the SHA-256 of the captured JSON. The local review used the full text. This package contains original summaries, timings and evidence, without reproducing the subtitle text.

| Cue numbers, inclusive | Subject | Findings |
|---|---|---|
| 1–999 | Setup, turn sequence, strategic air, convoys and rations | [Opening](opening.md) |
| 1000–1800 | Initiative, weather, organization, production, objectives and fleet | [Organization](organization.md) |
| 1801–2136 | Air planning, engagements, flak, bombing and refit | [Air](air.md) |
| 2137–3030 | Movement, reserves, transport, combat and retreats | [Ground operations](land.md) |
| 3031–3320 | Patrols, decoys, turn closure, raids and player coordination | [Closing stages](air.md) |
| Separate follow-up | Author corrections and interpretation notes | [Corrections](creator-corrections.md) |

The review compares distinct spoken mechanisms, interactions and numerical examples we could identify. It consolidates repetitions and skips unrelated stories and production material. Automatic transcription can distort names and numbers. The review does not verify silent demonstrations, graphics without narration, or the historical accuracy of external anecdotes. Each video timestamp is checked against the cue list. Some creator-note times fall inside a cue or refer to an approximate example. Full cue coverage cannot prove that every implicit rule was recognized.

## How to interpret a finding

The reference is the deployed Combined game. The full campaign inherits group 1 for its opening. The reviewed software uses the supplied JSON, native engine, side-specific JavaScript modules, original views, and local rulings. Some checks use the short scenario, Crusader or Rommel’s arrival to exercise a specific example. The film also stages arrangements that cannot be selected as an opening.

- **Match** covers the stated claim at the granularity shown.
- **Partial** includes different timing, limits, available choices or incomplete evidence.
- **Conflict** records an actual disagreement. For example, the creator’s two months at 1:38:05 conflicts with the supplied 1979 correction to §20.72. The software follows the correction. Conversely, patrols, dummy costs and the tested retreat disagree with the supplied §§16.16, 16.42 and 15.82.
- **Missing** means no corresponding interaction was found in the reviewed paths. This includes optional staff conventions and unofficial training exercises where identified.
- **Unclear** means the transcript or comparison is insufficient to choose a result.
- **Context** identifies a demonstration convention, a planning observation or discussion with no independent procedure.

A source citation records inspection. A named probe or test records an executed example unless explicitly marked as source only. The report embeds selected code excerpts for 703 entries. For other evidence, consult the files in the archive. Bare native references start in [cna-game](native/crates/cna-game/src) or [cna-rules](native/crates/cna-rules/src). These are the reviewed source snapshots from [the pinned engine](https://github.com/basmith7/cna-engine/tree/e6f2de4428b294604a456695cd4c7d6ed56231e1) with the [local build patches](../BUILD.md). See [native license](native/LICENSE). Chart references use the supplied files or [data snapshot](../vendor/cna/data).

## Corrected since the review

The entries above and the ledgers describe the reviewed release. These rows no longer apply to the current game:

| Rows | Rule | Now |
| --- | --- | --- |
| 5:26:09, 5:27:33, 5:37:34, 6:01:34 | §12.1 | Headquarters with guns may be placed forward and join the barrage and assault. Probe C checks it. |
| 5:26:28, 6:31:18 | §3.34 | A headquarters that loses its guns stays on the map. |
| 4:43:23, 4:44:42 | §9.33 | Five stacking points fit on the road or track in a hex. A motorized unit goes round a full road at the price of the terrain. Trucks in convoy (§9.29) are not counted. |
| 6:11:29 | §15.64, §6.27 | Units of the same largest size share their morale and cohesion. |
| 6:18:34 | §6.24 | Attackers earn three points when the defender retreats from its hex. |
| 6:30:13 | §16.11 | A headquarters patrols with its own light tanks. |
| 6:16:11 | §15.73, §15.82 | A one-hex retreat moves one hex, or costs 10% of the raw points. A stack in a major city may ignore it. Probe C checks it. |
| 6:30:41 | §16.16 | A patrol costs one ammunition and two fuel per point. Probe P9 checks it. |
| 6:34:12 | §16.42 | A dummy tank formation costs ten stores. Probe P10 checks it. |
| 4:28:14 | §35.27, §36.15 | An overrun field and the planes on it pass to the captor. The planes fly from the next game-turn. The captor may destroy the planes, and with troops in the hex the field, in the construction segment. |
| 4:27:17 | §38.33, §38.35 | Another squadron’s ground crew at the field refits planes without a crew, at +1 on the die. |
| 6:45:49 | §27.41, §27.62 | A patrol enters the hex of Rommel, may be spotted there and then raids. Probe P11 checks it. |
| 6:24:43, 6:25:00, 6:25:07 | §28.24 | Escaped prisoners walk to friends, a headquarters included, lose 10% in a stage without water and return as untrained infantry after four game-turns. |
| 6:49:38 | §27.72 to §27.77, §27.83, §27.84 | Layforce, after a game-turn in Alexandria, and the SAS land from a ship placed off a coastal hex, for 5 CP per 50 sea hexes; Layforce also pays for the terrain. They need no stores or water for three stages. Layforce may go back aboard. |
| 3:41:20 | §30.35, §30.39 | Heavy and emplaced guns and the San Giorgio fire at ships. |
| 5:21:00 | §22.6, §22.7 | Three tank delivery squadrons and the German recovery squadron arrive, move and tow in the repair phase, hold three repaired tanks in reserve and repair tanks in the field. |
| 3:28:01 | §30.5 | Commonwealth troops go by sea from port to port. |
| 3:35:18 | §30.17 | The San Giorgio fires its six anti-air points until Commonwealth engineers clear the harbour (§55.26). |
| 3:53:51 | §40.3 | A scramble with no enemy plane in reach stays on the ground and costs nothing. One that flies goes round hexes with enemy fighters (§40.33). |
| 1:21:11, 1:27:32 | §33.0, §41.0 | Both sides set squadrons aside for strategic missions before the roll for Malta. Those fly no land support in the game-turn. |
| 1:58:46, 2:01:54, 2:02:32 | §41.65, §41.66 | Every search comes before aircraft are assigned to the lanes, and the bombers of a lane attack together. |
| 4:29:08 | §38.39 | Before the first flight the players may choose to roll two dice for each plane that is refitted. |
| 3:57:47 | §37.13, §34.73, §40.32 | Both sides see which class of plane is over a hex. The defender then chooses where each scramble goes, or that it stays on the ground. |
| 5:03:47, 6:17:41 | §49.16, §50.15 | The player says for each hex whether its own supplies or the local stocks are used first. |
| 6:21:45 | §14.43, §15.83 | The loser picks the points that absorb the damage, after the dice. |
| 6:24:34 | §28.22 | A guard is a counter of its own that moves, reacts and fights. |
| 2:20:30 | §48.0 | Water can be given out at any moment of the logistics steps. |
| 2:23:53 | §52.11 | B3406 is a bir on the printed map. Every village, bir and oasis was compared with the five map sheets. |
| 3:49:12 | §30.43 | The raid on Alexandria is made after the air missions of its stage. |
| 3:49:23 | §30.46 | The Axis spreads the hits over the ships. |

A second check read every row above against the printed cases, sentence by sentence. It found faults that the review did not name:

- A formation has the stacking points printed on it, 3 for some brigades (§9.4, §9.22). A shell counts one level lower: a division 3, a brigade 1, a battalion 0 (§9.28). This holds for stacking, zones of control (§10.11), pinning (§8.54), rail loads (§8.75), the holding-off barrage (§10.34) and landings.
- At most five units without stacking points share a hex outside a major city (§9.25).
- A unit moved by rail (§8.73, 1979 errata) or in training (§6.24) earns no reorganization points for a stage without movement.
- Units in a major city, or that retreat into one, may ignore a retreat (§15.82).
- A unit that must fall back because it neither attacked nor held off goes three hexes without doubling back (§10.36).
- The San Giorgio needs no Axis troops beside it to fire. It lies in Tobruk in the scenarios that start with Rommel’s arrival too (§61.6). It goes when Commonwealth engineers have cleared the harbour, level by level and at the printed price (§30.17, §55.26).
- Destroyed tanks may be towed to a repair facility, as broken-down vehicles are (§21.61).
- Layforce lands at Alexandria (§20.14, §4.43).
- A unit withdrawn as its sixth stage of training ends keeps the morale point (§17.34, §20.8). The campaign stopped there before.
- An instruction battalion needs a third of its strength to train other units, not half (§17.35).
- Reconnaissance units are upgraded from game-turn 39 on, not before (§20.55).
- Planes spend their TacAir only when they fire. A fighter that met nobody comes home armed (§38.43, §40.75, §50.2).
- The Ramcke battalions are heavy weapons parachute infantry (§19.33).
- A unit of no stacking points takes half a point on the railway and between ports (§54.5).
- Commonwealth headquarters with engineers clear harbours and mines (§55.26, §55.27).

A headquarters with its attached units reacts as one formation, or a unit leaves its parent for a point of capability each (§8.56).

Layforce may go back aboard in place of a retreat it owes (§27.77). The print names no port for the SAS; here ships take it aboard in Alexandria, from which they are placed (§30.15).

Replacement points in a hex count against its stacking limit, five to a battalion (§20.42, §20.45). Open: points still land in the hex the player named when that hex is full (§20.76, §9.14).

The review did not name four more faults. They were found by reading the printed cases that no source file cites by number. A side whose roll on the morale table reads surrender now surrenders (§17.25, §17.26). Adjusted morale stays between -3 and +3 (§17.23). Defenders with parenthesized ratings alone are captured when three times their points attack and they lose 20% (§15.18). A probe by recce units alone loses 10 percentage points less (§15.95).

[Dispositions](dispositions.csv) says for every row that is not a Match whether it is open, fixed, not a fault of the program, outside the printed rules, or not built. An open row says why the printed page does not settle it. `check-dispositions.mjs` fails when a row has none, or an open row no such reason.

[Limits](limits.csv) lists every sentence of the guides that says something is left out or chosen by the program, with its kind: a choice the player would have, an optional case, or an open rule. [Computer orders](computer-orders.csv) lists the orders of the engine that the computer player never gives. `check-limits.mjs` fails when either list and the program differ.

## Reproduce the checks

Run these commands in the extracted game root. Node runs the bundled runtime. The report builder uses Python’s standard library. The visual test also uses Playwright and Chrome.

```powershell
node --test --test-concurrency=2 (Get-ChildItem audit -Filter 'check-*.mjs').FullName
python audit/build-report.py
python audit/test-report.py
```

[18 focused checks](probes.log) passed. They include controlled dice, isolated positions and ordinary play. Several assertions preserve evidence of discrepancies and should change if the implementation changes. Additional source comparisons were not individually simulated. The review did not modify the game, rerun the Rust build, or reconstruct the entire filmed battle.

The [228-test regression log](regression.log) was produced by the following commands. This run covers the original game and includes the optional long campaigns. The [graphics tests](../theatre3d/README.md) separately compare the rendering layer with the base game.

```powershell
$env:CAMPAIGN_LONG_TEST='1'
$env:LAND_LONG_TEST='1'
$env:LAND_BRIDGE_LONG_TEST='1'
$env:COMBINED_BRIDGE_LONG_TEST='1'
node --test --test-concurrency=2 (Get-ChildItem -Filter 'test-*.mjs').Name
```

