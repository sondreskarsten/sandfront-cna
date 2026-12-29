// Narrow error-path probes. The live flight and seal are in scripted-opening49.
import {test} from 'node:test'
import assert from 'node:assert/strict'
import '../land-orders.js'

function quote({side='axis',waiting,short=['p2'],guns=[],reason,code='32.21',phasing=true,abstract=true,foreign,count=8}={}){
  const foe=side==='axis'?'cw':'axis'
  const ids=Array.from({length:count},(_,n)=>'p'+n)
  const position={to_act:side,scenario:'grazianis-offensive',over:null,
    modules:{abstract_supply:abstract},clock:{phase:'movement-combat',segment:'close-assault'},
    pending:{sealed:{step:'assign-forces',waiting:waiting??[side,foe]}},
    pieces:Object.fromEntries(ids.map(id=>[id,{id,side:id===foreign?foe:side,kind:'combat',location:{hex:'C3321'}}]))}
  const units=ids.map(piece=>({piece,points:1,ammo:1,close_assault_targets:['C3320'],
    anti_armour_targets:guns.includes(piece)?['C3320']:[]}))
  const calls=[]
  let freed=0
  class Probe {
    static load(){assert.fail('should use fork')}
    save(){assert.fail('should use fork')}
    sealedOptions(actor){
      assert.equal(actor,side)
      return JSON.stringify({ok:{'assign-forces':{phasing,units}}})
    }
    apply(){assert.fail('changed the live game')}
    fork(){return {
      apply(actor,raw){
        assert.equal(actor,side)
        const rows=JSON.parse(raw)['assign-forces'].assignments
        calls.push(rows)
        const failed=rows.find(x=>short.includes(x.piece)&&x.close_assault?.length)
        return JSON.stringify(failed?{illegal:{case:code,reason:reason??
          failed.piece+' owes 1 ammunition and no supply unit in range can pay it'}}:
          {ok:[{sealed:{side,step:'assign-forces'}}]})
      },
      free(){freed++}
    }}
  }
  const before=structuredClone(position)
  const menu=globalThis.LandOrders.candidates(new Probe(),position)
  assert.deepEqual(position,before)
  assert.equal(freed,calls.length)
  const rows=menu.find(x=>x.id==='commit')?.order['assign-forces'].assignments
  if(!rows)assert.equal(menu[0].id,'withhold')
  return {calls,rows,menu}
}

test('Assignment captions count the units in the quoted order, including a lone attacker or defender',()=>{
  const caption=(options,id)=>quote(options).menu.find(x=>x.id===id).description
  assert.equal(caption({count:1},'commit'),'Attack C3320 with 1 unit')
  assert.equal(caption({count:1,phasing:false},'commit'),'Defend with 1 unit')
  assert.equal(caption({count:2,guns:['p0']},'armour'),'Anti-armour fire only, 1 unit')
  assert.equal(caption({count:3},'commit'),'Attack C3320 with 2 units')
})

test('Two shared shortages preserve the paid units in order and reuse only quoted gunfire',()=>{
  for(const side of ['axis','cw']){
    const {calls,rows}=quote({side,short:['p2','p6'],guns:['p2']})
    assert.deepEqual(calls.map(x=>x.length),[8,8,7])
    assert.deepEqual(rows,calls.at(-1))
    assert.deepEqual(rows.map(x=>x.piece),['p0','p1','p2','p3','p4','p5','p7'])
    assert.deepEqual(rows[2],{piece:'p2',anti_armour:[{target:'C3320',points:1}]})
    assert.deepEqual(rows.filter(x=>x.close_assault),calls[0].filter(x=>!['p2','p6'].includes(x.piece)))
  }
})

test('No retry for opaque, unrelated, foreign or second-reply refusals',()=>{
  for(const settings of [{code:'32.22'},{reason:'sealed'},{reason:'p20 owes 1 ammunition and no supply unit in range can pay it'},
    {reason:['p2 owes 1 ammunition and no supply unit in range can pay it']},
    {foreign:'p2'},{waiting:['axis']},{waiting:['cw','axis']},{waiting:['axis','axis']},{abstract:false}]){
    const {calls}=quote({...settings,guns:['p2']})
    assert.deepEqual(calls.map(x=>x.length),[8,4,2])
  }
  const defenders=quote({phasing:false})
  assert.equal(defenders.calls.length,0)
  assert.equal(defenders.rows.length,8)
})

test('Unchanged when affordable and bounded when every row competes for the last round',()=>{
  const all=quote({short:[]})
  assert.deepEqual(all.calls,[all.rows])
  const exhausted=quote({short:Array.from({length:8},(_,i)=>'p'+i)})
  assert.deepEqual(exhausted.calls.map(x=>x.length),[8,7,6,5,4,2,1])
  assert.equal(exhausted.rows,undefined)
})
