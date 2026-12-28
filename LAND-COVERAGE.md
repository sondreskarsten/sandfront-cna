# Sandfront · Land Game coverage

These notes cover the optional **Land game** setting and the shared ground rules. For the default game see [Combined operations](COMBINED.md).

In this setting the nine scenarios use the **Land Game with abstract supply** (§32). The browser and command line share the [WebAssembly engine](land/src/pkg/cna_web.d.ts). It validates orders, rolls dice and scores the game. Sandfront Classic has separate rules and saves.

Open **Field reference** to search all 20 supplied JSON files. The reference includes 1,688 rule entries, 77 charts, formation records, addenda and errata. The game applies the rulings and data compiled into the engine. Editing a reference entry cannot change a roll. For example, the supplied chart flags F22 and F23 leave two gaps. The engine uses 5% defender losses at differential +2 on 34–36 and a −2 morale modifier at cohesion −4 on 56 ([R-023 and R-024](land/NOT_SIMULATED.md#rulings-implemented-as-decided)).

## What happens during play

All 39 Land Game switches are enabled in new games. The engine handles setup and stacking, initiative, weather, movement costs, zones of control, reactions, reserves, sealed fire and assault orders, morale, losses, prisoners, reinforcements and withdrawals. Supply units pay for fuel and ammunition. Other systems include breakdowns, towing, repairs, minefields, fortifications, patrols, raids and fleet bombardment.

The separate **Air Game (§§33–47) and Logistics Game (§§48–58) are absent when using the Land game setting**. Aircraft records do not create playable sorties. Abstract convoys and motorisation replace detailed transport. Water, stores, production charts and supply dumps are absent. Artillery with a vulnerability of 6 or more and emplaced guns can fire at a ship in their hex, and the *San Giorgio* at one in its hex or across a sea hexside (§30.35, §30.39). Escaped prisoners walk eight movement points towards friends in the truck convoy phase and lose 10% in a stage without water (§28.24). In combined campaigns they return as untrained infantry after four game-turns.

Twelve coastal hexes that the source map lists as sea, though roads or tracks run through them, are land for the rules, and ships still pass there. One of them is C4907, the fourth hex next to Tobruk of §63.75. The other coast hexes still have to be read against the printed map.

Other limits include morale training, bombardment of facilities and naval transport. The [engine notes](land/NOT_SIMULATED.md) describe each approximation.

The model brief suggests a selection of orders. Direct orders also go through engine validation. Local hot-seat play hides sealed answers on screen until both sides commit. A save contains the whole position, so keep it private during competitive play.

## Reading the result

The [end report](land/src/EndDialog.svelte) shows each side’s level and the objectives or points evaluated. **No level** applies to one side. Review both sides before calling a draw. The report’s `unchecked` list includes explanatory notes even for some automated scoring rules. An empty list can still leave a judgment to the players.

| Scenario | How to check the result |
| --- | --- |
| Graziani’s Offensive · §60.81 | Objectives require combat units with a supply route under R-110. If neither side qualifies, the source leaves the outcome open (F70). |
| The Italian Campaign · §60.82 | A scoring unit needs a route to Nofilia or Cairo and at least one surviving part with a positive, non-parenthesised close assault rating. We accept **offence or defence**, following the [engine’s rating test](https://github.com/basmith7/cna-engine/blob/e6f2de4428b294604a456695cd4c7d6ed56231e1/crates/cna-game/src/combat/plots.rs#L49-L57). The separate Axis cut-off check still considers all Italian combat units (R-185). |
| The Race for Tobruk · §61.8 | Holding Tobruk alone earns a tactical victory. An empty Tobruk gives the Commonwealth a tactical win even though the report shows neither side holding it ([R-101](https://github.com/basmith7/cna/blob/d4fae30aba400ea3a199aa20569b94c628dbb413/rulings/R-101.md)). |
| Operation Crusader · §62.8 | Every holding combat unit must be able to draw supply under [R-186, option 1](https://github.com/basmith7/cna/blob/d4fae30aba400ea3a199aa20569b94c628dbb413/rulings/R-186.md). The Land game and historical Combined games score Halfaya Pass at C3922. New Combined Crusader games require a supplied holder in both C3922 and C3821 for one point, following the [supplied location table and §62.8 checks](audit/2026-12-28-adjudication50/README.md#crusader-and-halfaya). |
| The Last Chance · §63.91 | The Axis wins strategically with a brigade or two battalion equivalents in **one** Alexandria hex, regardless of supply. The game counts attached formations once and reduces shells by one size (§9.28). Otherwise it compares Axis strength on sheet E with Commonwealth strength on D, excluding Layforce and SAS. |
| The Long Retreat · §63.92 | One Axis combat unit out of supply denies the points for that place (R-186). Zero Axis points gives the Commonwealth a tactical win. The report calls a marginal win tactical and a substantive win decisive. |
| Full, Short and Desert Fox campaigns · §64.7 | Automatic victory checks occur between operations stages. Supplied places and voluntary withdrawals score, including half points in the ratio. Displayed totals round down. Unused production replacements (§64.74) earn no points. We extend [winter weather to turn 111](land/calendar.patch) in January 1943 because the source table ends at 110. |

## Verification and sources

`node --test test-land.mjs test-orders.mjs test-library.mjs` checks all nine starts, deployment, save restoration and reference links. The [521-order scripted replay](land/fixtures/graziani-victory.json) plays Graziani’s Offensive through six turns to an Axis tactical victory, including an artillery reaction, sealed barrage, surrender and supply capture. `node land-soak.mjs` checks turn progression and final saves using mostly passes.

The deadline check reached final scoring in all nine scenarios. Late-game checkpoints from all nine also passed the deadline and final-save checks with the local fixes applied. In a separate full-combat test the computer players completed Graziani’s Offensive. Two loopback mock chat endpoints finished The Last Chance in 148 decisions with a Commonwealth tactical win, 84 points to 15. These checks exercise the interface and the clock. They do not establish optimal play or complete coverage of every rule.

The build uses [cna-engine e6f2de4](https://github.com/basmith7/cna-engine/tree/e6f2de4428b294604a456695cd4c7d6ed56231e1) and [CNA Living Rules data d4fae30](https://github.com/basmith7/cna/tree/d4fae30aba400ea3a199aa20569b94c628dbb413/data). Local scoring changes and Rust tests cover [Tobruk, Alexandria and supply](land/victory.patch) and [Italian Campaign ratings](land/italian.patch). Compare the supplied §§60–64 with the [scenario definitions](vendor/cna/data/scenarios), [upstream scoring](https://github.com/basmith7/cna-engine/blob/e6f2de4428b294604a456695cd4c7d6ed56231e1/crates/cna-game/src/victory.rs) and [campaign checks](https://github.com/basmith7/cna-engine/blob/e6f2de4428b294604a456695cd4c7d6ed56231e1/crates/cna-game/src/campaign.rs).
