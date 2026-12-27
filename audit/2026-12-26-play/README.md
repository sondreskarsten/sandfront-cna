# Computer play and 3D orders

The question for this pass was whether a side wins by doing nothing. A final score cannot answer that question. We measured movement, combat charges and refunds, resolved attacks, and what each seat was allowed to order. Two separate experiments use the Combined game.

## Same orders

We recorded seed 7 at 400a5429 before changing the computer player. [replay.mjs](replay.mjs) runs 48 decisions in each of the nine scenarios and opens seven 3D service saves and both campaign examples. It compares the serialized game, the acting view and each order result by SHA-256. It also tests reloads every twelve orders. A different suggested order is counted separately from a different outcome for the same order.

With the map and commander changes through ccd0493 and 7130937, 23 recommendations changed. All 432 accepted orders had the same results, saves and views. The digest is 38376b21759da00cc6d87b26541a5bf80bde9594f826ecb4c2fcab3a3d3f17b1. These are openings, plus save compatibility checks. They do not cover every state in a long campaign.

From the repository root, run

~~~sh
node audit/2026-12-26-play/replay.mjs check audit/2026-12-26-play/round1-frozen.json 48
~~~

To make an independent baseline, use record instead of check on an unmodified 400a5429 checkout and write to a new temporary file. Keep the original trace.

## Same starting conditions, new decisions

[match.mjs](match.mjs) takes the first computer suggestion at each decision. It verifies each application, charges each moving piece for its own step, logs combat charges before refunds, counts resolved attacks by side and checks a save round trip every 64 decisions. A formation moving together may involve many pieces. For group charges and the same number of complete stages see [the commander study](../../COMPUTER-PLAY.md).

The Last Chance ended after 292 decisions before and 332 after, on seed 7. Commonwealth tactical victory in both games. Points went from 15 to 15 for Axis and 208 to 304 for Commonwealth. This scenario alone is a counterexample to an unconditional Axis victory.

| Seat | Orders to move | Movement CP | Combat CP | Refunded CP | Barrages | Assaults |
|---|---:|---:|---:|---:|---:|---:|
| Axis | 6 → 11 | 651.5 → 1,022 | 1,230 → 2,064 | 12 → 34 | 42 → 65 | 7 → 10 |
| Commonwealth | 11 → 11 | 1,092.5 → 1,188 | 1,935 → 2,394 | 38 → 64 | 54 → 47 | 8 → 9 |

Two additional seeds from [the discovery draw](draw1.json) check early movement and contact. Each pair has the same decision limit. The games reach different segments, so these are observations of activity, not matched turns or evidence of balance.

| Scenario and decision limit | Axis moves | Commonwealth moves | Axis assaults | Commonwealth assaults |
|---|---:|---:|---:|---:|
| Campaign, 160 | 3 → 6 | 3 → 5 | 4 → 5 | 2 → 1 |
| Graziani, 144 | 3 → 6 | 3 → 5 | 3 → 3 | 1 → 1 |

~~~sh
node audit/2026-12-26-play/match.mjs the-last-chance 7 2500
node audit/2026-12-26-play/match.mjs campaign-game 672128764 160
node audit/2026-12-26-play/match.mjs grazianis-offensive 900383233 144
~~~

Supply a fourth argument to write the full JSON results. Run the same script with the game root as the working directory at each revision. The accompanying before and after files are the observations, including terminal status.

## Follow-up checks

The shipped full campaign has substantial points for unused production. Production balances are distinct from the CP used by a formation each stage. No scoring changes were made in this comparison. A full new campaign, replacement purchasing after eligibility, willingness to use specialists attached to an HQ and fuel scarcity in later turns remain separate questions.

For the interface, build the client and both offline pages as in [BUILD.md](../../BUILD.md), then run the following. The checks use actual selection, route previews, cancellation, payment, a reaction handoff and strategic assignment on desktop and two phone widths. They cover local play. Sealed decisions and network seats must stay private.

~~~sh
python theatre3d/test-map-orders.py
~~~

See also [the source and decision review](../2026-12-26-council/README.md).

## Comparing the mounted units release

Keep strict replay for the original client. A newer counter face exposes the mount and removes the infantry truck option on the three Sahariano camel battalions. To test those two specified presentation changes alongside the original frozen orders, use

~~~sh
node audit/2026-12-26-play/replay.mjs check audit/2026-12-26-play/round1-frozen.json 48 --mounted
~~~

This mode checks the identity and mount on combat pieces. It compares all previous view bytes after removing only the mount field and restoring the earlier classification of the three battalions for this comparison. The SHA-256 expected for each result, save and view stays fixed. No order or save is rewritten. Separate mounted unit tests exercise the intentional difference in fuel payments using actual legal moves.

## Baseline after the map was settled

On 27 December the map data was corrected hex by hex on the printed sheets. Movement costs, the railway and pipeline line, supply distances and the zone of Halfaya Pass changed with it, so the frozen trace of 400a5429 no longer describes a legal game in six of the nine scenarios. Replaying its orders on the corrected map, every difference in the results came from the map. The old trace stays here as the record of that pass, and the 3D flight check still reads its orders.

