# R #127 and the aircraft order menu

Run `node --test tests/rules-round26-air.mjs` with the native change
`d315f00` included in the client. Set `SANDFRONT_RULES_127` to the clean
`f12ea7437c367747acb0814c368a6b9841635979` checkout and `RSCRIPT` to the
Rscript executable to include the live R assertions. Other suites still use
the older R checkout. This test deliberately uses a separate variable.

The R controls call the functions changed in #127 against example-map games
at turn 57 with step enforcement disabled. The air checks use native player
orders in controlled Crusader air windows with fixed high dice. The movement
and reassignment checks use deployed counters. No archived save is edited.

## What changed

The single-target case in test-air-game.mjs already exercised both legs.
With two opposing infantry of 3 and 6 TOE, six Skua Mk. II aircraft in
`3f9e541` pinned the first but strafed the second. R/sorties.R maps the
infantry aim to units for bombing (§41.12), rejects a dump, then requires
the named targets to overlap (§39.2) in either order. The native order
selects a class rather than revealing individual enemy identities.

The fix uses the largest infantry unit, the existing strafing preference,
as the shared primary target. Ties follow original stack order. The order
of pooled missions and a spread order for independent strafers cannot move
the dual flight to a different target. Pooled bombs can still pin additional
units. Ordinary bombers keep their class priorities for later hits. With
no surviving dual flight those priorities apply immediately. No eligible
infantry means no substitute class for the dual strike. These are native
selection choices, not extra rules attributed to R. Older saves with class
preferences remain readable. New dual-only menus omit conflicting priorities.

## Other checks

* §41.44 already ran daytime missions before night missions. R rejects an
  early night drop even after a partial daytime recall, then permits it after
  a complete recall or the daytime drop. The native test plots night first
  and checks actual strike records separately from return-to-base logs.
* §§37.15, 39.34 and 35.22 reject 1.5 planes in R and allow two. Native
  CAP, scramble and recall controls check order IDs and invalid saved counts.
  The reassignment menu calculates the entire transfer itself. Both systems
  change a Hurricane pair from 12 and 5 aircraft to 10 and 7.
* §8.13 rejects Malta and Tripoli as ordinary ground destinations. Native
  map-path parsing refuses these values before movement and keeps the save
  unchanged. The legal controls cover one map step and movement from Tripoli
  to Tripolitania using the separate order after Sirte arrives at 10.3.
  R uses a German infantry column in the same box route. The tests compare
  entry permissions rather than equating transit times.

On the original 3f9e541 binary, three dual-strike cases failed. With the
integrated 26b binary (SHA-256
af9071f8dd3e44402aa22e6eabad66d06d92ad431f0590e94e7f28e9648d1bb4),
all eight checks passed, including live R. The older air suite also passed
92 checks using its own 3a7317f R checkout.
