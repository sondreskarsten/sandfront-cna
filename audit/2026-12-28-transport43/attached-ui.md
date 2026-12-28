# Optional Land HQ transport

For a manual start in Graziani’s Offensive, the Italian Campaign or the Campaign Game, choose **Land game**, check **Keep trucks with HQs** and select **Deploy manually**. This option keeps the supported first-line truck allocations with their individual HQs. A convoy must be at the same hex to receive trucks. During setup, use **Stage trucks**, select a listed HQ and confirm the receiver. A light truck from the setup pool is sufficient to stage a convoy but provides no supply transport points. Place a supply unit there to use the released points. Auto-deploy can complete the remaining placements.

During organisation, **Release HQ trucks** locates eligible sources. A partial release can include any available class. **Manage supply trucks** locates the receiver and lets you assign the resulting medium and heavy points. The two actions are independent. Moving the HQ takes only its remaining trucks. The parked convoy and supply unit stay behind. Play vs computer and Play both sides retain their ordinary automatic deployment. Neither spends setup trucks on a named receiver.

## Local API

```js
import { Game, LandOrders } from './land-runtime.mjs'
const game = Game.landWithAttachedTrucks('grazianis-offensive', 53n)
const view = () => JSON.parse(game.view())
const play = order => {
  const side = view().to_act
  const result = JSON.parse(game.apply(side, JSON.stringify(order)))
  if (!result.ok) throw Error(JSON.stringify(result))
}
const hq = 'unit:it:1st-ccnn-div-hq'
const supply = 'supply:axis:16'
const hex = 'C4218'
play({'place-starting-trucks': {pool:2, hex, trucks:{light:1,medium:0,heavy:0}}})
play({place:{piece:supply,hex}})
LandOrders.deploy(game)
play({'declare-initiative': {player_a:'axis'}})
console.log(view().truck_release_options)
play({'release-attached-trucks': {piece:hq, convoy:1, trucks:{light:0,medium:25,heavy:5}}})
play({'transfer-supply-transport': {piece:supply, convoy:1, points:30}})
const resumed = Game.load(game.save())
console.log(JSON.parse(resumed.view()).attached_trucks.axis[hq])
resumed.free()
game.free()
```

Select the constructor before deployment. `Game.newGame` retains legacy Land setup. Combined runs separate logistics and has no such switch. During play, inspect only the acting side's `attached_trucks`, `supply_convoys` and current `truck_release_options`. Recheck the phase and available stock after each order. The menu offers a receiver, release or assignment where applicable. An immediate `LandOrders.deploy(game)` will skip optional placements.

The [native and R test](../../tests/rules45-hq-transport.mjs) checks C4218, rail-independent movement and reload. Set `SANDFRONT_RULES_40` to the supplied rules checkout and `RSCRIPT` to the Rscript executable for the direct comparison. In the first HQ build, moving a supply unit to C4217 left 50 fuel. The R example consumed one, leaving 49. The test records this difference on legacy games and requires 49 when `modules.supply_move_fuel` is active. The [desktop check](../../theatre3d/test-attached-trucks.py) exercises actual map clicks, manual placement, release and assignment with three potential receivers at the same hex.
