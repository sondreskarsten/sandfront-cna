import test from 'node:test'
import assert from 'node:assert/strict'
import {Game,LandOrders} from '../land-runtime.mjs'
import {issue} from './video-tools.mjs'
import {createContactPolicy} from '../audit/2026-12-28-contact32/policy.mjs'

const leader='unit:it:trivioli-2nd-regt-hq'
const guard='unit:it:lxil-tank-bn', second='unit:it:lxl-tank-bn', main='unit:it:xxl-tank-bn'
const foe='unit:cw:1-rtr', secondFoe='unit:cw:6-rtr', third='unit:cw:7-hus'
const post='unit:it:10th-gaf-s-di-c-arty-regt'
const source=Game.combinedGame('campaign-game',19n)
let opening
try{
  LandOrders.deploy(source)
  opening=JSON.parse(source.save())
}finally{source.free()}

// Isolate ordinary opening counters at two map objectives. The first two
// enemy tanks together can declare a zone. The third makes an advance
// unfavourable. Use the real engine for every query, order, bill and assault.
function position(t,{from='C4021',target='C4130',strong=false,alternate,defender=false,full=false,adjust}={}){
  const s=structuredClone(opening)
  s.clock={game_turn:1,stage:1,phase:'movement-combat',half:'A',segment:'movement'}
  s.initiative=s.player_a='axis'
  s.pending=null
  s.sandfront.queue=[]
  const locations={[leader]:from,[guard]:from,[second]:from,[main]:from,[foe]:target,[secondFoe]:target}
  if(defender)locations[post]=from
  if(strong)locations[third]=target
  if(alternate)locations['unit:cw:8-hus']=alternate
  if(full){
    // Five other headquarters have moved. Ordinary search stops early.
    const moved=Object.values(s.pieces).filter(p=>p.side==='axis'&&p.kind==='hq'&&p.id!==leader&&!p.attached_to)
    for(const p of moved.slice(0,5)){
      s.moved.push(p.id)
      locations[p.id]='C4807'
    }
  }
  s.pieces=Object.fromEntries(Object.entries(s.pieces).filter(([id])=>locations[id]))
  for(const p of Object.values(s.pieces)){
    p.location={hex:locations[p.id]}
    if(p.attached_to!==leader){
      delete p.attached_to
      p.parent=null
    }
  }
  const a=s.sandfront.logistics.axis
  a.dumps={[from]:{water:160,fuel:0,stores:0,ammo:0}}
  adjust?.(s,a)
  const g=Game.load(JSON.stringify(s))
  t.after(()=>g.free())
  return g
}

function staff(g){
  const trace=[],choose=createContactPolicy({observe:e=>trace.push(e)})
  function pick(v=g.presentation()){
    const first=LandOrders.candidates(g,v)[0]
    const before=g.save()
    const cmd=choose(g,v,first)
    assert.ok(g.save()===before)
    assert.deepEqual(LandOrders.candidates(g,v)[0],first)
    return {first,cmd}
  }
  function take(){
    const v=g.presentation(),{first,cmd}=pick(v)
    return {first,cmd,events:issue(g,v.to_act,cmd.order)}
  }
  return {pick,take,trace}
}

for(const [from,target,goal,fuel] of [['C4021','C4130','C4029',0],['C4321','C3427','C3426',19]]){
  test('Leave armed cover at '+from+', finish the legal approach after declaration and fight',t=>{
    const g=position(t,{from,target}),{take,trace}=staff(g)
    const {first,cmd}=take()
    assert.equal(first.order,'pass')
    assert.deepEqual(cmd.order,{detach:{piece:guard}})
    assert.ok(take().events.some(e=>e['move-interrupted']?.before===goal))
    const reply=take()
    assert.equal(reply.first,reply.cmd)
    assert.deepEqual(reply.cmd.order,{'declare-zoc':{exerting:[target]}})
    const last=take()
    assert.ok(g.presentation().moved.includes(leader))
    assert.equal(last.first.order,'pass')
    assert.deepEqual(last.cmd.order,{move:{pieces:[leader],path:[goal]}})
    assert.equal(trace.at(-1).fuel,fuel)
    assert.equal(trace.at(-1).cp,1)
    assert.deepEqual(trace.map(e=>e.action),['cover','advance','finish'])
    assert.equal(g.presentation().pieces[guard].location.hex,from)
    assert.equal(g.presentation().pieces[leader].location.hex,goal)
    let assault
    for(let i=0;i<12&&!assault;i++){
      const r=take()
      assert.equal(r.cmd,r.first)
      assault=r.events.find(e=>e.assault)?.assault
    }
    assert.equal(assault?.target,target)
    assert.ok(!assault.attackers.includes(guard))
    assert.equal(trace.length,3)
  })
}

