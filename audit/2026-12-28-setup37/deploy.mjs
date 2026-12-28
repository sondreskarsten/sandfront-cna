// The desktop deploys a private fork via LandBatch. Models normally deploy in place.
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {readFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {gunzipSync} from 'node:zlib'
import {Game,LandOrders,LandBatch} from '../../land-runtime.mjs'

const local = file => new URL(file,import.meta.url)
const ref = JSON.parse(readFileSync(local('reference.json')))
if(process.env.SANDFRONT_RULES){
  const live = execFileSync(process.env.RSCRIPT || 'Rscript',
    ['--vanilla',fileURLToPath(local('oracle.R')),process.env.SANDFRONT_RULES],{encoding:'utf8'})
  assert.deepEqual(JSON.parse(live),ref)
}
const short = 'short-campaign-game'
const types = ['light','medium','heavy']
const count = trucks => types.map(type=>trucks.filter(t=>t.type===type).reduce((n,t)=>n+t.count,0))
const totals = values => Object.fromEntries(types.map((type,i)=>[type,values[i]]))
const view = g => JSON.parse(g.view())
const launch = slug => Game.combinedWithReadings(slug,7n,true,{})
function roundTrip(g){
  const saved = g.save(), copy = Game.load(saved)
  try {
    assert.ok(saved===copy.save(),'save changed on reload')
    assert.ok(g.view()===copy.view(),'player view changed on reload')
  } finally { copy.free() }
}
function command(g,v,order){
  const result=JSON.parse(g.apply(v.to_act,JSON.stringify(order)))
  assert.ok(result.ok,JSON.stringify([v.clock,v.to_act,order,result.illegal]))
}
function step(g,v){
  const opts=LandOrders.candidates(g,v)
  const pick=opts.find(p=>p.id==='campaign-end') || opts.find(p=>p.id==='pass') || opts[0]
  assert.ok(pick,JSON.stringify(v.clock))
  command(g,v,pick.order)
}

// Follow a real opening, decline optional decisions and buy one medium truck
// as soon as the planning calendar permits it. It must spend quota, not spawn.
function purchase(g){
  for(let i=0;i<80;i++){
    const v=view(g)
    const id='order-medium-1'
    if(!v.support?.commands.some(o=>o.id===id)){
      step(g,v)
      continue
    }
    assert.deepEqual([v.to_act,v.support.phase,v.clock.game_turn,v.clock.stage],['axis','arrivals',27,1])
    const before=JSON.stringify(g.state.logistics.axis.trucks)
    command(g,v,{campaign:id})
    assert.deepEqual(g.state.convoys.truckTotal,totals([0,1,0]))
    assert.deepEqual(g.state.convoys.production,[{kind:'medium',due:27+ref.short.lead,count:1}])
    assert.ok(JSON.stringify(g.state.logistics.axis.trucks)===before)
    roundTrip(g)
    return
  }
  assert.fail('Axis never received the first truck order')
}

// Independent controlled chart boundary. Simulate prior production just
// below the three campaign caps. No live game or save is edited here.
function limits(){
  const sea=globalThis.SandConvoys
  const c={scenario:short,group:2,turn:27,stage:1,phase:'arrivals',side:'axis',
    view:{pieces:{},replacement_room:{}},roll:()=>3,emit(){},effect(){}}
  c.convoys=sea.create(c)
  const orders=()=>sea.options(c).map(o=>o.id).filter(id=>id.startsWith('order-')).sort()
  const one=types.map(k=>'order-'+k+'-1').sort()
  assert.deepEqual(orders(),[...one,...types.map((k,i)=>'order-'+k+'-'+ref.short.maxPerTurn[i])].sort())
  c.convoys.truckTotal=totals(ref.short.production.map(n=>n-1))
  assert.deepEqual(orders(),one)
  for(const id of one)sea.act(c,id)
  assert.deepEqual(c.convoys.truckTotal,totals(ref.short.production))
  assert.deepEqual(orders(),[])
}

function legacy(){
  const archive=local('../2026-12-26-play/openings/choices-short-campaign-game.json.gz')
  const saved=gunzipSync(readFileSync(archive)).toString()
  const g=Game.load(saved)
  try {
    const trucks=g.state.logistics.axis.trucks.filter(t=>t.hex==='Tripoli')
    assert.deepEqual(count(trucks),[640,1800,385])
    assert.equal(trucks.reduce((n,t)=>n+t.fuel,0),18230)
    assert.ok(saved===g.save(),'legacy save was rewritten')
    assert.equal(LandOrders.deploy(g).count,0)
    assert.ok(saved===g.save(),'deployment ran twice')
  } finally { g.free() }
}

function opening(slug){
  const untouched=launch(slug), scripted=launch(slug)
  try {
    const before=untouched.save()
    const batch=LandBatch.deploy(untouched)
    assert.ok(untouched.save()===before,'fork edited the original game')
    const {count:orders}=LandOrders.deploy(scripted)
    assert.equal(orders,batch.count)
    assert.ok(batch.save===scripted.save(),slug+' differs between deployment paths')
    const g=Game.load(batch.save)
    try {
      assert.ok(g.save()===batch.save && scripted.view()===g.view())
      const st=JSON.parse(batch.save)
      const group=g.state.group
      const [turn,stage,holder]=[[1,1,'axis'],[26,3,'axis'],[57,3,'cw'],[102,1,'axis']][group-1]
      assert.deepEqual([st.clock.game_turn,st.clock.stage,st.initiative],[turn,stage,holder])
      assert.ok(g.state.ready && !st.pending)
      assert.ok(!Object.values(st.pieces).some(p=>p.location?.pending))
      for(const side of ['axis','cw']){
        const trucks=g.state.logistics[side].trucks
        assert.deepEqual(count(trucks.filter(t=>!t.attached)),ref.loose[group-1][side],slug+' '+side)
        if(group===2){
          assert.deepEqual(count(trucks.filter(t=>t.attached)),ref.short.attached[side])
          if(side==='axis')assert.ok(!trucks.some(t=>t.hex==='Tripoli'))
        }
      }
      assert.deepEqual(g.state.convoys.truckTotal,totals([0,0,0]))
      let n=0, v=view(g)
      while(v.clock.segment!=='movement' && n<48){
        if(!v.support && v.clock.phase==='initiative-declaration')assert.equal(v.to_act,holder)
        step(g,v)
        n++
        v=view(g)
      }
      assert.equal(v.clock.segment,'movement')
      while(v.pending?.['declare-zoc'] && n<52){
        step(g,v)
        n++
        v=view(g)
      }
      assert.equal(v.clock.segment,'movement')
      const choices=LandOrders.candidates(g,v)
      const action=choices.find(o=>o.order?.move)
      assert.ok(action,slug+' has no movement orders')
      const trial=g.fork()
      try {
        command(trial,v,action.order)
        roundTrip(trial)
      } finally { trial.free() }
      console.log(slug,orders,'setup orders,',n,'decisions to movement,',action.id)
      if(slug===short)purchase(g)
    } finally { g.free() }
  } finally { untouched.free();scripted.free() }
}

limits()
legacy()
const all=JSON.parse(Game.scenarios()).map(s=>s.slug)
assert.equal(all.length,9)
for(const slug of process.argv.includes('--all') ? all : [short])opening(slug)
