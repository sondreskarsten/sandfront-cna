// Run from the repository root with SANDFRONT_RULES pointing at the clean R checkout.
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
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
h <- "C3823"
new <- function() r$game_new(r$printed_map("C"), 1, logistics = TRUE)
gun <- function(n = 1) r$strength_of("65/17 Gun", n, "Italian")
light <- r$strength_of("Light (20mm M/35 Breda)", 3, "Italian")
blank <- new()
loads <- function() {
  s <- r$add_custom_unit(blank, "Battery", "Italian", h, r$strength_of("75/27 Gun", 6, "Italian"))
  s <- r$add_custom_unit(s, "Guns HQ", "Italian", h, gun(), category = "headquarters")
  s <- r$add_custom_unit(s, "Plain HQ", "Italian", h, r$strength_of("m", 1, "Italian"), category = "headquarters")
  s <- r$add_custom_unit(s, "Mixed", "Italian", h, rbind(gun(2),light))
  vapply(s$units$name, function(n) unname(r$ammunition_load(s, n)), numeric(1), USE.NAMES = FALSE)
}
trial <- function(holder, rounds = 60, personal = 1) {
  first <- holder %in% c("first","away","enemy")
  where <- if (holder == "away") "C3923" else h
  nation <- if (holder == "enemy") "Commonwealth" else "Italian"
  s <- r$add_custom_unit(blank, "Guns HQ", "Italian", h, gun(), category = "headquarters")
  s <- r$add_custom_unit(s, "Carrier", nation, where,
                          if (first) r$strength_of("m",1,nation),
                          if (first) "headquarters" else "truck",
                          trucks = if (holder == "third") c(0,0,10) else c(0,10,0))
  id <- as.character(s$units$unit_id)
  s <- r$put_supplies(s,h,"axis","load",id[1],ammunition = personal)
  s <- r$put_supplies(s,where,s$units$side[2],"cargo",id[2],ammunition = rounds)
  # A second unit's private shot is never a contribution to a neighbour.
  if (first) s <- r$put_supplies(s,where,s$units$side[2],"load",id[2],ammunition = 1)
  accessible <- r$usable_stock(s,h,"axis",s$units$unit_id[1])$ammunition
  filled <- r$issue_ammunition(s)
  held <- function(x, kind, owner) sum(x$supplies$ammunition[x$supplies$kind == kind & x$supplies$holder == owner])
  shot <- tryCatch({
    paid <- r$spend_ammunition(s,s$units[1,],r$ammunition_use(1,"barrage"),"barrage")
    sum(s$supplies$ammunition) - sum(paid$supplies$ammunition)
  }, rule_violation = function(e) e$case)
  list(available = accessible, spent = shot, gun = held(filled,"load",id[1]), cargo = held(filled,"cargo",id[2]))
}
salvo <- function(local_first = FALSE, excess = FALSE) {
  s <- r$add_custom_unit(blank, "Parent", "Italian", h, r$strength_of("m",1,"Italian"),
                         category = "headquarters", trucks = c(0,10,0))
  s <- r$add_custom_unit(s, "Battery", "Italian", h, r$strength_of("75/27 Gun", 6, "Italian"))
  for (name in c("One", "Two")) s <- r$add_custom_unit(s, name, "Italian", h, gun(), category = "headquarters")
  ids <- as.character(s$units$unit_id)
  s <- r$put_supplies(s,h,"axis","cargo",ids[1],ammunition = if (excess) 0 else 60)
  opening <- c(1, if (excess) 30 else 24, 1, 1)
  for (i in 1:4) s <- r$put_supplies(s,h,"axis","load",ids[i],ammunition = opening[i])
  tryCatch({
    for (i in 2:4) {
      if (local_first) s <- r$draw_first(s, s$units$unit_id[i], "dump")
      bill <- r$ammunition_use(c(0,6,1,1)[i],"barrage")
      s <- r$spend_ammunition(s,s$units[i,],bill,"barrage")
    }
    list(cargo = sum(s$supplies$ammunition[s$supplies$kind == "cargo"]),
         loads = sum(s$supplies$ammunition[s$supplies$kind == "load" & s$supplies$holder != ids[1]]))
  }, rule_violation = function(e) e$case)
}
out <- list(loads = loads(), close = r$ammunition_use(1,"assault",gun()$class),
            carried = salvo(), local = salvo(TRUE), excess = salvo(excess = TRUE),
            first = trial("first"), second = trial("second"), third = trial("third"),
            away = trial("away"), enemy = trial("enemy"), zero = trial("first",0,0),
            short = trial("first",2), enough = trial("first",3), full = trial("first",60,4))
