// Run from the repository root with SANDFRONT_RULES pointing at the clean R checkout.
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {test} from 'node:test'
import {fileURLToPath} from 'node:url'
import {Game,LandOrders} from '../land-runtime.mjs'

const rules = process.env.SANDFRONT_RULES
assert.ok(rules, 'Set SANDFRONT_RULES to the local sandfront-rules checkout')
const git = (...args) => execFileSync('git', ['-C',rules,...args], {encoding:'utf8'}).trim()
assert.equal(git('rev-parse','HEAD'), 'de6548af9c1bcf41949cb8fa3475272d0b9eb062')
assert.equal(git('status','--porcelain','--','R','data','NAMESPACE','data-raw/json'), '', 'Use a clean oracle')

const loader = fileURLToPath(new URL('../audit/2026-12-26-functions/load.R', import.meta.url))
const source = String.raw`
args <- commandArgs(TRUE)
source(args[2])
r <- load_rules(args[1])
case <- function(expr) tryCatch({force(expr); NA_character_},rule_violation=function(e)e$case)
bare <- r$game_new(r$printed_map(),logistics=TRUE,air=TRUE,strict=TRUE)
steps <- r$sequence_of_play(logistics=TRUE,air=TRUE)
at <- function(s,key,stage=1) {
  s$clock$step <- which(steps$key==key & steps$stage==stage)[1]
  s$clock$stage <- stage
  s
}
s <- r$add_ship(bare,"San Giorgio","SG",2,6,"C4807")
s <- r$add_ship(s,"Valiant","BB",6,12,"Alexandria")
s <- at(s,"fleet")
atSea <- r$sail(s,"Valiant","C4807")
b <- at(atSea,"barrage")
hit <- function(roll) {
   after <- r$fire_at_ships(b,"San Giorgio","Valiant",roll=roll)
   list(roll=roll,gun=after$ships$current[2],aa=after$ships$aa[2],
        second=case(r$fire_at_ships(after,"San Giorgio","Valiant",roll=roll)),
        paid=nrow(after$supplies))
}
land <- r$add_custom_unit(b,"Infantry","Italian","C4807",r$strength_of("m",4,"Italian"),category="infantry")
fired <- r$bombard_from_sea(land,"Valiant","Infantry",roll=11)
plane <- r$add_planes(bare,"Blenheim Mk. IV",12,"C2002",squadron="55 Sqn")
coast <- at(r$add_coastal_ship(plane,"A","Nofilia",1000),"air missions")
coast$planes$mission <- "bomb"
coast$planes$target <- "A2703"
coast$planes$armed <- 12
attack <- case(r$drop_bombs(coast,"55 Sqn","fleet","A",roll=66))
rolls <- as.vector(outer(10*(1:6),1:6,"+"))
table <- as.list(setNames(vapply(rolls,function(d) r$bombard("fleet",2,"bombs",0,FALSE,d),numeric(1)),rolls))
out <- list(table=table,port=case(r$sail(s,"San Giorgio","Alexandria")),
            sailed=atSea$ships$hex[2],sailing=nrow(atSea$supplies),
            fire=nrow(fired$supplies),battle=lapply(c(11,62,66),hit),
            attack=attack,cargo=coast$supplies$kind)
# Compare the raw half and the next integer independently. R's table
# lookup does not cover a half point between two printed ranges.
battery <- function(n) {
  s <- r$add_custom_unit(b,"Battery","Italian","C4807",r$strength_of("105/28 Gun",n,"Italian"))
  before <- s$supplies
  z <- r$fire_at_ships(s,"Battery","Valiant",roll=66)
  p <- r$coastal_battery(9*n,6,FALSE)
  list(points=p,column=r$chart_column("41.5",p),
       untouched=identical(before,z$supplies),damage=6-z$ships$current[2],
       full=r$bombard("fleet",ceiling(p),"bombs",0,FALSE,66),
       readings=as.list(setNames(vapply(rolls,function(d)
         r$bombard("fleet",ceiling(p),"bombs",0,FALSE,d),numeric(1)),rolls)))
}
out$batteries <- lapply(c(4,9),battery)
cat(jsonlite::toJSON(out,auto_unbox=TRUE,na="null"))
`
const oracle = JSON.parse(execFileSync(process.env.RSCRIPT || 'Rscript',
  ['--vanilla','-',rules,loader], {input:source, encoding:'utf8'}))
