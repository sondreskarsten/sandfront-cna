// Run from the repository root with SANDFRONT_RULES pointing at the clean R checkout.
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {readFileSync} from 'node:fs'
import {gunzipSync} from 'node:zlib'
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
bare <- r$game_new(r$printed_map(),logistics=TRUE,strict=FALSE)
hex <- "C3919"
s <- r$add_custom_unit(bare, "Infantry", "Italian", hex, r$strength_of("m",4,"Italian"),category="infantry")
s$weather <- list(kind="hot",sections=LETTERS[1:5])
f <- r$put_supplies(s,hex,"axis","dump",NA_character_,stores=10)
b <- r$build_dump(f,"Infantry")
d <- r$add_dump(s,hex,"axis",ammunition=11,water=13,stores=17,fuel=19)
stock <- function(x) with(x$supplies,list(ammo=ammunition,fuel=fuel,stores=stores,water=water))
blast <- function(x,thirds,die,enemy=20,captured=FALSE,city=FALSE) {
  after <- r$demolish_dump(x,"Infantry",extra_thirds=thirds-1,roll=die,enemy_cp=enemy,just_captured=captured)
  list(cp=after$units$cp_spent[1],left=stock(after),
       pct=r$blow_dump(die,thirds-1,stacking=sum(x$units$stacking[x$units$side=="axis"]),
                       points=sum(unlist(stock(x))),major_city=city,enemy_cp=enemy,just_captured=captured))
}
reach <- r$reachable_hexes(s$map,hex,21,mover="truck",weather=s$weather)
cost <- function(at) {
  e <- r$add_custom_unit(d,"Enemy","Commonwealth",at,r$strength_of("m",4,"Commonwealth"),category="infantry")
  cp <- reach$cp[match(at,reach$hex)]
  if (cp == 20) stopifnot(r$enemy_truck_cp(e,hex,"axis") == cp)
  list(enemy=at,cp=cp,blast=blast(e,1,3,cp))
}
double <- r$demolish_dump(d,"Infantry",roll=3)
spent <- r$spend_cp(d,d$units$unit_id[1],3)
gun <- d
gun$units$category <- "artillery"
stack <- r$add_custom_unit(d,"Other","German",hex,r$strength_of("Pz IV D",4),category="tank")
stack$units$cp_spent[2] <- r$unit_cpa(stack,"Other")-1
short <- f
short$supplies$stores <- 9
rain <- f
rain$weather$kind <- "rainstorm"
tiny <- r$add_dump(s,hex,"axis",ammunition=1,water=1,stores=1,fuel=1)
city <- r$add_custom_unit(bare,"Infantry","Italian","C4321",r$strength_of("m",4,"Italian"),category="infantry")
city <- r$add_dump(city,"C4321","axis",ammunition=11,water=13,stores=17,fuel=19)
out <- list(built=list(cp=b$units$cp_spent,stock=stock(b)),short=case(r$build_dump(short,"Infantry")),
            rain=case(r$build_dump(rain,"Infantry")),gun=case(r$demolish_dump(gun,"Infantry")),
            spent=case(r$demolish_dump(spent,"Infantry",1)),repeatAttempt=case(r$demolish_dump(double,"Infantry")),
            extraOnRetreat=case(r$demolish_dump(d,"Infantry",1,retreating=TRUE)),
            chart=lapply(1:3,function(t) lapply(1:6,function(die) blast(d,t,die))),
            distance=lapply(c("C3032","C3033","C3133"),cost),
            stack=list(other=r$unit_cpa(stack,"Other"),blast=blast(stack,1,3)),
            captured=blast(d,1,1,captured=TRUE),tiny=blast(tiny,1,2),city=blast(city,1,3,city=TRUE))
cat(jsonlite::toJSON(out,auto_unbox=TRUE,na="null"))

