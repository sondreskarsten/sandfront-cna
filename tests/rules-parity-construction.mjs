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
hex <- "C4218"
steps <- r$sequence_of_play(logistics=TRUE,air=TRUE)
order <- steps$key[steps$stage==1 & steps$phase=="organization"]
at <- function(s,key,stage=1) {
  s$clock$step <- which(steps$key==key & steps$stage==stage)[1]
  s$clock$stage <- stage
  s
}
s <- r$add_custom_unit(bare,"201st Engineers","Italian",hex,r$strength_of("m",4,"Italian"),category="engineer")
s <- r$add_dump(s,hex,"axis",stores=20,ammunition=20,water=10)
s$weather <- list(kind="hot",sections=LETTERS[1:5])
start <- function(project) r$begin_construction(at(s,"construction"),project,"201st Engineers")
stock <- function(x) with(x$supplies,c(stores,ammunition,water))
mine <- function(x) any(x$works$kind=="minefield" & x$works$hex==hex)
build <- function(project) {
  q <- start(project)
  z <- r$enter_step(at(q,"stage end"),NULL)
  x <- r$enter_step(at(z,"construction",2),NULL)
  list(cost=stock(s)-stock(q),count=c(q$projects$done,z$projects$done),exists=c(mine(q),mine(z),mine(x)),
       real=r$get_mark(x,hex,"dummy minefield")==0,done=nrow(x$projects))
}
storm <- function(kind) {
  wet <- s
  wet$weather$kind <- kind
  from <- at(wet,"construction")
  job <- start("minefield")
  job$weather <- wet$weather
  held <- r$enter_step(at(job,"stage end"),NULL)
  list(begin=case(r$begin_construction(from,"minefield","201st Engineers")),
       alternate=case(r$start_project(from,"minefield","201st Engineers")),
       counted=held$projects$done,present=nrow(held$projects),built=mine(held))
}
watered <- r$advance_to(at(s,"water"),"construction")
late <- case(r$begin_construction(watered,"minefield","201st Engineers"))
out <- list(order=order,real=build("minefield"),dummy=build("dummy minefield"),storms=lapply(c("rainstorm","sandstorm"),storm),
            afterWater=sum(watered$supplies$water),late=late)
