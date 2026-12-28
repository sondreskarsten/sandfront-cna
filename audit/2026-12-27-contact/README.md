# Reinforcing a reported contact

The commander now compares two approaches when it already intends to close to one hex from an enemy. It can prefer a friendly stack with ammunition and enough reported dump water for both groups. This applies to a normal march in the combined game. It leaves exits, withdrawals, reactions, depot relief and objective captures to their existing priorities. It does not add a reachability query or bypass the normal movement and stacking checks.

The alternative must carry no extra CP, direct fuel or carrier fuel and no projected disruption or interruption. The [engine](../../crates/cna-support/src/run.rs) calculates the eventual water bill from infantry, vehicles and actual carriers. A commander sees motorisation but lacks a per-unit truck count. The estimate allows one water per strength point with a minimum of one. For motorised troops it allows the light truck case of two trucks per full strength point plus one foot issue. Hot weather doubles the estimate. This is a screen based on the current report. Breakdowns, prisoners, deliveries and weather can still change the next issue.

## What changed at turn 31

A private campaign-game save at turn 30, stage 3 was loaded without changing pieces, orders or dice. Both seats took the first suggestion. Comparing the policy at `c32027e` with the revised policy on the same movement windows gave these orders.

| Commonwealth 9th Australian Cavalry | Prior | Revised |
| --- | --- | --- |
| 30.3 from E1730 | D3903, 48 CP, 80 fuel, 3 DP | Same |
| 31.1 from D3903 | C3922, 15 CP, 21 fuel | C3427, 14 CP, 21 fuel |
| Visible destination stock before the second march | 37 fuel, no water | 12 water, no fuel |
| First assault target | C3821 | C3426 |

At C3427 the 3rd Royal Tank Regiment had three strength points and the incoming cavalry had seven. Both carried ammunition. The combined water estimate was ten in normal weather. At 31.1 six Axis counters surrendered to the revised assault, which took three prisoner points. Both Commonwealth units paid five combat CP. The cavalry was still watered at 31.2, then went on to C3922 and was dry again at 31.3. The change gained one supplied stage for this formation. It did not repair the supply network.

The prior assault captured a guard at C3821. The revised run reached this guard one stage later. Surrender can finish combat before the rolled assault event appears. A rolled result and a surrender can also appear together, as observed at D2933 on the first stage of The Last Chance, seed 19. Do not add these categories to estimate engagement.

## Controls and limits

Run `node --test test-computer-contact.mjs test-computer-reserve.mjs test-computer-relief.mjs test-computer-nofilia.mjs` using the checked-in browser engine. The [native control](../../test-computer-contact.mjs) uses a reduced position with opening units and a guard detailed by the engine. It deliberately differs from the private campaign. It needs thirteen water for the tank and guns, checks the fallback at twelve, and lets both commanders play through the surrender. The other controls cover the cost ceilings, mixed stacks, guards, absence of a report, heat and rejected moves.

For a local checkpoint run `node test-computer-play.mjs --resume <save> 10` with each policy on the same engine. The checkpoint is private. A fresh opening can be exercised with `node test-computer-play.mjs the-last-chance 1 19`. These are short policy comparisons. They do not measure campaign win rates.

## Matched ten-stage check

A fresh run on the corrected calendar used the same checkpoint for both
commanders (SHA-256 72387c6ad32b74f29d444cca2bdac3e1a3b16fba922cb2e13c641d714ac43b72).
The only simulation input changed between runs was land-orders.js, from
08ff7c2 to 65bc713. All pairs below list Axis first and Commonwealth second.

| Across ten stages | Prior | Revised |
| --- | --- | --- |
| Accepted decisions | 800 | 730 |
| Moves | 20 / 50 | 13 / 50 |
| Movement CP | 283.5 / 672 | 221.5 / 627 |
| Assault orders producing surrender | 0 / 2 | 0 / 3 |
| Assault rolls | 0 / 0 | 0 / 0 |
| Battery orders | 0 / 2 | 0 / 2 |
| Dry combat counters on the final movement report | 49 / 6 | 44 / 8 |

The extra contact was a Commonwealth attack. The Axis still made no assault
or battery order. Fewer Axis counters ended dry, but the Axis also moved
less. This checkpoint gives no evidence for a general improvement in balance.

## Reproduce the Soluch shipments

The Soluch examples use the 68 non-pass land decisions from a fresh run of
the relay example with the commander in ad2149b. The two shipments share
these decisions until their paths end. The rest of the game runs normally.
Each fallback order checks the acting side, stage and segment before the
engine accepts it. Both examples check that they used the entire relevant
part of the sequence.

The first diversion with the revised commander took Maletti to C3419
instead of C3821. The ensuing reactions changed the dice used before
the next logistics phase. A hot stage charges five percent separately on
each stock. That leaves 228 of 240 aboard, 30 of 31 in the dump or 258
of 271 at the relay. Those are legal outcomes in free play. The fixed
journey still checks 240 on the truck and 31 at the destination before
the garrison draws two.
