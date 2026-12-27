// Run from the repository root with SANDFRONT_RULES pointing at the clean R checkout.
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {test} from 'node:test'
import {fileURLToPath} from 'node:url'
import {Game, LandOrders} from '../land-runtime.mjs'

const rules = process.env.SANDFRONT_RULES
assert.ok(rules, 'Set SANDFRONT_RULES to the local sandfront-rules checkout')
const git = (...args) => execFileSync('git', ['-C',rules,...args], {encoding:'utf8'}).trim()
assert.equal(git('rev-parse','HEAD'), 'c62ff7e52f1923270bcadf5a9d7b40dfd5faf295')
assert.equal(git('status','--porcelain','--','R','data','NAMESPACE','data-raw/json'), '', 'Use a clean oracle')

// Use the real R scenario setup. At the arrival step isolate planned points
// from newly arriving whole units, retaining the original forces on the map.
const loader = fileURLToPath(new URL('../audit/2026-12-26-functions/load.R', import.meta.url))
const source = String.raw`
args <- commandArgs(TRUE)
source(args[2])
r <- load_rules(args[1])
s <- r$scenario_game("Operation Crusader", logistics=TRUE,air=TRUE)
west <- r$combat_units(s,"commonwealth")$hex
west <- west[r$on_map(west)]
case <- function(expr) tryCatch({force(expr); NA_character_},rule_violation=function(e)e$case)
due <- r$replacements_before_play(s,"German")
planning <- vapply(due, function(t) r$production_turn(s,"German",t), numeric(1))
s <- r$plan_replacements(s,"German","Infantry",5,57)
convoy <- function(turn) r$plan_convoy(s,2,ammunition=1,stage=3,roll=2,replacements=TRUE,turn=turn)
out <- list(start=c(s$clock$turn,s$clock$stage),due=due,planning=planning,
            west=sum(r$hex_xy(west)$x <= r$hex_xy("D3714")$x),level=r$port_level(s,"Benghazi"),
            tons=r$convoy_replacement_tons(s,57), rollRefused=case(r$roll_convoy_tonnage(s,roll=2,turn=57)),
            sailRefused=case(convoy(57)), permitted=r$convoys_before_play(s),nextSailing=convoy(58)$convoys$turn)
s <- r$set_mark(s,"game","setup open",0,"segment")
steps <- r$sequence_of_play(TRUE,TRUE)
s$clock$step <- which(steps$key=="arrival" & steps$stage==3)[1]
s <- r$book_leftovers(s)
out$noSailing <- is.na(r$convoy_tonnage_rolled(s,57)) && !nrow(s$convoys) && is.na(s$pool$lane)
out$diversion <- case(r$arrive(s,axis="Benghazi",units=integer()))
a <- r$arrive(s,units=integer())
draft <- a$units[a$units$category=="replacement",]
out$landed <- list(points=a$pool$landed,hex=draft$hex,training=draft$training,lost=a$pool$lost)
cat(jsonlite::toJSON(out,auto_unbox=TRUE))
`
const oracle = JSON.parse(execFileSync(process.env.RSCRIPT || 'Rscript',
  ['--vanilla','-',rules,loader], {input:source, encoding:'utf8'}))

