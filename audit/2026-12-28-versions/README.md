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

The base version is `spi-1979` in [the pinned catalogue](https://github.com/sondreskarsten/sandfront-rules/tree/3a7317f801a2e5466500f9679fcfa5083a1d14fc/inst/variants).
The explicit overrides mark how Sandfront treats [gun placement and borrowed
morale](../2026-12-28-combat/README.md), [raid, composite gun and school
decisions](../2026-12-27-functions/README.md) and the [Crusader rear
fields](../2026-12-28-functions/README.md). F123 and F124 retain choice B.
The other named editions are catalogue entries only. Choosing a different
base edition requires verified rules for its departures. The launcher offers
the tested timing choice.

The R package resolves the 90 points marked as having a code effect and
produces the comparison key. An unresolved R point without a mapped decision
keeps its R value. Native options outside the crosswalk remain in the native
record. Changing an unmapped switch from its default suppresses the key.
Neither the hash nor edited metadata controls play. Reload derives the
reference from the native switches.

## Verify

Set `SANDFRONT_RULES` to a clean checkout of the pinned commit. At the game
repository root run the following commands.

```sh
Rscript --vanilla audit/2026-12-28-versions/catalogue.R
node --test tests/rule-reference.mjs tests/axis-rail.mjs
```

The R script compares the selected CSV inputs to the package's resolved
values, then verifies all four hashes in the embedded table. Only a deliberate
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
