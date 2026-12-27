// Run from the repository root with SANDFRONT_RULES pointing at the clean R checkout.
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {test} from 'node:test'
import {fileURLToPath} from 'node:url'
import '../land-runtime.mjs'

const rules = process.env.SANDFRONT_RULES
assert.ok(rules, 'Set SANDFRONT_RULES to the local sandfront-rules checkout')
const git = (...args) => execFileSync('git', ['-C',rules,...args], {encoding:'utf8'}).trim()
assert.equal(git('rev-parse','HEAD'), 'c62ff7e52f1923270bcadf5a9d7b40dfd5faf295')
assert.equal(git('status','--porcelain','--','R','data','NAMESPACE','data-raw/json'), '', 'Use a clean oracle')

const loader = fileURLToPath(new URL('../audit/2026-12-26-functions/load.R', import.meta.url))
const source = String.raw`
args <- commandArgs(TRUE)
source(args[2])
r <- load_rules(args[1])
case <- function(expr) tryCatch({force(expr); NA_character_},rule_violation=function(e)e$case)
steps <- r$sequence_of_play(logistics=TRUE)
at <- function(s,key,stage=1) {
  s$options$strict <- TRUE
  s$clock$player_a <- "axis"
  s$clock$stage <- stage
  s$clock$step <- which(steps$key==key & steps$stage==stage)[1]
  s
}
next_stage <- function(s) r$leave_step(at(s,"stage end"))
base <- r$game_new(r$printed_map(),logistics=TRUE,strict=FALSE)
ship <- function(s,n) r$ship_supplies(s,"Alexandria","Mersa Matruh",stores=n)
stock <- function(s,h="D3714",side="commonwealth") r$stock_of_dumps(s,h,side)
w <- r$add_dump(base,"E3613","commonwealth",stores=5000)
loose <- ship(at(w,"tactical shipping"),50)
built <- r$add_dump(w,"D3714","commonwealth",stores=1)
built <- r$add_dump(built,"C4807","commonwealth",stores=1)
full <- ship(at(built,"tactical shipping"),250)
outgoing <- r$ship_supplies(full,"Mersa Matruh","Tobruk",stores=250)
refreshed <- at(next_stage(full),"tactical shipping",2)
another <- ship(refreshed,250)
cw <- list(free=stock(loose)$stores,place=r$dump_place(loose,"D3714","commonwealth"),
           noRoom=case(ship(loose,1)),stillFull=case(ship(at(next_stage(loose),"tactical shipping",2),1)),
           capacity=r$port_capacity("Mersa Matruh")$tons, total=stock(full)$stores,
           inMark=r$get_mark(full,"Mersa Matruh","tons in"),outMark=r$get_mark(full,"Alexandria","tons out"),
           noTons=case(ship(full,1)),reset=r$get_mark(refreshed,"Mersa Matruh","tons in"),
           total2=stock(another)$stores,outAgain=r$get_mark(outgoing,"Mersa Matruh","tons out"))
a <- r$add_dump(base,"Tripoli","axis",ammunition=300,fuel=2000)
a <- r$add_coastal_ship(a,"A","Tripoli",1000)
sail <- function(s,n) r$sail_coastal(at(s,"truck convoy"),"A","Nofilia",load=n)
bay <- function(s) stock(s,"A2703","axis")
capacity <- function(s) r$dump_capacity(r$dump_place(s,"A2703","axis"))
looseA <- r$put_supplies(a,"A2703","axis","dump",NA_character_,ammunition=40)
warehouse <- r$add_dump(a,"A2703","axis")
cap <- capacity(warehouse)
stored <- r$add_dump(warehouse,"A2703","axis",ammunition=cap$ammunition-10)
one <- sail(a,c(ammunition=25))
axis <- list(movement=r$sea_points("Tripoli","A2703"),spent=r$get_mark(one,"A","ship cp"),
             port=r$port_capacity("Nofilia")$tons,load=bay(one)$ammunition,
             noFuel=case(sail(a,c(fuel=1))),withFuel=bay(sail(warehouse,c(fuel=800)))$fuel,
             noDump=capacity(a)$ammunition,full=bay(sail(looseA,c(ammunition=10)))$ammunition,
             over=case(sail(looseA,c(ammunition=11))),built=bay(sail(stored,c(ammunition=10)))$ammunition,
             overBuilt=case(sail(stored,c(ammunition=11))),allAtOnce=case(sail(a,c(ammunition=250))),
             double=bay(sail(a,c(ammunition=50)))$ammunition,tonsCharged=r$get_mark(one,"Nofilia","tons in"))
book <- r$plan_convoy(base,2,ammunition=100,fuel=10,stores=1000,stage=2,roll=1)$convoys
manifest <- as.list(book[1,c("lane","turn","stage","tons")])
cat(jsonlite::toJSON(list(cw=cw,axis=axis,manifest=manifest),auto_unbox=TRUE,na="null"))
`
const oracle = JSON.parse(execFileSync(process.env.RSCRIPT || 'Rscript',
  ['--vanilla','-',rules,loader], {input:source, encoding:'utf8'}))
