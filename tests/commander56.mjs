import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {join} from 'node:path'
import {Game,LandOrders} from '../land-runtime.mjs'
import {rank} from '../audit/2026-12-28-contact55/approach.mjs'

// Query-spy tests vary a minimal acting-side view. They exercise which
// groups get quoted without inventing a single route or confirmed move.
function search(v,excess=false){
  const checks=[]
  const game={
    reachable(side,raw,kind){
      checks.push([kind,...JSON.parse(raw)])
      return '{"ok":[]}'
    },
    preview(side,raw){
      if(excess&&raw==='"end-segment"')return '{"illegal":{"reason":"C3926 overstacked"}}'
      return '{"ok":[]}'
    }
  }
  LandOrders.candidates(game,v)
  return checks
}
function position(side='axis'){
  const head={id:'head',kind:'hq',side,location:{hex:'C3926'},toe:1,unit_type:'Headquarters'}
  const child={id:'child',kind:'combat',side,location:{hex:'C3926'},toe:3,unit_type:'Tank Bn-Eq',attached_to:'head'}
  const foe={id:'foe',kind:'combat',side:side==='axis'?'cw':'axis',location:{hex:'C4018'},toe:4,unit_type:'Infantry Bn-Eq'}
  return {to_act:side,scenario:'campaign-game',combined:true,clock:{game_turn:30,half:'A',stage:2,
    phase:'movement-combat',segment:'movement'},pieces:{head,child,foe},
    field:{markers:[],pins:[],units:{head:{dry:0,fuel:5,ammo:1},child:{dry:1,fuel:7,ammo:1}}},
    modules:{},moved:[],continuing:[],cycle:0}
}
const ordinary=[['move','head']]
for(const side of ['axis','cw'])test('§52.5 local formations and foot movement '+side,()=>{
  const base=position(side)
  assert.deepEqual(search(base),[])
  for(const type of ['Infantry Bn-Eq','Engineer Battalion','Construction company','',undefined]){
    const v=position(side)
    v.pieces.child.unit_type=type
    assert.deepEqual(search(v),ordinary,type)
    v.pieces.child.motorised=1
    assert.deepEqual(search({...v}),[])
  }
  const wet=position(side)
  wet.field.units.child.dry=0
  wet.field.units.child.short=8
  wet.field.pins=['child']
  assert.deepEqual(search(wet),ordinary)
  wet.field.units.head.dry=1
  assert.deepEqual(search({...wet}),[])
  const mixed=position(side)
  mixed.pieces.branch={...mixed.pieces.head,id:'branch',attached_to:'head'}
  mixed.pieces.foot={...mixed.pieces.child,id:'foot',unit_type:'Infantry Bn-Eq'}
  mixed.pieces.child.attached_to='branch'
  mixed.field.units.branch={dry:0}
  mixed.field.units.foot={dry:1}
  assert.deepEqual(search(mixed),[])
  mixed.pieces.child.location={hex:'C3925'}
  assert.deepEqual(search({...mixed}),ordinary,'only the co-located group follows')
  const separate=position(side)
  separate.pieces.reserve={...separate.pieces.child,id:'reserve',attached_to:null}
  separate.field.units.reserve={dry:0,fuel:2,ammo:2}
  assert.deepEqual(search(separate),[['move','reserve']],'do not suppress another group from the same hex')
  const missing=position(side)
  delete missing.field.units.child
  assert.deepEqual(search(missing),ordinary)
})

test('preserve mandatory, pending, paused and other movement searches',()=>{
  for(const patch of [{combined:false},{paused:{}},{withdrawals_due:{head:true}},{withdrawals_due:{child:true}}])
    assert.deepEqual(search({...position(),...patch}),ordinary)
  assert.deepEqual(search(position(),true),ordinary)
  const rail=position()
  rail.clock.phase='rail'
  assert.deepEqual(search(rail),[['rail','head']])
  const reaction=position()
  reaction.pending={reaction:{eligible:['head']}}
  assert.deepEqual(search(reaction),[['react','head']])
  const retreat=position()
  retreat.pending={'retreat-before-assault':{}}
  retreat.pieces.foe.location.hex='C3925'
  assert.deepEqual(search(retreat),[['retreat-before-assault','head']])
  const forced=position()
  forced.pending={'forced-retreat':{pieces:['head'],hexes:1,reason:'retreat'}}
  assert.deepEqual(search(forced),[['forced-retreat','head']])
})

