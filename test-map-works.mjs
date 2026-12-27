// What the 2D board shows of works and ports: only what the side to act may know.
import assert from 'node:assert/strict'
import test from 'node:test'
import {Game,LandOrders} from './land-runtime.mjs'

test('a damaged port is reported to its owner alone',()=>{
  const game=Game.combinedGame('operation-crusader',7n)
  try{
    LandOrders.deploy(game)
    const side=JSON.parse(game.view()).to_act
    assert.deepEqual(JSON.parse(game.view()).harbours,[])
    const sea=structuredClone(game.state.convoys)
    for(const p of sea.ports)if(p.name==='Benghazi'){p.damage=1;p.mines=1}
    for(const p of sea.ports)if(p.name==='Alexandria')p.damage=2
    game.state.convoys=sea
    const seen=JSON.parse(game.view()).harbours
    const benghazi={name:'Benghazi',hex:'A4827',level:1,max:3,mined:true,blocked:false}
    const alexandria={name:'Alexandria',hex:'E3613',level:8,max:10,mined:false,blocked:false}
    assert.deepEqual(seen,[side==='axis'?benghazi:alexandria])
  }finally{game.free()}
})

test('automatic deployment lays the minefields of the owner\'s choice toward the enemy (63.76, 63.77)',()=>{
  const game=Game.combinedGame('the-last-chance',7n)
  try{
    LandOrders.deploy(game)
    const fields=Object.entries(JSON.parse(game.view()).minefields)
    const cw=fields.filter(([,m])=>m.side==='cw').map(([hex])=>hex)
    assert.equal(cw.length,15)
    assert.ok(cw.every(hex=>hex==='D3033'||/^E(2[3-9]|3[01])0[1-5]$/.test(hex)),cw.join())
  }finally{game.free()}
})
