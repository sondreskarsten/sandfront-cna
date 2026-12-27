import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Game,LandOrders} from '../land-runtime.mjs'
import {issue,reopen,roundTrip,view} from './video-tools.mjs'

// The roster, withdrawal rows and deadlines are native. The clock, losses
// and the location of 5 Indian are controlled to isolate the boundary.
function setup(turn,stage){
  const g=Game.newGame('campaign-game',7n)
  try{
    LandOrders.deploy(g)
    const s=JSON.parse(g.save())
    Object.assign(s.clock,{game_turn:turn,stage})
    return s
  }finally{g.free()}
}
function open(t,s){
  const g=reopen(t,JSON.stringify(s))
  issue(g,view(g).to_act,{'declare-initiative':{player_a:'cw'}})
  return g
}
function next(g,v){
  if(v.pending?.['declare-zoc'])return {'declare-zoc':{exerting:[]}}
  if(v.clock.segment==='movement')return 'end-segment'
  if(v.pending?.sealed?.step==='gun-positions')return {'gun-positions':{forward:[]}}
  if(v.pending?.sealed?.step==='barrage')return {barrage:{fires:[]}}
  if(v.pending?.sealed?.step==='assign-forces')
    return LandOrders.candidates(g,v).find(o=>o.order['assign-forces']).order
  if(v.clock.segment==='close-assault'&&!v.pending){
    const orders=LandOrders.candidates(g,v)
    return (orders.find(o=>o.order==='pass')||orders.find(o=>o.order.assault)).order
  }
  return 'pass'
}
function close(g){
  const stage=view(g).clock.stage,events=[]
  for(let i=0;i<48;i++){
    const v=view(g)
    if(v.clock.stage!==stage){
      assert.ok(!events.some(e=>e['withdrawal-substituted']))
      return events.filter(e=>e.withdrawn||e['withdrawal-failed'])
    }
    events.push(...issue(g,v.to_act,next(g,v)))
  }
  assert.fail('The withdrawal deadline was never reached')
}

test('3:16:57–3:17:18 | 5 Indian needs 9/12 at a base to leave and return',t=>{
  const s=setup(13,3),id=['unit:cw:5-in-hq','unit:cw:1-rfslr','unit:cw:3-1-pjb']
  // One battalion was lost before the deadline. The other two have
  // six strength points apiece when full. Their HQ has none.
  s.pieces['unit:cw:4-6-rajrf'].location='eliminated'
  s.pieces[id[0]].attached_to=null
  assert.deepEqual(id.map(key=>s.pieces[key].toe),[0,6,6])
  s.pieces[id[2]].toe=5
  for(const [hex,total,reason] of [
    ['E1730',9],['E3613',9],['E1730',8,'under 75 % of its TOE'],['E1430',9,'not in Cairo or Alexandria']
  ]){
    for(const key of id)s.pieces[key].location={hex}
    s.pieces[id[1]].toe=total-5
    const g=open(t,s)
    const events=close(g)
    const end=JSON.parse(g.save())
    assert.deepEqual([end.clock.game_turn,end.clock.stage],[14,1])
    const pieces=[...id].sort()
    if(!reason){
      assert.deepEqual(events,[{withdrawn:{pieces,motorisation:10}}])
      for(const key of id)assert.ok(end.withdrawn[key])
    }else{
      assert.deepEqual(events,[{'withdrawal-failed':{pieces,reason}}])
      for(const key of id){
        assert.equal(end.pieces[key].location,'eliminated')
        assert.ok(!end.withdrawn?.[key])
      }
    }
    roundTrip(g)
    // Skip to the printed return of 4 Indian, including its 5th brigade.
    // Only the date changes. The actual GT13 withdrawal record is retained.
    Object.assign(end.clock,{game_turn:28,stage:3})
    const back=open(t,end)
    for(let i=0;i<2;i++){
      const v=view(back)
      assert.equal(v.clock.phase,'organisation')
      issue(back,v.to_act,'pass')
    }
    const restored=view(back)
    assert.equal(restored.clock.phase,'cw-fleet')
    for(const key of id)assert.deepEqual(restored.pieces[key].location,reason?'eliminated':{hex:'E1730'})
  }
})

function ranked(t){
  const s=setup(97,2)
  const option=view(open(t,s)).withdrawal_pick_options[0]
  assert.deepEqual([option.fills,option.count],['infantry-battalion',3])
  const units=['1-a-s','1-wlch','18-nz','19-nz'].map(name=>'unit:cw:'+name)
  for(const key of units)assert.ok(option.candidates.includes(key))
  for(const key of option.candidates)s.pieces[key].toe=1
  units.forEach((key,i)=>{s.pieces[key].toe=4-i})
  return {s,units,fills:option.fills}
}
function pick(t,s,fills,pieces){
  const g=open(t,s)
  const events=issue(g,'cw',{'pick-withdrawal':{fills,pieces}})
  assert.deepEqual(events[0],{'withdrawal-picked':{fills,pieces}})
  roundTrip(g)
  const end=close(g)
  assert.equal(end.reduce((sum,e)=>sum+(e.withdrawn?.motorisation||0),0),21)
  assert.deepEqual([view(g).clock.game_turn,view(g).clock.stage],[97,3])
  return end
}

test('§20.82 | all six orderings of the strongest three leave on GT97.2',t=>{
  const {s,units,fills}=ranked(t)
  for(const order of [[0,1,2],[0,2,1],[1,0,2],[1,2,0],[2,0,1],[2,1,0]]){
    const events=pick(t,s,fills,order.map(i=>units[i]))
    assert.deepEqual(events.map(e=>e.withdrawn?.pieces[0]).sort(),units.slice(0,3).sort(),order.join(','))
  }
})

test('§20.82 | a one-point pick fails when a stronger unselected battalion remains',t=>{
  const {s,units,fills}=ranked(t)
  const events=pick(t,s,fills,[units[3],units[1],units[0]])
  assert.deepEqual(events.filter(e=>e.withdrawn).map(e=>e.withdrawn.pieces[0]).sort(),units.slice(0,2).sort())
  assert.deepEqual(events.find(e=>e['withdrawal-failed'])?.['withdrawal-failed']?.pieces,[units[3]])
})
