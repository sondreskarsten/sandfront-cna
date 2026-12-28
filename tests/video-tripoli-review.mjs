import {test} from 'node:test'
import assert from 'node:assert/strict'
import {join} from 'node:path'
import {readFileSync,mkdirSync,writeFileSync} from 'node:fs'
import {execFileSync} from 'node:child_process'
import {Game,LandOrders} from '../land-runtime.mjs'
import {issue,view,reopen,roundTrip} from './video-tools.mjs'

const data=file=>JSON.parse(readFileSync(new URL('../vendor/cna/data/'+file,import.meta.url),'utf8'))
const axis=data('scenarios/grazianis-offensive.json').sides.axis
const chart=data('tables/off-map-distances.json')
const road=chart.rows.find(r=>r.a==='nofilia'&&r.b==='tripoli')
const stages=road.stages[chart.cpa_bands.findIndex(b=>b.max===14)]
const gate='A2802',port='A4827',weapon='M13/40',points=4
const tank={side:'axis',nation:'it',weapon,points}
const repair=hex=>({'facility-repair':{hex,weapon}})
const tow=to=>({tow:{hex:gate,weapon,points,path:[to]}})
const phases=new Map()
function phaseK(hex){
  if(phases.has(hex))return phases.get(hex)
  const g=Game.combinedGame('grazianis-offensive',7n)
  try{
    LandOrders.deploy(g)
    const s=JSON.parse(g.save())
    s.clock={game_turn:1,stage:1,phase:'repair',half:'A'}
    s.initiative=s.player_a='axis'
    s.pending=null
    delete s.fleet
    s.sandfront.queue=[]
    s.broken_down={[hex]:[tank]}
    phases.set(hex,JSON.stringify(s))
    return phases.get(hex)
  }finally{g.free()}
}

const leg=(stage,n=points)=>({'tow-tripoli':{stage,points:n,weapon}})
const maintain={'repair-tripoli':{weapon}}
const transit=['A2802','Tripoli:1','Tripoli:2','Tripoli:3','Tripoli:4','Tripoli:5','Tripoli']
const folder=process.argv[2]==='--fixtures'?process.argv[3]:null
function saveFixture(g,name){
  if(!folder)return
  mkdirSync(folder,{recursive:true})
  writeFileSync(join(folder,'tripoli-'+name+'.json'),g.save())
}
function refuse(g,order,side='axis'){
  const raw=g.save()
  const answer=JSON.parse(g.apply(side,JSON.stringify(order)))
  assert.ok(answer.illegal,JSON.stringify({order,answer}))
  assert.ok(raw===g.save(),'A refusal changed the save')
  return answer.illegal
}

// Keep two distant counters. Use actual orders to advance the clock.
function corridor(){
  const s=JSON.parse(phaseK(gate))
  s.pieces=Object.fromEntries(['unit:it:xxil-tank-bn','unit:cw:1-rtr'].map(id=>[id,s.pieces[id]]))
  for(const p of Object.values(s.pieces)){
    p.location={hex:p.side==='axis'?'C4218':'D3714'}
    p.parent=null
    delete p.attached_to
  }
  s.sandfront.logistics.axis.vehicleFuel=[{hex:gate,origin:'axis',weapon,points,fuel:16}]
  return s
}
function nextRepair(g){
  let sawOther=false
  for(let i=0;i<60;i++){
    const v=view(g)
    if(v.to_act==='cw'){
      sawOther=true
      for(const k of ['tripoli','tripoli_tows','tripoli_repairs'])assert.equal(v[k],undefined)
    }
    if(i&&!v.support&&v.to_act==='axis'&&v.clock.phase==='repair'){
      assert.ok(sawOther)
      return v
    }
    const order=v.support?{campaign:'end'}:v.clock.phase==='initiative-declaration'?
      {'declare-initiative':{player_a:'axis'}}:'pass'
    issue(g,v.to_act,order)
  }
  assert.fail('Missed the next repair window')
}

