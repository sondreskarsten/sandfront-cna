import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Game,LandOrders} from '../land-runtime.mjs'

const line=['D3602','D3603','D3604','D3605','D3606'],id='unit:de:200-pi-bn'
const read=g=>JSON.parse(g.view())
const ids=g=>read(g).support?.commands.map(c=>c.id)||[]
const ride='train-'+id+'-D3605',freight='rail-D3602-D3603-ammo'
function play(g,order){
  const result=JSON.parse(g.apply(read(g).to_act,JSON.stringify(order)))
  assert.ok(result.ok,JSON.stringify([order,result.illegal]))
  return result.ok
}
function reject(g,order){
  const save=g.save(),raw=JSON.stringify(order)
  assert.ok(JSON.parse(g.preview('axis',raw)).illegal)
  assert.ok(JSON.parse(g.apply('axis',raw)).illegal)
  assert.equal(g.save()===save,true)
}
function load(t,s){
  const g=Game.load(typeof s==='string'?s:JSON.stringify(s))
  t.after(()=>g.free())
  return g
}
// A controlled position at the end of Crusader's opening stage. The
// native clock and support controller must schedule the next game turn.
function position(t){
  const g=Game.combinedGame('operation-crusader',7n)
  t.after(()=>g.free())
  LandOrders.deploy(g)
  const s=JSON.parse(g.save())
  s.sandfront.queue=[]
  s.player_a='cw'
  Object.assign(s.clock,{phase:'truck-convoy',half:'B'})
  for(const [k,p] of Object.entries(s.pieces))if(p.side==='cw'&&/^D3[56]/.test(p.location?.hex||''))delete s.pieces[k]
  Object.assign(s.pieces[id],{location:{hex:'D3603'},attached_to:null})
  const a=s.sandfront.logistics.axis
  Object.assign(a,{rail:Object.fromEntries(line.map(h=>[h,true])),rolling:{D3604:900}})
  a.dumps.D3602={fuel:250,ammo:50,stores:250,water:0}
  a.dumps.D3603={fuel:0,ammo:0,stores:0,water:0}
  a.trucks.find(t=>!t.attached).hex='D3602'
  return s
}
function nextConvoys(t,s){
  const g=load(t,s)
  for(let i=0;i<20;i++){
    const v=read(g)
    if(v.support?.phase==='axis-rail')return g
    assert.notEqual(v.clock.phase,'rail')
    if(v.support?.phase==='convoys'){
      const queue=g.state.queue.map(q=>q.phase)
      assert.equal(queue.filter(q=>q==='axis-rail').length,1)
      assert.equal(queue[queue.indexOf('axis-rail')-1],'convoys')
      assert.equal(queue[queue.indexOf('axis-rail')+1],'lanes')
    }
    play(g,v.support?{campaign:'end'}:'pass')
  }
  assert.fail('Missing naval railway window')
}

test('§54.43 F206 B puts freight, trucks and troop trains in one naval window',t=>{
  const s=position(t)
  assert.equal(s.ruleset['R-072'],2)
  const g=nextConvoys(t,s)
  const view=read(g)
  assert.equal(view.to_act,'axis')
  assert.equal(view.support.turn,58)
  assert.ok(ids(g).includes(ride))
  assert.ok(ids(g).includes(freight))
  const truck=ids(g).find(x=>x.startsWith('rail-trucks-'))
  assert.ok(truck)
  reject(g,{campaign:'train-'+id+'-D3607'})
  reject(g,{rail:{pieces:[id],path:['D3604']}})
  const replay=load(t,g.save())
  assert.deepEqual(ids(replay),ids(g))
  const events=play(replay,{campaign:ride})
  assert.ok(events.some(e=>e.railed?.to==='D3605'))
  assert.equal(read(replay).pieces[id].location.hex,'D3605')
  assert.deepEqual(replay.state.logistics.axis.troops,['east'])
  const logged=JSON.parse(replay.save()).sandfront.actions.at(-1)
  assert.deepEqual(logged.slice(1),['axis','axis-rail',ride])
  const resumed=load(t,replay.save())
  assert.equal(resumed.save()===replay.save(),true)
  assert.deepEqual(ids(resumed),ids(replay))
  reject(resumed,{campaign:ride})
  assert.ok(!ids(replay).includes(freight))
  assert.ok(!ids(replay).includes(truck))
  reject(replay,{campaign:ride})
  const wagons=load(t,g.save())
  play(wagons,{campaign:truck})
  assert.deepEqual(wagons.state.logistics.axis.troops,['east'])
  assert.ok(!ids(wagons).includes(ride))
  const ai=LandOrders.candidates(g,view)[0].order
  assert.ok(ai.campaign.startsWith('rail-D3602-D3603-'))
  play(g,ai)
  assert.ok(g.state.logistics.axis.hauled>0)
  assert.ok(!ids(g).includes(ride))
  reject(g,ai)
  if(g.current?.phase==='axis-rail')play(g,{campaign:'end'})
  assert.ok(!g.state.queue.some(q=>q.phase==='axis-rail'))
  reject(g,{campaign:ride})
})

