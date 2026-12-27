import {test} from 'node:test'
import assert from 'node:assert/strict'
import {LandOrders} from '../land-runtime.mjs'
import {campaign,issue,movement,reopen,roundTrip,view} from './video-tools.mjs'

// Controlled Land Game deployments. Resolve each crossing from a fresh
// copy of the same native movement window. The video gives no hex or unit.
const from='C2021',to='C2020',foot='unit:cw:2-cmrn',tank='unit:cw:1-rtr'
function crossing(t,start,id,field,escort=false){
  const state=structuredClone(start)
  const p=state.pieces[id]
  p.location={hex:from}
  delete p.attached_to
  state.pieces['supply:cw:1'].location={hex:from}
  if(escort){
    // §26.24 control with an engineer-capable HQ already at the destination.
    const hq='unit:cw:7th-armored-div-hq'
    for(const unit of Object.values(state.pieces))if(unit.attached_to===hq)delete unit.attached_to
    state.pieces[hq].location={hex:to}
  }
  state.minefields=field?{[to]:field}:{}
  const g=reopen(t,JSON.stringify(state))
  const seen=view(g).minefields?.[to]
  if(field?.side==='axis')assert.deepEqual(seen,{side:'axis'})
  if(field?.side==='cw')assert.equal(seen.real,field.real)
  const events=issue(g,'cw',{move:{pieces:[id],path:[to]}})
  const moved=events.find(e=>e.moved).moved
  assert.deepEqual([moved.from,moved.to],[from,to])
  const reveals=events.flatMap(e=>e['minefield-revealed']?[e['minefield-revealed']]:[])
  assert.deepEqual(reveals,field?.side==='axis'?[{hex:to,real:field.real}]:[])
  return {g,cost:moved.cost,events}
}

test('3:05:53–3:06:25 | friendly, enemy and escorted entry costs on clear ground',t=>{
  const start=movement('cw')
  const friendly={side:'cw',real:true},enemy={side:'axis',real:true}
  for(const [field,walk,drive] of [[null,2,2],[friendly,3,6],[enemy,6,27]]){
    assert.equal(crossing(t,start,foot,field).cost,walk)
    const {g,cost}=crossing(t,start,tank,field)
    assert.equal(cost,drive)
    if(field===enemy){
      const p=view(g).pieces[tank]
      assert.equal(p.cpa,'25')
      assert.equal(p.cp_spent,25+2)
      assert.equal(p.cohesion.level,-2)
    }
  }
  const escort=crossing(t,start,tank,enemy,true)
  assert.equal(escort.cost,2+4)
  assert.ok(!escort.events.some(e=>e['die-rolled']?.purpose.startsWith('mines')))
})

test('3:06:25–3:07:33 | identical hidden costs, different exposure and loss sources',t=>{
  const start=movement('cw')
  for(const real of [true,false]){
    const {g,cost,events}=crossing(t,start,tank,{side:'axis',real})
    assert.equal(cost,27)
    const dice=events.flatMap(e=>e['die-rolled']?.purpose.startsWith('mines')?[e['die-rolled'].value]:[])
    assert.deepEqual(dice,real?[6]:[])
    const losses=events.flatMap(e=>e.losses?[e.losses.points]:[])
    assert.deepEqual(losses,real?[1,1]:[2])
    const mechanical=events.find(e=>e['broke-down'])['broke-down']
    assert.deepEqual([mechanical.reading,mechanical.points],real?[41,1]:[64,2])
    assert.equal(view(g).pieces[tank].toe,5)
    assert.equal(events.find(e=>e['fuel-spent'])['fuel-spent'].fuel,4)
    assert.equal(view(g).minefields[to].real,real)
    roundTrip(g)
  }
})

test('3:05:43–3:06:49 | real and dummy projects pay different stores and ammunition up front',t=>{
  const g=campaign(t,'grazianis-offensive',7n)
  for(let step=0;step<80;step++){
    const v=view(g)
    if(!v.support&&v.clock.phase==='organisation')break
    issue(g,v.to_act,v.support?{campaign:'end'}:LandOrders.candidates(g,v)[0].order)
  }
  assert.equal(view(g).clock.phase,'organisation')
  assert.equal(view(g).weather,'hot')
  const hex='C4218',builders=['unit:it:201st-engineer-bn']
  for(const [item,stores,ammo] of [['real-minefield',15,15],['dummy-minefield',3,0]]){
    const branch=reopen(t,g.save())
    const balance=()=>['stores','ammo','water'].map(k=>globalThis.SandLogistics.available(branch.ctx(),hex,k,builders))
    const before=balance()
    issue(branch,'axis',{build:{item,hex,builders}})
    assert.deepEqual(balance(),[before[0]-stores,before[1]-ammo,before[2]-10])
    assert.ok(view(branch).projects[hex])
    roundTrip(branch)
  }
})

test('3:07:03–3:07:33 | F125 B retains a revealed dummy for later entrants through the movement and combat phase',t=>{
  const start=movement('cw')
  const second='unit:cw:2-qns'
  start.pieces[second].location={hex:from}
  delete start.pieces[second].attached_to
  const {g,cost}=crossing(t,start,foot,{side:'axis',real:false})
  assert.equal(cost,6)
  const later=issue(g,'cw',{move:{pieces:[second],path:[to]}})
  assert.equal(later.find(e=>e.moved).moved.cost,2+4)
  assert.ok(!later.some(e=>e['minefield-revealed']))
  issue(g,'cw','end-segment')
  assert.equal(view(g).clock.phase,'movement-combat')
  assert.equal(view(g).minefields[to].real,false)
  roundTrip(g)
  const removed=[]
  for(let n=0;n<65;n++){
    const v=view(g)
    if(v.clock.phase!=='movement-combat'||v.clock.half!=='A')break
    assert.equal(v.minefields[to].real,false)
    const attempt=JSON.parse(g.apply(v.to_act,'"pass"'))
    let events=attempt.ok
    if(!events){
      const choices=LandOrders.candidates(g,v)
      const pick=choices.find(c=>['back','hold','decline','end'].includes(c.id))||choices[0]
      assert.ok(pick,JSON.stringify(v.clock))
      events=issue(g,v.to_act,pick.order)
    }
    removed.push(...events.filter(e=>e['minefield-removed']))
  }
  assert.deepEqual(removed,[{'minefield-removed':{hex:to}}])
  assert.equal(view(g).clock.stage,1)
  assert.ok(!view(g).minefields?.[to])
  roundTrip(g)
})
