// 5:19:41 remains partial. Exercise the real on-map orders and isolate the
// missing off-map destination. Run with SANDFRONT_RULES_135 to compare F214.
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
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
function phaseK(hex){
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
    return JSON.stringify(s)
  }finally{g.free()}
}

test('5:19:41 | Tripoli has a major site and stock but no native wreck location',t=>{
  assert.equal(axis.repair.find(x=>x.placement.box==='tripoli').kind,'major')
  assert.equal(stages,6)
  const saved=phaseK(gate),g=reopen(t,saved)
  assert.deepEqual(g.state.logistics.axis.dumps.Tripoli,{ammo:250,fuel:5000,stores:250,water:0})
  assert.deepEqual(view(g).repair_sites.axis,{A4827:'temporary',C4807:'temporary'})
  const before=g.save()
  for(const order of [tow('Tripoli'),repair('Tripoli')]){
    const result=JSON.parse(g.apply('axis',JSON.stringify(order)))
    assert.match(result.illegal.reason,/bad hex id "Tripoli"/)
    assert.ok(g.save()===before)
  }
  const attempted=JSON.parse(saved)
  attempted.broken_down={Tripoli:[tank]}
  assert.throws(()=>Game.load(JSON.stringify(attempted)),/bad hex id "Tripoli"/)
  const event=issue(g,'axis',tow('A2703')).find(e=>e.towed)
  assert.deepEqual(event.towed,{from:gate,to:'A2703',side:'axis',weapon,points})
  assert.deepEqual(JSON.parse(g.save()).broken_down,{A2703:[{...tank,this_stage:points,towed:points}]})
  roundTrip(g)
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
