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
    const trucks=load(t,s)
    assert.ok(ids(trucks).includes(freight))
    assert.ok(ids(trucks).some(x=>x.startsWith('rail-trucks-')))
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

// Jump to the end of a zero-CP stage and let the ordinary native clock
// settle rest. Keep the transport markers exactly as the window left them.
function restAfterRail(t,closed,expected){
  closed.sandfront.queue=[]
  closed.player_a='cw'
  Object.assign(closed.clock,{phase:'patrol',half:'B',segment:null})
  Object.assign(closed.pieces[id].cohesion,{level:-6,dp_tally:6})
  const g=load(t,closed)
  play(g,'pass')
  assert.equal(JSON.parse(g.save()).pieces[id].cohesion.level,expected)
}

test('F206 B clears the naval ride before operations on explicit and automatic close',t=>{
  for(const auto of [false,true]){
    const s=position(t)
    if(auto){
      const a=s.sandfront.logistics.axis
      delete a.dumps.D3602
      delete a.dumps.D3603
    }
    const g=nextConvoys(t,s)
    play(g,{campaign:ride})
    if(!auto){
      assert.equal(g.current.phase,'axis-rail')
      assert.ok(JSON.parse(g.save()).railed.includes(id))
      play(g,{campaign:'end'})
    }
    assert.notEqual(g.current?.phase,'axis-rail')
    const closed=JSON.parse(g.save())
    assert.equal(closed.pieces[id].cp_spent,0)
    assert.ok(!closed.railed?.includes(id))
    assert.ok(!closed.rail_runs?.length)
    assert.equal(load(t,g.save()).save()===g.save(),true)
    restAfterRail(t,closed,-1)
  }
})

test('F206 A runs troops with trucks and preserves the stage ride without reopening J',t=>{
  const s=position(t)
  s.ruleset['R-072']=1
  s.sandfront.queue=[{phase:'convoy',turn:57,stage:3,side:'axis',lastSide:true,started:true}]
  const a=s.sandfront.logistics.axis
  a.stage='57.3'
  a.applied['convoy/57.3']='opened'
  const g=load(t,s)
  assert.ok(ids(g).includes(ride))
  assert.ok(ids(g).includes(freight))
  play(g,{campaign:ride})
  assert.ok(!ids(g).includes(freight))
  reject(g,{campaign:ride})
  const again=load(t,g.save())
  assert.deepEqual(ids(again),ids(g))
  play(again,{campaign:'end'})
  assert.ok(JSON.parse(again.save()).railed.includes(id))
  restAfterRail(t,JSON.parse(again.save()),-6)
  play(again,'pass')
  assert.notEqual(read(again).clock.phase,'rail')
})

test('§54.31–33 freight reserves its direction only and shares the remaining tonnage by commodity',t=>{
  const s=position(t),a=s.sandfront.logistics.axis
  a.dumps.D3603.stores=20
  const truck=a.trucks.find(t=>!t.attached)
  truck.hex='D3603'
  const g=nextConvoys(t,s)
  play(g,{campaign:freight})
  const reverseTruck='rail-trucks-'+truck.id+'-D3602'
  assert.ok(ids(g).includes(reverseTruck))
  assert.ok(!ids(g).includes('rail-D3602-D3603-fuel'))
  const back=load(t,g.save())
  play(back,{campaign:reverseTruck})
  assert.ok(!ids(back).includes('rail-D3603-D3602-stores'))
  play(g,{campaign:'rail-D3603-D3602-stores'})
  assert.ok(!ids(g).includes(reverseTruck))
  const saved=JSON.parse(g.save())
  assert.deepEqual(saved.sandfront.logistics.axis.railLoads,{east:['ammo',200],west:['stores',20]})
  assert.equal(load(t,g.save()).save()===g.save(),true)
})

test('§54.32 a second same-kind shipment uses only remaining capacity after reload',t=>{
  const s=position(t),a=s.sandfront.logistics.axis
  a.rolling.D3604=300
  a.dumps.D3605={fuel:0,ammo:0,stores:0,water:0}
  a.dumps.D3603.ammo=45
  const g=nextConvoys(t,s)
  play(g,{campaign:freight})
  const replay=load(t,g.save())
  play(replay,{campaign:'rail-D3603-D3605-ammo'})
  const b=replay.state.logistics.axis
  assert.equal(b.dumps.D3605.ammo,25)
  assert.equal(b.dumps.D3603.ammo,70)
  assert.deepEqual(b.railLoads.east,['ammo',300])
  assert.ok(!ids(replay).includes('rail-D3603-D3605-ammo'))
})

