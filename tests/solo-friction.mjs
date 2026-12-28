// Node 24. Real Combined orders through two stages, using the first suggestion
// at human prompts. Set SOLO_FRICTION_SAVES to a new directory for live fixtures.
import assert from 'node:assert/strict'
import {test} from 'node:test'
import {mkdirSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {Game,LandBatch,LandOrders} from '../land-runtime.mjs'
import {localCommand,pendingPlacement,suggestedLosses,emptyFieldOrder} from '../land/src/local-command.ts'
import {quietAssaultEnd} from '../land/src/completed-assault.ts'
import {checkMovementExit,movementExit} from '../land/src/movement-exit.ts'
import {emptyReaction} from '../land/src/empty-reaction.ts'
import {view} from './video-tools.mjs'

const exported=new Set()
function capture(game,key){
  const dir=process.env.SOLO_FRICTION_SAVES
  if(!dir||exported.has(key))return
  mkdirSync(dir,{recursive:true})
  writeFileSync(join(dir,key+'.json'),game.save(),{flag:'wx'})
  exported.add(key)
}

function launch(slug='grazianis-offensive'){
  const raw=Game.combinedWithReadings(slug,7n,true,{F118:false,F122:false,F136:false})
  try{return LandBatch.deploy(raw)}finally{raw.free()}
}

// The same field-repair filters as App.svelte and TowPanel.svelte.
function maintenance(v){
  const side=v.to_act
  return v.clock.phase==='repair'&&!v.pending&&!v.support&&!pendingPlacement(v)
    &&!v.tripoli_tows?.some(t=>t.stage===0)
    &&!Object.values(v.pieces).some(p=>p.side===side&&p.kind==='workshop'&&p.location?.hex)
    &&![v.destroyed_tanks,v.broken_down].some(stock=>Object.values(stock??{})
      .some(rows=>rows.some(w=>w.side===side&&w.points>(w.towed??0))))
}

// Compare both solo perspectives on one sequence. Each automatic answer
// must match the bot's actual order. A different one requires separate runs.
function delegated(g,v,order){
  const side=v.to_act,settings=localCommand(side,true)
  assert.equal(settings.seats[side],'human')
  assert.equal(settings.seats[side==='axis'?'cw':'axis'],'bot')
  if(settings.staff[side]&&(v.support||maintenance(v)))return 'staff'
  const sealed=v.pending?.sealed?JSON.parse(g.sealedOptions(side)).ok:null
  const empty=emptyFieldOrder(v,sealed)
  if(empty){
    assert.deepEqual(order,empty)
    return 'empty'
  }
  const losses=settings.autoLoss[side]&&suggestedLosses(v)
  if(losses){
    const response=JSON.parse(g.preview(side,JSON.stringify({'take-losses':{losses}})))
    assert.ok(response.ok||response.hidden==='dice')
    assert.equal(order,'pass')
    return 'loss'
  }
  if(v.pending?.reaction&&settings.skipEmptyReactions&&emptyReaction({game:g},v,settings.seats)){
    assert.equal(order,'pass')
    return 'reaction'
  }
  if(v.clock.segment==='close-assault'&&quietAssaultEnd({game:g},v,settings)){
    assert.equal(order,'pass')
    return 'closed'
  }
  return null
}

function play(game,side,order){
  const result=JSON.parse(game.apply(side,JSON.stringify(order)))
  assert.ok(result.ok,JSON.stringify(result.illegal))
}

// Compare actual fields, never order names, log entries or secret plans.
// Finish a pair of sealed replies with the same second answer on both forks.
// Resolve any further held loss choices with the ordinary allocation.
function branch(game,v,order,reply){
  const copy=game.fork()
  try{
    const next=JSON.parse(copy.apply(v.to_act,JSON.stringify(order)))
    if(next.illegal)return {illegal:next.illegal}
    assert.ok(next.ok)
    let w=view(copy)
    if(v.pending?.sealed&&w.pending?.sealed?.step===v.pending.sealed.step&&w.to_act!==v.to_act){
      reply??=LandOrders.candidates(copy,w)[0].order
      play(copy,w.to_act,reply)
      w=view(copy)
    }
    if(v.pending?.losses){
      for(let i=0;i<32&&w.pending?.losses;i++){
        play(copy,w.to_act,'pass')
        w=view(copy)
      }
      assert.ok(!w.pending?.losses)
    }
    const field=JSON.stringify([w.clock,w.pieces,w.combat,w.pending,w.field,w.fresh_prisoners,
      w.prisoners,w.guards,w.player_a,w.zoc,w.broken_down])
    return {reply,field,clock:w.clock}
  }finally{copy.free()}
}

function omitted(v){
  const axis=v.to_act==='axis'
  switch(v.clock.phase){
    case 'organisation': return {detach:{piece:'unit:it:1-saharan-libyan-bn'}}
    case 'truck-convoy': return {'detail-guards':{
      piece:axis?'unit:it:1-saharan-libyan-bn':'unit:cw:1-6-rajrf',points:1}}
    case 'repair': return {tow:axis
      ?{hex:'C3419',weapon:'M11/39',points:1,path:['C3418']}
      :{hex:'C3520',weapon:'captured artillery',points:1,path:['C3521']}}
    default: assert.fail('New single suggestion at '+v.clock.phase)
  }
}

const bump=(counts,key)=>{counts[key]=(counts[key]??0)+1}

test('Both Combined seats | movement has one legal exit but the field still offers real orders',async t=>{
  const start=launch()
  assert.equal(start.count,38)
  const g=Game.load(start.save)
  t.after(()=>g.free())
  const manual={},auto={},onlyPass={},movement={}
  let dice=0,placements=0,decisions=0
  for(;decisions<400;decisions++){
    const v=view(g),side=v.to_act,stage=v.clock.stage
    if(v.clock.game_turn!==1||stage>2)break
    const menu=LandOrders.candidates(g,v),order=menu[0].order
    const staff=delegated(g,v,order)
    if(staff)bump(auto,side+'-'+staff)
    else{
      const seat=side+stage
      bump(manual,seat)
      const first=branch(g,v,order)
      assert.ok(first.field)
      let others=menu.slice(1).map(o=>o.order)
      if(!others.length){
        assert.equal(order,'pass')
        capture(g,side+'-'+v.clock.phase)
        others=[omitted(v)]
        bump(onlyPass,v.clock.phase)
      }
      if(!v.pending&&v.clock.segment==='close-assault'&&!v.assaults_to_resolve.length){
        const from=Object.keys(v.fresh_prisoners[side])[0]
        const to=from[0]+String(Number(from.slice(1))+1)
        others=[{'march-prisoners':{from,path:[to],points:1}}]
        placements++
      }
      assert.ok(others.some(o=>{
        const other=branch(g,v,o,first.reply)
        return other.field&&other.field!==first.field
      }), 'No distinct field result at decision '+decisions)
      if(!v.pending&&v.clock.segment==='movement'){
        bump(movement,seat)
        const preview=async(s,o)=>JSON.parse(g.preview(s,JSON.stringify(o)))
        assert.equal(movementExit(await checkMovementExit(v,preview),v,preview),'combat')
        const refused=JSON.parse(g.preview(side,'"pass"'))
        const finish=JSON.parse(g.preview(side,'"end-segment"'))
        assert.equal(refused.illegal?.case,'11.0')
        assert.deepEqual(branch(g,v,'pass').illegal,refused.illegal)
        assert.ok(finish.ok||finish.hidden==='dice')
        assert.ok(branch(g,v,'end-segment').field)
        capture(g,side+'-contact')
        if(finish.hidden==='dice'){
          dice++
          capture(g,'contact-hidden')
        }
      }
    }
    play(g,side,order)
  }
  assert.deepEqual([view(g).clock.game_turn,view(g).clock.stage],[1,3])
  assert.equal(decisions,218)
  assert.deepEqual(auto,{'axis-staff':39,'cw-staff':46,'axis-loss':5,'cw-loss':3,'axis-closed':1})
  assert.deepEqual(manual,{axis1:36,cw1:31,axis2:32,cw2:25})
  assert.deepEqual(movement,{axis1:11,cw1:7,axis2:6,cw2:6})
  assert.deepEqual(onlyPass,{organisation:2,'truck-convoy':4,repair:4})
  assert.equal(dice,2)
  assert.equal(placements,3)
  t.diagnostic(JSON.stringify({decisions,auto,manual,movement,onlyPass,dice,placements}))
})

test('Rommel’s Arrival | no contact leaves two different movement exits',async t=>{
  const g=Game.load(launch('rommels-arrival').save)
  t.after(()=>g.free())
  for(let i=0;i<70;i++){
    const v=view(g),side=v.to_act
    if(!v.pending&&!v.support&&v.clock.segment==='movement'){
      assert.equal(side,'axis')
      assert.ok(JSON.parse(g.preview(side,'"pass"')).ok)
      const preview=async(s,o)=>JSON.parse(g.preview(s,JSON.stringify(o)))
      assert.equal(movementExit(await checkMovementExit(v,preview),v,preview),'open')
      capture(g,'clear')
      const pass=branch(g,v,'pass'),finish=branch(g,v,'end-segment')
      assert.equal(pass.clock.phase,'truck-convoy')
      assert.equal(finish.clock.segment,'reserve-release')
      return
    }
    play(g,side,LandOrders.candidates(g,v)[0].order)
  }
  assert.fail('Missing open movement window')
})
