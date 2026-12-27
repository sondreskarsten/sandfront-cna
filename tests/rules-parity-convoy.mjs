// Run from the repository root with SANDFRONT_RULES pointing at the clean R checkout.
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {readFileSync} from 'node:fs'
import {test} from 'node:test'
import {fileURLToPath} from 'node:url'
import '../land-runtime.mjs'

const rules = process.env.SANDFRONT_RULES
assert.ok(rules, 'Set SANDFRONT_RULES to the local sandfront-rules checkout')
const git = (...args) => execFileSync('git', ['-C',rules,...args], {encoding:'utf8'}).trim()
assert.equal(git('rev-parse','HEAD'), '55b3aee28af5a06aa90682e9f28a034c3d5df2e4')
assert.equal(git('status','--porcelain','--','R','data','NAMESPACE','data-raw/json'), '', 'Use a clean oracle')

// Use the same isolated namespace as rules-parity.R. Minimal R states exercise the
// rules directly, without conflating setup AI, PRNG, or phase guards with adjudication.
const loader = fileURLToPath(new URL('../audit/2026-12-26-functions/load.R', import.meta.url))
const source = String.raw`
args <- commandArgs(TRUE)
source(args[2])
r <- load_rules(args[1])
from <- "C4021"
blank <- r$game_new(r$printed_map("C"),1,logistics=TRUE)
at <- function(s, key) {
  steps <- r$sequence_of_play(logistics=TRUE)
  s$clock$step <- match(key,steps$key)
  s$clock$stage <- 1
  s$clock$player_a <- "axis"
  s
}
truck <- function(water=1, held=491, weather="hot") {
  s <- r$add_custom_unit(blank,"Truck","Italian",from,trucks=c(0,1,0))
  s$weather$kind <- weather
  s <- r$add_dump(s,from,"axis",water=held,stores=100)
  id <- s$units$unit_id
  s <- r$put_supplies(s,from,"axis","cargo",as.character(id),water=water)
  s <- r$put_supplies(s,from,"axis","load",as.character(id),fuel=4)
  at(r$spend_water(at(s,"water")), "truck convoy")
}
probe <- function(weather) {
  s <- truck(weather=weather)
  id <- s$units$unit_id
  due <- r$get_mark(s,id,"water due")
  lift <- r$truck_load("medium","water")
  stopifnot(!r$laden(s,id), due == if (weather == "hot") 2 else 1)
  dispatch <- function(q) {
    ready <- r$load_supplies(s,"Truck",water=q)
    stopifnot(r$truck_use(ready,id) <= 1)
    sent <- r$charge_vehicle_water(ready,id)
    received <- r$cargo_of(sent,id)[["water"]]
    list(delivered = received, remaining = r$stock_of_dumps(sent,from,"axis")$water,
         next_issue = if (weather == "hot") r$evaporate(received,hot=TRUE) else received)
  }
  refused <- tryCatch(dispatch(lift),rule_violation=function(e)e$case)
  list(issue = due, lift = lift, full = dispatch(lift-1), refused = refused,
       run = dispatch(87 + due - 1))
}
s <- truck(held=0,weather="normal")
medium <- r$truck_load("medium","stores")
refused <- tryCatch(r$load_supplies(s,"Truck",stores=medium),rule_violation=function(e)e$case)
sent <- r$charge_vehicle_water(r$load_supplies(s,"Truck",stores=medium-1),s$units$unit_id)
out <- list(normal=probe("normal"), hot=probe("hot"),
            stores=list(refused=refused, delivered=r$cargo_of(sent,s$units$unit_id)[["stores"]],
                        remaining=r$stock_of_dumps(sent,from,"axis")$stores),
            hot_dry=truck(held=0)$units$no_water)
cat(jsonlite::toJSON(out,auto_unbox=TRUE))
`
const oracle = JSON.parse(execFileSync(process.env.RSCRIPT || 'Rscript',
  ['--vanilla','-',rules,loader], {input:source, encoding:'utf8'}))

const L = globalThis.SandLogistics
const from = 'C4021', to = 'C3925'

function fixture({weather = 'hot', trucks = 2, fuel = 9, held = 491, aboard = 1,
    stores = 0, toe = 29, infantry = false} = {}) {
  const target = {id:'troops',name:'Troops',kind:'combat',nation:'it',side:'axis',
    unit_type:infantry ? 'Infantry Bn-Eq' : 'Tank Bn-Eq', equivalent:'company',
    cp_spent:0, cpa:'10', toe, location:{hex:to}}
  const c = {side:'axis', scenario:'campaign-game', group:1, phase:'convoy', turn:30, stage:2,
    view:{pieces:{troops:target},weather,zoc:{}}, effect:()=>{}, emit:()=>{}, roll:()=>2}
  c.logistics = L.create(c)
  for (const side of ['axis','cw']) Object.assign(c.logistics[side],{dumps:{},trucks:[],dummies:[]})
  const dump = L.deposit(c,from,{water:held,stores,trucks:{medium:trucks}})
  L.begin(c)
  const s = c.logistics.axis
  const truck = s.trucks[0]
  truck.cargo.water = aboard
  truck.fuel = fuel
  const get = kind => L.options(c).find(o => o.id === 'run-'+truck.id+'-'+to+'-'+kind)
  return {c,s,dump,truck,get}
}

