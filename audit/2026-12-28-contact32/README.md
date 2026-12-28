# The last hex at GT30.2

At the first Axis movement pass in the [Nofilia checkpoint](../2026-12-28-nofilia/README.md), the computer had a legal way to leave an armed defender behind and reach the Commonwealth. **Taking the initial route alone gained no contact. Finishing the last hex after the Commonwealth replied produced two Axis assaults in two stages.** The experiment changes no gameplay, rules, scoring or default diagnostics.

## The first missed decision

The computer moved 55 Sav to A1715 and 25 Bol to A1912 in every run. Its next 11 movement queries led to Finish. The 11 Axis combat units with fuel, ammunition, no dry status and no stores shortfall were at least 26 hexes from an enemy combat unit. A much looser screen found 75 units that could individually afford one movement CP and one point of close assault under current restrictions. Even the nearest was nine hexes away. These counts exclude infantry guards, can reuse shared stocks and cannot establish a legal route. The improved western supply counts alone do not put attackers beside defenders.

At Finish, [the probe](contact.mjs) made one extra movement query for the nearest unexamined, unmoved headquarters with at least two armed combat units carrying fuel and free of dry status. It found Trivioli at C4021. Its three tank battalions had strengths 4, 4 and 5, each had 16 fuel, and their ammunition was 8, 0 and 18. All three were short of stores. The native movement search offered four approaches beside enemy units without extra disorganisation points. C4029 cost 10 CP, C4129 cost 11, C4030 cost 12 and C4031 cost 14. The probe chose the cheapest. Every approach allowed an interruption.

Three separate decisions explain the result in [the controller](../../land-orders.js).

1. C4021 is an objective. The staff counts a headquarters and its attached units as one defender and excludes infantry guards. It holds the only defending formation and omits it from the late reserve search. Moving the whole formation exposes the objective.
2. The reserve search also rejects an approach into contact by a short formation. The main movement filter rejects interruptible paths through a friendly hex. The cheapest approach crosses friendly C3825. Expanding the number of queries alone would leave these filters intact.
3. The march paused at C4028. The Commonwealth declared control from C4130. The staff then chose pass because the headquarters already appeared in the moved list. [The engine](../../crates/cna-game/src/movement.rs) permits the paused stack to continue. A fresh query returned C4029 in one CP, no additional movement fuel, no further interruption and an end in the declared zone. The engine accepted the order.

## Controlled results

Each run loads the same unmodified seed-7 save. All combat assignments, targets, die rolls, zone declarations and supply orders follow the ordinary controller and engine. Only the initial departure, immediate continuation and optional detachment differ. The probe returns control to the staff after each intervention. Measurements end before the first decision of GT31.1.

| Intervention | March CP | March fuel | Attack ammo | Breakdown | Combat losses | Strength left of 13 | Adjacent next Axis movement | Axis assaults | Decisions |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | --- | ---: | ---: |
| Ordinary pass | 0 | 0 | 0 | 0 | 0 | 13 | No | 0 | 90 |
| Choose route, then let staff stop | 9 | 28 | 0 | 4 | 0 | 9 | No | 0 | 95 |
| Choose route, then finish | 10 | 28 | 20 | 4 | 2 | 7 | Yes | 2 | 120 |
| Leave armed cover, recheck route, then finish | 10 | 20 | 10 | 3 | 1 | 9 | Yes | 2 | 120 |

CP and fuel cover the observed headquarters march only. Strength includes any defender left behind. Decisions count all applied orders on both sides. All four runs include the same opening moves. The two runs with the full formation paid the same 28 movement fuel and lost the same four CV33 points to breakdown. The difference after the reply was one extra CP. The first assault against C4130 had raw strength 6 against 29 and cost two more Axis points. At GT30.3 the same formation attacked at 4 against 1. The Commonwealth 6 RTR and 7 Hus surrendered.

The last run detached the smallest armed battalion before departure and requested a new quote. Four strength points stayed at C4021 with eight ammunition and 16 fuel. Five strength points survived at C4029. The first attack at 3 against 29 cost one point. The second at 2 against 1 again saw both Commonwealth units surrender. The staff sent 20 and then six water to C4029. The remaining armed battalion there ended with eight ammunition and four fuel. The other had no ammunition. All three battalions were still short of stores.

This is a two-stage result from one real position. It establishes a missed opportunity, with serious risks on the first attack. It cannot establish a favourable campaign outcome or justify forcing combat. A future trial could retain a planned destination for exactly one zone reply and obtain a fresh quote before continuing. It would also need to evaluate actual cover, fuel, ammunition and exposure before committing. The [earlier contact study](../2026-12-28-contact/README.md) examined a different position and the [campaign evaluation](../2026-12-28-contact-eval/README.md) measured assignments after contact.

