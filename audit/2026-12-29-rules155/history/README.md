# Historical coordination, #142 to #155

Run from the game root with clean source worktrees. Set RSCRIPT if Rscript is outside PATH.

```
Rscript --vanilla audit/2026-12-29-rules155/history/check.R OLD NEW trace
node audit/2026-12-29-rules155/history/game.mjs NEW
node --test --test-concurrency=1 tests/history56.mjs tests/combined-surrender.mjs tests/attached-transport-land.mjs tests/attached-trucks.mjs tests/route-supply.mjs tests/supply-move-fuel.mjs tests/rules-round28-motion.mjs
node --test --test-concurrency=1 tests/video-formations.mjs tests/staff-handover.mjs
```

The first command compares parsed functions, loads both versions of the short and extended scripts, and runs the 35 changed historical cases plus the direct assault search from the new source using base R assertions. Two tests substitute a road occupancy predicate for the duration of one case. Entries count calls, including unsuccessful attempts. Omit trace to leave function bodies untouched. The second command resolves IDs from source in memory using the earlier history56 crosswalk approach. It checks the game charts and invokes Land and Combined. The date and initiative holder are controlled in Land. In Combined the units are repositioned to isolate potential control. Neither test simulates intervening battles.

All 36 source cases passed across two runs. The first ran the changed cases. Two convoy cases needed the road substitution helper and passed on rerun alongside the direct assault search. Successful cases entered all 35 changed reenactment functions. The last two commands exercise related game features separately, including the older historical opening, truck ownership, supply funding, surrender, casualties and solo handovers. Those runs passed 53 checks. One optional older R motion comparison was skipped. The earlier 91-order opening tests still refer to #142.

The short script grew from 45 to 48 orders and the extended one from 91 to 105. The extended version includes 66 moves, 19 assaults, seven surrenders, three barrages, one naval bombardment and nine weather records. All 215 actor references, 68 roster entries, 48 dependency links and 34 destinations resolve against the game. All order windows fit the 60 stages. Five windows begin before the recorded month and five retry allowances extend past scenario end. There are 31 checkpoints, nine front observations and nine strength observations. Five stages specify who should move first.

For each of those five stages and one ordinary stage, each owner could choose either side. The 24 Land cases exercise the offered order, rejection for the other owner, acceptance, duplicate refusal and save/reload. The two new sites also reproduce the source's route geometry in four Combined positions. The game distinguishes possible control from declared control. These checks establish a legal option and a map relationship. They cannot establish that either side will take the historical option, that the AI will do so, or that a full replay will reach the recorded outcome.

## Function assessment

Only the specified decisions and input checks are paired. For the remaining rows the counterpart is a related game capability. The scripted priorities, record maintenance and dice intervention have no general authority over a live campaign. Exact replay and matching planner behavior remain unverified.

| Function | Change and scope | Game evidence or comparison boundary |
| --- | --- | --- |
| history_script | Adds stage preferences | Input checks above, including all named stages |
| reenactment_journal | Tracks preferences and prior supply dispatches | Script bookkeeping only |
| history_player | Consults stage preferences and prioritizes support for separating forces | First-mover choice paired, support ranking unpaired |
| script_first | Holder chooses named side or itself | Paired with declare-initiative |
| random_orders$choose_player_a | Holder sometimes yields first move | Source exercised both branches for each holder, both choices available in land-orders.js, no probability matching |
| reenact_order | Applies current rulings to a direct call | Reference entry point, no equivalent script endpoint |
| script_orders | Revisits prerequisites and prioritizes nearby objectives | Live player chooses order sequence |
| marching_order | Clears occupied destinations first | Movement choice within stacking limits |
| due_goals | Identifies other objectives to keep clear | Planning only |
| way_towards | Considers competition for space and leaving a crowded road | Movement and route costs, alternate route ranking unpaired |
| reenact_move | Retries after removing a blocker | Remaining movement allowance still applies |
| road_opened | Detects cleared obstruction | Retry trigger only, no free move |
| script_attach | Avoids premature attachment | Organisation decision |
| script_trucks | Reserves and redistributes transport for future splits | Related transport options in attached_trucks.rs |
| parting_lack | Estimates shortage for a future independent march | No guaranteed transport |
| parting_trucks | Plans transfers for departing parts | Exact donor combinations unpaired |
| convoy_way | Searches other affordable approaches | Truck path ranking unpaired |
| drive_supply | Chooses safer intermediate destinations near opposition | Supply movement choice |
| supply_returns | Excludes committed support from recall | No binding player reservation |
| supply_follows | Balances upcoming moves and existing commitments | Supply allocation policy |
| weather_ahead | Uses a recorded forecast to plan reach | No advance disclosure of future weather in live play |
| long_marches | Pools fuel estimates for nearby departures | Planning thresholds only |
| sent_supply | Associates dispatch with its prospective recipient | No new ownership rule |
| supply_ahead | Sends support in advance and retains ammunition | Voluntary scheduling |
| march_keeps | Keeps reserves for forthcoming moves | No mandatory reserve |
| fuel_to_move | Adjusts estimate for planned rides | Estimate, not a fuel debit |
| supply_comes | Uses another escort or waits to avoid stranding a follower | Alternate escort timing unpaired |
| search_assault | Tests results with selected casualties | Live combat does not search rolls |
| reenact_assault | Can wait for surrender or decline an understrength attack | Voluntary inaction, owner losses in combat/choice.rs |
| spare_last | Protects a future participant through casualty preference | Exact casualty distribution unpaired |
| gives_up | Checks later surrender plans | No compulsory surrender |
| arrived | Shared arrival test against goal tolerance | Historical measurement |
| settle_early | Releases dependencies during the same stage | No live phase change |
| settle_script | Revises row closure after combat or arrival | No change to victory calculation |
| strength_roll | Adds a vehicle preservation criterion | Historical override only |
| dice_reader | Records adjusted breakdown intervention | No new live breakdown guarantee |
