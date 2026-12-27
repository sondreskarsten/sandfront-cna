# Replacement training

[3:14:45](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=11685s) through [3:15:47](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=11747s) distinguish where a unit trains, who can teach and how long training takes. These checks concern replacement points. The [6th Australian examples](../../tests/video-training.mjs) cover the separate morale course.

Run `node --test tests/video-replacement-training.mjs` against the built engine. For the independent reference, run `Rscript audit/video-examples/replacement-training.R <path-to-sandfront-rules>`. The [native cases](../../tests/video-replacement-training.mjs) use a single close receipt for both armies. Each turn contains three stages. The index of stage S in turn T is `3 × (T − 1) + S`. A draft landing at index 1 with a three-stage course becomes available at index 4 if taught at indices 1, 2 and 3. Each missed class delays that date by one stage.

## Two unedited scenarios

* **Case 5, Rommel’s Arrival.** At seed 7 the Axis buys one Italian infantry point during the GT25 planning window. The point lands in Tripoli on GT27.1, index 79. The 10th Bersaglieri battalion is present in the box. The test reloads the arrival and advances three stages with the actual roster. Readiness stays at 82, GT28.1. The public map continues to omit the off-map battalion’s basic morale and full strength.
* **Case 6, Operation Crusader.** At seed 7 the optional GT55 order sends five German infantry points to Tripoli in GT57.3, index 171. No eligible battalion is present. The earliest ready date moves from 174 to 175 after the first close. It will keep moving if no instructor arrives. The old engine held the date at 174. A separate transfer from the old engine at the arrival window preserved the save byte for byte on load and produced 175 at GT58.1.

Both runs use ordinary campaign orders with optional support declined. Combat follows the engine’s legal candidates. The walkthrough supplies the rule examples. These two scenario orders are independent controls.

## Isolated controls

| Case | Input | Receipt |
|---|---|---|
| 1 | Helwan, one 25-pounder, two infantry points, three Matilda points and four reconnaissance points | The gun is available at 2. Infantry instruction occurs at 2 and resumes at 4. Two missed stages put infantry at 6 and reconnaissance at 9. A tank instructor arrives at 3, putting the Matildas at 9. Each close is called twice. |
| 2 | Enemy, company, morale below basic, trainee, or one of six strength | No instruction. Two of six at basic morale succeeds in case 1. |
| 3 | Benghazi, Tripoli, Tripolitania and Tunisia | Benghazi qualifies only for the Axis. Moving a teacher into or out of the Tripoli box affects the correct lot alone. A tank battalion cannot teach infantry. |
| 4 | A group in transit and another already trained | Neither deadline changes. |

## Source boundaries

The [supplied §20.43](../../sandfront-rules/sandfront_rules_19-24.json) gives 1, 3 and 6 stages and allows the arrival stage. The rules repository at `c62ff7e` checks the location and instructor each stage in `R/arrivals.R` and `R/morale.R`. V237 and V238 in `tests/testthat/test-v1-logistics.R` exercise these checks. Its actual instructor test accepts one third strength, as the [reference correction](../2026-12-26-functions/reference.md) explains. The fallback for reconnaissance and armoured cars is an infantry instructor. Guns need a valid site and no instructor. Replacement instruction checks the closing position. The separate zero-CP restrictions on morale lessons and commandos remain in force.

**Local issue exception.** The R control refuses training at a generic Tunisia location. Sandfront sells two French gun types locally there, with no way to transport untrained stock to a school. These two lines retain their existing one-stage unpacking time in Tunisia. This is a compatibility choice for the local issue path. Other Axis points require Tripoli or a major city.

## Case 7 · A completion before a new lesson

At [3:07:50](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=11270s) the lesson check precedes initiation or continuation. In an unedited Campaign Game, 2/3 Australian studies at Cairo in every stage of GT1 and GT2. Its morale stays at −3 through the sixth enrolment, then advances to −2 once. At the seventh enrolment its course counter is zero and the new stage is recorded separately.

The native game posts the completed lesson when the sixth stage closes, before the new turn’s initiative. The supplied §48.0 lists completion in the next organisation window. The resulting morale is available by the next enrolment in either reading. Sandfront exposes it earlier, including during the new turn’s planning. This test records the actual timing and does not claim two distinct player decisions. The [R sequence](https://github.com/sondreskarsten/sandfront-rules/blob/c62ff7e52f1923270bcadf5a9d7b40dfd5faf295/data-raw/sequence.R#L14) has one training checkpoint. [R’s instructor action](https://github.com/sondreskarsten/sandfront-rules/blob/c62ff7e52f1923270bcadf5a9d7b40dfd5faf295/R/morale.R#L141) records a tentative gain during training and [rolls it back](https://github.com/sondreskarsten/sandfront-rules/blob/c62ff7e52f1923270bcadf5a9d7b40dfd5faf295/R/sequence.R#L347) if the pupil spends points. That differs from a gain posted only on closing.