test('5:19:41 | six Axis tows, a separate repair window and one paid major roll',t=>{
  assert.equal(axis.repair.find(x=>x.placement.box==='tripoli').kind,'major')
  assert.equal(stages,6)
  let g=reopen(t,JSON.stringify(corridor()))
  assert.deepEqual(g.state.logistics.axis.dumps.Tripoli,{ammo:250,fuel:5000,stores:250,water:0})
  assert.equal(JSON.parse(g.save()).tripoli,undefined)
  saveFixture(g,'start')
  for(let stage=0;stage<stages;stage++){
    if(stage===3)saveFixture(g,'mid')
    const v=view(g)
    assert.deepEqual(v.tripoli_tows,[{weapon,points,stage}])
    assert.equal(v.tripoli_repairs,undefined)
    refuse(g,leg(stage,0))
    refuse(g,leg(stage,points+1))
    const raw=g.save()
    g.preview('axis',JSON.stringify(leg(stage)))
    assert.ok(g.save()===raw)
    const events=issue(g,'axis',leg(stage))
    assert.deepEqual(events.find(e=>e['towed-tripoli'])['towed-tripoli'],{weapon,points,stage:stage+1})
    const state=JSON.parse(g.save())
    assert.equal(state.broken_down?.[gate],undefined)
    assert.deepEqual(state.tripoli.lots,[{weapon,nation:'it',points,stage:stage+1,towed:points}])
    assert.deepEqual(g.state.logistics.axis.vehicleFuel,[{hex:transit[stage+1],weapon,points,fuel:16,origin:'axis'}])
    if(stage===5)saveFixture(g,'arrived')
    refuse(g,leg(stage+1))
    refuse(g,maintain)
    roundTrip(g)
    g=reopen(t,g.save())
    nextRepair(g)
  }
  const v=view(g)
  assert.equal(v.clock.game_turn,3)
  assert.equal(v.clock.stage,1)
  assert.deepEqual(v.tripoli_repairs,[{weapon,points}])
  assert.equal(v.tripoli_tows,undefined)
  saveFixture(g,'ready')
  for(const kind of ['stores','fuel']){
    const copy=JSON.parse(g.save())
    copy.sandfront.logistics.axis.dumps.Tripoli[kind]=points-1
    const short=reopen(t,JSON.stringify(copy))
    refuse(short,maintain)
  }
  const ready=g.save(),stock=structuredClone(g.state.logistics.axis.dumps.Tripoli)
  g.preview('axis',JSON.stringify(maintain))
  assert.ok(ready===g.save())
  const events=issue(g,'axis',maintain)
  const event=events.find(e=>e['repaired-tripoli'])['repaired-tripoli']
  const row=data('tables/vehicle-repair.json').rows.find(r=>r.die.from<=event.die&&event.die<=r.die.to)
  const repaired=Math.ceil(row.major_facility_percent*points/100)
  assert.deepEqual(event,{attempted:points,die:event.die,weapon,repaired})
  const left=points-repaired
  assert.equal(view(g).tripoli.repaired[weapon],repaired)
  assert.deepEqual(view(g).tripoli.lots,[{weapon,nation:'it',points:left,stage:6,towed:0}])
  assert.deepEqual(g.state.logistics.axis.vehicleFuel,[{hex:'Tripoli',weapon,points:left,fuel:left*4,origin:'axis'}])
  assert.deepEqual(g.state.logistics.axis.dumps.Tripoli,{...stock,stores:stock.stores-points,fuel:stock.fuel-points+4*repaired})
  refuse(g,maintain)
  roundTrip(g)
  const replay=reopen(t,ready)
  assert.deepEqual(issue(replay,'axis',maintain),events)
  assert.ok(replay.save()===g.save())

  // Subsequent windows can repair the remaining points. All released fuel
  // reaches the box, and nothing is duplicated in map replacement pools.
  const mapPool=JSON.parse(g.save()).repaired
  for(const attempted of [2,1]){
    const next=nextRepair(g)
    assert.deepEqual(next.tripoli_repairs,[{weapon,points:attempted}])
    const roll=issue(g,'axis',maintain).find(e=>e['repaired-tripoli'])['repaired-tripoli']
    assert.equal(roll.repaired,1)
    roundTrip(g)
  }
  assert.deepEqual(view(g).tripoli.repaired,{[weapon]:4})
  assert.deepEqual(view(g).tripoli.lots,[])
  assert.deepEqual(JSON.parse(g.save()).repaired,mapPool)
  assert.deepEqual(g.state.logistics.axis.vehicleFuel??[],[])
  assert.deepEqual(g.state.logistics.axis.dumps.Tripoli,{...stock,stores:243,fuel:5009})
})

test('5:19:41 | only eligible Axis tanks at the western exit leave the map',t=>{
  const g=reopen(t,phaseK(gate))
  assert.deepEqual(view(g).repair_sites.axis,{A4827:'temporary',C4807:'temporary'})
  for(const order of [tow('Tripoli'),repair('Tripoli')])assert.match(refuse(g,order).reason,/bad hex id "Tripoli"/)
  const event=issue(g,'axis',tow('A2703')).find(e=>e.towed)
  assert.deepEqual(event.towed,{from:gate,to:'A2703',side:'axis',weapon,points})
  assert.deepEqual(JSON.parse(g.save()).broken_down,{A2703:[{...tank,this_stage:points,towed:points}]})
  refuse(g,leg(0))
  roundTrip(g)
  for(const changes of [{nation:'cw'},{side:'cw'},{nation:null},{unit:'unit:it:xxil-tank-bn'},
    {weapon:'truck'},{this_stage:4,towed:4}]){
    const s=corridor()
    Object.assign(s.broken_down[gate][0],changes)
    const copy=reopen(t,JSON.stringify(s))
    assert.equal(view(copy).tripoli_tows,undefined)
    refuse(copy,leg(0))
  }
  const other=corridor()
  other.player_a='cw'
  const cw=reopen(t,JSON.stringify(other))
  assert.equal(view(cw).tripoli_tows,undefined)
  refuse(cw,leg(0),'cw')
})

