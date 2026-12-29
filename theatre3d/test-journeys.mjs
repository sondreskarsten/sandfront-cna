// A journey is an origin, a destination and progress. It never has a place between them.
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {Game,LandOrders} from '../land-runtime.mjs'
import {readJourneys,describe,plate} from './journeys.js'

assert.deepEqual(readJourneys(null).list,[])
const read=readJourneys({side:'axis',pipe:['C4707',7,''],list:[
  {kind:'ship',id:'C',from:'C4321',to:'A2703',origin:'Bardia',port:'Nofilia',done:50,total:113,unit:'CP',cargo:null,hex:'B1010',x:3},
  {kind:'convoy',id:'lane 3',from:null,to:'A4827',origin:'Italy',port:'Benghazi',stage:1,turn:60},
  {kind:'trucks',id:'T4',from:'Tripoli',to:'A2703',origin:'Tripoli',done:1,total:3,unit:'stages',left:2,held:true,count:12},
  {kind:'arrival',id:'medium',from:null,to:'E1730',stage:1,turn:6,count:5},
  {kind:'arrival',id:'medium',from:null,to:'E1730',stage:1,turn:6,count:2},
  {kind:'prisoners',id:'prisoners',to:null,left:3,count:4,hex:'A2802'},
  {kind:'tow',id:'medium',to:null,port:'Tripoli',left:4,count:6},
  {kind:'unit',id:'21 Pz',to:null,origin:'tripoli',port:'tripolitania',done:1,unit:'stages'},
  {kind:'arrival',id:'escapees',to:null,turn:9,stage:2,count:3},
  {kind:'convoy',id:'lane 1',from:null,to:null,origin:'West Sicily',port:'Bizerta',stage:2,turn:60},
  {kind:'raid',id:'x',to:'C1010'},{kind:'ship',id:'Z'}
]})
assert.equal(read.list.length,9)
assert.equal(describe(read.list[5]),'6 broken medium trucks towed to Tripoli · 4 stages left')
assert.equal(describe(read.list[6]),'21 Pz · tripoli to tripolitania · 1 stage covered')
assert.equal(describe(read.list[7]),'3 escapees due back · game-turn 9 stage 2')
// The box Bizerta has no hex: the convoy is a line in the list.
assert.equal(describe(read.list[8]),'Convoy lane 1 · West Sicily to Bizerta · game-turn 60 stage 2')
assert.deepEqual(read.pipe,['C4707'])
// Only the named fields pass: nothing that could be read as a position on the way.
for(const j of read.list)assert.deepEqual(Object.keys(j).sort(),
  ['cargo','count','done','from','held','id','kind','left','origin','port','returning','stage','to','total','turn','unit'])
assert.equal(describe(read.list[0]),'Ship C · Bardia to Nofilia · 50 of 113 CP')
assert.equal(plate(read.list[0]),'Ship C 50/113 CP')
assert.equal(describe(read.list[1]),'Convoy lane 3 · Italy to Benghazi · game-turn 60 stage 1')
assert.equal(describe(read.list[2]),'Trucks T4 (12) · Tripoli to A2703 · 1 of 3 stages · 2 left · held')
assert.equal(read.list[3].count,7)
assert.equal(plate(read.list[3]),'7 medium GT 6 st 1')
assert.equal(describe(read.list[4]),'4 prisoner points off the map · leave play in 3 of your convoy phases')
assert.equal(read.list[4].to,null)

// A played game with a coastal ship at sea and two convoys planned.
const game=Game.load(await readFile(new URL('./journeys-example.json',import.meta.url),'utf8'))
try{
  const raw=game.journeys(),view=JSON.parse(game.view())
  assert.equal(raw.side,view.to_act)
  const ship=raw.list.find(j=>j.kind==='ship')
  assert.deepEqual([ship.from,ship.to],['C4321','A2703'])
  assert.ok(ship.done>0&&ship.total>ship.done)
  assert.ok(raw.list.some(j=>j.kind==='convoy'&&j.port==='Benghazi'&&j.to==='A4827'))
  assert.ok(raw.list.every(j=>!('hex' in j)&&!('at' in j)))
  assert.equal(readJourneys(raw).list.length,raw.list.length)
}finally{game.free()}
// A game with production: replacements sent on from one place to another arrive at a stage the game names.
const made=Game.combinedGame('short-campaign-game',7n)
try{
  LandOrders.deploy(made)
  const raw=made.journeys(),clock=JSON.parse(made.view()).clock
  const production=structuredClone(made.state.production),side=raw.side
  const ready=(clock.game_turn-1)*3+clock.stage+2
  production[side].stocks.push({uid:9001,id:'infantry',n:3,hex:'A2703',ready,recipient:null,transit:true,fed:0,drills:0})
  production[side].stocks.push({uid:9002,id:'infantry',n:2,hex:'A2703',ready:ready-2,recipient:null,transit:true,fed:0,drills:0})
  production[side].returning=[{id:'escapees',n:4,due:clock.game_turn+4,stage:clock.stage}]
  production[side].stocks.push({uid:9003,id:'it16',n:5,hex:'A2703',ready,recipient:null,transit:true,fed:0,drills:0})
  made.state.production=production
  const ledger=structuredClone(made.state.logistics)
  ledger[side].wrecks.push({...structuredClone(ledger[side].wrecks[0]||{}),hex:'A2703',type:'medium',count:2,towRoad:{left:5}})
  made.state.logistics=ledger
  const sent=made.journeys().list.filter(j=>j.kind==='arrival'&&j.to==='A2703'&&j.id==='infantry')
  assert.equal(sent.length,1)
  assert.deepEqual([sent[0].count,(sent[0].turn-1)*3+sent[0].stage],[3,ready])
  const named=readJourneys(made.journeys()).list.find(j=>j.id==='it16')
  assert.equal(named.product,'Italian CV L.3 or CV 33/35')
  assert.match(describe(named),/^5 × Italian CV L\.3 or CV 33\/35 arriving at A2703/)
  assert.match(plate(named),/^5 × Italian CV L\.3 or CV 33\/35 GT /)
  const all=made.journeys().list
  assert.ok(all.some(j=>j.kind==='arrival'&&j.to===null&&j.count===4&&j.turn===clock.game_turn+4))
  assert.ok(all.some(j=>j.kind==='tow'&&j.count===2&&j.left===6&&j.port==='Tripoli'))
}finally{made.free()}
console.log('Journeys: allow-list, merged arrivals, prisoners off the map, replacements sent on, wording and a played voyage verified.')
