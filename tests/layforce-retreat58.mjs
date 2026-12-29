import test from 'node:test'
import assert from 'node:assert/strict'
import {Game,LandOrders} from '../land-runtime.mjs'
import {Game as Native} from '../land/src/pkg/cna_web.js'
import {issue,roundTrip,view} from './video-tools.mjs'

const unit='unit:cw:a',crew='unit:cw:sgsu-1',ship='ship:cw:airedale'
const coast='C4021',home='E3714'
const retreat=g=>view(g).pending?.['forced-retreat']
const routes=(g,ids)=>JSON.parse(g.reachable('cw',JSON.stringify(ids),'forced-retreat')).ok
const back=(g,ids)=>routes(g,ids).find(r=>r.hex===home)

// Exercise the checked-in native engine, skipping unrelated Combined staff
// windows. Open the actual GT19.2 arrivals and isolate the berth requirement.
// Both retreats come from the combat sequence. The rolls, initiative and
// position of the support unit are controlled for the two branches.
function native(s,run){
  s.sandfront.queue=[]
  const g=Native.load(JSON.stringify(s))
  try{
    run(g)
    return JSON.parse(g.save())
  }finally{g.free()}
}

function landed(exerting){
  const start=Game.combinedGame('campaign-game',7n)
  let s
  try{
    LandOrders.deploy(start)
    s=JSON.parse(start.save())
  }finally{start.free()}
  Object.assign(s.clock,{game_turn:19,stage:2})
  s=native(s,g=>issue(g,s.initiative,{'declare-initiative':{player_a:'cw'}}))
  for(const seat of ['cw','axis'])s=native(s,g=>issue(g,seat,'pass'))
  assert.equal(s.clock.phase,'cw-fleet')
  assert.equal(s.theatre.berthed[unit],1)
  s.theatre.berthed[unit]=4
  s=native(s,g=>{
    issue(g,'cw',{station:{ship,hex:coast}})
    issue(g,'cw',{embark:{ship,piece:unit}})
    issue(g,'cw','pass')
  })
  s=native(s,g=>{
    issue(g,'cw','pass')
    issue(g,'axis',{'declare-zoc':{exerting}})
    assert.equal(g.commandoLanding(unit,coast),12)
    g.resolveSupport(JSON.stringify([{kind:'land-commandos',piece:unit,hex:coast,amount:1}]))
  })
  for(const id of [unit,ship,crew])assert.equal(s.pieces[id].location.hex,coast)
  assert.equal(s.fleet[ship].at_sea,1)
  return s
}

function assign(g,first,second){
  issue(g,first,'end-segment')
  for(const seat of [first,second])issue(g,seat,{'gun-positions':{forward:[]}})
  for(const seat of [first,second])issue(g,seat,{barrage:{fires:[]}})
  issue(g,second,'pass')
}

function returned(g){
  const s=JSON.parse(g.save())
  assert.equal(s.pieces[unit].location.hex,home)
  assert.equal(s.pieces[ship].location.port,'alexandria')
  assert.deepEqual([s.fleet[ship].at_sea,s.fleet[ship].owed],[0,2])
  roundTrip(g)
}

test('§27.77 | A rolled coastal defeat offers the whole land stack a ship home',t=>{
  const s=landed([])
  s.pieces[crew].location={hex:home} // isolate the landing force
  s.clock.half='B' // resolve the Axis counterattack after the CW landing
  const assignments=['unit:it:viii-libyan-bn','unit:it:ix-libyan-bn'].map(piece=>({
    piece,anti_armour:[],close_assault:[{target:coast,points:5}]
  }))
  const staged=native(s,g=>{
    assign(g,'axis','cw')
    issue(g,'axis',{'assign-forces':{assignments}})
    issue(g,'cw',{'assign-forces':{assignments:[]}})
  })
  staged.rng={seed:2,draws:0}
  const fight=native(staged,g=>{
    const events=issue(g,'axis',{assault:{target:coast}})
    const {attacker,defender}=events.find(e=>e.assault).assault
    assert.deepEqual([attacker.reading,defender.reading,defender.retreat],[66,33,1])
  })
  const g=Game.load(JSON.stringify(fight))
  t.after(()=>g.free())
  assert.equal(retreat(g).reason,'assault-result')
  assert.deepEqual(retreat(g).pieces,[unit])
  const route=back(g,retreat(g).pieces)
  assert.ok(route,'Layforce can embark with the whole land stack selected')
  assert.deepEqual([route.cp,route.short,route.fuel],[0,0,0])
  const choice=LandOrders.candidates(g,view(g))[0].order
  assert.deepEqual(choice.retreat.path,[home])
  issue(g,'cw',choice)
  assert.equal(retreat(g),undefined)
  returned(g)
})

test('§9.35 and §10.36 | Boarding leaves the crew to retreat before Reserve Release',t=>{
  const s=landed(['C4020'])
  const fight=native(s,g=>{
    assign(g,'cw','axis')
    for(const seat of ['cw','axis'])issue(g,seat,{'assign-forces':{assignments:[]}})
  })
  const g=Game.load(JSON.stringify(fight))
  t.after(()=>g.free())
  assert.equal(retreat(g).reason,'must-attack')
  assert.deepEqual(retreat(g).pieces,[unit,crew])
  assert.equal(back(g,[unit,crew]),undefined)
  const {path}=back(g,[unit])
  const events=issue(g,'cw',{retreat:{pieces:[unit],path}})
  assert.ok(!events.some(e=>e['phase-started']))
  assert.equal(view(g).clock.segment,'close-assault')
  assert.deepEqual(retreat(g).pieces,[crew])
  returned(g)
  const next=Game.load(g.save())
  t.after(()=>next.free())
  const order=LandOrders.candidates(next,view(next))[0].order
  issue(next,'cw',order)
  assert.equal(view(next).pieces[crew].location.hex,order.retreat.path.at(-1))
  assert.equal(view(next).clock.segment,'reserve-release')
  assert.equal(retreat(next),undefined)
  returned(next)
})