## Reproduction

[The recorded rows](observed.jsonl) can be checked without a save. For a live comparison set `SAVE` to the private GT30.2 `stall-axis.json` checkpoint, SHA-256 `62851cd2fd364d4f5d4783ab1c47c973ec175baeba8f847419ba4f3c65e69523`. The run used controller `4b5f16a` and structured road quotes from the browser engine with WASM SHA-256 `26dc826433a52591614919b0549b6b661163bf22cdec4669645c76b6641687e7`. Keep the run uninterrupted after loading. The checkpoint and compiled files are separate from this study.

```powershell
$probe = "audit/2026-12-28-contact32"
node "$probe/check.mjs"
node "$probe/contact.mjs" $env:SAVE | Set-Content -Encoding UTF8 "$env:TEMP/contact32.jsonl"
node "$probe/check.mjs" "$env:TEMP/contact32.jsonl"
```

Pass `control`, `stop`, `resume` or `cover` after the save path to inspect one case. The checker expects all four in that order. A change in route availability or ordinary choices can invalidate the paired result.

## Optional commander experiment

[The trial policy](policy.mjs) runs only when a Node harness imports it. Give each side its own instance for the life of a game, call it once per decision, then apply the returned order normally. The ordinary controller and all game files are unchanged.

```js
import {LandOrders} from './land-runtime.mjs'
import {createContactPolicy} from './audit/2026-12-28-contact32/policy.mjs'

const choose = createContactPolicy({side: 'axis'})
// Repeat this block for each decision.
const v = game.presentation()
const first = LandOrders.candidates(game, v)[0]
const selected = choose(game, v, first)
const result = JSON.parse(game.apply(v.to_act, JSON.stringify(selected.order)))
if (result.illegal) throw Error(result.illegal.reason)
```

Once the ordinary staff chooses Finish, the trial examines up to two independent headquarters whose local attached units are all tank battalions. It skips later cycles, contact at the origin and posts within two hexes of opposition. At an objective or dump it requires independent armed cover. It may check one detachment on a disposable game. Only the detachment is applied there. The policy uses the acting side's presentation, public objective list, movement quotes, legal previews and ammunition table. It never samples future movement, enemy stores, dice or combat outcomes.

The trial counts a battalion as armed if its carried ammunition covers a full assault at reported strength. At least half the moving force must qualify. The default rejects a destination beside more than one enemy combat hex or more visible combat strength than the armed attackers. It prefers weaker opposition and lower fuel and CP bills. Each quote must leave at least a quarter of the battalions' combined carried fuel by this estimate. Dry or pinned units and routes with additional disorganisation are excluded. The water screen requires a local reserve or carried water equal to one point per moving combat strength point, doubled in heat. These are conservative search heuristics. They cannot guarantee a later delivery, actual combat odds, enough fuel on each vehicle, or adequate stores.

Each route query checks at most two previews. Following a real split, a fresh query can change the chosen approach. Only a pause immediately before the destination qualifies. After the reply, the original target must still be present with acceptable odds and the destination must still be reachable in a single uninterrupted step. If cover, price or the route fails these checks the staff resumes ordinary play. The policy makes no second attempt that segment. A reload discards the pending intention.

### What the trial actually chose

In [the full checkpoint replay](policy-observed.jsonl) the ordinary and conservative runs both took 90 decisions and produced byte-identical final saves. **The conservative policy held C4021.** It could see five armed strength points after detachment facing 26. A separate stress comparison allowed up to six times the attackers' visible strength. That deliberately risky setting reproduced the original two assaults in 120 decisions with three changed orders. This is evidence that the mechanism works, with no demonstrated campaign advantage from the conservative setting.

[Reduced engine tests](../../tests/contact-policy.mjs) use full-strength opening counters at C4021 and C4321 with 18 armed points moving against 17. In both, the conservative policy retained a defender, the opponent declared control, and the ordinary combat staff subsequently assaulted. The fresh one-CP step cost zero fuel at C4029 and 19 at C3426. Tests also cover an independent garrison, an alternative weaker target, inadequate resources, poor odds and an expired quote.

```powershell
node --test --test-concurrency=1 tests/contact-policy.mjs test-computer-stalls.mjs
node audit/2026-12-28-contact32/policy-replay.mjs $env:SAVE
```

The first command needs only the repository. The second uses the same private checkpoint and engine described above.
