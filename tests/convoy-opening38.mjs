// Characterise the existing handovers before changing §60.37 timing.
// All engine inputs below are issued through the normal campaign API.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {test} from 'node:test'
import {Game,LandBatch,LandOrders} from '../land-runtime.mjs'

const read = p => readFileSync(new URL('../'+p,import.meta.url),'utf8')
const rules = JSON.parse(read('audit/2026-12-28-opening38/reference.json'))
const defaults = {F118:false,F122:false,F136:false}
const view = g => JSON.parse(g.view())
const save = g => JSON.parse(g.save())
const loaded = text => {
  const g = Game.load(text)
  assert.ok(text===g.save(),'save changed while loading')
  return g
}
function opening(slug) {
  const fresh = Game.combinedWithReadings(slug,7n,true,defaults)
  try { return LandBatch.deploy(fresh) }
  finally { fresh.free() }
}
function issue(g,order) {
  const result=JSON.parse(g.apply(view(g).to_act,JSON.stringify(order)))
  assert.ok(result.ok,JSON.stringify(result.illegal))
}
const campaign=(g,id)=>issue(g,{campaign:id})
const planTurns=g=>Object.keys(g.state.convoys.scheduled).map(Number)
const active=g=>[view(g).to_act,view(g).support?.phase??view(g).clock.phase]
const first='grazianis-offensive'

test('§60.37 | setup, air planning, the first manifest and reload at each boundary',t=>{
  const start=opening(first)
  assert.equal(start.count,38)
  const g=loaded(start.save)
  t.after(()=>g.free())
  assert.deepEqual(rules[0].turns,[1,2])
  assert.deepEqual(rules[0].before,['ok','ok','56.21'])
  assert.deepEqual(rules[0].after,['56.21','ok','56.21'])
  assert.deepEqual(planTurns(g),[])
  assert.deepEqual(active(g),['axis','air-plan'])
  assert.equal(view(g).initiative,'axis')
  assert.equal(view(g).player_a,null)
  assert.equal(g.ply,0)
  const blocked={campaign:'dispatch-1-front'}
  for(const method of ['preview','apply']){
    assert.equal(JSON.parse(g[method]('axis',JSON.stringify(blocked))).illegal.case,'48.0')
    assert.ok(g.save()===start.save)
  }
  campaign(g,'end')
  assert.deepEqual(active(g),['cw','air-plan'])
  assert.deepEqual(planTurns(g),[])
  campaign(g,'end')
  assert.deepEqual(active(g),['axis','convoys'])
  assert.deepEqual(planTurns(g),[1,2])
  const table=Object.values(g.state.convoys.scheduled).map(p=>[p.turn,p.die,p.tons,p.orders.length,p.sealed])
  assert.deepEqual(table,[[1,2,10000,0,false],[2,5,15000,0,false]])
  const before=JSON.parse(start.save), after=save(g)
  assert.equal(before.sandfront.rng,836005749)
  assert.equal(after.sandfront.rng,2958092634)
  assert.deepEqual(before.rng,after.rng)
  assert.deepEqual(after.sandfront.actions,[[38,'axis','air-plan','end'],[38,'cw','air-plan','end']])
  const copy=loaded(g.save())
  t.after(()=>copy.free())
  for(const id of ['dispatch-1-front','dispatch-2-front','end']){
    campaign(g,id)
    campaign(copy,id)
    assert.ok(g.save()===copy.save(),'manifest changed after reload')
    loaded(g.save()).free()
  }
  assert.deepEqual(planTurns(g),[2])
  assert.equal(g.state.convoys.scheduled[2].sealed,true)
  assert.equal(g.state.convoys.sailing.length,3)
  // A player can decline to send cargo. Do not treat an empty schedule as a missing save.
  const none=loaded(start.save)
  t.after(()=>none.free())
  for(let n=0;n<3;n++)campaign(none,'end')
  assert.equal(none.state.convoys.sailing.length,0)
  assert.equal(none.state.convoys.scheduled[2].orders.length,0)
  loaded(none.save()).free()
})

