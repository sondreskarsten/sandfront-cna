// A fresh default combined opening through the first movement decision.
import assert from 'node:assert/strict'
import {writeFileSync} from 'node:fs'
import {Game, LandOrders} from '../land-runtime.mjs'

const game=Game.combinedWithReadings('campaign-game',7n,true,{})
try{
  LandOrders.deploy(game)
  for(let n=0;n<300;n++){
    const v=JSON.parse(game.view())
    if(!v.support&&!v.pending&&v.clock.segment==='movement')break
    const [pick]=LandOrders.candidates(game,v)
    assert.ok(pick)
    const result=JSON.parse(game.apply(v.to_act,JSON.stringify(pick.order)))
    assert.ok(result.ok,JSON.stringify(result.illegal))
  }
  const v=JSON.parse(game.view())
  assert.equal(v.to_act,'axis')
  assert.equal(v.clock.segment,'movement')
  assert.ok(!v.support&&!v.pending)
  if(process.argv[2])writeFileSync(process.argv[2],game.save())
  // Two legal movers missed by the former structural filters. Probe them
  // from the same unmodified opening the desktop navigation test loads.
  const move=(id,to)=>({move:{pieces:[id],path:[to]}})
  const preview=(id,to)=>JSON.parse(game.preview('axis',JSON.stringify(move(id,to))))
  const hq='unit:it:libyan-tank-command-hq'
  assert.equal(v.pieces[hq].location.hex,'C4807')
  assert.ok(!Object.values(v.pieces).some(p=>p.attached_to===hq && p.location?.hex==='C4807'))
  assert.ok(preview(hq,'C4708').ok)
  const regiment='unit:it:libyan-parachute-regt-hq'
  assert.ok(JSON.parse(game.apply('axis',JSON.stringify(move(regiment,'B5403')))).ok)
  const after=JSON.parse(game.view())
  assert.ok(after.moved.includes(regiment))
  assert.ok(preview(regiment,'B5303').ok)
}finally{game.free()}