const {SandConvoys:C,SandLogistics:L} = globalThis
function game(side) {
  const c = {scenario:'campaign-game',group:1,turn:1,stage:1,phase:'harbour',side,shippingWindows:true,
    view:{pieces:{}},messages:[],changes:[],roll:()=>1}
  c.emit = t => c.messages.push(t)
  c.effect = e => c.changes.push(e)
  c.logistics = L.create(c)
  for (const army of ['cw','axis']) c.logistics[army].dumps = {}
  c.convoys = C.create(c)
  return c
}
const port = (c,name) => c.convoys.ports.find(x=>x.name===name)
function order(c,...ids) {
  for (const id of ids) {
    assert.ok(C.options(c).some(x=>x.id===id),'Unavailable '+id)
    C.act(c,id)
  }
}
function refused(c,id) {
  const read = () => JSON.stringify([c.convoys,c.logistics,c.messages,c.changes])
  const before = read()
  assert.ok(!C.options(c).some(x=>x.id===id),'Unexpected '+id)
  assert.throws(()=>C.act(c,id))
  assert.ok(read()===before,'a refused order changed a ship, port, stock or event')
}
function start(c,phase,stage=c.stage) {
  Object.assign(c,{phase,stage})
  C.begin(c)
}
function coastal(c,stage=1) {
  start(c,'harbour',stage)
  C.finish(c)
  start(c,'arrivals')
  C.finish(c)
  start(c,'coastal')
  order(c,'ship-A')
}
function voyage(k,prior=0,built=false) {
  const c = game('axis')
  L.deposit(c,'Tripoli',{ammo:300,fuel:2000})
  if (built || prior) {
    L.deposit(c,'A2703',{[k]:prior})
    if (!built) c.logistics.axis.loose={A2703:true}
  }
  coastal(c)
  order(c,'embark-A-'+k+'-'+(k==='ammo'?250:2000),'sail-A-A2703')
  return c
}
const ship = c => c.convoys.ships.find(x=>x.id==='A')
const shore = c => c.logistics.axis.dumps.A2703
const {cw,axis} = oracle

test('1:42:15 | §55.16 charge both ports once and restore their allowances at the next stage', () => {
  assert.deepEqual([cw.capacity,cw.inMark,cw.outMark,cw.noTons,cw.reset],[250,250,250,'55.13',0])
  const c = game('cw')
  L.deposit(c,'D3714',{stores:1})
  const from = port(c,'Alexandria')
  const to = port(c,'Mersa Matruh')
  const select = 'cargo-'+from.hex
  const send = select+'-'+to.hex+'-stores-'
  start(c,'harbour')
  order(c,select,send+250)
  assert.equal(c.logistics.cw.dumps[to.hex].stores,cw.total)
  assert.deepEqual([from.used,to.used],[24*cw.outMark,24*cw.inMark])
  order(c,select)
  refused(c,send+1)
  C.finish(c)
  start(c,'arrivals')
  assert.equal(to.used,24*cw.inMark)
  C.finish(c)
  start(c,'harbour',2)
  assert.deepEqual([from.used,to.used],[0,cw.reset])
  order(c,select,send+250)
  assert.equal(c.logistics.cw.dumps[to.hex].stores,cw.total2)
  assert.equal(C.validate(c.convoys),true)
})