const view = g => JSON.parse(g.view())
const apply = (g,order) => JSON.parse(g.apply(view(g).to_act,JSON.stringify(order)))
function issue(g,order) {
  const result = apply(g,order)
  assert.ok(result.ok,JSON.stringify([order,result.illegal]))
  return result.ok
}
function until(g,stop) {
  const windows = [],events = []
  for (let i=0;i<75;i++) {
    const v = view(g)
    const key = v.support?.phase ?? v.clock.phase
    if (windows.at(-1)!==key) windows.push(key)
    if (stop(v)) return {v,windows,events}
    if (v.support) {
      events.push(...issue(g,{campaign:'end'}))
      continue
    }
    const pass = apply(g,'pass')
    if (pass.ok) events.push(...pass.ok)
    else {
      const orders = LandOrders.candidates(g,v)
      const pick = orders.find(c=>['back','hold','decline','end','pass'].includes(c.id)) ?? orders[0]
      assert.ok(pick,JSON.stringify(v.clock))
      events.push(...issue(g,pick.order))
    }
  }
  assert.fail('did not reach window after '+windows.join(', '))
}
function start(t,seed=7n) {
  const g = Game.combinedGame('grazianis-offensive',seed)
  t.after(()=>g.free())
  LandOrders.deploy(g)
  return g
}
function resume(t,save) {
  const g = Game.load(save)
  t.after(()=>g.free())
  return g
}


const wreck = 'unit:it:the-san-giorgio'
const battleship = 'ship:cw:valiant'
const harbour = 'C4807'
const L = globalThis.SandLogistics
function refused(g,order,rule) {
  const before = g.save()
  const r = apply(g,order)
  assert.equal(r.illegal?.case,rule,JSON.stringify(r).slice(0,240))
  assert.equal(g.save()===before,true,'a rejected order changed the game')
}
function opening(t) {
  const g = start(t)
  until(g,v=>!v.support&&v.clock.phase==='organisation')
  return g
}

test('3:35:25 | San Giorgio cannot move from Tobruk',t=>{
  const g = opening(t)
  assert.equal(oracle.port,'30.17')
  const {v} = until(g,v=>!v.support&&v.clock.segment==='movement')
  assert.equal(v.to_act,'axis')
  assert.equal(v.pieces[wreck].location.hex,harbour)
  refused(g,{move:{pieces:[wreck],path:['C4707'],assault:false}},oracle.port)
})

test('3:40:38 and 3:41:08 | station Valiant and fire at it from the Tobruk blockship',t=>{
  const snapshot = JSON.parse(opening(t).save())
  // GT1 naval operations are closed by §60.45. Move only the date of
  // this organisation snapshot to test the GT2 fleet decision.
  snapshot.clock.game_turn = 2
  const g = resume(t,JSON.stringify(snapshot))
  const first = until(g,v=>!v.support && v.clock.phase==='cw-fleet').v
  assert.equal(first.to_act,'cw')
  assert.equal(oracle.sailed,harbour)
  const cost = () => JSON.stringify(['axis','cw'].map(side=>g.state.logistics[side].dumps))
  const standing = cost()
  refused(g,{station:{ship:wreck,hex:'C4321'}},'30.1x')
  issue(g,{station:{ship:battleship,hex:harbour}})
  assert.equal(cost()===standing,true,'stationing the warship spent supplies')
  assert.deepEqual([oracle.sailing,oracle.fire],[0,0])
  assert.equal(view(g).pieces[battleship].location.hex,harbour)
  const naval = {barrage:{points:6}}
  assert.equal(L.fireCost(g.ctx({side:'cw'}),[battleship],naval),0)
  until(g,v=>!v.support && v.clock.segment==='barrage')
  const fire = {barrage:{fires:[{piece:wreck,points:2,target:battleship}]}}
  const quiet = {barrage:{fires:[]}}
  assert.equal(L.fireCost(g.ctx({side:'axis'}),[wreck],fire),0)
  const events = []
  const firingStocks = cost()
  for (let i=0;i<2;i++) {
    const side = view(g).to_act
    if (side==='axis') {
      const sealed = JSON.parse(g.sealedOptions(side)).ok.barrage.firers
      const shore = sealed.find(f=>f.piece===wreck)
      assert.equal(shore?.ship_points?.[battleship],2)
    }
    events.push(...issue(g,side==='axis'?fire:quiet))
  }
  const hit = events.find(e=>e['ship-shelled'])?.['ship-shelled']
  assert.ok(hit,'the blockship shot did not resolve')
  assert.deepEqual([hit.firers,hit.target,hit.points],[[wreck],battleship,2])
  assert.equal(hit.damage,oracle.table[String(hit.reading)])
  assert.deepEqual(oracle.battle.map(x=>[x.roll,x.gun,x.aa,x.second,x.paid]),
    [[11,6,12,'30.39',0],[62,6,12,'30.39',0],[66,5,10,'30.39',0]])
  assert.equal(cost()===firingStocks,true,'blockship fire spent supplies')
  assert.ok(!events.some(e=>e['ammunition-spent']))
  assert.equal(JSON.parse(g.save()).blockship_fired,true)
})

