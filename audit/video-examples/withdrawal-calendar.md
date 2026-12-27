# Commonwealth withdrawal deadlines

[3:16:57–3:17:18](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=11817s) describes the base, strength threshold, deadline and loss of the right to return. [The seven native tests](../../tests/video-withdrawal-calendar.mjs) use the Campaign Game roster and printed withdrawal rows. The clock, strength, location and motorisation controls are explicit. The orders from initiative through the end of each tested stage are legal orders. No withdrawal outcome is inserted into a save.

Run `node --test tests/video-withdrawal-calendar.mjs` and `Rscript audit/video-examples/withdrawal-calendar.R <path-to-sandfront-rules>`. The [reference script](withdrawal-calendar.R) checks the [rules revision after PR 85](https://github.com/sondreskarsten/sandfront-rules/tree/de6548af9c1bcf41949cb8fa3475272d0b9eb062).

## Case 1 · 5th Indian Infantry Brigade

In GT13.3 the 5 Indian headquarters and its two surviving six-point battalions face the withdrawal check together. One other battalion has already been lost. The headquarters contributes zero. The remaining maximum is 12 and the minimum required is 9.

| Location | Present | Withdrawal at stage end | GT28.3 return |
|---|---:|---|---|
| Cairo E1730 | 9 | All three counters leave with 10 motorisation | All three return |
| Alexandria E3613 | 9 | All three counters leave with 10 motorisation | All three return |
| Cairo E1730 | 8 | All three are eliminated | None return |
| Helwan E1430 | 9 | All three are eliminated | None return |

The test reloads the GT14.1 outcome and advances the date directly to GT28.3. The return of the 4th Indian Division uses that same record. The intervening turns are outside the test.

## Case 2 · A unit misses the withdrawal

The supplied [§20.83](../../sandfront-rules/sandfront_rules_19-24.json) eliminates absent units. The [1979 correction](../../sandfront-rules/errata_1979.json) removes a cross-reference. [R85](https://github.com/sondreskarsten/sandfront-rules/blob/de6548af9c1bcf41949cb8fa3475272d0b9eb062/R/withdrawals.R#L83) checks formation strength first and then separates the units in Cairo or Alexandria from those elsewhere.

With all three six-point battalions in play, the threshold becomes 14 of 18. One battalion stands in Alexandria and the other eligible counters in Cairo. In the first trial the HQ is in Helwan and the three battalions leave at full strength. In the next two the 4/6 Rajputana Rifles are in Helwan. At two points the brigade totals 14, so the HQ and the other two battalions leave. At one point it totals 13 and the whole brigade fails. Each successful withdrawal takes ten motorisation points once. Only the counters that left can return on GT28.3.

## Case 3 · The disputed 4th New Zealand Brigade entry

The [supplied schedule](../../sandfront-rules/reinforcements.json) flags the wording of GT72.2 as uncertain under F79. Its provisional interpretation excludes 4th New Zealand Brigade from 2nd New Zealand Division’s withdrawal. The [R85 schedule](https://github.com/sondreskarsten/sandfront-rules/blob/de6548af9c1bcf41949cb8fa3475272d0b9eb062/data-raw/json/formation_moves.json) makes that same exclusion. The [chart in the game repository](../../vendor/cna/data/tables/reinforcement-schedule.json) lists the division with no exclusion. The [loader](../../crates/cna-data/src/schedule.rs) applies the provisional interpretation only to this withdrawal where no exclusion is specified. The original chart is unchanged.

The native case uses the eight counters of that division present in the opening deployment, at Alexandria. It sets the date to GT72.2 and provides 90 motorisation points. The 4th Brigade HQ and 18, 19 and 20 NZ stay in Alexandria while the other four leave. Only the departing counters come back at Cairo on GT85.2. The R case checks the same four exclusions among all 21 division counters. Its transport column lists 107 truck points or 90 motorisation points. These cases check the roster and the native abstract supply charge. They do not replay the intervening stages or test physical truck transfers.

## Case 4 · Independent names sharing transport

GT38.2 names 1st Essex and 1st Durham Light Infantry separately on one [schedule entry](../../sandfront-rules/reinforcements.json). Each is a six-point battalion. [R-154](../../vendor/cna/rulings/R-154.md) defines the members of a named formation from the order of battle. [R-156](../../vendor/cna/rulings/R-156.md) pools the strength of those members. The [R85 withdrawal function](https://github.com/sondreskarsten/sandfront-rules/blob/de6548af9c1bcf41949cb8fa3475272d0b9eb062/R/withdrawals.R#L83) applies that test to each name.

Both battalions are in Cairo. At three and six points, their combined nine of twelve previously sent both away. Only the six-point battalion qualifies. The tests reverse the two strengths and also check both full and both weak. At GT51.3 the qualifying units return. The native test also checks that a successful withdrawal takes 15 motorisation points once, whether one or both units go. If neither leaves, the charge is zero.

## Case 5 · The three returns of 4th Indian Division

The [schedule](../../vendor/cna/data/tables/reinforcement-schedule.json) explicitly excludes 7th and 11th Brigades from the GT28.3 return. The engine previously restored both brigades and their battalions that day. It now checks exclusions against the order of battle before consuming a withdrawal record. A later row can therefore still restore each excluded counter.

This test starts with the Campaign Game deployment and skips between dates. It uses the actual first arrivals of 1st Field Artillery at GT3.3 and 7th Brigade at GT5.1. It then places the 17 counters in Cairo, clears attachments and provides 42 motorisation points. The R85 case uses the same dated roster, with only these units in play.

| Date | Movement | Counters | Motorisation charged |
|---|---|---:|---:|
| 13.3 | 5th Brigade leaves | 4 | 10 |
| 14.3 | 7th Brigade leaves | 4 | 20 |
| 15.2 | Division and 11th Brigade leave | 9 | 12 |
| 28.3 | Division and 5th Brigade return | 9 | 0 |
| 30.1 | 11th Brigade returns | 4 | 0 |
| 30.2 | 7th Brigade returns | 4 | 0 |

The native test checks every arriving identity, the remaining withdrawn counters and the final Cairo locations. The R case checks the active roster after each return. Neither case simulates the intervening turns.

## Cases 6 and 7 · A request by type

GT97.2 asks for three infantry battalions. The controlled roster sets all eligible units to one point except 1 A&S at four, 1 Wlch at three and 18 NZ at two. Each has a maximum of six. None reaches 75%. The [§20.82 exception](../../sandfront-rules/sandfront_rules_19-24.json) therefore chooses the strongest remaining battalion for each place. These tests extend the walkthrough to the exception in the supplied rules.

The original engine processed the submitted list in sequence. It accepted four, three, two but eliminated the first two when given two, three, four. The same selection now succeeds in all six orders. The 21 motorisation points leave once. Replacing 18 NZ with 19 NZ at one point still fails for 19 NZ alone because a stronger battalion remains available.

The reference agrees on the cutoff, the automatic choice, each successive strongest candidate and all six permutations. Its explicit selection function accepts even the weaker fourth battalion because `R/withdrawals.R` sends explicit IDs directly with a strength fraction of one. Sandfront applies the supplied §20.82 and the [reference choice function](https://github.com/sondreskarsten/sandfront-rules/blob/de6548af9c1bcf41949cb8fa3475272d0b9eb062/R/replacements.R#L467) to that case.
