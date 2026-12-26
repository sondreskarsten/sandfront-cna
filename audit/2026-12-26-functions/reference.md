# Three corrections for commanders

These corrections apply to the field reference shipped with game 400a5429. They compare the structured entries with [sandfront-rules 293eaaf](https://github.com/sondreskarsten/sandfront-rules/tree/293eaaf86708ce81132a053bf2dec3045e32f530) and the game implementation. The embedded reference remains unchanged in this documentation patch.

| When you need it | Advice | Why the reference can mislead |
|---|---|---|
| Selecting a Commonwealth instructor (§17.35) | A qualifying battalion needs at least **one third** of its assigned strength. Two of six points suffice. One of six does not. Keep the right type in the same hex, at full morale and with no points spent this stage. | The shipped reference says half. R instructors() and [training.rs](../../crates/cna-support/src/training.rs#L36) both test one third. The native check also excludes an instructor already in training. |
| Considering a reconnaissance upgrade (§20.55) | Check eligibility from **turn 39, stage 1**, the first week of July 1941. A trained replacement and a qualifying recipient are still required. | The reference reports a misprint without a usable date. R recce_upgrade_ok() follows ruling F26. Both [pools.rs](../../crates/cna-support/src/pools.rs#L479) and [sheet_notes.rs](../../crates/cna-game/src/sheet_notes.rs#L43) gate on turn 39. This establishes the date only. For example R lists German code gg and the native pool check treats it as an engineer. |
| Forecasting the June weather change (§29.1) | Use **spring through the second week of June**, then summer. The transition is 36 to 37 in 1941 and 84 to 85 in 1942. | The reference parameter ends spring in June I, leaving a week uncovered. R turn_season() defaults to ruling F42 A. The game uses the corrected E-025 bands, then [weather.rs](../../crates/cna-data/src/weather.rs#L77) supplies winter for the final turn 111. Reading the raw chart without its correction gives reversed seasons. |

The three embedded entries are in sandfront-rules/sandfront_rules_16-18.json, sandfront_rules_19-24.json and sandfront_rules_25-32.json respectively. No change to the game clock, dice, scoring or setup is implied.
