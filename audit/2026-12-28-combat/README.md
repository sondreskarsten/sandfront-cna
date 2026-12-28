# Close assault decisions at R 3a7317f

[The live R sample](probe.R) and [the WASM orders](../../tests/rules-combat.mjs) use adjacent forces and controlled starting stocks. All native decisions after the starting snapshot go through game orders. A separate save compatibility case changes the weapons after assignment to represent a saved target with no rated points left. The cases compare outcomes or changes in column shifts. Both programs use their own forces and dice, so identical absolute columns are not expected.

## What a defender may surrender to

In [R #105](https://github.com/sondreskarsten/sandfront-rules/pull/105), declining an assault leaves an infantry garrison in place, whether supplied or dry. Committing an ordinary attacking battalion caused surrender only in the dry case. The game at d87053a already matched all four outcomes. A forced assault order after both sides finished an empty attack was rejected without a state change.

The exception was a tank battalion equipped only with Scorpions. The weapon carries seven armour protection and zero offensive rating. R refused it under 15.29. The old game offered C3823, accepted all seven points and took the dry defenders prisoner. The compatibility case also spent two ammunition points on the attacker. Its A9 counterpart was a valid assault.

The first revision of the shared target check asked whether the piece has any offensive points. That check ran for the sealed menu, the typed order and a release from anti-armour fire. A parenthesised value can still be committed. If no attacker retains an offensive point by resolution, the game clears the target without recording an attack, drawing dice, taking prisoners or spending ammunition. This preserves the separate duty to attack. The change does not settle the allocation order of mixed weapon rows or dry-defender behaviour under anti-armour fire.

The rebuilt WASM (SHA256 242ca84f3b0cb0caed97fcf0ffee525dc0135df2f4c18422ed5130ffe40a73cb) passed all seven tests with the live R reference. The typed Scorpion order was refused under 15.29 and absent from the target list. The saved assignment produced no events, kept the defence, attacker stock and dice unchanged, reopened successfully and allowed the segment to end. The A9 still forced surrender.

## Mixed attackers and ammunition

R/battle.R sums the offensive points committed to a single destination before applying 15.29. The infantry battalion alone and both orderings of the same battalion with a Scorpion unit forced a dry defence to surrender. The Scorpions alone could not force a second dry hex to surrender. R resolved the two destinations successively. Native code validates both in one sealed order, so the test requires refusal without changing the save when only one target has a rated attacker. The original per-piece check also refused mixed assignments against one destination on build 0654656.

The new tests distinguish abstract ammunition charges from surrender eligibility. Against a stocked defence R charged one point for infantry alone and two for both attackers under the default reading. F106 A charged two and four respectively. R/battle.R returns on dry surrender before either charge. The game pays before testing the defender’s supply in combat/assault.rs, so it charges two and four even on dry surrender. This remains a difference. These comparisons concern abstract supply, with no claim about detailed logistics.

On the integrated build with per-target checks (WASM SHA256 7F4EBA1397C3521E550C4CA7111FD803434539599D9D992B2E84DECFDD772DA5), all nine combat tests passed with live R. Both mixed orderings surrendered the dry defence and produced six raw attack points against the stocked defence. Both two-target orderings failed under 15.29 with the save unchanged.

## Other readings sampled

| R change | Paired decision | Interpretation |
| --- | --- | --- |
| #104, F119 | An uncommitted forward anti-tank unit lost one point in both engagements. R with B lost none. | The sampled forward loss agrees with A. The guns and combat tables in the two engagements differ, so the amount is a sample. |
| #107, F123 | R refused to place anti-tank guns back under A and allowed B. In the game, omitting the anti-tank company from the sealed forward list left it back and it lost nothing. | The game permits the B choice. Changing this would alter the meaning of existing empty placement orders. |
| #107, F146 | Relative to bare ground, an attacker-owned field at the target gave zero, a defender-owned field there gave −1, and a defender-owned field under the attackers gave −1. | Both follow A here. R with B also shifted −1 at the attacker-owned target. |
| #114, F124 | The battalion had morale −2 and the host +2. With other factors fixed, assigned, borrowed and detached gave game shifts +2/+2/−2. R gave differentials +1/−3/−3 under A and +1 for the borrowed case under B. | The game follows B in this engagement. A is marked own-fill in the catalogue. The existing attachment example in tests/video-formations.mjs also relies on the host leading the attack. |

F124 A was evaluated separately. It would lower the borrowed attack by four columns in this sample. The game retained B and the existing recorded fixtures. These checks do not cover light truck breakdown, patrol survival, replacement training, mixed-defender ammo sharing or every position and morale combination.

## Reproduce

From the game root with Rscript and Git available, set SANDFRONT_RULES to a clean checkout of 3a7317f801a2e5466500f9679fcfa5083a1d14fc and run `node --test tests/rules-combat.mjs`. RSCRIPT may name the executable. Without SANDFRONT_RULES the same native checks use the recorded reference values.