test('A real armed garrison can hold without another split. Ordinary productive choices stay first',t=>{
  const config={from:'C4321',target:'C3427',defender:true}
  const g=position(t,config)
  const {first,cmd}=staff(g).pick()
  assert.ok(first.order.move)
  assert.equal(cmd,first)
  const blocked=position(t,{...config,full:true})
  assert.equal(blocked.presentation().pieces[post].garrison_of,config.from)
  const selected=staff(blocked).take()
  assert.equal(selected.first.order,'pass')
  assert.equal(selected.cmd.id,'contact-advance')
  assert.equal(blocked.presentation().pieces[post].location.hex,config.from)
  assert.equal(blocked.presentation().pieces[guard].attached_to,leader)
})

test('An alternate weaker target is considered after ruling out a superior stack',t=>{
  const g=position(t,{strong:true,alternate:'C3427'})
  const {take,trace}=staff(g)
  assert.equal(take().cmd.id,'contact-cover')
  assert.equal(take().cmd.id,'contact-advance')
  assert.equal(trace.at(-1).target,'C3427')
  assert.equal(trace.at(-1).goal,'C3426')
})

test('Poor odds, weak ammunition, water or fuel, dry troops and pinned formations prevent detachment',t=>{
  const settings=[
    {strong:true},
    {adjust:(s,a)=>{a.units[second].ammo=1;a.units[main].ammo=1}},
    {adjust:(s,a)=>{a.dumps.C4021.water=1}},
    {adjust:(s,a)=>{a.units[second].fuel=10;a.units[main].fuel=10}},
    {adjust:(s,a)=>{a.units[main].dry=1}},
    {adjust:s=>{s.sandfront.pins=[second]}}
  ]
  for(const cfg of settings){
    const g=position(t,cfg)
    const {pick,trace}=staff(g)
    const {first,cmd}=pick()
    assert.equal(first.order,'pass')
    assert.equal(cmd,first)
    assert.equal(pick().cmd.order,'pass')
    assert.deepEqual(trace.map(e=>e.action),['hold'])
  }
})

test('Cover and the fresh route are checked again. An abandoned approach cannot repeat',t=>{
  for(const phase of ['depart','finish']){
    const g=position(t),{pick,take,trace}=staff(g)
    take()
    if(phase==='finish'){take();take()}
    // A changed public report must veto the plan even when the underlying
    // board would accept its old quote. Never edit the underlying game.
    const report=structuredClone(g.presentation())
    if(phase==='depart')report.field.units[guard].ammo=0
    else report.pieces[foe].toe=100
    const {first,cmd}=pick(report)
    assert.equal(cmd,first)
    assert.equal(trace.at(-1).action,'cancel')
    const retry=pick()
    assert.equal(retry.cmd,retry.first)
    assert.equal(trace.at(-1).action,'cancel')
  }
})

test('A later cycle or the other seat receives the original command untouched',t=>{
  const g=position(t),v=g.presentation(),first=LandOrders.candidates(g,v)[0]
  const policy=createContactPolicy({observe:()=>assert.fail('unexpected search')})
  assert.equal(policy(g,{...v,cycle:1},first),first)
  assert.equal(policy(g,{...v,to_act:'cw'},first),first)
})

test('An interrupted march cannot reuse an expired quote or retry the continuation',t=>{
  const g=position(t),{take,pick,trace}=staff(g)
  take()
  take()
  take()
  // Hide the original destination from the new public overlay. The
  // continuation must fail closed even with the same declaration.
  const goal=trace.at(-1).goal,reachable=g.reachable.bind(g)
  let calls=0
  g.reachable=(side,ids,purpose)=>{
    const result=JSON.parse(reachable(side,ids,purpose))
    if(purpose==='move'&&JSON.parse(ids).includes(leader)){
      calls++
      result.ok=result.ok.filter(r=>r.hex!==goal)
    }
    return JSON.stringify(result)
  }
  const attempt=pick(),retry=pick()
  assert.equal(attempt.first.order,'pass')
  assert.equal(attempt.cmd,attempt.first)
  assert.equal(retry.cmd,retry.first)
  assert.equal(calls,1)
  assert.deepEqual(trace.map(e=>e.action),['cover','advance','cancel'])
})