`
const oracle = JSON.parse(execFileSync(process.env.RSCRIPT || 'Rscript',
  ['--vanilla','-',rules,loader], {input:source, encoding:'utf8'}))
const L = globalThis.SandLogistics
const hex = 'C3919'
const supplies = {ammo:11,water:13,stores:17,fuel:19}
function foot(id = 'i', at = hex, side = 'axis') {
  return {id, name:'Infantry', unit_type:'Infantry Bn-Eq', equivalent:'battalion', kind:'combat',
    side, nation:side === 'axis' ? 'it' : 'cw', location:{hex:at}, toe:4, cp_spent:0, cpa:'10'}
}
function game({at=hex,pieces=[foot('i',at)], stock=supplies, loose=false, weather='hot', die=3}={}) {
  const c = {side:'axis', turn:1, stage:1, group:1, scenario:'campaign-game', phase:'logistics',
    view:{pieces:Object.fromEntries(pieces.map(p => [p.id,p])),weather,zoc:{}},
    effects:[],messages:[],rolls:[]}
  c.emit = t => c.messages.push(t)
  c.effect = e => c.effects.push(e)
  c.roll = () => {c.rolls.push(die);return die}
  c.logistics = L.create(c)
  for (const army of ['axis','cw']) Object.assign(c.logistics[army],{dumps:{},trucks:[],dummies:[]})
  L.deposit(c,at,stock)
  if (loose) c.logistics.axis.loose = {[at]:true}
  L.begin(c)
  return c
}
function refuse(c,id,api=L) {
  const state = () => JSON.stringify([c.logistics,c.raids,c.effects,c.messages,c.rolls])
  const before = state()
  assert.ok(!api.options(c).some(o=>o.id===id),'unexpected '+id)
  assert.throws(()=>api.act(c,id))
  assert.equal(state(),before,'a rejected order changed stock, rolls or CP')
}
function check(c,thirds,result,{at=hex,payer='i',api=L}={}) {
  const id = 'blow-'+at+'-'+thirds
  const option = api.options(c).find(o=>o.id===id)
  assert.ok(option,'missing '+id)
  assert.ok(option.detail.includes(result.cp+' CP'),option.detail)
  api.act(c,id)
  assert.deepEqual(c.effects.filter(e=>e.kind==='cp'),[{kind:'cp',piece:payer,amount:result.cp}])
  assert.deepEqual(c.logistics.axis.dumps[at],result.left)
  assert.equal(c.rolls.length,1)
  assert.ok(c.messages.some(m=>m.includes('destroyed '+result.pct+'%')),JSON.stringify(c.messages))
  assert.ok(c.logistics.axis.blown[at])
  L.validate(c.logistics)
  refuse(c,'blow-'+at+'-1',api)
}

test('3:04:35–3:04:48 | §24.9 hot dump construction costs 3 CP and 10 stores without water',()=>{
  assert.deepEqual(oracle.built,{cp:3,stock:{ammo:0,fuel:0,stores:0,water:0}})
  assert.deepEqual([oracle.short,oracle.rain],['24.13','29.54'])
  const c = game({stock:{stores:10},loose:true})
  const id = 'depot-'+hex
  refuse(c,'blow-'+hex+'-1')
  assert.ok(L.options(c).some(o=>o.id===id))
  L.act(c,id)
  assert.deepEqual(c.effects,[{kind:'cp',piece:'i',amount:oracle.built.cp}])
  assert.deepEqual(c.logistics.axis.dumps[hex],oracle.built.stock)
  assert.ok(!c.logistics.axis.loose[hex])
  refuse(c,id)
  refuse(game({stock:{stores:9},loose:true}),id)
  refuse(game({stock:{stores:10},loose:true,weather:{rainstorm:{sheets:['C']}}}),id)
})

test('3:04:35–3:04:48 | §§54.14, 54.17 declared thirds, E-032, individual losses and repeat attempts',()=>{
  assert.deepEqual(oracle.chart.map(row=>row[0].cp),[4,8,10])
  assert.equal(oracle.repeatAttempt,'54.14')
  assert.equal(oracle.chart[2][5].pct,100) // modified 7
  assert.equal(oracle.city.pct,0) // modified −1
  for (const [i,row] of oracle.chart.entries()) {
    for (const [j,result] of row.entries()) check(game({die:j+1}),i+1,result)
  }
  check(game({at:'C4321'}),1,oracle.city,{at:'C4321'})
  const c = game({die:1})
  c.logistics.axis.captured[hex] = '1.1'
  check(c,1,oracle.captured)
  assert.equal(oracle.tiny.pct,10)
  const tiny = game({die:2,stock:{ammo:1,fuel:1,stores:1,water:1}})
  check(tiny,1,oracle.tiny)
  assert.ok(tiny.messages.some(m=>m.includes('(4 points)')))
})

test('§54.14 | 19, 20 and 21 CP by medium truck, without making enemy destinations legal',()=>{
  assert.deepEqual(oracle.distance.map(d=>d.cp),[19,20,21])
  assert.deepEqual(oracle.distance.map(d=>d.blast.pct),[33,20,20])
  const open = game()
  for (const {enemy,cp,blast} of oracle.distance) {
    assert.equal(L.route(open,hex,enemy,'medium').cp,cp)
    const c = game({pieces:[foot(),foot('e',enemy,'cw')]})
    assert.equal(L.route(c,hex,enemy,'medium'),null)
    check(c,1,blast)
    assert.equal(L.route(c,hex,enemy,'medium'),null)
  }
  const mixed = game({pieces:[foot(),foot('far','C3033','cw'),foot('near','C3032','cw')]})
  check(mixed,1,oracle.distance[0].blast)
})

test('§54.14 | a spent unit does not hide a fresh unit in its hex',()=>{
  assert.deepEqual([oracle.gun,oracle.spent],['54.14','54.14'])
  const id = 'blow-'+hex+'-'
  refuse(game({pieces:[{...foot(),unit_type:'Artillery'}]}),id+'1')
  refuse(game({pieces:[{...foot(),cp_spent:3}]}),id+'2')
  assert.equal(oracle.stack.other,25)
  const pair = spent => game({pieces:[foot(),{...foot('p'),name:'Other',unit_type:'Tank',nation:'de',cpa:'25',cp_spent:spent}]})
  check(pair(24),1,oracle.stack.blast)
  const c = pair(16)
  const options = L.options(c).filter(o=>o.id.startsWith(id))
  assert.deepEqual(options.map(o=>o.id),[id+'1',id+'2',id+'3'])
  assert.deepEqual(options.map(o=>o.detail.split(' · ')[0]),['Other','Infantry','Infantry'])
  L.act(c,id+'1')
  assert.deepEqual(c.effects,[{kind:'cp',piece:'p',amount:9}])
  const next = pair(16)
  L.act(next,id+'2')
  assert.deepEqual(next.effects,[{kind:'cp',piece:'i',amount:8}])
})

test('§54.14 | a retreating unit needs room to leave, spends only one third and must leave',()=>{
  assert.equal(oracle.extraOnRetreat,'54.14')
  const api = globalThis.SandRaids
  const c = game()
  c.phase = 'movement-combat'
  c.raids = {}
  c.raidAllowed = () => false
  Object.assign(c.view,{pending:true,to_act:c.side,clock:{phase:c.phase,segment:'retreat-before-assault'}})
  refuse(c,'blow-'+hex+'-1',api)
  c.raidAllowed = (id,cost) => id==='i' && cost===4
  refuse(c,'blow-'+hex+'-2',api)
  check(c,1,oracle.chart[0][2],{api})
  assert.deepEqual(c.effects.at(-1),{kind:'must-leave',piece:'i',amount:1})
})

// Freeze the setup choices rather than relying on a particular commander's preferences.
function checkGrazianiDemolition(archived){
  const g = archived
    ? Game.load(gunzipSync(readFileSync(new URL('../audit/2026-12-26-play/openings/grazianis-offensive.json.gz',import.meta.url))).toString())
    : Game.combinedGame('grazianis-offensive',7n)
  try {
    if(!archived) LandOrders.deploy(g)
    const act = order => {
      const side = JSON.parse(g.view()).to_act
      const result = JSON.parse(g.apply(side,JSON.stringify(order)))
      assert.ok(result.ok,JSON.stringify([order,result.illegal]))
      return result.ok
    }
    for (const campaign of ['end','assign.home','assign.C3','assign.C14','end',
      'dispatch-1-front','dispatch-2-front','end','recon-2-C3-8','recon-6-C3-3',
      'strike-2-C17-1','end','auto-stores','end']) act({campaign})
    act({'declare-initiative':{player_a:'axis'}})
    act({campaign:'study-all'})
    act({campaign:'end'})
    const order = 'blow-B5925-2'
    const target = 'unit:it:54th-territorial-inf-regt'
    const before = g.choices().find(o=>o.id===order)
    assert.match(before.detail,/54th Territorial Inf\. Regt · 8 CP/)
    // Sharing the Axis air allowance across 26 fields instead of 27
    // brings two more ammo and one more fuel to this port.
    const opening=archived?{ammo:44,fuel:252,stores:3,water:2}:{ammo:46,fuel:253,stores:3,water:2}
    assert.deepEqual(g.state.logistics.axis.dumps.B5925,opening)
    const events = act({campaign:order})
    assert.ok(events.some(e=>e.campaign?.includes(archived?'100% (301 points)':'100% (304 points)')))
    assert.deepEqual(g.state.logistics.axis.dumps.B5925,{ammo:0,fuel:0,stores:0,water:0})
    assert.equal(g.board.pieces[target].cp_spent,oracle.chart[1][0].cp)
    assert.equal(g.state.logistics.axis.units[target].cp,8)
    const save = g.save()
    const restored = Game.load(save)
    try {
      assert.equal(restored.save()===save,true)
      assert.equal(restored.state.logistics.axis.blown.B5925,true)
      assert.ok(!restored.choices().some(o=>o.id.startsWith('blow-B5925-')))
      assert.ok(JSON.parse(restored.apply('axis',JSON.stringify({campaign:'blow-B5925-1'}))).illegal)
      assert.equal(restored.save()===save,true)
    } finally { restored.free() }
  } finally { g.free() }
}

test('§54.14 | GT1 Graziani, B5925 charges the 54th and persists across reload (new game)',()=>checkGrazianiDemolition(false))
test('§54.14 | GT1 Graziani, B5925 charges the 54th and persists across reload (existing save)',()=>checkGrazianiDemolition(true))