test('3:28:20 | the Axis coaster is cargo shipping outside the warship target roster',t=>{
  assert.equal(oracle.attack,'41.34')
  assert.equal(oracle.cargo,'ship')
  const g = opening(t)
  const {v} = until(g,v=>!v.support&&v.clock.segment==='movement')
  assert.ok(v.pieces[battleship])
  assert.ok(v.fleet[battleship])
  const ships = g.state.convoys.ships
  assert.ok(ships.some(s=>s.id==='A'))
  for (const s of ships) {
    assert.ok(!Object.hasOwn(v.fleet,s.id))
    assert.ok(!Object.hasOwn(v.pieces,s.id))
  }
})

test('3:41:08 | §30.35 ordinary 105/28 guns spend ammo and pool before rounding',t=>{
  const original = JSON.parse(opening(t).save())
  original.clock.game_turn = 2
  const baseline = resume(t,JSON.stringify(original))
  until(baseline,v=>!v.support && v.clock.phase==='cw-fleet')
  issue(baseline,{station:{ship:battleship,hex:harbour}})
  until(baseline,v=>!v.support && v.clock.segment==='barrage')
  const saved = baseline.save()
  // A controlled position just before firing. Replace the artillery
  // regiment's armament and personal load, keeping its unit identity.
  const id = 'unit:it:1st-libyan-artillery-regt'
  for (const [i,points] of [4,9].entries()) {
    const raw = JSON.parse(saved)
    const p = raw.pieces[id]
    Object.assign(p,{location:{hex:harbour},toe:points,weapons:[{weapon:'105/28 Gun',points}]})
    const side = raw.sandfront.logistics.axis
    const ammo = 4*points
    side.units[id].ammo = ammo
    if (side.dumps[harbour]) side.dumps[harbour].ammo = 0
    for (const truck of side.trucks) if (truck.hex===harbour) truck.cargo.ammo = 0
    const g = resume(t,JSON.stringify(raw))
    const fire = {barrage:{fires:[{piece:id,points,target:battleship}]}}
    const events = []
    const ref = oracle.batteries[i]
    for (let turn=0;turn<2;turn++) {
      const axis = view(g).to_act==='axis'
      if (axis) {
        const rows = JSON.parse(g.sealedOptions('axis')).ok.barrage.firers
        const legal = rows.find(f=>f.piece===id)
        assert.ok(legal?.targets.includes(battleship),JSON.stringify(legal??'battery absent'))
        assert.equal(L.fireCost(g.ctx({side:'axis'}),[id],fire),ammo)
      }
      events.push(...issue(g,axis?fire:{barrage:{fires:[]}}))
    }
    const shot = events.find(e=>e['ship-shelled'])?.['ship-shelled']
    assert.ok(shot)
    assert.deepEqual([shot.firers,shot.target,shot.points],[[id],battleship,Math.ceil(ref.points)])
    assert.equal(shot.damage,ref.readings[String(shot.reading)])
    assert.equal(g.state.logistics.axis.units[id].ammo,0)
    // Explicit divergences. R accepts the ordinary gun order without
    // consuming supplies, and chart_column leaves 40.5 outside its bands.
    assert.equal(ref.untouched,true)
    assert.deepEqual([ref.points,ref.column,ref.damage,ref.full],
      i===0?[18,1,1,1]:[40.5,0,0,1])
  }
})
