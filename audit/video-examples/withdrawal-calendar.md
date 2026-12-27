# Commonwealth withdrawal deadlines

[3:16:57–3:17:18](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=11817s) describes the base, strength threshold, deadline and loss of the right to return. [The three native tests](../../tests/video-withdrawal-calendar.mjs) use the Campaign Game roster and printed withdrawal rows. The clock, strength and location controls are explicit. The orders from initiative through the end of each tested stage are legal orders. No withdrawal outcome is inserted into a save.

Run `node --test tests/video-withdrawal-calendar.mjs` and `Rscript audit/video-examples/withdrawal-calendar.R <path-to-sandfront-rules>`. The [reference script](withdrawal-calendar.R) checks the [rules revision used by PR 63](https://github.com/sondreskarsten/sandfront-rules/tree/c62ff7e52f1923270bcadf5a9d7b40dfd5faf295).

## Case 1 · 5th Indian Infantry Brigade

In GT13.3 the 5 Indian headquarters and its two surviving six-point battalions face the withdrawal check together. One other battalion has already been lost. The headquarters contributes zero. The remaining maximum is 12 and the minimum required is 9.

| Location | Present | Withdrawal at stage end | GT28.3 return |
|---|---:|---|---|
| Cairo E1730 | 9 | All three counters leave with 10 motorisation | All three return |
| Alexandria E3613 | 9 | All three counters leave with 10 motorisation | All three return |
| Cairo E1730 | 8 | All three are eliminated | None return |
| Helwan E1430 | 9 | All three are eliminated | None return |

The test reloads the GT14.1 outcome and advances the date directly to GT28.3. The return of the 4th Indian Division uses that same record. The intervening turns are outside the test.

## Cases 2 and 3 · A request by type

GT97.2 asks for three infantry battalions. The controlled roster sets all eligible units to one point except 1 A&S at four, 1 Wlch at three and 18 NZ at two. Each has a maximum of six. None reaches 75%. The [§20.82 exception](../../sandfront-rules/sandfront_rules_19-24.json) therefore chooses the strongest remaining battalion for each place. These tests extend the walkthrough to the exception in the supplied rules.

The original engine processed the submitted list in sequence. It accepted four, three, two but eliminated the first two when given two, three, four. The same selection now succeeds in all six orders. The 21 motorisation points leave once. Replacing 18 NZ with 19 NZ at one point still fails for 19 NZ alone because a stronger battalion remains available.

The reference agrees on the cutoff, the automatic choice, each successive strongest candidate and all six permutations. Its explicit selection function accepts even the weaker fourth battalion because `R/withdrawals.R` sends explicit IDs directly with a strength fraction of one. Sandfront applies the supplied §20.82 and the [reference choice function](https://github.com/sondreskarsten/sandfront-rules/blob/c62ff7e52f1923270bcadf5a9d7b40dfd5faf295/R/replacements.R#L461) to that case.
