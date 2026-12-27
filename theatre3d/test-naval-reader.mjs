import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {Game,LandOrders} from '../land-runtime.mjs'
import {navalReader} from './naval-reader.js'

function act(game,order){
  const view=JSON.parse(game.view())
  const choice=order??LandOrders.candidates(game,view)[0].order
  assert.ok(JSON.parse(game.apply(view.to_act,JSON.stringify(choice))).ok)
}

function inspect(game){
  const save=game.save(),view=JSON.parse(game.view()),report=game.situation()
  const {ships,ports}=game.state.convoys
  const coast={ships,ports}
  const snapshot=JSON.stringify([view,report,coast])
  const rows=navalReader(view,report,coast)
  assert.equal(save,game.save())
  assert.equal(snapshot,JSON.stringify([view,report,coast]))
  for(const row of rows){
    assert.equal(row.side,view.to_act)
    assert.equal(row.metrics.length,4)
    assert.ok(row.note&&row.name&&row.location)
    for(const m of row.metrics){
      assert.ok(m.icon&&m.detail&&m.label.length<=10&&m.title.length<=10)
      assert.ok(m.ratio===undefined||m.ratio>=0&&m.ratio<=1)
    }
  }
  assert.deepEqual(navalReader(view,{...report,stage:report.stage+1},coast),[])
  assert.deepEqual(navalReader(view,{...report,side:view.to_act==='cw'?'axis':'cw'},coast),[])
  assert.deepEqual(navalReader({...view,combined:false},report,coast),[])
  assert.deepEqual(navalReader({...view,over:true},report,coast),[])
  return {rows,view,report,coast:structuredClone(coast)}
}

const fleet=Game.combinedGame('operation-crusader',7n)
try{
  LandOrders.deploy(fleet)
  const {rows,view,report,coast}=inspect(fleet)
  assert.deepEqual(rows.map(r=>r.hex),['A4827','B5925','C4321','A4827'])
  assert.deepEqual(navalReader(view,report),[])
  const ship=coast.ships[3]
  const read=()=>navalReader(view,report,coast)[3]
  for(const [kind,amount] of Object.entries({ammo:500,water:12000,stores:2000,fuel:16000})){
    Object.assign(ship,{kind,amount})
    const row=read()
    assert.equal(row.variant,kind)
    assert.equal(row.metrics[0].ratio,1)
    assert.equal(row.metrics[1].icon,kind)
    ship.amount/=2
    assert.equal(read().metrics[0].ratio,0.5)
  }
  ship.amount=undefined
  assert.equal(read().metrics[0].level,'unknown')
  const port=coast.ports.find(p=>p.hex===ship.hex)
  port.damage=1
  assert.equal(read().metrics[3].label,'Reduced')
  port.blocked=port.max-1
  assert.equal(read().metrics[3].label,'Closed')
  port.owner='cw'
  assert.equal(read().metrics[3].label,'Lost')
  Object.assign(ship,{to:'B5925',travelled:25,remaining:75,cp:0})
  assert.equal(read().hex,null)
  assert.equal(read().metrics[3].ratio,0.25)
  assert.equal(read().metrics[2].level,'empty')

  while(JSON.parse(fleet.view()).clock.phase!=='cw-fleet')act(fleet)
  // The CW fleet phase is open, but the Axis gives an arrivals order first
  // and its view does not hold the choices of the CW fleet.
  const arrivals=inspect(fleet)
  assert.equal(arrivals.view.to_act,'axis')
  assert.equal(arrivals.view.station_options,undefined)
  assert.deepEqual(arrivals.rows.map(r=>r.kind),Array(4).fill('merchant'))
  while(JSON.parse(fleet.view()).support)act(fleet)
  const dock=inspect(fleet)
  const schedule=JSON.parse(readFileSync(new URL('../vendor/cna/data/tables/cw-fleet-schedule.json',import.meta.url))).rows
  assert.equal(dock.rows.length,schedule.length)
  for(const record of schedule){
    const r=dock.rows.find(row=>row.id==='ship:cw:'+record.ship)
    assert.equal(r.hex,'E3613')
    assert.equal(r.atSea,false)
    assert.equal(r.variant,record.type==='DD'?'destroyer':record.type==='BB'?'battleship':'cruiser')
    assert.equal(r.metrics[0].ratio,record.gun_rating/6)
    assert.equal(r.metrics[1].ratio,record.aa_rating/12)
    assert.equal(r.metrics[3].label,'Available')
  }
  const id='ship:cw:barham',sea=dock.view.station_options.hexes[0]
  act(fleet,{station:{ship:id,hex:sea}})
  const posted=inspect(fleet)
  const barham=posted.rows.find(r=>r.id===id)
  assert.equal(barham.name,'HMS Barham')
  assert.equal(barham.hex,sea)
  assert.equal(barham.atSea,true)
  assert.equal(barham.metrics[2].label,'At sea')
  const reread=()=>navalReader(posted.view,posted.report).find(r=>r.id===id)
  posted.view.fleet[id]={owed:1}
  assert.equal(reread().metrics[3].label,'Resting')
  posted.view.fleet[id]={fired:true}
  assert.equal(reread().metrics[3].label,'Return')
  assert.equal(reread().metrics[0].level,'unknown')
  act(fleet,'pass')
  assert.equal(inspect(fleet).rows[0].kind,'merchant')
}finally{fleet.free()}

const coastal=Game.combinedGame('grazianis-offensive',7n)
try{
  LandOrders.deploy(coastal)
  const opening=inspect(coastal)
  assert.equal(opening.rows.length,4)
  assert.ok(opening.rows.every(r=>r.hex===null&&r.location==='Tripoli'&&r.variant==='none'))
  while(JSON.parse(coastal.view()).support?.phase!=='coastal')act(coastal)
  for(const campaign of ['ship-A','embark-A-ammo-250','sail-A-A2703'])act(coastal,{campaign})
  const load=inspect(coastal).rows[0]
  assert.equal(load.hex,'A2703')
  assert.equal(load.location,'Nofilia')
  assert.equal(load.variant,'ammo')
  assert.equal(load.metrics[0].ratio,1)
  assert.equal(load.metrics[2].ratio,20/50)
  act(coastal,{campaign:'discharge-A'})
  const discharged=inspect(coastal).rows[0]
  // Nofilia's 100 tons of unloading room allow only 25 ammunition points.
  assert.equal(discharged.variant,'ammo')
  assert.equal(discharged.metrics[0].ratio,225/250)
  assert.equal(discharged.metrics[3].label,'At limit')
  assert.equal(discharged.metrics[2].ratio,15/50)
}finally{coastal.free()}
console.log('PASS 19 CW ratings and station order, all four cargo types, real loading/sailing/discharge, side isolation, unchanged saves')
