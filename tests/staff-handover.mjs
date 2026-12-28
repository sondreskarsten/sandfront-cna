// Node 24. The browser's pinned combined engine, solo settings and automatic
// deployment. Supply an empty STAFF_HANDOVER_SAVES directory to save prompts.
import assert from 'node:assert/strict'
import {test} from 'node:test'
import {mkdirSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {Game,LandOrders,LandBatch} from '../land-runtime.mjs'
import {suggestedLosses,emptyFieldOrder,localCommand,pendingPlacement} from '../land/src/local-command.ts'
import {view,issue} from './video-tools.mjs'

const exported=new Set()
function capture(g,v){
  const dir=process.env.STAFF_HANDOVER_SAVES
  const name=v.to_act+(pendingPlacement(v)?'-held':'')
  if(!dir||exported.has(name))return
  mkdirSync(dir,{recursive:true})
  writeFileSync(join(dir,name+'.json'),g.save(),{flag:'wx'})
  exported.add(name)
}

function launch(side){
  const config=localCommand(side,true)
  assert.equal(config.seats[side],'human')
  assert.equal(config.seats[side==='cw'?'axis':'cw'],'bot')
  assert.equal(config.staff[side],true)
  const g=Game.combinedWithReadings('grazianis-offensive',7n,true,{F118:false,F122:false,F136:false})
  try{
    const deployed=LandBatch.deploy(g)
    assert.equal(deployed.count,38)
    return deployed.save
  }finally{g.free()}
}

// The maintenance condition in App.svelte, using the two TowPanel filters.
function maintenance(v){
  const actor=v.to_act
  return v.clock.phase==='repair'&&!v.pending&&!v.support&&!pendingPlacement(v)
    &&!v.tripoli_tows?.some(t=>t.stage===0)
    &&!Object.values(v.pieces).some(p=>p.side===actor&&p.kind==='workshop'&&p.location?.hex)
    &&![v.destroyed_tanks,v.broken_down].some(stock=>Object.values(stock??{})
      .some(rows=>rows.some(w=>w.side===actor&&w.points>(w.towed??0))))
}

function trial(g,fn){
  const copy=g.fork()
  try{return fn(copy)}finally{copy.free()}
}

// The first answer can leave another loss choice pending on the same dice.
// Finish the complete chain before comparing the resulting field and stores.
function settle(g,order){
  return trial(g,q=>{
    const events=[]
    let v=view(q)
    for(let i=0;i<32&&v.pending?.losses;i++){
      events.push(...issue(q,v.to_act,i?'pass':order))
      v=view(q)
    }
    assert.ok(!v.pending?.losses)
    const state=JSON.parse(q.save())
    delete state.log // the actual answers, "pass" and "take-losses", differ
    return {events,state}
  })
}

function loss(g,v,options,stats){
  const ask=v.pending.losses.ask
  assert.equal(ask.side,v.to_act)
  assert.ok(ask.options.length&&ask.usual.length&&ask.needed>0)
  assert.equal(options[0].order,'pass')
  capture(g,v)
  const held=pendingPlacement(v)
  const proposed=suggestedLosses(v)
  assert.deepEqual(proposed,held?null:ask.usual)
  if(proposed){
    const check=JSON.parse(g.preview(v.to_act,JSON.stringify({'take-losses':{losses:proposed}})))
    // Completing a held fight may conceal the dice even for a legal answer.
    assert.ok(check.ok||check.hidden==='dice',JSON.stringify(check))
  }
  stats[held?'held':'eligible']++
  const before=g.save()
  const normal=settle(g,'pass')
  const explicit=settle(g,{'take-losses':{losses:ask.usual}})
  assert.deepEqual(normal.events,explicit.events)
  assert.ok(JSON.stringify(normal.state)===JSON.stringify(explicit.state),'Losses diverged beyond the order record')
  // Keep manual control available. A legal alternative changes casualties.
  if(v.to_act==='cw'&&stats[held?'held':'eligible']===1){
    const other=options.find(o=>o.order?.['take-losses']&&
      JSON.stringify(o.order['take-losses'].losses)!==JSON.stringify(ask.usual))
    assert.ok(other)
    const branch=settle(g,other.order)
    assert.ok(JSON.stringify(normal.state.pieces)!==JSON.stringify(branch.state.pieces))
    if(held){
      assert.equal(v.fresh_prisoners.cw.C3821,40)
      const march={'march-prisoners':{from:'C3821',path:['C3721'],points:1}}
      // The placement field can be present while a held loss still takes precedence.
      assert.equal(trial(g,q=>JSON.parse(q.apply('cw',JSON.stringify(march)))).illegal.case,'15.83')
    }
  }
  assert.ok(g.save()===before,'A branch changed the live battle')
}

function reserve(g,v){
  assert.ok(!Object.values(v.pieces).some(p=>p.side===v.to_act&&p.reserve))
  for(const order of ['pass','end-segment']){
    trial(g,q=>{
      issue(q,v.to_act,order)
      const next=view(q)
      if(order==='pass')assert.equal(next.clock.phase,'truck-convoy')
      else{
        assert.equal(next.clock.phase,'movement-combat')
        assert.ok(next.clock.segment==='movement'||next.pending?.['declare-zoc'])
      }
    })
  }
}

// Issue a real crew movement on the last support prompt after deliveries,
// then try the identical command at the following land prompt.
function crewMovement(g,v){
  const id=v.support.commands.find(c=>c.id.startsWith('crew.')).id
  const campaign={campaign:id}
  const {pieces,to}=trial(g,q=>issue(q,v.to_act,campaign)).find(e=>e.moved).moved
  assert.equal(v.pieces[pieces[0]].kind,'ground-support')
  return {campaign,move:{move:{pieces,path:[to]}}}
}

function convoy(g,v,options,crew){
  const side=v.to_act
  assert.equal(v.modules.abstract_supply,false)
  for(const [order,rule] of [[crew.campaign,'48.0'],[crew.move,'8.1x']]){
    const r=trial(g,q=>JSON.parse(q.apply(side,JSON.stringify(order))))
    assert.equal(r.illegal?.case,rule)
  }
  if(options[0].order?.['detail-guards']){
    const escaped=trial(g,q=>issue(q,side,'pass')).map(e=>e['prisoners-escaped']).filter(Boolean)
    // C3922 charges four required points for the seven-point gun on new starts.
    const axisPrisoners=v.modules.capture_by_damage?2:4
    assert.equal(escaped.reduce((n,e)=>n+e.rejoined,0),side==='axis'?axisPrisoners:31)
  }
  if(side==='axis'&&v.clock.stage===3){
    assert.equal(v.prisoners?.axis,undefined)
    assert.deepEqual(options.map(o=>o.order),['pass'])
    const piece='unit:it:1-saharan-libyan-bn',points=1
    const toe=v.pieces[piece].toe
    trial(g,q=>{
      issue(q,side,{'detail-guards':{piece,points}})
      assert.equal(view(q).pieces[piece].toe,toe-1)
      issue(q,side,{'release-guards':{piece,points}})
      assert.equal(view(q).pieces[piece].toe,toe)
    })
  }
}

// Probe every type of stop for which the commander only suggests Pass.
function passOnly(g,v,key){
  const side=v.to_act
  if(key==='organisation'){
    trial(g,q=>issue(q,side,{detach:{piece:'unit:it:1-saharan-libyan-bn'}}))
  }else if(key==='repair'){
    const tow=side==='axis'
      ?{hex:'C3419',weapon:'M11/39',points:1,path:['C3418']}
      :{hex:'C3520',weapon:'captured artillery',points:1,path:['C3521']}
    trial(g,q=>issue(q,side,{tow}))
  }else if(key==='reaction'){
    const ids=v.pending.reaction.eligible
    assert.ok(ids.length>0&&ids.length<=3)
    const summary={units:ids.length,empty:0,routes:0,errors:[],fresh:pendingPlacement(v),
      raids:v.raids?.length??0,returnOptions:v.rommel_return_options?.length??0}
    // Exhaust the nonempty groups in this small offer. Keep refused
    // queries separate from successful queries with zero destinations.
    for(let mask=1;mask<2**ids.length;mask++){
      const pieces=ids.filter((_,i)=>mask&(1<<i))
      const res=JSON.parse(g.reachable(side,JSON.stringify(pieces),'react'))
      if(res.illegal)summary.errors.push(res.illegal.case)
      else if(res.ok.length)summary.routes+=res.ok.length
      else summary.empty++
    }
    return summary
  }else if(key==='forced-retreat'){
    const ids=v.pending[key].pieces
    assert.deepEqual(JSON.parse(g.reachable(side,JSON.stringify(ids),key)).ok,[])
    const e=trial(g,q=>issue(q,side,'pass'))
    assert.ok(e.some(x=>x.losses?.piece==='unit:cw:3-rha'&&x.losses.points===1))
  }
}

const counters=()=>({stops:{},eligible:0,held:0,automatic:0,maintenance:0,empty:0,passOnly:{}})
test('Solo handovers through all three stages of Graziani turn 1',t=>{
  const start=launch('axis')
  assert.ok(start===launch('cw'),'Controller assignment changed deployment')
  const g=Game.load(start)
  t.after(()=>g.free())
  const tally={axis:counters(),cw:counters()},crews={}
  let skippedPatrols=0
  // Both solo runs have the same order stream when the human takes the
  // first suggestion. Check the acting side's real empty answers against
  // the bot before sharing a single execution between the two tallies.
  for(let ply=0;ply<800;ply++){
    const v=view(g)
    if(v.clock.game_turn!==1)break
    const actor=v.to_act, stats=tally[actor], stage=v.clock.stage
    const key=Object.keys(v.pending??{})[0]??v.clock.segment??v.clock.phase
    const sealed=v.pending?.sealed?JSON.parse(g.sealedOptions(actor)).ok:null
    const empty=v.support?null:emptyFieldOrder(v,sealed)
    const options=LandOrders.candidates(g,v)
    const order=options[0].order
    if(empty)assert.deepEqual(empty,order)
    if(v.support||maintenance(v)||empty){
      stats.automatic++
      if(empty)stats.empty++
      if(maintenance(v))stats.maintenance++
      if(v.support?.phase==='convoy'&&order.campaign==='end')crews[actor]=crewMovement(g,v)
    }else{
      const row=stats.stops[key]??=[0,0,0]
      row[stage-1]++
      if(options.length===1&&order==='pass'){
        stats.passOnly[key]=(stats.passOnly[key]??0)+1
        const reaction=passOnly(g,v,key)
        if(reaction)t.diagnostic('Reaction groups '+JSON.stringify(reaction))
      }
      if(key!=='losses')assert.equal(suggestedLosses(v),null)
      if(key==='losses')loss(g,v,options,stats)
      if(key==='reserve-release')reserve(g,v)
      if(key==='truck-convoy')convoy(g,v,options,crews[actor])
    }
    const result=JSON.parse(g.apply(actor,JSON.stringify(order)))
    assert.ok(result.ok,JSON.stringify(result.illegal))
    skippedPatrols+=result.ok.filter(e=>e['phase-skipped']?.clock.phase==='patrol').length
  }
  const final=view(g)
  assert.deepEqual([final.clock.game_turn,final.clock.stage],[2,1])
  for(const [side,x] of Object.entries(tally)){
    const n=Object.values(x.stops).flat().reduce((a,b)=>a+b,0)
    t.diagnostic(side+' '+JSON.stringify({...x,total:n}))
    assert.deepEqual([n,x.eligible,x.held,x.automatic],side==='axis'?[100,5,0,57]:[84,3,2,63])
    assert.deepEqual(x.passOnly,side==='axis'
      ?{organisation:3,'truck-convoy':3,repair:3}
      :{'truck-convoy':3,repair:3,reaction:3,'forced-retreat':1})
    assert.deepEqual(x.stops['reserve-release'],[1,1,1])
    assert.deepEqual(x.stops['truck-convoy'],side==='axis'?[2,1,1]:[1,2,1])
    assert.equal(x.stops.patrol,undefined)
  }
  assert.equal(skippedPatrols,6)
})