test('5:19:41 | split lots retain their fuel and reject invalid journeys on reload',t=>{
  const g=reopen(t,JSON.stringify(corridor()))
  issue(g,'axis',leg(0,1))
  assert.deepEqual(view(g).tripoli_tows,[{weapon,stage:0,points:3}])
  refuse(g,leg(1,1))
  const lots=g.state.logistics.axis.vehicleFuel
  assert.equal(lots.find(x=>x.hex===gate).fuel,12)
  assert.equal(lots.find(x=>x.hex===transit[1]).fuel,4)
  issue(g,'axis',leg(0,3))
  roundTrip(g)
  const saved=JSON.parse(g.save())
  for(const changes of [{stage:0},{stage:2},{stage:7},{nation:'cw'},{points:0},{points:5},{towed:5},{weapon:'truck'}]){
    const s=structuredClone(saved)
    Object.assign(s.tripoli.lots[0],changes)
    assert.throws(()=>Game.load(JSON.stringify(s)),/Tripoli|towed/)
  }
  saved.tripoli.repaired[weapon]=1
  assert.throws(()=>Game.load(JSON.stringify(saved)),/Tripoli/)
})

test('5:19:41 | on-map control debits four fuel and four stores in Benghazi alone',t=>{
  const g=reopen(t,phaseK(port))
  assert.deepEqual(view(g).facility_repairs,[{hex:port,kind:'temporary',points,weapon}])
  const stock=structuredClone(g.state.logistics.axis.dumps)
  const events=issue(g,'axis',repair(port))
  const job=events.find(e=>e['facility-repaired'])['facility-repaired']
  assert.deepEqual(job,{attempted:4,die:4,hex:port,kind:'temporary',repaired:1,weapon})
  stock[port].fuel-=points
  stock[port].stores-=points
  assert.deepEqual(g.state.logistics.axis.dumps,stock)
  const after=JSON.parse(g.save())
  assert.equal(after.broken_down[port][0].points,3)
  assert.equal(after.repaired.axis[port][weapon],1)
  roundTrip(g)
})

const rules=process.env.SANDFRONT_RULES_135
if(rules)test('5:19:41 | R F214 A tows for six stages and pays in Tripoli, B declines the trip',()=>{
  const git=(...args)=>execFileSync('git',['-C',rules,...args],{encoding:'utf8'}).trim()
  assert.equal(git('rev-parse','HEAD'),'fb6ee2800846183cc8c0ea66e2fec4f9807ddc3c')
  assert.equal(git('status','--porcelain','--','R','data','NAMESPACE','inst/variants'),'')
  const input=String.raw`
source("audit/2026-12-26-functions/load.R")
r <- load_rules(commandArgs(TRUE)[1])
s <- r$game_new(r$printed_map(), logistics=TRUE, strict=FALSE)
model <- "M 13/40"
s$vehicles <- tibble::tibble(hex="A2802", nation="Italian", model=model,
    status="broken down", toe=4, towed_stage=FALSE, towed_phase=FALSE)
tow <- function(g) r$tow_vehicles(g,g$vehicles$hex,model,"Tripoli",side="axis")
fix <- function(g) r$repair_vehicles(g,"Tripoli",model,place="major",side="axis",roll=1)
refusal <- function(expr) tryCatch({force(expr); "accepted"},rule_violation=function(e)e$case)
alt <- refusal(tow(r$set_rulings(s,F214="B")))
other <- s
other$vehicles$hex <- "A2703"
wrong <- refusal(tow(other))
journey <- character()
for(i in 1:6){
  s <- tow(s)
  journey[i] <- s$vehicles$hex
  stopifnot(refusal(tow(s))=="21.63")
  if(i==6){
    s <- r$add_dump(s,"Tripoli","axis",fuel=10,stores=10)
    arrival <- refusal(fix(s))
  }
  # Controlled repair windows as in test-x-register-gaps.R, not a whole turn.
  s$vehicles$towed_stage <- s$vehicles$towed_phase <- FALSE
}
b <- fix(s)
stopifnot(b$units$hex=="Tripoli", b$units$category=="replacement", b$strength$model==model, b$strength$toe==3)
out <- list(alt=alt,wrong=wrong,journey=journey,arrival=arrival,kind=r$repair_place("Tripoli"),
    left=b$vehicles$toe,stock=c(b$supplies$fuel,b$supplies$stores),last=tail(r$game_log(b)$case,1))
cat(jsonlite::toJSON(out,auto_unbox=TRUE))
`
  const out=execFileSync(process.env.RSCRIPT||'Rscript',['--vanilla','-',rules],{input,encoding:'utf8'})
  const journey=Array.from({length:stages-1},(_,i)=>'in tow to Tripoli, stage '+(i+1)+' of '+stages)
  assert.deepEqual(JSON.parse(out),{alt:'21.63',wrong:'8.85',journey:[...journey,'Tripoli'],
    arrival:'22.13',kind:'major',left:1,stock:[6,6],last:'22.8'})
})