const companies=['unit:de:13-oasis-koy','unit:de:2-oasis-koy','unit:de:5-oasis-koy']
const battalion='unit:de:i-104-schutzen-bn'
const train=(...roots)=>'train-'+roots.join('+')+'-D3605'
function atStation(s,roots){
  for(const root of roots)s.pieces[root].location={hex:'D3603'}
}

test('§54.44 one SP carries two half-point companies together or either alone',t=>{
  const s=position(t),[one,two,three]=companies
  atStation(s,[...companies,battalion])
  const g=nextConvoys(t,s)
  const pair=train(one,two),commands=read(g).support.commands
  const offer=commands.find(c=>c.id===pair)
  assert.deepEqual(offer?.riders,[one,two])
  const names=offer.riders.map(root=>read(g).pieces[root].name)
  assert.ok(names.every(Boolean))
  assert.equal(offer.title,names.join(' + ')+' · D3603 → D3605')
  assert.equal(commands.filter(c=>c.id===pair).length,1)
  for(const root of [...companies,battalion])assert.ok(ids(g).includes(train(root)))
  for(const bad of [train(two,one),train(one,one),train(one,two,three),train(one,battalion)]){
    assert.ok(!ids(g).includes(bad))
    reject(g,{campaign:bad})
  }
  const single=load(t,g.save())
  play(single,{campaign:train(one)})
  assert.equal(read(single).pieces[two].location.hex,'D3603')
  reject(single,{campaign:train(two)})
  const events=play(g,{campaign:pair})
  assert.deepEqual(events.find(e=>e.railed).railed.pieces,[one,two])
  const resumed=load(t,g.save())
  for(const root of [one,two])assert.equal(read(resumed).pieces[root].location.hex,'D3605')
  assert.equal(read(resumed).pieces[three].location.hex,'D3603')
  assert.deepEqual(resumed.state.logistics.axis.troops,['east'])
  reject(resumed,{campaign:pair})
  reject(resumed,{campaign:train(three)})
})

test('§8.75 a third company can ride at two SP but the train still caps at two SP',t=>{
  const s=position(t)
  atStation(s,[...companies,battalion])
  s.sandfront.logistics.axis.rolling.D3604=2700
  const g=nextConvoys(t,s)
  // Three companies cost 1.5 SP. With a full battalion the total is 2.5.
  assert.ok(ids(g).includes(train(...companies)))
  assert.ok(ids(g).includes(train(companies[0],companies[1],battalion)))
  reject(g,{campaign:train(...companies,battalion)})
  play(g,{campaign:train(...companies)})
  const v=read(g)
  for(const root of companies)assert.equal(v.pieces[root].location.hex,'D3605')
})

test('§19.4 a grouped train carries a local attachment exactly once',t=>{
  const s=position(t),company=companies[0]
  const hq='unit:de:21-pz-div-hq',attached='unit:de:155-arty-regt-hq'
  assert.equal(s.pieces[attached].attached_to,hq)
  atStation(s,[company,hq,attached])
  const g=nextConvoys(t,s),group=train(company,hq)
  assert.deepEqual(read(g).support.commands.find(c=>c.id===group)?.riders,[company,hq])
  reject(g,{campaign:train(attached)})
  const redundant=train(...[company,hq,attached].sort())
  reject(g,{campaign:redundant})
  // Bypass the controller shortlist to check the native guard itself.
  const before=g.save()
  for(const invalid of [redundant,train(hq,hq),train(hq,company)])
    assert.throws(()=>g.raw.campaignRecord('axis',invalid,false),/Invalid train formation/)
  assert.equal(g.save()===before,true)
  const events=play(g,{campaign:group})
  assert.deepEqual(events.find(e=>e.railed).railed.pieces.sort(),[company,hq,attached].sort())
  const v=read(g)
  for(const root of [company,hq,attached])assert.equal(v.pieces[root].location.hex,'D3605')
  assert.equal(v.pieces[attached].attached_to,hq)
})