test('§60.37 | default commander dispatches once per turn before the initiative decision',t=>{
  const g=loaded(opening(first).save)
  t.after(()=>g.free())
  for(let i=0;i<14;i++){
    const v=view(g)
    assert.ok(v.support)
    if(i===5){
      assert.deepEqual(active(g),['axis','convoys'])
      assert.throws(()=>LandBatch.validate(g,{side:'axis',ply:38,ids:['campaign-dispatch-1-front']}),/Stale/)
      const orders=LandBatch.validate(g,{side:'axis',ply:43,ids:['campaign-dispatch-1-front']},'convoys')
      assert.deepEqual(orders[0].order,{campaign:'dispatch-1-front'})
    }
    if(i===8){
      assert.deepEqual(active(g),['cw','convoys'])
      assert.ok(!v.lanes?.some(l=>l.planned?.length||l.sailing?.length))
      assert.equal(g.state.convoys.sailing.length,3)
    }
    issue(g,LandOrders.candidates(g,v)[0].order)
  }
  const s=save(g)
  assert.deepEqual(s.sandfront.actions.slice(5,8),[
    [38,'axis','convoys','dispatch-1-front'],[38,'axis','convoys','dispatch-2-front'],[38,'axis','convoys','end']])
  assert.deepEqual(active(g),['axis','initiative-declaration'])
  assert.equal(view(g).player_a,null)
  assert.equal(s.rng.draws,0)
  assert.equal(g.logSize()+g.ply,52)
  loaded(g.save()).free()
})

test('Other starts | scheduled sailings, replacement lift, initiative and scenario limits',()=>{
  // R has eight scenarios. The ninth shipped variant shares the short campaign opening.
  for(const [slug,index,steps] of [
    ['italian-campaign',1,['air-plan','air-plan']],
    ['campaign-game',6,['air-plan','air-plan']],
    ['rommels-arrival',2,['production','production']],
    ['short-campaign-game',7,['production','production']],
    ['desert-fox-campaign',7,['production','production']],
    ['operation-crusader',3,['production','production','production']],
    ['the-last-chance',4,['air-plan','stores']],
    ['the-long-retreat',5,['production','air-plan']]
  ]){
    const rule=rules[index]
    const {save:text}=opening(slug)
    const g=loaded(text)
    try{
      assert.equal(g.state.group,rule.group)
      assert.equal(view(g).clock.game_turn,rule.start[0])
      assert.equal(view(g).clock.stage,rule.start[1]||1)
      assert.deepEqual(planTurns(g),[])
      for(const step of steps){
        assert.equal(view(g).support?.phase,step,slug)
        campaign(g,'end')
      }
      const expected=slug==='the-long-retreat'?[103]:rule.turns
      assert.deepEqual(planTurns(g),expected,slug)
      assert.equal(view(g).initiative,rule.group===3?'cw':'axis')
      assert.equal(view(g).player_a,null)
      assert.deepEqual(save(g).rng,JSON.parse(text).rng)
      if(!expected.length)assert.deepEqual(active(g),['axis','initiative-declaration'])
      else{
        assert.deepEqual(active(g),['axis','convoys'])
        for(const turn of expected)assert.ok(view(g).support.commands.some(o=>o.id==='dispatch-'+turn+'-front'))
      }
      if(slug==='rommels-arrival'){
        assert.deepEqual(g.state.convoys.scheduled[27].orders,[])
        const paid=loaded(text)
        try{
          for(const id of ['buy-it0-1','end','end'])campaign(paid,id)
          assert.deepEqual(paid.state.convoys.scheduled[27].orders,[{lane:2,stage:1,cargo:{it0:1}}])
          assert.deepEqual(paid.state.convoys.scheduled[28].orders,[])
          loaded(paid.save()).free()
        }finally{paid.free()}
      }
    }finally{g.free()}
  }
})

test('R-097 | abstract supply already plans the first two sailings on its own stream',t=>{
  const g=Game.newGame(first,1n)
  t.after(()=>g.free())
  const d=LandBatch.deploy(g)
  const s=JSON.parse(d.save)
  assert.equal(d.count,56)
  assert.equal(s.modules.pre_play_convoys,true)
  assert.deepEqual(s.planned.filter(p=>p.side==='axis'&&p.arrives<=2),[
    {side:'axis',arrives:1,units:2},{side:'axis',arrives:2,units:1}])
  assert.equal(s.rng.draws,0)
  assert.equal(s.sandfront,undefined)
  const q=loaded(d.save)
  t.after(()=>q.free())
  assert.deepEqual(active(q),['axis','initiative-declaration'])
})

test('Legacy replay | the archived opening differs, the last order still matches byte for byte',t=>{
  const text=read('examples/campaign-game-7-last-order.json')
  const g=loaded(text)
  t.after(()=>g.free())
  assert.deepEqual(JSON.parse(text).sandfront.actions.slice(0,3),[
    [38,'cw','production','end'],[38,'axis','convoys','dispatch-1-front'],[38,'axis','convoys','dispatch-2-front']])
  issue(g,'pass')
  assert.ok(g.save()===read('examples/campaign-game-7.json'),'archived final position changed')
})
