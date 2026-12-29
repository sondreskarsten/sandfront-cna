// node theatre3d/test-blocked-formation.mjs [new-save.json]
// A real campaign opening. No edits to the game, unit data or deployment.
import assert from 'node:assert/strict'
import {writeFileSync} from 'node:fs'
import {Game,LandOrders} from '../land-runtime.mjs'
import {formationObstacle,localMarch} from '../land/src/mobile-formations.ts'
import {issue,view} from '../tests/video-tools.mjs'

const g=Game.combinedWithOpening('campaign-game',7n,true,{})
const active=()=>true
const reader={
  async reachable(side,ids,purpose){return JSON.parse(g.reachable(side,JSON.stringify(ids),purpose))},
  async preview(side,order){return JSON.parse(g.preview(side,JSON.stringify(order)))}
}
try{
  LandOrders.deploy(g)
  for(let n=0;n<240;n++){
    const v=view(g)
    if(!v.pending&&!v.support&&v.clock.segment==='movement')break
    issue(g,v.to_act,LandOrders.candidates(g,v)[0].order)
  }
  const v=view(g),before=g.save()
  assert.equal(v.to_act,'axis')
  assert.equal(v.clock.segment,'movement')
  assert.ok(!v.support&&!v.pending)
  const stacks=new Map()
  for(const p of Object.values(v.pieces)){
    if(p.side!=='axis'||!['combat','hq'].includes(p.kind)||!p.location?.hex)continue
    const hex=p.location.hex
    if(!stacks.has(hex))stacks.set(hex,[])
    stacks.get(hex).push(p.id)
  }
  // The default ticked combat pieces in all 23 Axis stacks. The four
  // positions below have fixed coastal batteries and mobile formations.
  const obstacles=[]
  for(const [hex,ids] of stacks){
    const result=await reader.reachable('axis',ids,'move')
    const why=formationObstacle(v,ids,result.illegal)
    if(!result.illegal){
      assert.equal(why,null)
      continue
    }
    assert.equal(why.kind,'fixed')
    assert.equal(why.hex,hex)
    assert.ok(ids.includes(why.id))
    const lead=await localMarch(reader,v,ids,result.illegal,active)
    assert.equal(lead.hex,hex)
    assert.ok(ids.includes(lead.id))
    assert.notEqual(lead.id,why.id)
    obstacles.push(hex)
  }
  assert.equal(stacks.size,23)
  assert.deepEqual(obstacles.sort(),['A4827','B5925','C4321','C4807'])

  const ids=stacks.get('C4807'),fixed='unit:it:1st-tobruk-cd-arty-group',leader='unit:it:31st-gaf-s-di-c-hq'
  const why=(await reader.reachable('axis',ids,'move')).illegal
  assert.equal(ids.length,23)
  assert.equal(formationObstacle(v,ids,why).id,fixed)
  assert.equal((await localMarch(reader,v,ids,why,active)).id,leader)
  const fork=g.fork()
  try{
    const events=issue(fork,'axis',{move:{pieces:[leader],path:['C4806']}})
    const moved=events.find(e=>e.moved).moved.pieces
    assert.ok(moved.includes(leader))
    assert.equal(moved.length,4)
    const after=view(fork)
    for(const id of ids)
      assert.equal(after.pieces[id].location.hex,moved.includes(id)?'C4806':'C4807')
  }finally{fork.free()}

  const child=['unit:it:1-saharan-libyan-bn'],parent=v.pieces[child[0]].attached_to
  const alone=(await reader.reachable('axis',child,'move')).illegal
  assert.equal(alone.case,'19.4x')
  assert.deepEqual(await localMarch(reader,v,child,alone,active),{id:parent,hex:'C0716'})
  // Neither an arbitrary reason nor another seat can name a unit or
  // trigger a search. Check old orders during a handover or phase change.
  const never={reachable:async()=>assert.fail('unexpected route request')}
  for(const change of [{to_act:'cw'},{to_act:null},{pending:{}},{paused:{}},{support:{}},{over:{}},
      {clock:{...v.clock,segment:'barrage'}},{clock:{...v.clock,phase:'rail'}}])
    assert.equal(await localMarch(never,{...v,...change},ids,why,active),null)
  for(const selection of [[],[leader],child,[...ids,...child],['missing'],[Object.values(v.pieces).find(p=>p.side==='cw').id]])
    assert.equal(await localMarch(never,v,selection,why,active),null)
  for(const refusal of [null,{...why,case:'52.5'},{...why,reason:'other'}])
    assert.equal(await localMarch(never,v,ids,refusal,active),null)
  assert.equal(await localMarch(never,v,ids,why,()=>false),null)
  const changed={...v,pieces:{...v.pieces,[parent]:{...v.pieces[parent],side:'cw'}}}
  assert.equal(formationObstacle(changed,child,alone),null)
  const one={reachable:async()=>({ok:[{hex:'C0717',path:['C0717']}]})}
  for(const reply of [{illegal:{case:'52.5'}},{hidden:'dice'}])
    assert.equal(await localMarch({...one,preview:async()=>reply},v,child,alone,active),null)
  let current=true
  const stale={...one,preview:async()=>{current=false;return {ok:[]}}}
  assert.equal(await localMarch(stale,v,child,alone,()=>current),null)
  assert.ok(g.save()===before,'route checks changed the opening')
  if(process.argv[2])writeFileSync(process.argv[2],before,{flag:'wx'})
  console.log('PASS 23 stacks · 4 blocked · 4 local alternatives · attachment, visibility, cancellation and actual HQ movement verified')
}finally{g.free()}
