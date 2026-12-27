# Guarding and supply

The [guard discussion](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=23022s) covers three decisions with different timing. The [five controlled cases](../../tests/video-prisoners.mjs) run with `node --test tests/video-prisoners.mjs`.

* One guard holds a stationary camp. A march takes one guard per started five prisoner points. Sending 11 of 12 with three guards takes all three. Sending ten leaves one guard with the two remaining prisoners.
* Eleven prisoner points draw three stores each stage. Two guards draw four stores for the whole turn. From a stock of 13, the first issue leaves six, the second three and the third zero. Starting with five produces a two-store guard shortage.
* The player sees the escort requirement, any uncovered group and a reminder about water before moving. This warning uses visible numbers. It never tells the captor whether an unseen enemy unit could rescue the group.

## Review after an order

The [conduct example](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=23117s) requires judgment about intent. [guard-review.mjs](guard-review.mjs) flags outcomes for human review. Use both sides' records only after play, with the full save immediately before ending convoy movement and the returned events for that order.

```sh
node audit/video-examples/guard-review.mjs before.json result.json
```

The reference implementation at `55b3aee`, case V568 in `tests/testthat/test-v1-logistics.R`, flags 12 isolated prisoners on C1903 in its example map. Moving a friendly unit to C1906 clears the flag. Its example map differs from the campaign map. In the campaign control, the 12 escapees at E2020 are flagged. A village at E2024, a friendly pipe, a guard or a rescue from E2021 each prevents a flag. A captor's pipe alone does not.

The engine already checks rescue within eight foot movement points when resolving an escape. The review reads that event and applies the water check to the prisoners' side. It does not run another search or alter orders, dice or the score. The pipe comparison uses controlled supply records. The live interface does not reveal the review output.