[map-settled-frozen.json](map-settled-frozen.json) is the baseline from then on, and the workflow checks it.

~~~sh
node audit/2026-12-26-play/replay.mjs check audit/2026-12-26-play/map-settled-frozen.json 48
~~~

A change to a rule or to the map can change the trace on purpose. Record a new one then, and say which rule moved it.

Recorded again the same day: planes may change squadron on the ground (35.22), so the list of choices in the supply distribution phase is longer. Every order, saved game and event in the trace stayed the same.

Recorded once more: a unit takes only the weapons on its line of the unit chart (4.46), so the list of guns the Commonwealth still needs changed in the saved games of two scenarios. Every order, view and event in the trace stayed the same.

Recorded once more: the view names the damaged ports of the side to act, and the automatic deployment of The Last Chance and The Long Retreat lays the minefields of the owner's choice toward the enemy (63.76, 63.77). Outside those two no order, saved game or event changed.

Recorded again on 27 December: at El Alamein the Hurricane IIE flies as the Mk. IID and the Wellington II as the Mk. I (63.33, R-169). Only the saves and views of The Last Chance and The Long Retreat changed. Every order and event stayed the same.

Recorded again on 27 December into [headquarters-frozen.json](headquarters-frozen.json). The tanks of a headquarters fight only when no combat unit is attached to it (3.35), so the earlier orders are refused at order 42 of The Last Chance and at order 47 of three scenarios with the Ariete Division. The other five scenarios accept every earlier order. The openings changed only in the strength of 4/6 SA Armoured Car, the morale and allowance printed on single unit lines, the garrisons, the German and Italian trucks of 61.43 and the units placed as Italian infantry divisions.

Recorded again on 27 December into [order-of-play-frozen.json](order-of-play-frozen.json). The points of 20.63 are planned after the arrivals, so the production windows of the first stage follow the organisation phase, and the owner may name the units that go on half rations (51.23). The game accepts every earlier order of all nine scenarios in its new place; three scenarios need one more order to close the rations window.

Recorded again on 27 December into [open-choices-frozen.json](open-choices-frozen.json), which the workflow checks. When planes of both sides meet over a hex a window lets each side decide its battles (45.1 to 45.24, 40.26), the owner places dumps, dummies and truck loads before play (59.4, 59.5) and the Axis has ten dumps at El Alamein (63.45). The game accepts every earlier order of all nine scenarios; six scenarios need two more orders to close the battle windows.

## Opening and compatibility checks

The [Sidi Omar and Amiriya corrections](../video-examples/supply-chain.md) change the initial airfields and stores of three scenarios. The Commonwealth also starts with 14 ground crews on the mainland. These are changes to new deployments. Loading a saved order must never silently switch its aircraft.

* `node audit/2026-12-26-play/replay.mjs check audit/2026-12-26-play/open-choices-frozen.json 48 --open-choices` checks 432 decisions including the new air battles. The three [opening saves](openings/) prefixed with `choices-` come from [the player choices build](https://github.com/sondreskarsten/sandfront-cna/commit/33760f4) after automatic deployment with seed 7. Each uncompressed save must match its pre-existing digest before the first order. The other six scenarios start from scratch.
* [The preceding comparison](https://github.com/sondreskarsten/sandfront-cna/actions/runs/52150639240) checked `order-of-play-frozen.json` with `--order-of-play` on [292067c](https://github.com/sondreskarsten/sandfront-cna/commit/292067c), before the additional air decisions. The three unprefixed openings come from [1ff3e3b](https://github.com/sondreskarsten/sandfront-cna/commit/1ff3e3b). These two sets of saves have different deployment histories.
* `node audit/2026-12-26-play/compatible-orders.mjs` replays all 432 older orders. Six scenarios now need an additional decision by each commander when aircraft meet. This check submits exactly those 12 decisions and continues through the displaced final two orders in each case. It checks each original actor, turn and phase, with 36 save and reload comparisons. Of the 432 responses, 424 match the earlier recording. Six air mission closures and two stores distributions match the player choices recording instead. Both source files are pinned by digest.
* `node --test tests/video-airfield-openings.mjs` starts three new games at seed 7 and checks 144 orders. It compares the acting side, complete save, menu, order and response at every step using a digest for each scenario. It also checks the ending save and reloads it. The engine must reject both unavailable assignments without changing the position or the menu. The test then issues a legal alternative with the same mission and target. The game never substitutes those orders itself.

| Day mission | Archived start | New start |
| --- | --- | --- |
| D3701 | A7, nine C.R. 32 | A13, two Ba 65 |
| C4120 | C5, twelve Blenheim Mk. I | C6, two Blenheim Mk. I |

In Graziani’s Offensive and the Italian Campaign these are decisions 29 and 38, counting from one. In the full campaign they are decisions 30 and 39. The aircraft display test checks both versions of the flight. At B5925 the revised airfield share adds two ammunition and one fuel. The same demolition order spends eight CP for the 54th Territorial Infantry Regiment and clears all 304 points in a new game or 301 in the archived game. At Alexandria the local stock stays at two when a dummy tank draws on unlimited supply.
