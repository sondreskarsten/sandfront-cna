# Can Nofilia sustain a western advance?

This opt-in experiment changes only which orders the Axis computer selects at the end of local supply work and when considering incoming replacement columns. The normal game does not import the experiment. Every order in [the paired runs](compare.mjs) went through the combined game’s ordinary validation, costs and dice.

**The depot improved movement and water supply. Axis assaults remained at zero.** The first version ran out of fuel by the ninth stage. The second sent fuel and stores with its next water convoy. It finished with fuel on hand, but some formations were still short of stores. Keep both policies experimental.

## What the staff tries

[The experimental policy](relay.mjs) checks for a dry unit within a quoted short route of Nofilia and a garrison at the site. Local convoy work takes priority. If the site lacks a dump, the staff can send 50 stores from Tripoli, wait for arrival and use a legal construction offer. It skips a stage-one departure that would expose loose stores to a weekly ration issue just before construction.

The metered version leaves replacement purchases unchanged. It estimates a full local issue at one store per headquarters and four per combat TOE, conservatively counting crews. An incoming replacement group needs spare rations and a short, clear route from Nofilia toward its current receiver. The staff admits at most one such group per three stages and leaves infantry needing another truck park in Tripoli. It prioritises an available onward order. The engine checks costs again when the column can move.

The reserve version also considers a second ration issue and driver fuel before dispatching the next water load. Each type of freight can leave once per three stages. A multi-load shipment uses separate native orders. The audit harness records accepted orders in its own session and reads the commander’s journey list. The quantities and cutoffs are experimental choices. They have no effect on the rules.

## Matched continuations

All six runs start from one private Axis movement checkpoint at game turn 30, stage 2. The original seed is 7. For the sensitivity check with seed 19, the harness uses the initial support stream from a new seed-19 game and the existing land draw count with seed 19. The board and earlier decisions are unchanged. These are nine-stage continuations through 33.1. They do not establish results from a fresh seed-19 campaign or through final scoring.

| Seed | Policy | Movement CP | Dry / combat units | Short of stores | Short at Nofilia | Dump stores / water / fuel | Assaults Axis / CW |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 7 | control | 112 | 68 / 142 | 108 | 5 | 0 / 198 / 0 | 0 / 1 |
| 7 | metered | 291 | 42 / 153 | 114 | 0 | 6 / 976 / 0 | 0 / 1 |
| 7 | reserve | 291 | 42 / 153 | 114 | 0 | 156 / 976 / 1250 | 0 / 1 |
| 19 | control | 142.5 | 71 / 142 | 112 | 5 | 0 / 183 / 0 | 0 / 1 |
| 19 | metered | 275.5 | 41 / 153 | 121 | 2 | 51 / 942 / 0 | 0 / 0 |
| 19 | reserve | 275.5 | 41 / 153 | 121 | 2 | 201 / 942 / 1250 | 0 / 0 |

The readings count on-map Axis combat units with positive TOE at the end of truck orders in 33.1. The groups differ in size. Movement CP sum actual Axis movement events over the whole interval. A paid move alone does not prove progress toward an enemy. Each run reports individual interventions, local deliveries, draft orders and actual combat.

Both trial policies moved 752 water from Nofilia in the seed-7 continuation and 840 in the seed-19 continuation. Neither seed-7 trial prevented the original surrender and Commonwealth assault at C4028. Seed 19 had one surrender and one Commonwealth assault under control and none under the trial policies. No new Axis attack emerged within the observation window.

In seed 19 both trials admitted seven 75/27 guns at 32.1 and sent all seven onward to A1813 during 32.3, using 7.5 CP and 14 fuel. They were already fed for that turn. With seed 7 the reserve policy admitted that group only after the final supply measurement. Its arrival and subsequent use have not been observed.

The [recorded stage counts and order events](observed.jsonl) show that more Axis units remained on the board at the cutoff. Raw counts of short units rose. With seed 7 their share fell from 108/142 to 114/153. With seed 19 it rose from 112/142 to 121/153. Separate campaigns and longer tests of the next several issues are needed before making either version standard.

## Could the units move and fight?

[The isolated readiness check](readiness.mjs) starts with the original 74 Axis combat units on map sheet A. It freezes positions, opposition and weather while advancing stores, distribution, truck and draft windows. Each unit must pass the engine’s movement and assault restrictions, have ammunition for one point of close assault and have fuel for one movement CP. Shared stocks are checked independently for each unit. These are affordability checks. They cannot establish simultaneous movement, adjacency, stacking or a legal assault target.

| Policy | 32.3 | 33.1 | 33.3 | 34.1 | Dry at 34.1 |
| --- | ---: | ---: | ---: | ---: | ---: |
| Control | 28 | 28 | 28 | 28 | 46 |
| Metered | 56 | 55 | 58 | 57 | 8 |
| Reserve | 56 | 55 | 58 | 57 | 5 |

## Fresh campaign diagnostics

Run the standard computer player with `SANDFRONT_RELAY=reserve` to activate this trial in fresh `campaign-game` runs. Leave it unset or use `control` for the ordinary staff. Other scenarios and the inspection, comparison and resume commands keep their existing behaviour. The trial tracks dispatch history for one uninterrupted run. A saved board alone cannot restore that history.

```powershell
$env:SANDFRONT_CONVOY_COUNTS = "1"
$env:SANDFRONT_RELAY = "control"
node test-computer-play.mjs campaign-game 1 7
$env:SANDFRONT_RELAY = "reserve"
node test-computer-play.mjs campaign-game 1 7
```

For full runs use 333 stages and seeds 7, 19, 23 and 41, keeping each run's output separate. The trial adds only a top-level `relay` object to the ordinary JSON stage reports. Its cumulative counts cover depot construction, stores, fuel and water road orders, metered incoming drafts and held draft windows. These track accepted recommendations, including drafts that ordinary staff also favoured. A road order is counted at departure. Use the ordinary readiness, movement, draft, contact and adjudication fields to evaluate the result.

## Checkpoint reproduction

The [local checks](relay.test.mjs) need only the repo. The comparisons require the private GT30.2 save (SHA-256 begins `62851cd2fd364d4f`). Tested on controller `4b5f16a` with the structured road quote browser engine (WASM SHA-256 begins `26dc826433a52591`). The readiness comparison also gave identical counts on the earlier engine with text quotes.

```powershell
$probe = "audit/2026-12-28-nofilia"
node --test "$probe/relay.test.mjs"
node "$probe/readiness.mjs" $env:SAVE
foreach ($seed in 7,19) {
  foreach ($mode in "control","metered","reserve") {
    node "$probe/compare.mjs" $env:SAVE $mode $seed 9
  }
}
```
