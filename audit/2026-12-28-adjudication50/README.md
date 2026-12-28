# Opening convoys and end-of-game checks

The game baseline is `0dd5740345890142210e047fbafcaa7e04a143c5`. The supplied R reference is `3f63afc7269c91f9be59c247e828d5851f3bb624` (#139). The archived [opening comparison](../2026-12-28-opening38/README.md) and its constructors still describe older histories. This pass checks the public game methods against the locally supplied rules.

## September scheduling

- The [supplied §60.37](../../sandfront-rules/sandfront_rules_59-65.json#L50) sets pre-play booking on lanes 2, 3 and 6. R `R/scenario.R:2258–2263` (`convoy_lanes_allowed`) and `R/logistics.R:1236–1318` (`plan_convoy`, `sailing_turn`, `convoys_before_play`, `port_tons`, `convoy_tonnage_rolled`, `roll_convoy_tonnage`) confirm both turns, one allowance per turn, and the ordinary schedule's restriction to the next turn. The automated setup in `R/players.R:1909–1937,2114–2130` (`convoy_orders`, `setup_orders$convoys`, `setup_player`) uses these same functions.
- With the printed map, strict mode, air and logistics, R seed 4 fills two 12,000-ton manifests. Tripoli has 5,000 fuel before arrival and 43,400 after. A separate strict start with fixed shipping rolls 2 and 5 gets 10,000 and 15,000 tons. With 14,990 already booked for turn 2, 10 more fit during turn 1. The next ton fails §56.22. A new turn 1 order then fails §56.21.
- [New Combined starts](../../tests/september-opening.mjs) in Graziani, Italian Campaign and Full campaign use one extra Axis-only planning window. [The clock](../../crates/cna-game/src/command.rs) keeps rail after Commonwealth convoy search. [The shipping module](../../crates/cna-support/src/sea.rs) rolls the two manifests once, locks turn 1, sails it after air assignments, and lets the ordinary Axis schedule add to turn 2 if space remains. Pre-play loads cannot be cleared there. Closing an empty plan, saving after either air handoff and reloading preserve both allowances.
- Seed 7 reproduces the same 14,990 + 10 boundary in Combined through offered orders. A 100-fuel turn 1 load raises Tripoli from 5,000 to 5,100 after Organisation. This checks unloading once, with different cargo from R's automatic run. With no aircraft assigned the search and escort phases still close. In the default commander run, both searches and the strike follow the original sequence. Two dispatches and their handoff move from positions 6–8 to 1–3. After 14 support orders the entire save matches after accounting for this permutation, two new stamps and the version flag. The historical final patrol still produces the original saved result byte for byte.
- A regression found during verification is covered separately. The last 1,000 tons on lane 3 can bring its combined load to exactly 3,000. At that boundary [chart 42.53](../../sandfront-rules/tables_01.json#L58) allows a small or medium report. The first build skipped the decision as soon as all lift was used. The corrected build keeps the choice available. An already full turn 2 plan with its reply chosen at setup stays sealed.

## Victory routines

[reference.R](reference.R) checks the 26 top-level functions of `R/victory.R` by name for census drift. It executes all 24 supplied `test-f-victory.R` cases (99 expectations) using local strict assertion equivalents and the source checkout's data. The table distinguishes that R evidence from what the game checks actually exercised.

| R functions | Evidence and limits |
| --- | --- |
| `holds`, `garrisoned`, `has_unit`, `place_hexes`, `victory_table`, `victory_points` | [Native objective evaluation](../../crates/cna-game/src/victory.rs) and the [final patrol controls](../../tests/video-victory.mjs) check occupation and points. Halfaya differs in older games as detailed below. Eligibility of every combat class and each place has not been compared. |
| `place_supplied`, `unit_supplied` | [Combined score_ready](../../crates/cna-support/src/events.rs#L590) and the four Sollum minima and Benghazi ammunition tests cover supply. R checks a supplied holder in each required pass hex. Individual costs, water sources and parked trucks across all scenarios remain partial. |
| `supply_line`, `dump_hexes`, `road_fed_dumps`, `supply_foes`, `base_sources`, `fed_line`, `capitals_supplied`, `axis_in_supply` | [Native campaign trace](../../crates/cna-game/src/campaign.rs) tests 60 and 90 truck MP including the half-point boundary, Tripoli and blocking. R's road-first search and all alternate vehicle paths have not been matched route by route. |
| `track_capitals`, `victory` | The R helpers return an Axis outright win after two observations. Their caller misses those observations in both campaign games. See below. The archived Combined patrol finishes at 2,322 to 870, matching the R ratio ladder's highest band. |
| `crusader_level`, `retreat_level`, `campaign_level` | R tests cover the margins. The native report normalises names to tactical, decisive and strategic. [R-109](../../vendor/cna/rulings/R-109.md) assigns a draw when neither total is positive. R returns smashing for 0 versus −1. This is a helper-level disagreement, with no demonstrated campaign reaching those totals. |
| `replacement_victory_points`, `unused_points` | The live R chart balances are 2,493 and 958 for Full, 2,401 and 878 for Short. The [native purchase and exemption tests](../../tests/unused-points.mjs) agree. These are prospective credits. |
| `withdrawal_victory_points`, `weeks_away`, `may_withdraw_again` | R helper tests and [native unit tests](../../crates/cna-game/src/voluntary.rs) cover the three-point cap, returns, 24-turn delay and half points. Native totals display whole points with a separate halves field. No cross-engine history of voluntary withdrawals was replayed here. |

### Campaign timing

At `R/scenario.R:904–905` Full and Short have `group=5` and `setup_group=1` or `2` respectively. `R/sequence.R:396` calls `track_capitals` only for `setup_group==5`. A controlled Axis garrison in every city hex, logistics off, enters the two real turn-end steps of turns 40 and 41 via `advance`. Both campaign starts return marks 0, 0. Two direct calls then give 2 and an outright Axis result. The two steps isolate the dispatch guard without playing a full intervening turn. Retain [the native calendar-turn and continuous supply test](../../crates/cna-game/src/campaign.rs#L177). Check the R caller independently.

The native Commonwealth cut-off test first runs on opening 35.1. The R simulation (`R/scenario.R:2948`) assesses victory at stage end using the current turn. The supplied §64.72 says from 35.1. The effective timing of an interruption and recovery during 35.1 has not been resolved here.

### Crusader and Halfaya

The [legacy data](../../vendor/cna/data/scenarios/operation-crusader.json#L195) projects only C3922. Its note at line 256 reports that the second hex was unknown. The supplied R checkout identifies the missing hex.

- `data-raw/json/locations.json:28` identifies C3922 and C3821. `data-raw/json/scenarios.json:1257` assigns one point to the pair for either side.
- `audit/round2/sim2.md:164` expressly distinguishes the two-hex §62.8 test from §60.81's single C3922. `R/scenario.R:327` resolves the pair. `R/victory.R:84–98,100–112,145–163` requires occupation and a supplied combatant in each hex. `tests/testthat/test-f-victory.R:87–99` exercises both occupations.
- [halfaya.R](halfaya.R) uses small independent garrisons. [halfaya.mjs](halfaya.mjs) uses the historical Combined constructor, deployed seed 5, a controlled clock jump to the last patrol at 65.1, and changes only relevant locations and supplies. Each variant then submits the final pass. Neither script models movement into these positions.

Bardia and Sollum give the Axis four points. The Commonwealth holds Tobruk and Giarabub for five.

| Pass occupation | Supplied R | Historical Combined |
| --- | --- | --- |
| Empty or Axis at C3821 only | 4–5 | 4–5 |
| Axis at C3922 only | 4–5 | 5–5 |
| Axis at both, second without supplies | 4–5 | 5–5 |
| Axis at C3922, Commonwealth at C3821 | 4–5 | 5–5 |
| Axis supplied in both | 5–5 | 5–5 |
| Commonwealth supplied in both | 4–6 | 4–6 |

## Restoring a September game

Both importers check the first two rolls without advancing the live random stream. They compare a manifest with its sailing allowance and total all loads using the same port and stage. For example, Tobruk accepts 5,440 fuel in each of two stages. Combining those loads in one stage fails. A valid sailing can lose cargo to air strikes and a destination can change hands after booking.

The import checks have a limited scope. They do not reconstruct a complete order history. After turn 2 an edited pair of naval timestamps can still pass validation, even though an already spent September manifest cannot be reintroduced. The tests include legal reloads, fabricated capacity, a real convoy strike and a seed above JavaScript's safe integer range.

## Reproduction

Run from the game root with R 4.6 and Node 24. Supply a local clean checkout at the reference revision. The checks emit summaries and create no saved positions.

```sh
Rscript --vanilla audit/2026-12-28-adjudication50/reference.R <rules-checkout>
Rscript --vanilla audit/2026-12-28-adjudication50/halfaya.R <rules-checkout>
node audit/2026-12-28-adjudication50/halfaya.mjs
node --test --test-concurrency=1 tests/september-opening.mjs tests/september-imports.mjs tests/convoy-opening38.mjs tests/crusader-pass.mjs tests/video-victory.mjs tests/unused-points.mjs
```
