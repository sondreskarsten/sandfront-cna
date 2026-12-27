// Run from the repository root with SANDFRONT_RULES pointing at the clean R checkout.
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {test} from 'node:test'
import {fileURLToPath} from 'node:url'
import {Game, LandOrders} from '../land-runtime.mjs'

const rules = process.env.SANDFRONT_RULES
assert.ok(rules, 'Set SANDFRONT_RULES to the local sandfront-rules checkout')
const git = (...args) => execFileSync('git', ['-C',rules,...args], {encoding:'utf8'}).trim()
assert.equal(git('rev-parse','HEAD'), 'de6548af9c1bcf41949cb8fa3475272d0b9eb062')
assert.equal(git('status','--porcelain','--','R','data','NAMESPACE','data-raw/json'), '', 'Use a clean oracle')

// Use the same isolated namespace as rules-parity.R. Minimal R states exercise the
// rules directly, without conflating setup AI, PRNG, or phase guards with adjudication.
const loader = fileURLToPath(new URL('../audit/2026-12-26-functions/load.R', import.meta.url))
const source = String.raw`
args <- commandArgs(TRUE)
source(args[2])
r <- load_rules(args[1])
# Reversing otherwise identical R pool rows changes which type comes first.
# Total shares are still determined only by the combined count (§20.74).
staged <- function(order) {
  s <- r$game_new(r$example_map(), turn=10, strict=FALSE)
  s$pool <- tibble::tibble(nation="Commonwealth", item=order, points=10,
                           arrives_turn=10, arrived=FALSE)
  steps <- r$sequence_of_play(s$options$logistics,s$options$air)
  rows <- list()
  for (stage in 1:3) {
    s$clock$step <- which(steps$key=="arrival" & steps$stage==stage)[1]
    s$clock$stage <- stage
    s <- r$arrive(s)
    stopifnot(identical(s$pool$landed, r$arrive(s)$pool$landed))
    rows[[stage]] <- s$pool$landed[match(c("Medium Truck","Infantry"),s$pool$item)]
  }
  rows
}
out <- list(due=5+r$replacement_lead("Commonwealth"),balanced=r$split_by_stage(31),
            trucksFirst=staged(c("Medium Truck","Infantry")), menFirst=staged(c("Infantry","Medium Truck")))
cat(jsonlite::toJSON(out,auto_unbox=TRUE))
`
const oracle = JSON.parse(execFileSync(process.env.RSCRIPT || 'Rscript',
  ['--vanilla','-',rules,loader], {input:source, encoding:'utf8'}))

const P = globalThis.SandProduction
const L = globalThis.SandLogistics
function pool(side = 'cw', turn = 5) {
  const c = {scenario:'campaign-game', group:1, side, turn, stage:1, phase:'production',
    view:{pieces:{},replacement_room:{}}, emit() {}, effect() {}, roll:() => 2}
  c.logistics = L.create(c)
  c.logistics.cw.trucks = []
  c.convoys = globalThis.SandConvoys.create(c)
  c.production = P.create(c)
  P.begin(c)
  return c
}
function order(c,...ids) {
  for (const id of ids) {
    const before = JSON.stringify(c.production)
    const offers = P.options(c)
    assert.equal(JSON.stringify(c.production),before)
    assert.equal(new Set(offers.map(x => x.id)).size,offers.length)
    assert.ok(offers.some(x => x.id === id),'missing '+id+' in '+offers.map(x => x.id))
    P.act(c,id)
    assert.equal(P.validate(structuredClone(c.production)),true)
  }
}
const total = lots => lots.reduce((n,x) => n + x.n,0)
const stages = lots => [1,2,3].map(stage => total(lots.filter(x => x.stage === stage)))
function issue(c,turn,stage) {
  Object.assign(c,{phase:'arrivals',turn,stage})
  P.arrivals(c)
  const snap = JSON.stringify([c.production,c.logistics])
  P.arrivals(c)
  assert.equal(JSON.stringify([c.production,c.logistics]),snap)
}
function controlled() {
  const c = pool()
  assert.deepEqual(c.production.cw.roll,{draws:[2,12,0],infantry:15,due:oracle.due})
  order(c,'trucks','buy-cw0-2')
  return c
}
function copy(c) {
  const d = {...c}
  for (const record of ['production','logistics','convoys']) d[record] = JSON.parse(JSON.stringify(c[record]))
  return d
}

test('§20.74 | owner can select either R pool order without changing the three shares', () => {
  for (const [exchanges,expected] of [
    [['stage-cwInf-1','swap-medium-3-3','stage-cwInf-1','swap-medium-2-1'],oracle.trucksFirst],
    [['stage-medium-1','swap-cwInf-3-3'],oracle.menFirst]
  ]) {
    const c = pool('cw',6)
    // Controlled draw identical to the R fixture. The video example below
    // separately exercises the actual table roll and equipment supply.
    c.production.cw.roll = {draws:[0,10,0],infantry:10,due:10}
    order(c,'stages',...exchanges)
    P.finish(c)
    assert.deepEqual(stages(c.production.cw.incoming),[7,7,6])
    for (const stage of [1,2,3]) {
      issue(c,10,stage)
      const trucks = c.logistics.cw.trucks.reduce((n,t) => n+t.count,0)
      const infantry = total(c.production.cw.stocks.filter(x => x.id === 'cwInf'))
      assert.deepEqual([trucks,infantry],expected[stage-1])
    }
    assert.deepEqual(c.production.cw.incoming,[])
  }
})