test('§54.43 buying rolling stock can enable a train during the naval window',t=>{
  const s=position(t)
  s.sandfront.logistics.axis.rolling.D3604=600
  const g=nextConvoys(t,s)
  reject(g,{campaign:ride})
  play(g,{campaign:'rolling-stock-D3602'})
  assert.ok(ids(g).includes(ride))
})

test('R-072 missing from a pre-switch save retains truck convoy timing',t=>{
  const s=position(t)
  delete s.ruleset['R-072']
  const g=load(t,s)
  const migrated=JSON.parse(g.save())
  // A migrated save must remain byte-compatible with the historical format.
  assert.deepEqual(migrated.ruleset,s.ruleset)
  assert.deepEqual(migrated.sandfront.actions,s.sandfront.actions)
  assert.deepEqual(migrated.log,s.log)
  const copy=load(t,g.save())
  assert.equal(copy.save()===g.save(),true)
  play(g,'pass')
  assert.equal(read(g).clock.phase,'rail')
  play(g,{rail:{pieces:[id],path:['D3604','D3605']}})
  assert.equal(read(g).pieces[id].location.hex,'D3605')
  play(copy,'pass')
  play(copy,{rail:{pieces:[id],path:['D3604','D3605']}})
  assert.equal(copy.save()===g.save(),true)
})

test('§54.43 no extra freight, truck or unit orders in stages one, two or three',t=>{
  const base=position(t)
  for(const stage of [1,2,3]){
    const s=structuredClone(base)
    s.clock.stage=stage
    // Enter the native logistics window, as a player returning to a save.
    s.sandfront.queue=[{phase:'convoy',turn:s.clock.game_turn,stage,side:'axis',lastSide:true,started:true}]
    const g=load(t,s)
    assert.ok(!ids(g).some(x=>/^(rail-|rolling-stock-|train-)/.test(x)))
    reject(g,{campaign:freight})
    reject(g,{campaign:ride})
    s.ruleset['R-072']=1
    const legacy=load(t,s)
    assert.ok(ids(legacy).includes(freight))
    assert.ok(ids(legacy).some(x=>x.startsWith('rail-trucks-')))
  }
})

test('§54.43 wrong side and duplicate naval windows are rejected on reload',t=>{
  const g=nextConvoys(t,position(t))
  const s=JSON.parse(g.save()),q=s.sandfront.queue
  q[0].side='cw'
  assert.throws(()=>Game.load(JSON.stringify(s)),/Invalid Axis railway/)
  q[0].side='axis'
  const finished=g.save()
  play(g,{campaign:'end'})
  const duplicate=JSON.parse(g.save())
  duplicate.sandfront.queue=JSON.parse(finished).sandfront.queue
  assert.throws(()=>Game.load(JSON.stringify(duplicate)),/already closed/)
  q.push({...q[0],started:false})
  assert.throws(()=>Game.load(JSON.stringify(s)),/Invalid Axis railway/)
})
