// Rebuild illustrative positions exclusively by submitting legal orders.
import {Game,LandOrders} from '../land-runtime.mjs'
import {writeFileSync} from 'node:fs'
import {join} from 'node:path'
import assert from 'node:assert/strict'
const write=(game,name)=>writeFileSync(join(process.argv[2],'service-'+name+'.json'),game.save())
for(const key of ['grazianis-offensive','operation-crusader']){
 const game=Game.combinedGame(key,7n)
 try{
  LandOrders.deploy(game)
  const view=()=>JSON.parse(game.view())
  const act=(order=LandOrders.candidates(game,view())[0].order)=>assert.ok(JSON.parse(game.apply(view().to_act,JSON.stringify(order))).ok)
  const until=phase=>{while(view().support?.phase!==phase)act()}
  if(key==='grazianis-offensive'){
   until('convoys')
   write(game,'opening')
   while(!game.state.air.axis.squadrons.some(q=>q.id==='A7'&&q.flying))act()
   write(game,'assigned')
   while(game.state.air.axis.squadrons.some(q=>q.id==='A7'&&q.flying))act()
   write(game,'air')
   until('coastal')
   for(const campaign of ['ship-A','embark-A-ammo-250','sail-A-A2703'])act({campaign})
   write(game,'cargo')
   act({campaign:'discharge-A'})
   write(game,'port')
  }else{
   while(view().support||!view().station_options||view().to_act!=='cw')act()
   write(game,'fleet')
   act({station:{ship:'ship:cw:barham',hex:view().station_options.hexes[0]}})
   write(game,'sea')
  }
 }finally{game.free()}
}
