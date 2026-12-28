# Does finishing the last step after a zone reply change contact?

This experiment uses the existing two computer commanders and the supplied simulation. It is off in standard games. It introduces no extra moves into a human or remote player's turn. The reserve supply experiment is excluded.

In both arms record an existing march when the formation already moved and the other side must declare control before the last hex. Require the actual reply, the same stage, half, movement cycle, paused formation, current hex and remaining destination. Ask again for a legal path using the original leaders. Accept only a single step with no extra disorganisation, carrier fuel or further interruption. A preview must move that exact stack to the same destination. If the ordinary controller already chose a move for the stack, leave it alone. The intention expires immediately after the reply. A reload does not restore it.

- `control` measures qualifying opportunities without acting on them.
- `resume` takes the quoted step immediately. A separate decision may then move another unit. No attack is forced, no new target is chosen and both sides use the same policy.

## Reading the reports

The first eligible step and every prior stage report must agree across the pair. The controls can also be checked against the uninstrumented commander. A successful arrival requires a real movement event. `stepCP` is the paid movement cost, `stepFuelQuote` the quote. The ordinary fuel counter still measures actual reported movement charges.

At the end of each initial movement segment, count friendly on-map combat units with positive strength. `zeroSpent` counts observations with no recorded CP charge and `zeroSpentWithAmmo` the subset carrying ammunition. This counts the same unit again in later stages. It cannot establish whether those units could move, whether any route was desirable, or how many CP were legally available. A stack moving one step can charge several units. The movement CP counter is per movement event.

`attackWindows` counts phasing assignment decisions with at least one close assault or anti-armour target. Resolved assaults, armour fire, lost strength, breakdowns and surrendered counters are different measures. Loss and breakdown points use their respective events, with the owner from the pre-order roster. Unavailable identities are counted separately. Late assaults are those after stage 222. The verdict and points still come from the game.

## Reproduction

Run with Node 24 from the repository root. The paired seeds are 7, 19, 23, 41 and a fresh 53. Both arms use the same engine and commander. A short smoke test can use two stages in place of 333.

```powershell
node --test --test-concurrency=1 tests/contact-policy.mjs test-computer-stalls.mjs
$env:SANDFRONT_CONVOY_COUNTS='1'
$env:SANDFRONT_MARCH='control'
node test-computer-play.mjs campaign-game 333 53 > control.jsonl
$env:SANDFRONT_MARCH='resume'
node test-computer-play.mjs campaign-game 333 53 > resume.jsonl
$env:SANDFRONT_MARCH=$null
node test-computer-play.mjs campaign-game 333 53 > ordinary.jsonl
node audit/2026-12-28-march40/check.mjs control.jsonl resume.jsonl ordinary.jsonl
```

The third file is optional. A prefix can demonstrate a changed decision but cannot establish the final outcome. Comparing scores alone cannot establish better use of movement or more combat.

## Completed comparison

Keep automatic continuation out of normal play. In [ten complete campaigns](https://github.com/sondreskarsten/sandfront-cna/actions/runs/52312075782), only one interruption qualified. It allowed Commonwealth 4 RHA to enter C3922 from C3822 on the last step of its opening march. It spent 2 CP with a quote of 5 fuel. No Axis formation qualified. The other four pairs produced identical stage records after removing the mode label.

| Seed | Control assaults, Axis / CW | Continue assaults, Axis / CW | Control score, Axis / CW | Continue score, Axis / CW |
| --- | --- | --- | --- | --- |
| 7 | 16 / 16 | 16 / 16 | 2367 / 830 | 2367 / 830 |
| 19 | 12 / 10 | 12 / 10 | 2270 / 787 | 2270 / 787 |
| 23 | 23 / 13 | 23 / 13 | 2317 / 776 | 2317 / 776 |
| 41 | 15 / 16 | 15 / 16 | 2333 / 775 | 2333 / 775 |
| 53 | 13 / 9 | 13 / 7 | 2339 / 797 | 2327 / 773 |

The five control games recorded 1,090 Axis moves costing 12,638 CP and 5,523 Commonwealth moves costing 69,190.5 CP. The Axis won all ten games. Only one assault occurred after stage 222 in each set of five games, both by the Commonwealth. The point totals explain why the victory verdict is a poor stand-in for field activity. Unspent production accounted for 11,151 of 11,626 Axis points in the controls.

Axis units recorded zero CP expenditure in 256,935 of 261,324 end-of-movement observations, including 233,868 with ammunition. Repeated observations of idle units do not measure legal movement. A separate [mounting experiment](../2026-12-28-mounting/README.md) tests whether assigned trucks change the actual order, its destination and its cost.

Run `node audit/2026-12-28-march40/results.mjs` to verify the ten compressed stage logs against [the run manifest](run.json), recheck both arms through all 333 stages and print the totals. The manifest records the historical engine, controller and Node version. These results describe the pinned build. The full runs predate subsequent Land fuel and handover changes.