test('§54.13 | one tactical shipment cannot turn loose stock into a dump', () => {
  assert.deepEqual([cw.free,cw.place,cw.noRoom,cw.stillFull],[50,'no dump','54.13','54.13'])
  const c = game('cw')
  const select = 'cargo-'+port(c,'Alexandria').hex
  const send = select+'-D3714-stores-'
  start(c,'harbour')
  order(c,select,send+50)
  assert.equal(c.logistics.cw.dumps.D3714.stores,cw.free)
  assert.equal(c.logistics.cw.loose?.D3714,true)
  order(c,select)
  refused(c,send+1)
  C.finish(c)
  start(c,'arrivals')
  C.finish(c)
  start(c,'harbour',2)
  assert.equal(port(c,'Mersa Matruh').used,0)
  order(c,select)
  refused(c,send+1)
  refused(c,select+'-D3714-fuel-1')
  assert.equal(L.validate(c.logistics),true)
})

test('1:56:42 | §§55.13, 56.34 coastal calls respect both the port and the shore', () => {
  assert.deepEqual([axis.port,axis.load,axis.movement,axis.spent,axis.noDump],[100,25,25,35,50])
  const c = voyage('ammo')
  const pier = port(c,'Nofilia')
  assert.equal(ship(c).cp,50-5-axis.movement)
  assert.equal(port(c,'Tripoli').used,1000*24)
  for (const stage of [1,2]) {
    if (stage===2) coastal(c,stage)
    assert.equal(pier.used,0)
    order(c,'discharge-A')
    assert.equal(shore(c).ammo,stage*axis.load)
    assert.equal(c.logistics.axis.loose?.A2703,true)
    assert.equal(ship(c).cp,stage===1?50-axis.spent:45)
    assert.equal(pier.used,24*axis.port)
    refused(c,'discharge-A')
    C.finish(c)
  }
  coastal(c,3)
  assert.equal(pier.used,0)
  refused(c,'discharge-A')
  refused(c,'hold-discharge-A-ammo')
  assert.equal(shore(c).ammo,axis.noDump)
  assert.equal(ship(c).amount,200)
  assert.equal(ship(c).amount+shore(c).ammo+c.logistics.axis.dumps.Tripoli.ammo,300)
  assert.equal(C.validate(c.convoys),true)
  assert.equal(L.validate(c.logistics),true)
})

test('§54.13 | previous loose and built contents constrain automatic and selected discharges', () => {
  assert.deepEqual([axis.over,axis.overBuilt],['54.13','54.13'])
  for (const [built,limit] of [[false,axis.full],[true,axis.built]]) {
    const c = voyage('ammo',limit-10,built)
    assert.ok(C.options(c).some(x=>x.id==='discharge-A' && x.title==='Unload 10 ammo'))
    order(c,'hold-discharge-A-ammo','hold-add-10')
    refused(c,'hold-add-1')
    order(c,'hold-confirm')
    assert.equal(shore(c).ammo,limit)
    assert.equal(ship(c).amount,240)
    assert.equal(port(c,'Nofilia').used,40*24)
    assert.equal(!!c.logistics.axis.loose?.A2703,!built)
    refused(c,'discharge-A')
  }
})

test('§54.13 | fuel stays aboard without storage, an established dump receives the stage limit', () => {
  assert.equal(axis.noFuel,'54.13')
  const c = voyage('fuel')
  refused(c,'discharge-A')
  refused(c,'hold-discharge-A-fuel')
  assert.equal(shore(c),undefined)
  assert.deepEqual([ship(c).amount,ship(c).cp,port(c,'Nofilia').used],[2000,20,0])
  const ready = voyage('fuel',0,true)
  order(ready,'discharge-A')
  assert.equal(shore(ready).fuel,axis.withFuel)
  assert.equal(ship(ready).amount,2000-axis.withFuel)
  assert.equal(port(ready,'Nofilia').used,24*axis.port)
  assert.ok(!ready.logistics.axis.loose?.A2703)
})

