# Alexandria, Cairo and unused production

**Keep Sandfront's campaign scoring.** The supplied R revision misses the capital victory in both campaign games. That can give players additional turns and lead to an ordinary points result. The capital counter does not change the unused production balance in either engine. It determines whether the game ends before that balance enters the score.

[The game test](../../tests/capital56.mjs) uses the packaged native engine from `e0015c37ba7645e6f93af3c2b673d54e6f4c5062`. [The R test](reference.R) pins the supplied rules revision `3f63afc7269c91f9be59c247e828d5851f3bb624`. Both compare controlled positions. They isolate the decision at a turn boundary without claiming to have marched the opening armies into Egypt or replayed either whole campaign.

## Reproduction

Use Node 24 and R with the dependencies of the supplied rules. From the game root run

```sh
Rscript --vanilla audit/2026-12-29-capital56/reference.R /path/to/sandfront-rules
node --test --test-concurrency=1 tests/capital56.mjs tests/video-victory.mjs tests/unused-points.mjs
node audit/2026-12-28-campaign-comparison/check.mjs
```

The first command checks #139 directly. Leave `SANDFRONT_RULES` unset for the Node commands. The older unused-points test reads its earlier checked-in reference by default.

Both tests use one active Italian infantry battalion per city hex. They check identities and strength from the campaign rosters. Each hex receives 20 ammunition, 100 fuel, 100 stores and 100 water. Both exercises remove Commonwealth defenders from the two cities. The R exercise keeps only the seven selected units active. Sandfront retains other Axis troops. The tests check the capitals and the production ledger, without requiring identical forces elsewhere.

| Location | Hex | Full campaign battalion | Short campaign battalion |
| --- | --- | --- | --- |
| Alexandria west | E3613 | 114th Infantry | 32nd CCNN |
| Alexandria east | E3714 | 116th Infantry | 33rd CCNN |
| Cairo | E1730 | 118th Infantry | 56th CCNN |
| Cairo | E1829 | 119th Infantry | 59th CCNN |
| Cairo | E1830 | 129th Infantry | 60th CCNN |
| Cairo | E1930 | 133rd Infantry | 7th CCNN |
| Cairo | E1931 | 146th Infantry | 3rd Bersaglieri Mitrg |

The Bersaglieri have six TOE points. The others each have five. Sandfront uses `Game.combinedWithOpening` with seed 7, naval rail timing, automatic placement and default readings. It closes opening windows, then uses a controlled clock and deployment for each patrol. The Full campaign processes both September booking windows before the jump. Each Sandfront boundary check issues the actual closing patrol order. The connection between stages is deliberately reduced to the checks under study. Saved victory history comes from the engine.

The R exercise uses `scenario_game` with the printed map, strict rules, logistics and air. `place_free_setup` places the Short campaign's free entries. After repositioning, the exercise marks setup closed and play started to avoid unrelated allocations and random additional purchases. It feeds controlled end-of-stage positions to `simulate_game`, with no extra orders, and enters turn end through `advance`.

## Where the two campaigns diverge

The [calendar](../../vendor/cna/data/tables/calendar.json) and R `turn_date` agree. GT40, GT41 and GT42 are the second, third and fourth game weeks of July 1941. GT110 and GT111 are the fourth week of December 1942 and first week of January 1943.

| Checkpoint | Sandfront | R #139 |
| --- | --- | --- |
| End GT40 | Records the start of a hold at GT41 stage 1 | Capital counter stays zero |
| End GT41, uninterrupted hold | Stops before any GT42 decisions under §64.71. The commander has no further orders. | Still running at the GT41 stage-end decision. The subsequent turn-end step leaves the counter at zero. |
| E1931 vacant at GT41 stage 1, then occupied again | Clears the first hold. Restarts at GT41 stage 3 and allows GT42 orders. | Even manually sampling both turn ends misses the intervening gap. |
| No loaded on-map Axis dumps at GT41 stage 1 | Clears the hold with all seven battalions still present | The R tracker samples occupation only. Supply is checked separately when evaluating victory. |
| Hold through GT111 | Automatic victory precedes any point totals | Even with one prior observation supplied by the test, the last-stage check returns a points result. |

Sandfront follows the calendar-turn interpretation in [R-109](../../vendor/cna/rulings/R-109.md). [Campaign logic](../../crates/cna-game/src/campaign.rs#L151) requires all seven city hexes held by the Axis with supply traced within 90 truck movement points, checks each stage boundary and resets on failure. The test checks the boundary state, without observing changes inside a stage. [Phase advancement](../../crates/cna-game/src/phases.rs#L146) checks the automatic result before the scheduled points result. [Commander decisions](../../land-orders.js#L281) stop with the game.

Three independent facts explain the R discrepancy.

1. `R/scenario.R:902–905` puts both campaigns in group 5, with setup groups 1 and 2. `R/sequence.R:394–398` dispatches `track_capitals` only for **setup** group 5. Re-entering the same turn-end step with only that field changed to 5 in a disposable copy advances the counter from zero to one. Such a setup group is artificial.
2. `R/scenario.R:2945–2955` calls `victory` at stage end. In the complete sequence this is step 144. Strategic maintenance and turn end follow at 145 and 146. Giving the simulator one prior observation still leaves the GT41 decision open. Manually adding the second observation at turn end lets the next stage-end check report an outright win. On GT111 the simulator has already scored the game at stage end. Advancing once reaches stage 4, beyond the scenario window in `R/scenario.R:2293`.
3. `R/victory.R:230–236,387–391` increments the counter for occupation and later checks supply. Two turn-end observations cannot detect an intervening loss of control. In the delayed-check control, withdrawing the E1931 battalion after recording two observations still produces an outright result with the supply network intact.

For the rules package, record both occupation and supply at campaign stage boundaries. Require a complete calendar turn, and evaluate the terminal stage before awarding ordinary points. A change to the group comparison alone leaves the timing and interrupted-hold failures in place. No rules-package edits were made.

## Which points are being counted?

Full campaign starts with 2,493 Axis and 958 Commonwealth unused points. Short starts with 2,401 and 878. In Short the tests buy five Italian CV L.3 or CV 33/35 points due on GT27, leaving 2,396 and 878. Neither holding the capitals nor losing one battalion during the exercise changes these balances.

In the final-turn control Sandfront awards the automatic victory without a points report. Removing only the E1931 holder at the last patrol instead produces 2,493–958 or 2,396–878, all unused production. R returns these same ordinary totals even with all seven holders and one prior observation. Providing the second observation before the final stage check returns an outright result without points. This changes the termination and scoring path. Both selected positions still have an Axis winner.

R `victory.R::unused_points` and Sandfront [production scoring](../../crates/cna-support/src/pools.rs#L619) count remaining eligible chart quantities after bookings. [Ordinary victory](../../crates/cna-game/src/victory.rs#L362) then adds each side's balance once. The capital tracker is separate from production ordering and movement expenditure. Extra turns in the R simulation could permit later purchases, but these controls do not predict those purchases.

The [four standard campaign reports](../2026-12-28-campaign-comparison/campaigns.json) for seeds 7, 19, 23 and 41 total 8,907 Axis points from unused production plus 380 objectives, giving 9,287. Every game records Axis movement and assaults. The totals are taken from archived reports, without rerunning the campaigns or inferring that the current commander uses the same tactics. A separate [archived last patrol](../../examples/campaign-game-7-last-order.json) still replays to 2,322–870, including 2,247 Axis unused points and 75 for Benghazi. Its support-order count is unrelated to the four-game point total.
