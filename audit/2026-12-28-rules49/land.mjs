// Actual abstract Land orders. No edited saves, placements or terrain.
// Use --prior for the legacy rail quote before destination filtering.
import assert from 'node:assert/strict'
import {Game,LandOrders} from '../../land-runtime.mjs'
const game=Game.newGame('grazianis-offensive',53n)
const view=()=>JSON.parse(game.view())
const preview=(side,order)=>JSON.parse(game.preview(side,JSON.stringify(order)))
const apply=(side,order)=>JSON.parse(game.apply(side,JSON.stringify(order)))
function accept(side,order){
  const quoted=preview(side,order),events=apply(side,order)
  assert.ok(events.ok,events.illegal?.reason)
  if(quoted.ok)assert.deepEqual(events,quoted)
  return events.ok
}
function refuse(side,order,rule){
  const before=game.save(),quoted=preview(side,order)
  assert.equal(quoted.illegal?.case,rule)
  assert.deepEqual(apply(side,order),quoted)
  assert.ok(before===game.save())
}
try{
  LandOrders.deploy(game)
  accept('axis',{'declare-initiative':{player_a:'axis'}})
  assert.equal(view().clock.phase,'organisation')
  const flight=game.fork()
  try{
    const order=id=>JSON.stringify({'air-lift':{piece:'supply:axis:'+id,to:{hex:'C4218'}}})
    const payer=()=>JSON.parse(flight.view()).pieces['supply:axis:10'].load.fuel
    const fuel=payer()
    const quote=JSON.parse(flight.preview('axis',order(9)))
    assert.equal(quote.ok[0]['air-lifted'].from.box,'tripoli')
    assert.deepEqual(JSON.parse(flight.apply('axis',order(9))),quote)
    assert.equal(fuel-payer(),12)
    assert.equal(JSON.parse(flight.apply('axis',order(10))).illegal.case,'32.37')
    console.log('Axis air lift paid 12 fuel and blocked a second lift')
  }finally{flight.free()}
  for(let n=0;view().clock.phase!=='rail';n++){
    assert.ok(n<80)
    const v=view(),side=v.to_act
    const order=v.clock.segment==='movement'&&!v.pending?'end-segment':'pass'
    if(apply(side,order).illegal)accept(side,LandOrders.candidates(game,v)[0].order)
  }
  assert.equal(view().to_act,'cw')
  const pieces=['supply:cw:10','supply:cw:12']
  const targets=JSON.parse(game.reachable('cw',JSON.stringify(pieces),'rail')).ok
  const valid=targets.find(x=>x.hex==='D3715'),full=targets.find(x=>x.hex==='D3714')
  assert.equal(valid.path.length,39)
  assert.equal(!!full,process.argv.includes('--prior'))
  refuse('cw',{rail:{pieces,path:[...valid.path,'D3714']}},'32.1x')
  const events=accept('cw',{rail:{pieces,path:valid.path}})
  assert.deepEqual(events[0].railed,{from:'E3613',to:'D3715',pieces})
  const extra=JSON.parse(game.reachable('cw',JSON.stringify(['supply:cw:1']),'rail'))
  assert.equal(extra.illegal.case,'32.3x')
  console.log('CW train moved two supply units west. D3714 refused, D3715 accepted, third rider refused')
}finally{game.free()}