// The archived saves are not redistributed. These additional checks
// ask the engine about all the original leaders before taking any new
// action. The guards vary copies of the current side's report only.
const folder=process.env.SANDFRONT_COMMANDER_SAVES
const read=y=>readFileSync(join(folder,'checkpoint'+y,'stall-axis.json'),'utf8')
if(folder)for(const y of [20,30])test('native first stalled decision, GT'+y,()=>{
  const g=Game.load(read(y))
  try{
    const ordinary=JSON.parse(readFileSync(new URL('../audit/2026-12-29-commander56/commands.json',
      import.meta.url),'utf8'))[y]
    for(const before of ordinary){
      const v=g.presentation(),saved=g.save()
      for(const id of before.blocked){
        const res=JSON.parse(g.reachable(v.to_act,JSON.stringify([id]),'move'))
        assert.equal(res.ok?.length,0,id)
      }
      const {first:chosen,queries}=rank(g,v)
      assert.ok(!queries.some(q=>before.blocked.includes(q.ids[0])))
      const recovered=y===20&&before.choice==='end'
      assert.equal(chosen.id,recovered?'move-8-C4028':before.choice)
      assert.ok(g.save()===saved)
      assert.ok(JSON.parse(g.apply(v.to_act,JSON.stringify(chosen.order))).ok)
    }
  }finally{g.free()}
})

function line(side='axis'){
  const v=position(side)
  const own=(id,hex,type,toe,dry,ammo,fuel,short=1)=>{
    v.pieces[id]={id,side,unit_type:type,kind:'combat',toe,location:{hex},cpa:'15'}
    v.field.units[id]={dry,ammo,fuel,short}
  }
  delete v.pieces.head
  delete v.pieces.child
  v.pieces.foe.location={hex:'C4029'}
  v.pieces.foe.toe=5
  v.clock.game_turn=1
  v.clock.stage=1
  for(let i=0;i<11;i++)own('dry'+i,'C4027','Tank Bn-Eq',6,3,2,8)
  own('home','C4028','Infantry Bn-Eq',2,1,0,0,0)
  own('gun','C3926','Artillery Bn-Eq',3,0,3,6)
  return v
}

for(const side of ['axis','cw'])test('one bounded local battery check when every original slot is blocked, '+side,()=>{
  assert.deepEqual(search(line(side)),[['move','gun']])
  for(const edit of [
    v=>v.field.units.home.ammo=1, v=>v.field.units.gun.ammo=1,
    v=>v.field.units.gun.fuel=0, v=>v.field.units.gun.dry=1,
    v=>v.field.pins=['gun'], v=>v.pieces.gun.engaged=true,
    v=>v.pieces.foe.toe=6, v=>delete v.pieces.foe.toe,
    v=>v.field.markers.push({hex:'C4028',ammo:1}),
    v=>v.pieces.gun.location.hex='A2703',
    v=>v.pieces.gun.unit_type='Tank Bn-Eq',
    v=>v.pieces.gun.motorised=3
  ]){
    const v=line(side)
    edit(v)
    assert.deepEqual(search(v),[],String(edit))
  }
  const ordinary=line(side)
  ordinary.field.units.dry0.dry=0
  assert.deepEqual(search(ordinary),[['move','dry0']],'never displace a potentially legal reserve')
})

// Keep genuine game actions separate from negative tests on quotes.
if(folder)test('the legal rescue, its cost, and the actual response',()=>{
  const g=Game.load(read(20))
  const apply=(v,order)=>{
    const result=JSON.parse(g.apply(v.to_act,JSON.stringify(order)))
    assert.ok(result.ok,JSON.stringify(result.illegal))
    return result.ok
  }
  try{
    const start=g.presentation()
    apply(start,LandOrders.candidates(g,start)[0].order)
    const v=g.presentation(),saved=g.save()
    const gun='unit:it:4th-bn-1-arty-rgppmnto'
    const target='C4028'
    const proposed=LandOrders.candidates(g,v)[0]
    assert.deepEqual(proposed.order,{move:{pieces:[gun],path:['C3927','C4027',target]}})
    for(const patch of [{fuel:4},{short:1},{dp:1},{may_be_interrupted:true},
      {ends_in_zoc:true},{carrier_fuel:1},{cp:6}]){
      const wrapped=new Proxy(g,{get(game,key){
        if(key==='reachable')return (side,ids,purpose)=>{
          const raw=game.reachable(side,ids,purpose)
          if(JSON.parse(ids)[0]!==gun)return raw
          const answer=JSON.parse(raw)
          Object.assign(answer.ok.find(r=>r.hex===target),patch)
          return JSON.stringify(answer)
        }
        return typeof game[key]==='function'?game[key].bind(game):game[key]
      }})
      assert.equal(LandOrders.candidates(wrapped,{...v})[0].id,'end',JSON.stringify(patch))
    }
    assert.ok(g.save()===saved)
    const receipt=apply(v,proposed.order)
    assert.equal(receipt.filter(e=>e.moved).reduce((a,e)=>a+e.moved.cost,0),3)
    assert.ok(receipt.some(e=>e.campaign?.includes('3 fuel for 3 movement CP')))
    let outcome
    for(let i=0;i<20&&!outcome;i++){
      const next=g.presentation()
      const events=apply(next,LandOrders.candidates(g,next)[0].order)
      if(events.some(e=>e.surrendered))outcome=events
    }
    assert.ok(outcome?.some(e=>e.losses?.piece==='unit:cw:a'&&e.losses.points===5))
    assert.ok(outcome.some(e=>e['combat-cp']?.piece===gun&&e['combat-cp'].cost===2))
  }finally{g.free()}
})