cat(jsonlite::toJSON(out, auto_unbox = TRUE, na = "null"))
`
const oracle = JSON.parse(execFileSync(process.env.RSCRIPT || 'Rscript',
  ['--vanilla','-',rules,loader], {input:source, encoding:'utf8'}))

const L = globalThis.SandLogistics
const hex = 'C3823'
const gun = '65/17 Gun'
const battery = '75/27 Gun'
const aa = 'Light (20mm M/35 Breda)'
function piece(id, weapons = [], overrides = {}) {
  const toe = weapons.reduce((n,[,points]) => n + points, 0) || 1
  return {id, name:id, kind:'hq', nation:'it', side:'axis', unit_type:'Headquarters', location:{hex},
    cp_spent:0, cpa:'10', toe, equivalent:'headquarters',
    weapons:weapons.map(([weapon,points]) => ({weapon,points})), ...overrides}
}
function board(pieces, phase = 'logistics') {
  const c = {side:'axis', turn:1, stage:1, group:1, scenario:'campaign-game', phase,
    view:{pieces:Object.fromEntries(pieces.map(p => [p.id,p])), weather:'normal', zoc:{},
      player_a:'axis', clock:{half:'A'}},
    roll:()=>2, effect:()=>{}, emit:()=>{}}
  c.logistics = L.create(c)
  for (const side of ['axis','cw']) Object.assign(c.logistics[side],{trucks:[],dumps:{},dummies:[]})
  L.begin(c)
  return c
}
const army = c => c.logistics.axis
const option = (c,id) => L.options(c).find(x => x.id === id)
const total = c => Object.values(c.logistics).filter(x => x?.trucks).reduce((n,s) => n
  + Object.values(s.units).reduce((v,u) => v + u.ammo,0)
  + Object.values(s.dumps).reduce((v,d) => v + d.ammo,0)
  + s.trucks.reduce((v,t) => v + t.cargo.ammo,0),0)
function cargo(c,id,n,where = hex,side = 'axis',type = 'medium') {
  L.deposit({...c,side},where,{trucks:{[type]:10}})
  const t = c.logistics[side].trucks.at(-1)
  t.attached = id
  t.cargo.ammo = n
  return t
}
// Exercise the actual post-order charge without staging ground combat, RNG
// or an opponent's response. The Combined replay tests the land order itself.
function settle(c, shots) {
  const fires = shots.map(([piece,points]) => ({piece,points}))
  return L.call(c,'land.settle',[{barrage:{fires}},[],[]],c.view)
}

test('§50.17 | the first load follows the active weapons, including regimental HQ guns', () => {
  const pieces = [piece('battery',[[battery,6]],{kind:'combat',unit_type:'Artillery'}),
    piece('guns',[[gun,1]]), piece('plain'), piece('mixed',[[gun,2],[aa,3]],{kind:'combat',unit_type:'Artillery'})]
  const c = board(pieces)
  assert.deepEqual(oracle.loads,[24,4,1,17])
  assert.deepEqual(pieces.map(p => army(c).units[p.id].ammo),oracle.loads)
  assert.equal(L.fireCost(c,['guns'],'close_assault'),oracle.close)
  assert.equal(L.fireCost(c,['plain'],'close_assault'),1)
  assert.equal(L.fireCost(c,['guns'],'barrage'),4)
})

for (const [key,n,held] of [['first',60,1],['away',60,1],['enemy',60,1],['second',60,1],['third',60,1],
    ['zero',0,0],['short',2,1],['enough',3,1],['full',60,4]]) {
  test('§50.15 | issue and fire with ' + key + ' supplies', () => {
    function prepare() {
      const side = key === 'enemy' ? 'cw' : 'axis'
      const where = key === 'away' ? 'C3923' : hex
      const holder = ['second','third'].includes(key) ? null : 'carrier'
      const pieces = [piece('gun',[[gun,1]])]
      if (holder) pieces.push(piece(holder,[],{side,location:{hex:where}}))
      const c = board(pieces)
      army(c).units.gun.ammo = held
      army(c).units.gun.ownFirst = true
      const t = cargo(c,holder,n,where,side,key === 'third' ? 'heavy' : 'medium')
      return {c,t}
    }
    const expected = oracle[key]
    const {c,t} = prepare()
    const opening = total(c)
    assert.equal(L.available(c,hex,'ammo',['gun']),expected.available)
    assert.equal(L.available(c,hex,'ammo'),0)
    const fill = 'fill-ammo-'+hex
    assert.equal(Boolean(option(c,fill)),expected.gun > held)
    if (expected.gun > held) L.act(c,fill)
    assert.equal(army(c).units.gun.ammo,expected.gun)
    assert.equal(t.cargo.ammo,expected.cargo)
    assert.equal(total(c),opening)

    const firing = prepare()
    if (expected.spent === '50.15') {
      assert.throws(() => settle(firing.c,[['gun',1]]),/50\./)
      assert.equal(total(firing.c),opening)
    } else {
      settle(firing.c,[['gun',1]])
      assert.equal(opening-total(firing.c),expected.spent)
      assert.equal(firing.t.cargo.ammo,n-(4-held))
    }
  })
}

test('§50.15 | neither abandoned trucks nor stale positions contribute to a shot', () => {
  for (const reason of ['abandoned','truck moved','holder moved','unknown holder']) {
    const c = board([piece('gun',[[gun,1]]),piece('owner')])
    const t = cargo(c,'owner',60)
    if (reason === 'abandoned') t.abandoned = 'axis'
    if (reason === 'truck moved') t.hex = 'C3923'
    if (reason === 'holder moved') c.view.pieces.owner.location.hex = 'C3923'
    if (reason === 'unknown holder') t.attached = 'missing'
    assert.equal(L.available(c,hex,'ammo',['gun']),4)
  }
})

test('§50.17 | six battery points and two HQ guns cannot trade personal ammunition', () => {
  function force(rounds,ownFirst) {
    const c = board([piece('parent'),piece('main',[[battery,6]],{kind:'combat',unit_type:'Artillery'}),
      piece('one',[[gun,1]]),piece('two',[[gun,1]])])
    const t = cargo(c,'parent',rounds)
    const u = army(c).units
    u.one.ammo = u.two.ammo = 1
    for (const id of ['main','one','two']) u[id].ownFirst = ownFirst
    return {c,t,u}
  }
  const shots = [['main',6],['one',1],['two',1]]
  for (const ownFirst of [true,false]) {
    const {c,t,u} = force(60,ownFirst)
    const initial = total(c)
    settle(c,shots)
    assert.equal(initial-total(c),32)
    const expected = ownFirst ? oracle.carried : oracle.local
    assert.equal(t.cargo.ammo,expected.cargo)
    assert.equal(u.main.ammo+u.one.ammo+u.two.ammo,expected.loads)
    assert.equal(u.parent.ammo,1)
  }
  assert.equal(oracle.excess,'50.15')
  const {c,u} = force(0,false)
  u.main.ammo = 30
  const initial = total(c)
  assert.throws(() => settle(c,shots),/50\./)
  assert.equal(total(c),initial)
})

test('Supply request | a mixed battery requests two loads less rounds already present', () => {
  const from = 'C4020', to = 'C4021'
  for (const existing of [0,4,17]) {
    const c = board([piece('mixed',[[gun,2],[aa,3]],{kind:'combat',unit_type:'Artillery',location:{hex:to}})],'convoy')
    const src = L.deposit(c,from,{ammo:100,fuel:30,water:30,trucks:{medium:5}})
    const target = L.deposit(c,to,{ammo:existing})
    const id = 'run-'+army(c).trucks[0].id+'-'+to+'-ammo'
    const wanted = oracle.loads[3]-existing
    assert.equal(Boolean(option(c,id)),wanted > 0)
    if (wanted > 0) L.act(c,id)
    assert.equal(src.ammo,100-wanted)
    assert.equal(target.ammo,existing+wanted)
    assert.equal(army(c).units.mixed.ammo,17)
    assert.equal(total(c),117+existing)
  }
})