test('§54.13 | a pending quantity no longer fits when shore stock changes', () => {
  const c = voyage('ammo',40)
  order(c,'hold-discharge-A-ammo','hold-add-10')
  // Simulate a saved selection with a newer stock record. The menu and
  // order handler must both consider the current nine points of space.
  shore(c).ammo = 41
  refused(c,'hold-confirm')
  order(c,'hold-reset','hold-add-9','hold-confirm')
  assert.equal(shore(c).ammo,axis.noDump)
  assert.equal(ship(c).amount,241)
  assert.equal(port(c,'Nofilia').used,36*24)
  assert.equal(ship(c).cp,15)
})

test('§55.13 | R and Sandfront account for coastal and opposite-direction traffic differently', () => {
  // R's coastal action rejects the whole 250-point shipment on shore-room
  // grounds but lands 50 in one call without debiting the 100 t port limit.
  assert.deepEqual([axis.allAtOnce,axis.double,axis.tonsCharged],['54.13',50,0])
  const coast = voyage('ammo')
  order(coast,'discharge-A')
  assert.equal(shore(coast).ammo,axis.port/4)
  assert.equal(port(coast,'Nofilia').used/24,axis.port)

  // In R the inbound and outbound allowances are independent. Native
  // tactical shipping shares one port total across both directions.
  assert.equal(cw.outAgain,cw.capacity)
  const c = game('cw')
  L.deposit(c,'D3714',{stores:1})
  L.deposit(c,'C4807',{stores:1})
  port(c,'Tobruk').owner = 'cw'
  start(c,'harbour')
  const from = 'cargo-'+port(c,'Alexandria').hex
  order(c,from,from+'-D3714-stores-250')
  refused(c,'cargo-D3714')
  C.finish(c)
  start(c,'arrivals')
  C.finish(c)
  start(c,'harbour',2)
  order(c,'cargo-D3714','cargo-D3714-C4807-stores-250')
  assert.equal(c.logistics.cw.dumps.C4807.stores,251)
})

test('1:43:37 | Axis shipping summaries reflect mixed cargo, stage and gross landed tons', () => {
  const c = game('axis')
  start(c,'convoys')
  const slot = '2-2-2'
  order(c,'custom-2','lane-2-2','stage-'+slot,'load-'+slot+'-stores-1000','load-'+slot+'-ammo-100','load-'+slot+'-fuel-10','back')
  const orderLine = 'L2 · Tripoli · stage 2 · 100 ammo, 10 fuel, 1000 stores'
  const landed = 'Tripoli · lane 2 · '+oracle.manifest.tons+' t · 100 ammo, 10 fuel, 1000 stores'
  assert.deepEqual(oracle.manifest,{lane:2,turn:2,stage:2,tons:1401.25})
  assert.ok(C.summary(c).includes(orderLine))
  C.finish(c)
  c.turn=2
  start(c,'convoys')
  assert.ok(C.summary(c).some(l=>l.includes('Sailing · Tripoli · 1401.25 t')))
  C.finish(c)
  c.side='cw'
  start(c,'convoys')
  assert.ok(!JSON.stringify(C.summary(c)).includes('1401.25'))
  C.finish(c)
  c.side='axis'
  start(c,'arrivals')
  assert.ok(!c.logistics.axis.dumps.Tripoli)
  C.finish(c)
  start(c,'arrivals',2)
  assert.equal(port(c,'Tripoli').used,24*oracle.manifest.tons)
  assert.ok(C.summary(c).includes(landed))
  assert.ok(c.messages.includes(landed))
  assert.deepEqual(c.logistics.axis.dumps.Tripoli,{ammo:100,fuel:10,stores:1000,water:0})
  C.finish(c)
  c.side='cw'
  start(c,'arrivals')
  assert.ok(!C.summary(c).includes(landed))
})