for (const weather of ['normal','hot']) {
  const r = oracle[weather]
  test('§52.42 | a carried water point restores the ' + weather + ' shipment, including the split', () => {
    const {c,s,dump,truck,get} = fixture({weather})
    const order = get('water')
    assert.ok(order,'Missing delivery to the dry stack at C3925')
    assert.match(order.title,/87 water/)
    assert.match(order.detail,/1 on board/)
    assert.equal(order.hex,to)
    assert.equal(order.section,'Truck deliveries')
    assert.equal(L.route(c,from,to,'medium').cp,6)
    L.act(c,order.id)
    assert.equal(dump.water,r.run.remaining)
    assert.deepEqual([truck.count,truck.cargo.water,truck.fuel],[1,0,5])
    const arrived = s.trucks.find(t => t.hex === to)
    assert.deepEqual([arrived.count,arrived.cp,arrived.fuel,arrived.cargo.water,arrived.staged],
      [1,8,2,r.run.delivered,true])
    assert.equal(dump.water + arrived.cargo.water,492-r.issue)
    assert.equal(s.trucks.reduce((n,t) => n+t.fuel,0),7)
    s.units.troops.dry = 60
    c.stage++
    c.phase = 'logistics'
    L.begin(c)
    // §49.3 applies to the staged cargo at the start of another hot stage.
    assert.equal(arrived.cargo.water,r.run.next_issue)
    L.act(c,'water-now')
    assert.equal(s.units.troops.dry,0)
    assert.equal(arrived.cargo.water,r.run.next_issue - 29*r.issue)
  })

  test('§54.2 | one medium cannot load past its limit in ' + weather + ' weather', () => {
    const {c,dump,truck,get} = fixture({weather,trucks:1,fuel:4,toe:40})
    assert.equal(r.refused,'54.2')
    assert.equal(r.lift,100)
    L.act(c,get('water').id)
    assert.equal(truck.cargo.water,r.full.delivered)
    assert.equal(dump.water,r.full.remaining)
    assert.equal(truck.cargo.water + r.issue,r.lift)
  })
}

test('§52.45 | the driving water on board suffices without a dump issue', () => {
  const {c,dump,get,s} = fixture({weather:'normal',trucks:1,fuel:4,held:0,stores:100})
  assert.equal(oracle.stores.refused,'54.2')
  L.act(c,get('stores').id)
  assert.equal(dump.stores,oracle.stores.remaining)
  assert.equal(s.dumps[to].stores,oracle.stores.delivered)
  assert.equal(dump.water,0)
  assert.equal(s.trucks[0].cargo.water,0)
  assert.equal(oracle.hot_dry,1)
  assert.equal(fixture({trucks:1,fuel:4,held:0,stores:100}).get('stores'),undefined)
})

test('Send the second medium only if its water cost permits a larger delivery', () => {
  for (const [held,count,delivered] of [[100,1,98],[101,1,98],[102,2,99]]) {
    const {c,s,dump,get} = fixture({held,toe:33})
    L.act(c,get('water').id)
    const t = s.trucks.find(row => row.hex === to)
    assert.deepEqual([t.count,t.cargo.water],[count,delivered])
    assert.equal(dump.water + delivered + count*2,held+1)
  }
})

test('A split leaves unused driving water at origin and never spends it twice', () => {
  const {c,get,truck,dump} = fixture({weather:'normal',trucks:2,aboard:2,held:0,stores:100,toe:1,infantry:true})
  const run = get('stores')
  L.act(c,run.id)
  assert.deepEqual([truck.count,truck.cargo.water,dump.stores],[1,1,96])
  assert.equal(get('stores'),undefined)
})

test('Only unstaged, parked, uncommitted trucks with driving water can take an automatic load', () => {
  for (const invalid of [{staged:true},{moved:true},{attached:'troops'},{abandoned:'axis'},
      {rider:'troops'},{fuel:0},{cargo:{ammo:1,fuel:0,stores:0,water:1}},
      {cargo:{ammo:0,fuel:0,stores:0,water:5}}]) {
    const {c,truck,get,s} = fixture()
    Object.assign(truck,invalid)
    const before = JSON.stringify(s)
    assert.equal(get('water'),undefined,JSON.stringify(invalid))
    assert.throws(() => L.act(c,'run-'+truck.id+'-'+to+'-water'))
    assert.equal(JSON.stringify(s),before)
  }
})

test('§21.38 | a 65 breakdown charges the trip and preserves the wreck and its water', () => {
  const {c,dump,truck,get,s} = fixture({held:466})
  const dice = [6,5], events = []
  c.roll = () => dice.shift()
  c.emit = text => events.push(text)
  L.act(c,get('water').id)
  assert.deepEqual(dice,[])
  assert.ok(events.some(text => text.includes('broke down on 65')))
  assert.ok(events.some(text => text.includes('0 water, 8 CP, 2 fuel, 2 water')))
  assert.equal(dump.water,378)
  assert.deepEqual([truck.count,truck.fuel,truck.cargo.water],[1,5,0])
  assert.ok(!s.trucks.some(t => t.hex === to))
  const w = s.wrecks.find(w => w.hex === to)
  assert.deepEqual([w.count,w.fuel,w.cargo.water],[1,2,87])
  assert.equal(w.cargo.water + dump.water + 2,466 + 1)
  assert.equal(truck.fuel + w.fuel + 2,9)
  assert.equal(L.available(c,to,'water'),0)
})

test('Collected stock cannot be relayed again and still follows normal truck rules', () => {
  const {c,s,dump,get} = fixture({held:10})
  s.received[from] = {ammo:0,fuel:0,stores:0,water:10}
  assert.equal(get('water'),undefined)
  dump.water += 10
  L.act(c,get('water').id)
  assert.equal(dump.water,10)
  assert.equal(s.trucks.find(t => t.hex === to).cargo.water,9)
  const empty = fixture({aboard:0})
  assert.ok(empty.get('water'))
  assert.ok(!empty.get('water').detail.includes('on board'))
})