test('GT5 all twos | retain cities, charged points and training dates for the revised arrivals', () => {
  const c = controlled(), before = P.score(c)
  const legacy = copy(c)
  assert.ok(!('stageMix' in legacy.production.cw.roll))
  assert.equal(P.validate(legacy.production),true)
  P.finish(legacy)
  const old = legacy.production.cw.incoming
  assert.deepEqual(stages(old),[11,10,10])
  assert.deepEqual(stages(old.filter(x => x.id === 'cw0')),[1,1,0])

  order(c,'stages','stage-cw0-1')
  const resumed = copy(c)
  order(resumed,'swap-cwInf-3-1')
  const edited = copy(resumed)
  order(edited,'back')
  assert.equal(P.score(edited),before)
  P.finish(edited)
  const a = edited.production.cw
  assert.equal(a.roll,undefined)
  assert.ok(a.incoming.every(x => x.due === 9))
  assert.deepEqual(stages(a.incoming),oracle.balanced)
  assert.deepEqual(stages(a.incoming.filter(x => x.id === 'cw0')),[0,1,1])
  assert.deepEqual(stages(a.incoming.filter(x => x.id === 'cwInf')),[6,5,4])
  for (const [hex,n] of [['E3613',3],['E1730',28]]) {
    assert.equal(total(a.incoming.filter(x => x.hex === hex)),n)
  }
  issue(edited,8,3)
  assert.equal(total(a.incoming),31)
  for (const stage of [1,2,3]) issue(edited,9,stage)
  assert.deepEqual(a.stocks.filter(x => x.id === 'cw0').map(x => [x.n,x.ready]),[[1,32],[1,33]])
  assert.deepEqual(a.stocks.filter(x => x.id === 'cwInf').map(x => [x.n,x.ready]),[[6,28],[5,29],[4,30]])
  assert.equal(edited.logistics.cw.trucks.reduce((n,t) => n+t.count,0),14)
  assert.equal(P.score(edited),before)
  order(resumed,'stages-reset')
  P.finish(resumed)
  assert.deepEqual(resumed.production.cw.incoming,old)
})

test('Further purchases preserve the mix and extend the balanced totals, including destination changes', () => {
  const c = controlled()
  order(c,'stages','stage-cw0-1','swap-cwInf-3-1','back','destination','city-E3613','trucks','buy-cw7-1')
  P.finish(c)
  const lots = c.production.cw.incoming
  assert.deepEqual(stages(lots),[11,11,10])
  assert.deepEqual(stages(lots.filter(x => x.id === 'cw0')),[0,1,1])
  assert.equal(total(lots.filter(x => x.id === 'cw7')),1)
  assert.ok(lots.filter(x => ['cw7','cwInf'].includes(x.id)).every(x => x.hex === 'E3613'))
  assert.ok(lots.filter(x => ['light','medium','cw0'].includes(x.id)).every(x => x.hex === 'E1730'))
})

test('Reject absent, same-stage, same-type, excessive or stale exchanges and forged stage mixes', () => {
  const c = controlled()
  const refused = (d,id) => {
    const before = JSON.stringify(d.production)
    assert.throws(() => P.act(d,id))
    assert.equal(JSON.stringify(d.production),before)
  }
  refused(pool('axis'),'stages')
  refused(pool('cw',108),'stages')
  refused(c,'stage-cw0-1')
  order(c,'stages')
  refused(c,'stage-cw0-3')
  order(c,'stage-cw0-1')
  for (const id of ['swap-cwInf-1-1','swap-cw0-2-1','swap-medium-2-2','swap-heavy-2-1']) refused(c,id)
  order(c,'swap-cwInf-3-1')
  refused(c,'swap-cwInf-3-1')
  for (const change of [
    m => {m.cw0[0]++}, m => {m.cw0 = [1,1,0]}, m => {m.extra = [0,0,0]},
    m => {m.cw0[1]--; m.medium[1]++}, m => {m.cw0[1] -= .5; m.medium[1] += .5}
  ]) {
    const bad = structuredClone(c.production)
    change(bad.cw.roll.stageMix)
    assert.throws(() => P.validate(bad))
  }
})

test('Campaign seed 7 | linked city commands survive the real support menu and a save mid-selection', () => {
  let g = Game.combinedGame('campaign-game',7n)
  try {
    LandOrders.deploy(g)
    const view = () => JSON.parse(g.view())
    const select = id => JSON.parse(g.apply(view().to_act,JSON.stringify({campaign:id})))
    const command = (id,hex) => {
      const x = view().support.commands.find(o => o.id === id)
      assert.ok(x,'missing '+id)
      if (hex) assert.equal(x.hex,hex)
      assert.ok(select(id).ok)
    }
    for (let i = 0; i < 60; i++) {
      const v = view()
      if (v.to_act === 'cw' && v.support?.phase === 'production') break
      assert.ok(JSON.parse(g.apply(v.to_act,JSON.stringify(LandOrders.candidates(g,v)[0].order))).ok)
    }
    assert.deepEqual(g.state.production.cw.roll,{draws:[4,20,0],infantry:0,due:5})
    assert.equal(LandOrders.choose(g,view()),'campaign-end')
    command('stages')
    command('stage-light-1','E1730')
    const save = g.save()
    const resumed = Game.load(save)
    g.free()
    g = resumed
    assert.ok(select('swap-medium-1-1').illegal)
    assert.ok(g.save() === save,'an invalid swap must leave the saved game intact')
    command('swap-medium-3-1','E1730')
    command('back')
    assert.ok(select('end').ok)
    const lots = g.state.production.cw.incoming.filter(x => x.due === 5)
    assert.deepEqual(stages(lots),[8,8,8])
    assert.deepEqual(stages(lots.filter(x => x.id === 'light')),[1,1,2])
    assert.deepEqual(stages(lots.filter(x => x.id === 'medium')),[7,7,6])
  } finally {
    g.free()
  }
})