test('§62.47 | the opening draft arrives at Tripoli without a turn 57 sailing', () => {
  assert.deepEqual(oracle.start,[57,3])
  assert.deepEqual(oracle.due,[57,58,59])
  assert.deepEqual(oracle.planning,[55,56,57])
  assert.equal(oracle.tons,150)
  assert.equal(oracle.rollRefused,'56.21')
  assert.equal(oracle.sailRefused,'56.21')
  assert.equal(oracle.permitted,58)
  assert.equal(oracle.nextSailing,58)
  assert.equal(oracle.noSailing,true)
  assert.equal(oracle.level,3)
  assert.ok(oracle.west > 0)
  assert.equal(oracle.diversion,'20.15')
  assert.deepEqual(oracle.landed,{points:5,hex:'Tripoli',training:0,lost:0})

  const c = {side:'axis',scenario:'operation-crusader',group:3,phase:'production',turn:55,stage:3,
    view:{pieces:{},replacement_room:{}},emit() {},effect() {},roll:() => assert.fail('unexpected roll')}
  const P = globalThis.SandProduction
  c.logistics = globalThis.SandLogistics.create(c)
  c.convoys = globalThis.SandConvoys.create(c)
  c.production = P.create(c)
  P.begin(c)
  const sea = JSON.stringify(c.convoys)
  const old = P.score(c)
  const orders = P.options(c)
  assert.ok(orders.every(x => x.priority <= 0))
  assert.ok(!orders.some(x => x.id === 'destination' || x.id.startsWith('port-')))
  assert.throws(() => P.act(c,'port-2-1'))
  // Empty replacement_room has no staff request for five. Place five
  // genuine one-point orders and check that arrival merges them once.
  const draft = orders.find(x => x.id === 'buy-de0-1')
  assert.match(draft.detail,/Turn 57 · Tripoli · stage 3/)
  for (let i = 0; i < 5; i++) P.act(c,draft.id)
  P.finish(c)
  const a = c.production.axis
  // §64.74 scores unused production in campaigns. Crusader only charges the pool.
  assert.equal(old,0)
  assert.equal(P.score(c),old)
  assert.equal(a.orders.de0[55],5)
  assert.equal(a.incoming.length,5)
  for (const x of a.incoming) assert.deepEqual(x,{id:'de0',n:1,due:57,stage:3,hex:'Tripoli'})
  assert.equal(P.validate(structuredClone(c.production)),true)
  for (const patch of [{stage:1},{stage:2},{due:58},{hex:'A4827'},{n:2}]) {
    const bad = structuredClone(c.production)
    Object.assign(bad.axis.incoming[0],patch)
    assert.throws(() => P.validate(bad))
  }
  Object.assign(c,{phase:'arrivals',turn:57,stage:2})
  P.arrivals(c)
  assert.equal(a.stocks.length,0)
  c.stage = 3
  P.arrivals(c)
  P.arrivals(c)
  assert.deepEqual(a.incoming,[])
  assert.equal(a.stocks.length,1)
  const lot = a.stocks[0]
  assert.deepEqual([lot.n,lot.hex,lot.ready],[oracle.landed.points,oracle.landed.hex,174])
  assert.equal(P.score(c),old)
  assert.equal(a.orders.de0[55],5)
  assert.equal(JSON.stringify(c.convoys),sea)
})

test('Setup saved before deployment reloads twice and keeps its original queue', () => {
  const initial = Game.combinedGame('operation-crusader',7n)
  let fresh
  try { fresh = initial.save() } finally { initial.free() }
  assert.equal(JSON.parse(fresh).sandfront.crusader_opening,true)
  // The pre-change v1 envelope has the same replacement flag and no new marker.
  const legacy = fresh.replace(',"crusader_opening":true','')
  assert.ok(legacy !== fresh)
  let reference
  for (const [source,planning] of [[fresh,oracle.planning],[legacy,[56,57]]]) {
    const once = Game.load(source)
    let snapshot
    try { snapshot = once.save() } finally { once.free() }
    assert.ok(snapshot === source,'avoid echoing native fields in the extension')
    const g = Game.load(snapshot)
    try {
      LandOrders.deploy(g)
      assert.deepEqual(g.state.queue.filter(x => x.phase === 'production').map(x => x.turn),planning)
      assert.equal(JSON.parse(g.save()).sandfront.crusader_opening,undefined)
      if (source === fresh) {
        assert.equal(LandOrders.choose(g,JSON.parse(g.view())),'campaign-end')
        assert.ok(JSON.parse(g.apply('axis',JSON.stringify({campaign:'end'}))).ok)
      }
      const next = LandOrders.choose(g,JSON.parse(g.view()))
      while (g.current?.phase === 'production') {
        assert.ok(JSON.parse(g.apply('axis',JSON.stringify({campaign:'end'}))).ok)
      }
      const state = JSON.parse(g.save()).sandfront
      const result = {next,queue:state.queue,rng:state.rng,orders:state.production.axis.orders,
        incoming:state.production.axis.incoming,shipping:state.convoys.scheduled}
      if (source === fresh) reference = result
      else assert.deepEqual(result,reference,'declining the extra draft must preserve the old plan and dice')
    } finally { g.free() }
  }
})
