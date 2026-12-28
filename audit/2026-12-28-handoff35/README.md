# Resuming an interrupted march

[The executable fixture](../../tests/interrupted-handoff.mjs) starts a combined game of Graziani’s Offensive with seed 19. It deploys both sides with the ordinary staff, finishes support phases, gives the Axis initiative and passes optional organisation and reserve orders. All four positions come from accepted game orders. No existing save, counter relocation, resource adjustment or dice edit is needed.

Run from the repository root. Without the environment variable, the test runs entirely in memory. To export four browser saves, choose an output directory for this run.

```powershell
$env:SANDFRONT_HANDOFF_SAVES = Join-Path $env:TEMP "sandfront-handoff35"
node --test tests/interrupted-handoff.mjs
Remove-Item Env:SANDFRONT_HANDOFF_SAVES
```

## Check the handover

| Save | Active side | Expected decision |
| --- | --- | --- |
| `ready.json` | Axis | At C4321, XX(L) has nine CV33 points. Set and clear its single-weapon loss priority. Both orders are safe before movement. |
| `interruption.json` | Commonwealth | The Axis march from C4321 toward C4021 has paused at C4020. In Commanders, keep Axis human and set Commonwealth to Computer, then return to the map. The computer exerts control from C3922. |
| `answered.json` | Axis | The same position after the reply. Select only Trivioli’s 2nd Regiment HQ (Trvli) and check the route to C4021. The headquarters brings three battalions. Twelve other counters at C4020 stay behind. |
| `closed.json` | Axis | The column entered C4021 and the Commonwealth declined reaction. The view still lists the four paused pieces. A fresh movement query refuses a further march under §10.2x. |

The original route is quoted at 5.5 CP and 56 fuel. The first leg spends 5 CP and 28 fuel. After control is declared, the remaining adjacent step costs 0.5 CP and **28 more fuel**. Selecting the column should show this new quote and leave execution to the player. Entering the zone offers a Commonwealth reaction before control returns.

## Why the priority button needs a guard

On a separate copy of `answered.json`, the test issues the same CV33 standing order as in `ready.json`. [The engine](../../crates/cna-game/src/state.rs) treats a non-movement order after the enemy reply as stopping the column. Preview hides the dice. Resolution rolls a 25% breakdown at reading 54, removing three, two and two CV33 points before applying the priority. The column stays at C4020. This measures the cost of stopping here. Completing the march can still lead to breakdown when it ends.

A paused list alone cannot determine whether another move is legal. The two Axis handovers test both outcomes after saving and reloading. The scenario test verifies engine behaviour. The map controls need a separate desktop check using the exported saves.
