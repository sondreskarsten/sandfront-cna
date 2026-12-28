# Comparing the selected readings

New combined games store a native `ruleset` and a `rule_reference` in the
same file as the order history. Orders use the native switches. The reference
is a projection onto a pinned R catalogue. It identifies the comparison
inputs. Behavioural agreement requires separate tests for each function.

## Start a campaign

Expand **Campaign rules**. Axis trains on captured track run once per turn
during naval convoys by default. Riders can rest in the following operations
stage. The alternate timing runs freight, trucks and troops during each
truck convoy. Those riders cannot rest that stage. Saves made before this
choice retain freight and trucks in the convoy and troops in phase J.
The land-only game has no naval window. Its original record stays unchanged.

| Native choice | R reference | Meaning |
| --- | --- | --- |
| R-001 options 1, 2 | F20 A, B | Cohesion threshold or accumulated disruption. The R catalogue marks this point inactive for hashing. |
| R-015 options 1, 3 | F204 A, B | Apply the target hex or also the crossed hexside to returning anti-armour fire. |
| R-015 option 2 | Unmapped | No corresponding reading. The reference hash is null. |
| R-072 options 1, 2 | F206 A, B | Operations stages or the naval convoy stage. |
| F75 A | F75 A | Abstract supply choice only. B is [unsupported in native setup](../2026-12-28-functions/update138.md). |
| F118 | F118 A, B | Forward guns lose points in addition to the ordinary losses or absorb part of them. |
| F122 | F122 A, B | Calculate hunger losses separately or share the rounding across friendly units in the hex. |
| F136 | F136 A, B | Return to the original hex or allow an Axis nomination during recall. |

## Which reference a save uses

`Game.combinedWithReadings(slug, seed, naval, choices)` selects
[the current R catalogue](https://github.com/sondreskarsten/sandfront-rules/tree/d7b9bb404b18a072f49b5802066b9c3b06ebba65/inst/variants).
Pass `{}` to keep the A defaults for the four F switches. A boolean
`true` selects B for F118, F122 or F136. The generated hash keys concatenate
F204, F206, F75, F118, F122 and F136 in that order. The default is
`ABAAAA` with the naval train window. The selection persists in the native
ruleset and reloading recomputes the key.

`Game.combinedGame`, `Game.combinedWithRail` and older combined saves
without these F switches retain [the archived catalogue](../../crates/cna-game/src/reading-profiles-legacy.json)
at `3a7317f` with 90 points marked as code effects.
Both catalogues use `spi-1979`. Their six fixed overrides reflect
[gun placement and borrowed morale](../2026-12-28-combat/README.md),
[raids, composite guns and school decisions](../2026-12-27-functions/README.md)
and [Crusader rear fields](../2026-12-28-functions/README.md).
An unmapped native switch changed from its default suppresses the
comparison key. Edited comparison metadata never changes play.

Open **Campaign rules → Review campaign rulings** to see the effect of
the current choices, their standing and the projected R comparison key.
The [launcher notes](../../land/src/reading-notes.json) include the three
selectable F readings, six fixed overrides and the train window.

The [edition tests](editions.md) separate the 2021 strength conversion from
the weak-assault exception. Other edition names serve as comparisons.

## Verify

Set `SANDFRONT_RULES` to a clean checkout at `d7b9bb4`. At the game
repository root run the following commands.

```sh
Rscript --vanilla audit/2026-12-28-versions/catalogue.R
node --test tests/rule-reference.mjs tests/axis-rail.mjs tests/edition-parity.mjs tests/rules-round31-readings.mjs
```

The R script compares the selected CSV inputs to the package's resolved
values, then verifies all 64 hashes and the launcher notes. The native
crosswalk supports the 32 combinations with F75 A. The R hash routine
sorts complete flag strings. The probes set `LC_COLLATE=C` to keep the
order of digits and the equal sign identical on every host. Only a deliberate
catalogue update should use `--write`. On an old six-switch JSON object the
absent R-072 means legacy timing. Shorter partial specifications inherit
defaults, with invalid option numbers and unknown switches rejected.

## Replay coverage

For each of the six previously generated opening games, the seed-7 first
save was collected with the game code in 77dd253 and checked against the
existing open-choice digest before compression. The other three scenarios
already used archived openings. Both replay tests now load the previously
verified inputs, so a change to today's opening airfields cannot substitute
a different formation for an old order. New deployments are exercised
separately by the scenario and aircraft tests.
