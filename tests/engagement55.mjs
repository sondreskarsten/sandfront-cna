// Real opening. Only the veto checks below vary copies of the public
// report, price or response. Both live branches use actual game orders.
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Game,LandOrders} from '../land-runtime.mjs'
import {rank,approach,fuelBill} from '../audit/2026-12-28-contact55/approach.mjs'

function apply(g,v,order){
  const answer=JSON.parse(g.apply(v.to_act,JSON.stringify(order)))
  assert.ok(answer.ok,JSON.stringify(answer.illegal))
  return answer.ok
}

function opening(g){
  const policy=approach(),last=[]
  LandOrders.deploy(g)
  let empty=0
  for(let n=1;n<=80;n++){
    const v=g.presentation()
    const {first,queries}=rank(g,v)
    const offer=policy.propose(g,v,first.order)
    if(offer)return {v,first,offer,policy,last,empty}
    const events=apply(g,v,first.order)
    if(events.some(e=>e['move-interrupted'])&&!events.some(e=>e.moved))empty++
    policy.accepted(v,first.order,events,queries)
    last.push([v,first.order,events,queries])
    if(last.length>2)last.shift()
  }
  assert.fail('No eligible paid approach')
}

// Stop as soon as both lanes have resolved the Axis assault segment.
function exercise(g,override){
  const battles=[]
  let receipt
  for(let i=0;i<60;i++){
    const v=g.presentation()
    if(v.clock.segment==='reserve-release')return {receipt,battles}
    const order=i===0&&override?override:LandOrders.candidates(g,v)[0].order
    const events=apply(g,v,order)
    if(i===0)receipt=events
    for(const e of events)if(e.assault)battles.push(e.assault)
  }
  assert.fail('Axis did not finish')
}

test('paid approach after a public declaration is bounded, optional and costly',()=>{
  const g=Game.combinedWithOpening('campaign-game',97n,true,{})
  let control
  try{
    const {v,first,offer,policy,last,empty}=opening(g)
    const {order,detail:m}=offer
    assert.ok(empty>0,'Start-of-move interruptions must not trigger a new march')
    assert.equal(v.to_act,'axis')
    assert.deepEqual([m.start,m.at,m.step,m.goal,m.target],['C3617','C3819','C3820','C3821','C3721'])
    assert.deepEqual([m.cp,m.fuel,m.cpLimit,m.fuelLimit],[4,19,8,38])
    assert.deepEqual([m.stepCP,m.stepFuel,m.stack.length,m.ready,m.opposition],[2,19,15,22,9])
    assert.deepEqual(order,{move:{pieces:['unit:it:maletti-div-hq'],path:['C3820']}})
    const original=g.save()
    assert.deepEqual(LandOrders.candidates(g,v)[0].order,first.order)
    assert.equal(policy.propose(g,v,first.order),undefined,'do not repeat the offer')
    const replay=(history=last)=>{
      const t=approach()
      for(const args of history)t.accepted(...args)
      return t
    }
    assert.deepEqual(replay().propose(g,v,first.order),offer)
    const veto=(name,view=v,game=g,ordinary=first.order,history=last)=>{
      const trial=replay(history)
      assert.equal(trial.propose(game,view,ordinary),undefined,name)
      assert.equal(trial.propose(g,v,first.order),undefined,'stale retry after '+name)
    }
    const [paid,reply]=last
    veto('no confirmation',v,g,first.order,[paid,[reply[0],reply[1],[],reply[3]]])
    veto('unpriced movement',v,g,first.order,[[paid[0],paid[1],paid[2],[]],reply])
    veto('no paid step',v,g,first.order,[[paid[0],paid[1],paid[2].filter(e=>!e.moved),paid[3]],reply])
    veto('original final step',v,g,first.order,[[paid[0],{move:{...paid[1].move,
      path:paid[1].move.path.slice(0,-1)}},paid[2],paid[3]],reply])
    veto('already ordered',v,g,order)
    veto('a different decision',v,g,{assault:{}})
    veto('absent pause',{...v,paused:null})
    veto('different column',{...v,paused:{...v.paused,pieces:m.stack.slice(1)}})
    veto('other side',{...v,to_act:'cw'})
    veto('no declared zone',{...v,zoc:{}})
    veto('different stage',{...v,clock:{...v.clock,stage:2}})
    veto('new cycle',{...v,cycle:1})
    veto('pending decision',{...v,pending:reply[0].pending})
    veto('not Combined',{...v,combined:false})
    const id=m.stack.find(id=>v.pieces[id].kind==='combat'&&v.pieces[id].toe)
    veto('pinned',{...v,field:{...v.field,pins:[id]}})
    for(const attr of [{dry:1},{short:1},{ammo:0}]){
      const units={...v.field.units,[id]:{...v.field.units[id],...attr}}
      veto(Object.keys(attr)[0],{...v,field:{...v.field,units}})
    }
    const foe=Object.values(v.pieces).find(p=>p.side==='cw'&&p.location?.hex===m.target&&p.kind==='combat')
    veto('insufficient strength',{...v,pieces:{...v.pieces,[foe.id]:{...foe,toe:m.ready}}})
    const reachable=g.reachable.bind(g), preview=g.preview.bind(g)
    for(const attr of [{fuel:20},{cp:5},{carrier_fuel:1},{may_be_interrupted:true},
      {dp:1},{short:true},{ends_in_zoc:false},{path:[m.step,m.goal]}]){
      veto(Object.keys(attr)[0],v,{preview,reachable(...args){
        const answer=JSON.parse(reachable(...args))
        for(const r of answer.ok)if(r.hex===m.step)Object.assign(r,attr)
        return JSON.stringify(answer)
      }})
    }
    veto('no public confirmation',v,{reachable,preview:()=>'{"hidden":true}'})
    assert.ok(g.save()===original,'Scoring mutated the game')
    control=Game.load(original)
    const cv=control.presentation()
    assert.equal(approach().propose(control,cv,first.order),undefined,'no stale intent after a reload')
    assert.deepEqual(LandOrders.candidates(control,cv)[0].order,first.order)
    const a=exercise(control),b=exercise(g,order)
    const steps=b.receipt.flatMap(e=>e.moved?[e.moved]:[])
    assert.equal(steps.length,1)
    assert.deepEqual(steps[0].pieces,m.stack)
    assert.deepEqual([steps[0].to,steps[0].cost,fuelBill(b.receipt)],[m.step,m.stepCP,m.stepFuel])
    assert.deepEqual(a.battles.map(x=>x.target),['C3020','C3922'])
    assert.deepEqual(b.battles.map(x=>x.target),['C3020','C3721','C3922'])
    const x=b.battles.find(x=>x.target===m.target)
    assert.deepEqual([x.attacker_raw,x.defender_raw,x.attacker.toe_lost,x.defender.toe_lost],[58,24,3,0])
  }finally{control?.free();g.free()}
})
