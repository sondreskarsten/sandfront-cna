// Reproducible field test with actual accepted campaign orders.
import assert from 'node:assert/strict'
import {Game,LandOrders} from '../land-runtime.mjs'
import {unitStates} from './unit-state.js'
import {readFileSync,writeFileSync} from 'node:fs'
const game=Game.combinedGame('grazianis-offensive',7n)
try{
  LandOrders.deploy(game)
  // Reproduce the original 69 accepted orders even when the bot changes.
  const orders=JSON.parse(readFileSync(new URL('./unit-example-orders.json',import.meta.url)))
  assert.equal(orders.length,69)
  for(const [i,order] of orders.entries()){
    const view=JSON.parse(game.view())
    assert.ok(JSON.parse(game.apply(view.to_act,JSON.stringify(order))).ok,'Order '+(i+1))
  }
  const view=JSON.parse(game.view())
  const rows=[...unitStates(view,game.situation()).values()].filter(x=>x.hex==='D3701')
  for(const row of rows)console.log(row.name,row.fuel.level,row.water.level,row.ammo.level,row.readiness.level)
  assert(rows.some(r=>r.fuel.level==='low'&&r.water.level==='empty'&&r.ammo.level==='empty'&&r.readiness.level==='empty'))
  assert(rows.some(r=>r.water.level==='empty'&&r.ammo.level==='full'&&r.readiness.level==='low'))
  if(process.argv[2])writeFileSync(process.argv[2],game.save())
}finally{game.free()}
