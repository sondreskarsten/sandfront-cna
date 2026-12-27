import assert from 'node:assert/strict'
import {test} from 'node:test'
import {readFileSync} from 'node:fs'
import {Game,LandOrders} from '../land-runtime.mjs'
import {issue,reopen,roundTrip,view} from './video-tools.mjs'

const table=f=>JSON.parse(readFileSync(new URL('../vendor/cna/data/tables/'+f+'.json',import.meta.url))).rows
const valiant='ship:cw:valiant'
const queen='ship:cw:queen-elizabeth'
const barham='ship:cw:barham'

function organisation(){
  const g=Game.newGame('campaign-game',5n)
  try {
    LandOrders.deploy(g)
    issue(g,'axis',{'declare-initiative':{player_a:'axis'}})
    assert.equal(view(g).clock.phase,'organisation')
    return JSON.parse(g.save())
  } finally {g.free()}
}
function dated(t,state,game_turn,stage){
  const copy=structuredClone(state)
  Object.assign(copy.clock,{game_turn,stage})
  return reopen(t,JSON.stringify(copy))
}

function enterFleet(g){
  issue(g,'axis','pass')
  issue(g,'cw','pass')
  if(view(g).pending?.['fleet-strike'])issue(g,'axis','pass')
  const v=view(g)
  assert.equal(v.clock.phase,'cw-fleet')
  assert.equal(v.to_act,'cw')
}

function reject(g,side,order,rule){
  const saved=g.save()
  const result=JSON.parse(g.apply(side,JSON.stringify(order)))
  assert.ok(result.illegal,JSON.stringify(result))
  if(rule)assert.equal(result.illegal.case,rule)
  assert.ok(saved===g.save())
}

test('3:48:58–3:49:30 | first July eligibility, seven-stage lead, single raid and Axis allocation',t=>{
  // Controlled native Land Game. Move only the date between organization
  // snapshots. The no-air rules resolve this event at fleet close.
  const start=organisation(),plan='plan-chariot-raid'
  const tooSoon=dated(t,start,36,2)
  reject(tooSoon,'axis',plan,'30.41')
  const july=dated(t,start,36,3)
  const event=issue(july,'axis',plan)
  assert.ok(event.some(e=>e['chariot-raid-planned']))
  reject(july,'axis',plan,'30.41')
  const planned=JSON.parse(july.save())
  assert.deepEqual(planned.chariot_raid.axis,{game_turn:36,stage:3})
  const early=dated(t,planned,38,3)
  enterFleet(early)
  assert.ok(!issue(early,'cw','pass').some(e=>e['chariot-raid']))
  assert.ok(!JSON.parse(early.save()).chariot_raid.axis.made)
  const due=dated(t,planned,39,1)
  enterFleet(due)
  assert.deepEqual(view(due).pieces[valiant].location,{port:'alexandria'})
  const raid=issue(due,'cw','pass').find(e=>e['chariot-raid'])['chariot-raid']
  const bands=table('chariot-raid')
  assert.deepEqual([1,2,3,4,5,6].map(n=>bands.find(b=>n>=b.die.from&&n<=b.die.to).damage_dice),[3,2,2,1,1,0])
  assert.deepEqual(raid,{roll:1,dice:3,damage:12})
  assert.equal(view(due).pending['harbour-damage'].points,12)
  const spread=hits=>({'spread-harbour-damage':{hits}})
  reject(due,'axis',spread({[valiant]:7,[queen]:5}),'30.46')
  reject(due,'axis',spread({[valiant]:5,[queen]:5}),'30.46')
  const hits={[valiant]:5,[queen]:5,[barham]:2}
  const resolution=issue(due,'axis',spread(hits))
  assert.deepEqual(resolution.find(e=>e['harbour-damaged'])['harbour-damaged'].hits,hits)
  const after=JSON.parse(due.save())
  assert.ok(after.chariot_raid.axis.made)
  for(const [ship,amount] of Object.entries(hits))assert.equal(after.fleet[ship].damage,amount)
  roundTrip(due)
})

test('3:40:13–3:41:59 | six consecutive repair stages restore one gun point, a crippled ship remains in port at half',t=>{
  const bb=table('cw-fleet-schedule').find(s=>s.ship==='valiant')
  assert.deepEqual([bb.gun_rating,bb.aa_rating],[6,12])
  const g=dated(t,organisation(),39,1)
  enterFleet(g)
  const start=JSON.parse(g.save())
  const record=start.fleet[valiant]
  Object.assign(record,{damage:4,crippled:true,repairing:0})
  const station={station:{ship:valiant,hex:'C4807'}}
  // Reuse only the fleet phase window, carrying the actual saved ship
  // record across twelve unopposed stages. No other operations are simulated.
  for(let i=0;i<12;i++){
    const ship=dated(t,start,39+Math.floor(i/3),1+i%3)
    reject(ship,'cw',station)
    const repairs=issue(ship,'cw','pass').filter(e=>e['ship-repaired'])
    const guns=2+Math.floor((i+1)/6)
    assert.deepEqual(repairs,(i+1)%6===0?[{'ship-repaired':{ship:valiant,guns}}]:[])
    const restored=JSON.parse(ship.save()).fleet[valiant]
    assert.equal(restored.damage,6-guns)
    assert.equal(!!restored.crippled,guns<=3)
    assert.equal(restored.repairing??0,(i+1)%6)
    start.fleet[valiant]=restored
    if(guns===4)roundTrip(ship)
  }
  const free=dated(t,start,43,1)
  issue(free,'cw',station)
  assert.equal(view(free).pieces[valiant].location.hex,'C4807')
})

test('3:41:59 | the fleet menu, preview, order and reloaded station agree at the western limit',t=>{
  const g=dated(t,organisation(),39,1)
  enterFleet(g)
  const v=view(g), options=v.station_options
  const order=hex=>({station:{ship:valiant,hex}})
  assert.ok(options.ships.includes(valiant))
  assert.equal(new Set(options.hexes).size,295)
  for(const hex of ['B5729','B5829','B5830','C4131']){
    assert.ok(options.hexes.includes(hex),hex)
    assert.ok(JSON.parse(g.preview('cw',JSON.stringify(order(hex)))).ok,hex)
  }
  for(const [hex,rule] of [['B5828','30.15'],['E1730','30.1x']]){
    assert.ok(!options.hexes.includes(hex))
    const save=g.save()
    assert.equal(JSON.parse(g.preview('cw',JSON.stringify(order(hex)))).illegal.case,rule)
    reject(g,'cw',order(hex),rule)
    assert.ok(save===g.save())
  }
  issue(g,'cw',order('B5829'))
  assert.equal(view(g).pieces[valiant].location.hex,'B5829')
  roundTrip(g)
})
