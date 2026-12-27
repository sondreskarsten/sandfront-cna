import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {Game,LandOrders} from '../land-runtime.mjs'
import {currentAirOrder} from '../audit/2026-12-26-play/air-orders.mjs'
import {unitStates} from './unit-state.js'

const keys=['fuel','water','ammo','readiness']
function inspect(game){
  const save=game.save(),view=JSON.parse(game.view()),situation=game.situation()
  const input=JSON.stringify([view,situation])
  const units=unitStates(view,situation)
  assert.equal(JSON.stringify([view,situation]),input)
  assert.equal(game.save(),save)
  assert.equal(units.size,Object.values(view.pieces).filter(p=>p.location?.hex).length)
  for(const unit of units.values()){
    const p=view.pieces[unit.id]
    assert.equal(unit.hex,p.location.hex)
    for(const k of keys){
      const m=unit[k]
      assert.ok(['empty','low','full','unknown','na'].includes(m.level))
      assert.ok(m.label&&m.detail)
      if(p.side!==view.to_act){
        assert.equal(m.level,'unknown')
        assert.equal(m.value,null)
        assert.equal(m.target,null)
      }
      if(m.ratio!=null)assert.equal(m.ratio,Math.min(1,m.value/m.target))
    }
  }
  return {view,situation,units}
}

const game=Game.combinedGame('grazianis-offensive',7n)
try{
  assert.equal(unitStates(JSON.parse(game.view())).size,
    Object.values(JSON.parse(game.view()).pieces).filter(p=>p.location?.hex).length)
  LandOrders.deploy(game)
  const {view,situation,units}=inspect(game)
  const axis=[...units.values()].filter(p=>p.side==='axis'&&view.field.units[p.id])
  assert.equal(axis.length,194)
  for(const unit of axis){
    const ledger=view.field.units[unit.id]
    assert.equal(ledger.water,0)
    assert.equal(unit.water.level,'full')
    assert.equal(unit.water.label,'No shortage')
    assert.match(unit.water.detail,/0 carried.*shared supplies/)
    assert.equal(unit.water.value,null)
    assert.equal(unit.ammo.target,ledger.ammo)
    if(ledger.fuel===0)assert.equal(unit.fuel.level,'na')
    else assert.equal(unit.fuel.target,ledger.fuel)
  }
  const {id}=axis.find(p=>p.fuel.value>=2&&p.ammo.value>=2&&!p.flags.length)
  // Exercise fields absent on turn one in a copy of the public presentation.
  const current=()=>unitStates(view,situation).get(id)
  const ledger=view.field.units[id]
  ledger.fuel=1
  ledger.ammo=0
  assert.equal(current().fuel.level,'low')
  assert.equal(current().ammo.level,'empty')
  // A depleted carried load does not mean firing is prohibited.
  assert.equal(current().readiness.level,'full')
  // A positive load or even a shared dump at this hex is not an issue.
  ledger.water=3
  view.field.markers.push({hex:view.pieces[id].location.hex,water:7,truck:3})
  ledger.dry=1
  assert.equal(current().water.level,'empty')
  assert.match(current().water.detail,/3 carried.*Delivery and issue.*dump/)
  assert.equal(current().water.ratio,null)
  assert.equal(current().readiness.level,'low')
  delete ledger.dry
  assert.equal(current().water.level,'unknown')
  ledger.dry=1
  const row=situation.pages.ground.find(r=>r.id===id)
  Object.assign(row,{alert:true,label:'No ammo / No move'})
  assert.equal(current().readiness.level,'empty')
  assert.ok(current().flags.includes('No move'))
  ledger.dry=0
  assert.equal(unitStates(view,{...situation,side:'cw'}).get(id).readiness.level,'unknown')
  delete ledger.ammo
  assert.equal(current().ammo.level,'unknown')
  const enemy=[...units.values()].find(p=>p.side==='cw')
  view.field.units[enemy.id]={fuel:10,water:10,ammo:10,dry:0}
  for(const k of keys)assert.equal(unitStates(view,situation).get(enemy.id)[k].level,'unknown')

  // Use the accepted orders behind units-example.json. A change in the
  // bot's preferences can leave the other commander acting at order 52.
  const orders=JSON.parse(readFileSync(new URL('./unit-example-orders.json',import.meta.url)))
  let cursor=0
  function advance(){
    let v=JSON.parse(game.view())
    // Each side now closes the window for the air battles before they are fought.
    while(game.state.air.joined&&orders[cursor].campaign!=='end'){
      assert.ok(JSON.parse(game.apply(v.to_act,JSON.stringify({campaign:'end'}))).ok)
      v=JSON.parse(game.view())
    }
    const order=currentAirOrder(orders[cursor++])
    assert.ok(JSON.parse(game.apply(v.to_act,JSON.stringify(order))).ok,'Order '+cursor)
  }
  for(let i=0;i<3;i++)advance()
  const next=inspect(game)
  assert.equal(next.view.to_act,'cw')
  assert.equal(next.units.get(id).fuel.level,'unknown')
  assert.ok([...next.units.values()].some(p=>p.side==='cw'&&p.ammo.level==='full'))

  // Reach a genuine depleted stack, then verify two different units in it.
  while(cursor<52)advance()
  const hidden=inspect(game)
  assert.equal(hidden.view.to_act,'axis')
  advance()
  const after=inspect(game)
  assert.equal(after.view.to_act,'cw')
  const stack=[...after.units.values()].filter(u=>u.hex==='D3701')
  function levels(name){
    const row=stack.find(u=>u.name===name)
    assert.ok(row,name)
    for(const k of keys)assert.equal(hidden.units.get(row.id)[k].level,'unknown')
    return keys.map(k=>row[k].level)
  }
  assert.deepEqual(levels('15th Light AA Regt'),['low','empty','empty','empty'])
  assert.deepEqual(levels('149th Anti-tank Regt'),['low','empty','full','low'])
}finally{game.free()}

const land=Game.newGame('grazianis-offensive',7n)
try{
  LandOrders.deploy(land)
  const view=JSON.parse(land.view()),units=unitStates(view)
  for(const p of units.values()){
    if(p.kind==='combat'||p.kind==='hq'){
      assert.equal(p.fuel.level,'unknown')
      assert.equal(p.ammo.level,'unknown')
      assert.equal(p.water.level,'unknown')
    }
    if(p.kind==='supply-unit'&&p.side===view.to_act)assert.equal(p.water.level,'na')
  }
}finally{land.free()}
console.log('PASS opening issues, depleted units at D3701 after 52 orders, withheld information, handover, unchanged saves and abstract supply')
