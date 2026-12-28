# What stopped close assaults?

The commander assigned every available close row across four campaigns
(540 Axis, 137 Commonwealth). Combined checks removed 6,547 of 7,224
native rows with targets. Of the removed rows, 4,791 were dry. In the
last third only two of 888 side-stages offered any close assignment.
These logs show lost contact, missing native targets and supply failures
at different points in play.

## Four 333-stage campaigns

Orders count issued assault orders. Resolved counts actual assault results
attributed to the attacking side. They can occur on a later decision.
Targeted counts native phasing assignment rows with targets, including HQs.
Filtered counts rows removed when the combined engine checks supply,
affordability and pins. Dry and no-ammo flags overlap. These are repeated
row observations, so a stranded unit can contribute for many stages.
Chosen counts assigned close rows, before the assault decision.

| Seed | Side | Orders | Resolved | Filtered / targeted | Dry / filtered | No ammo / filtered | Chosen / close |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 7 | axis | 26 | 15 | 229/358 (64.0%) | 155/229 (67.7%) | 180/229 (78.6%) | 129/129 (100.0%) |
| 7 | cw | 18 | 9 | 385/414 (93.0%) | 371/385 (96.4%) | 339/385 (88.1%) | 29/29 (100.0%) |
| 19 | axis | 29 | 11 | 1877/2006 (93.6%) | 1195/1877 (63.7%) | 1569/1877 (83.6%) | 129/129 (100.0%) |
| 19 | cw | 40 | 7 | 905/958 (94.5%) | 851/905 (94.0%) | 77/905 (8.5%) | 53/53 (100.0%) |
| 23 | axis | 34 | 13 | 458/610 (75.1%) | 183/458 (40.0%) | 259/458 (56.6%) | 152/152 (100.0%) |
| 23 | cw | 19 | 11 | 112/152 (73.7%) | 95/112 (84.8%) | 39/112 (34.8%) | 40/40 (100.0%) |
| 41 | axis | 20 | 13 | 2430/2560 (94.9%) | 1905/2430 (78.4%) | 2408/2430 (99.1%) | 130/130 (100.0%) |
| 41 | cw | 10 | 3 | 151/166 (91.0%) | 36/151 (23.8%) | 125/151 (82.8%) | 15/15 (100.0%) |
| All | axis | 109 | 52 | 4994/5534 (90.2%) | 3438/4994 (68.8%) | 4416/4994 (88.4%) | 540/540 (100.0%) |
| All | cw | 87 | 30 | 1553/1690 (91.9%) | 1353/1553 (87.1%) | 580/1553 (37.3%) | 137/137 (100.0%) |

| Seed | Side | Adjacent stages | Dry / adjacent | No window | No target | All filtered | Only AT or unusable | Close stages | Final contact | Final filtered / targeted |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 7 | axis | 111 | 111/111 (100.0%) | 0 | 111 | 0 | 0 | 0 | 1 | 0/0 |
| 7 | cw | 111 | 111/111 (100.0%) | 0 | 0 | 111 | 0 | 0 | 1 | 1/1 |
| 19 | axis | 111 | 357/357 (100.0%) | 0 | 0 | 111 | 0 | 0 | 4 | 6/6 |
| 19 | cw | 111 | 410/412 (99.5%) | 0 | 0 | 109 | 0 | 2 | 4 | 5/5 |
| 23 | axis | 0 | — | 111 | 0 | 0 | 0 | 0 | 0 | 0/0 |
| 23 | cw | 0 | — | 111 | 0 | 0 | 0 | 0 | 0 | 0/0 |
| 41 | axis | 111 | 777/777 (100.0%) | 0 | 0 | 111 | 0 | 0 | 7 | 10/10 |
| 41 | cw | 111 | 414/415 (99.8%) | 0 | 111 | 0 | 0 | 0 | 4 | 0/0 |

The second table covers stages 223–333. Adjacent counts stages with contact
at movement end. Dry / adjacent counts dry non-guard combat pieces with
strength beside a visible enemy combat face. The five window columns classify
each stage by whether phasing assignment occurred, native targets existed,
all were filtered, only anti-armour or unusable rows remained, or at least one
close row survived. Final contact and final filtered / targeted show just
stage 333. A zero denominator means no observed targeted row.

* **23** had no adjacent or two-hex combat sightings for either side throughout
  this period, despite 32 Axis and 200 CW selected moves. Neither side had
  an assignment window. There was no late attack offer for the staff to drop.
* **41** had adjacent faces throughout. Every one of 1,110 targeted Axis
  rows had no ammunition. Of these, 999 were dry. CW had 111 assignment
  windows but zero native targets before supply checks. The logs cannot
  distinguish a unit without offensive points from a terrain or CP limit.
  Both sides saw only site targets for barrages.
* **19** shows the difference between water shortage and a feasible rotation.
  All 521 filtered CW rows were dry and flagged unable to move. Both surviving
  close rows were assigned at stages 226 and 252. CW issued two assault orders
  without a recorded resolution. At the final assignment, four CW combat
  pieces faced visible combat and one faced a guard.
* **7** reversed the pattern in 41. Axis saw no native target and CW
  lost all 111 targeted rows to checks. Every one had dry, no-move and
  no-ammunition flags.

## Limits and separate tactical controls

The probe read the acting side's options, loads and visible opposition. Faces do not
establish enemy strength. The probe records no unit IDs or locations. It
does not test unrequested routes. A repeated query is not a distinct unit.

[Shared ammunition](shared.mjs) reproduces an independently payable second
assault that the older commander dropped after a joint refusal. [Dry infantry](water.mjs)
tests a two-CP withdrawal to water with fresh cover, holding the rest of the
board fixed. Neither experiment proves that the maneuver was available in
any measured campaign. A water delivery to an immobilised front is a separate
hypothesis that requires a legal route and an actual supply issue.

## Reproduce

```sh
node audit/2026-12-28-contact-eval/evaluate.mjs verification/campaign20 --verify
```

Omit `--verify` for full counts or replace it with seed numbers.
The verifier compares `65bc713` (policy) with `593e429` (contact probe).
Both used Node v24.22.3 and identical commander, bridge and WASM hashes.
Each runner hash is pinned separately. The comparison predates the later
garrison, shared-ammunition and fuel changes. All eight recorded outcomes
are recomputed. Removing the probe leaves all 1,332 paired stage reports
equal. The verifier also checks the SHA-256 of each ordered JSON contact
array and both tables. This tests reported measurements without replaying
the campaigns.