cat(jsonlite::toJSON(out,auto_unbox=TRUE,na="null"))
`
const oracle = JSON.parse(execFileSync(process.env.RSCRIPT || 'Rscript',
  ['--vanilla','-',rules,loader], {input:source, encoding:'utf8'}))
const h = 'C4218'
const builder = 'unit:it:201st-engineer-bn'
const view = g => JSON.parse(g.view())
const apply = (g,order) => JSON.parse(g.apply(view(g).to_act,JSON.stringify(order)))
const build = item => ({build:{item,hex:h,builders:[builder]}})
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
const land = v => v.clock.phase==='organisation' && !v.support
const training = v => v.support?.phase==='training'
const balance = g => ['stores','ammo','water'].map(k=>globalThis.SandLogistics.available(g.ctx(),h,k,[builder]))

test('3:01:12 | GT1 Graziani organisation windows and the water-first default under §48.0',t=>{
  const g = start(t)
  const result = until(g,training)
  assert.deepEqual(oracle.order,['water','reorganization','construction','training','supply distribution','tactical shipping'])
  assert.equal(result.v.to_act,'cw')
  assert.equal(result.v.weather,'hot')
  assert.deepEqual(g.state.queue.map(q=>q.phase),
    ['training','logistics','logistics','works','works','harbour','harbour'])
  const original = g.save()
  assert.deepEqual(until(g,land).windows,['training','logistics','works','harbour','organisation'])
  assert.equal(view(g).to_act,'axis')
  // The R fixture is one engineer unit. Its automatic water issue costs
  // two. The full native stack consumes all ten in this controlled fork.
  assert.equal(oracle.afterWater,8)
  assert.equal(oracle.late,'24.13')
  const snapshot = JSON.parse(original)
  const stock = snapshot.sandfront.logistics
  stock.axis.dumps[h].water = 10
  for (const truck of stock.axis.trucks) if (truck.hex===h) truck.cargo.water = 0
  stock.wells[h] = {depleted:true}
  const limited = resume(t,JSON.stringify(snapshot))
  issue(limited,{campaign:'end'})
  assert.equal(view(limited).support.phase,'logistics')
  assert.equal(balance(limited)[2],10)
  assert.ok(limited.choices().some(o=>o.id==='water-now'))
  const order = build('real-minefield')
  const before = limited.save()
  assert.equal(apply(limited,order).illegal.case,'48.0')
  assert.equal(limited.save()===before,true)
  until(limited,land)
  assert.equal(balance(limited)[2],0)
  const after = limited.save()
  assert.match(apply(limited,order).illegal.reason,/needs 10 water and has 0/)
  assert.equal(limited.save()===after,true)
})

const other = 'D3612'
function inspect(v,real) {
  const a = v.minefields[h], b = v.minefields[other]
  assert.equal(a.side,'axis')
  assert.equal(b.side,'cw')
  const [own,enemy] = v.to_act==='axis' ? [a,b] : [b,a]
  assert.equal(Object.hasOwn(enemy,'real'),false,'enemy minefield leaked during '+(v.support?.phase??v.clock.phase))
  assert.equal(own.real,v.to_act==='axis'?real:!real)
}

test('3:05:43 | §§24.11, 24.31, 3.61 hidden minefields finish at the next organisation and stay private on handoff',t=>{
  const g = start(t)
  const v = until(g,land).v
  assert.equal(v.weather,'hot')
  for (const real of [true,false]) {
    const owner = resume(t,g.save())
    const item = real?'real-minefield':'dummy-minefield'
    const reference = real?oracle.real:oracle.dummy
    assert.equal(reference.real,real)
    assert.deepEqual(reference.count,[0,1])
    assert.deepEqual(reference.exists,[false,false,true])
    assert.equal(reference.done,0)
    const before = balance(owner)
    issue(owner,build(item))
    assert.deepEqual(balance(owner).map((n,i)=>before[i]-n),reference.cost)
    assert.equal(owner.board.projects[h].stages,reference.count[0])
    assert.equal(!!owner.board.minefields?.[h],reference.exists[0])
    issue(owner,'pass')
    assert.equal(view(owner).to_act,'cw')
    assert.equal(Object.hasOwn(view(owner).projects[h],'item'),false)
    // Add one controlled Commonwealth dump under the existing 7th Armour HQ.
    // Both sides start their projects via the normal build command.
    const snapshot = JSON.parse(owner.save())
    const dumps = snapshot.sandfront.logistics.cw.dumps
    assert.equal(dumps[other],undefined)
    dumps[other] = {ammo:30,stores:30,fuel:0,water:40}
    const both = resume(t,JSON.stringify(snapshot))
    issue(both,{build:{hex:other,item:real?'dummy-minefield':'real-minefield',builders:['unit:cw:7th-armored-div-hq']}})
    const counted = until(both,v=>v.clock.stage===2).v
    assert.equal(counted.clock.phase,'initiative-declaration')
    assert.equal(counted.projects[h].stages,reference.count[1])
    assert.equal(counted.projects[h].item,item)
    assert.equal(Object.hasOwn(counted.projects[other],'item'),false)
    assert.equal(!!counted.minefields?.[h],reference.exists[1])
    const next = resume(t,both.save())
    const completed = until(next,training)
    assert.equal(!!completed.v.projects?.[h],false)
    assert.equal(!!completed.v.minefields?.[h],reference.exists[2])
    assert.deepEqual(completed.events.filter(e=>e['minefield-laid']).map(e=>e['minefield-laid'].hex).sort(),[h,other])
    const windows = []
    for (let i=0;i<10;i++) {
      const active = view(next)
      windows.push([active.support?.phase??active.clock.phase,active.to_act])
      inspect(active,real)
      if (!active.support) break
      if (i===0) {
        const copy = resume(t,next.save())
        inspect(view(copy),real)
      }
      issue(next,{campaign:'end'})
    }
    assert.deepEqual(windows,[['training','cw'],['logistics','axis'],['logistics','cw'],
      ['works','axis'],['works','cw'],['harbour','cw'],['organisation','axis']])
  }
})

test('2:15:45 | §§24.22, 29.42, 29.54 storms bar starts at the site and preserve earlier projects',t=>{
  const g = start(t,1n)
  const {v} = until(g,land)
  assert.deepEqual(v.weather,{rainstorm:{sheets:['B','C','D']}})
  const initial = JSON.parse(g.save())
  const orders = [build('real-minefield'),build('dummy-minefield'),build('fortification')]
  orders[2].build.builders.push('unit:it:114th-infantry-bn')
  const preview = (game,order) => JSON.parse(game.preview('axis',JSON.stringify(order)))
  for (const [i,kind] of ['rainstorm','sandstorm'].entries()) {
    const denied = i===0?'29.54':'29.42'
    const r = oracle.storms[i]
    assert.equal(r.begin,'24.22')
    assert.equal(r.alternate,null) // R start_project lacks the site weather guard.
    const weather = i===0?v.weather:{sandstorm:{sheets:['C']}}
    const wet = resume(t,JSON.stringify({...initial,weather}))
    const dry = resume(t,JSON.stringify({...initial,weather:{[kind]:{sheets:['D']}}}))
    const before = wet.save()
    for (const order of orders) {
      assert.ok(preview(dry,order).ok)
      assert.equal(preview(wet,order).illegal?.case,denied,kind+' preview of '+order.build.item)
      assert.equal(apply(wet,order).illegal?.case,denied,kind+' order for '+order.build.item)
      assert.equal(wet.save()===before,true,'a rejected project spent supplies or reserved a builder')
    }
    // Subject a project that has already been paid for to a controlled storm.
    issue(dry,orders[0])
    const underway = JSON.parse(dry.save())
    const held = resume(t,JSON.stringify({...underway,weather}))
    const stage = until(held,v=>v.clock.stage===2).v
    assert.equal(r.present,1)
    assert.equal(r.counted,0)
    assert.equal(stage.projects[h].stages,r.counted)
    assert.equal(!!stage.minefields?.[h],r.built)
  }
})
