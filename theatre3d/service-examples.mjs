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
  if(key==='grazianis-offensive'){
   write(game,'opening')
   for(let i=1;i<=53;i++){
    act()
    if(i===19)write(game,'assigned')
    if(i===31)write(game,'air')
   }
   for(const campaign of ['ship-A','embark-A-ammo-250','sail-A-A2703'])act({campaign})
   write(game,'cargo')
   act({campaign:'discharge-A'})
   write(game,'port')
  }else{
   for(let i=0;i<13;i++)act()
   write(game,'fleet')
   act({station:{ship:'ship:cw:barham',hex:view().station_options.hexes[0]}})
   write(game,'sea')
  }
 }finally{game.free()}
}
