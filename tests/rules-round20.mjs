// Plain Node checks the shipped engine. Set SANDFRONT_RULES for a live R cross-check.
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {test} from 'node:test'
import {fileURLToPath} from 'node:url'
import {Game,LandOrders} from '../land-runtime.mjs'
import {issue,reopen} from './video-tools.mjs'

const rules = process.env.SANDFRONT_RULES
const oracle = {
  de1:{due:[50,51,53],booked:[2,2,2],weeks:[2,3,4,1]},
  de22:{due:[84,85,87],booked:[1,1,1],weeks:[4,1,2,3]},
  cw17:{due:[92,93,95],booked:[6,6,6],weeks:[2,3,4,1]},
  gun:[1,1,0,1], raid:[false,false,true,false], load:[4,4,6], endpoint:[111,112]
}
const source = String.raw`
args <- commandArgs(TRUE)
source(args[2])
r <- load_rules(args[1])
# Place actual orders on consecutive planning turns. Do not edit arrival dates.
half <- function(nation, item, turn, n) {
  s <- r$game_new(turn=turn, logistics=TRUE, strict=FALSE)
  order <- function(points) r$plan_replacements(s, nation, item, points)
  refuse <- function(points) tryCatch({order(points); FALSE},rule_violation=function(e) TRUE)
  s <- order(n)
  stopifnot(refuse(1))
  s$clock$turn <- turn + 1
  stopifnot(refuse(n + 1))
  s <- order(n)
  s$clock$turn <- turn + 2
  stopifnot(refuse(1))
  s$clock$turn <- turn + 3
  s <- order(n)
  list(due=s$pool$arrives_turn, booked=s$pool$points, weeks=r$turn_date(turn + 0:3)$week)
}
out <- list(de1=half("German","Armored recce",48,2),
            de22=half("German","Pz IV F2 Special",82,1),
            cw17=half("Commonwealth","Crusader Mk III",88,6))
open <- r$rule_points[r$rule_points$flag %in% c("F147","F154","F155"), ]
stopifnot(nrow(open)==3, all(is.na(open$default)), all(open$played_as=="A"))
g <- r$game_new(r$example_map(),strict=FALSE)
gun <- r$add_replacements(g,"Commonwealth","25-pounder Gun",5,"E1430")
taught <- r$add_custom_unit(r$set_rulings(gun,F155="B"),"Teachers","Commonwealth",
  "E1430",r$strength_of("m",6,"Commonwealth"),stacking=1)
out$gun <- vapply(list(gun,r$set_rulings(gun,F155="A"),r$set_rulings(gun,F155="B"),taught),
                  function(s) r$train_replacements(s)$units$training[1], numeric(1))
raid <- r$game_new(r$example_map(),strict=FALSE,turn=45,stage=1)
raid <- r$plan_chariot_raid(r$add_ship(raid,"Queen Elizabeth","BB",6,12))
may <- function(s) tryCatch({r$plan_chariot_raid(s); TRUE},rule_violation=function(e) FALSE)
raid$clock$turn <- 50
again <- r$set_rulings(raid,F147="B")
out$raid <- c(may(raid),may(r$set_rulings(raid,F147="A")),may(again),may(r$plan_chariot_raid(again)))
u <- r$add_custom_unit(g,"Guns","Italian","C3823",r$strength_of("65/17 Gun",1,"Italian"),
                       category="headquarters")
out$load <- vapply(list(u,r$set_rulings(u,F154="A"),r$set_rulings(u,F154="B")),
                   function(s) unname(r$ammunition_load(s,"Guns")), numeric(1))
# Keep the known endpoint difference separate from the two-week rule.
end <- r$game_new(turn=107,logistics=TRUE)
end$options$scenario <- "Full campaign"
end$options$group <- 5
end$options$setup_group <- r$scenario_group("Full campaign")$group
steps <- r$sequence_of_play(logistics=TRUE)
end$clock$step <- match("arrival",steps$key)
end$clock$stage <- steps$stage[end$clock$step]
end <- r$plan_replacements(end,"Commonwealth","25-pounder",1)
end$clock$turn <- 108
out$endpoint <- r$plan_replacements(end,"Commonwealth","25-pounder",1)$pool$arrives_turn
cat(jsonlite::toJSON(out,auto_unbox=TRUE))
`
if (rules) test('Live R 15c342c reproduces the recorded results', () => {
  const git = (...args) => execFileSync('git',['-C',rules,...args],{encoding:'utf8'}).trim()
  assert.equal(git('rev-parse','HEAD'),'15c342cad04e06f800bce5d1847d7692d3af5384')
  assert.equal(git('status','--porcelain','--','R','data','NAMESPACE','data-raw/json'),'','Use a clean oracle')
  const loader = fileURLToPath(new URL('../audit/2026-12-26-functions/load.R',import.meta.url))
  const live = JSON.parse(execFileSync(process.env.RSCRIPT || 'Rscript',
    ['--vanilla','-',rules,loader], {input:source, encoding:'utf8'}))
  assert.deepEqual(live,oracle)
})
const P = globalThis.SandProduction
function pool(side,turn) {
  const c = {scenario:'campaign-game',group:1,side,turn,stage:1,phase:'production',
    view:{pieces:{},replacement_room:{}},emit(){},effect(){},roll:()=>2}
  c.logistics = globalThis.SandLogistics.create(c)
  c.convoys = globalThis.SandConvoys.create(c)
  c.production = P.create(c)
  P.begin(c)
  return c
}
for (const [id,side,t,n,delay] of [['de1','axis',48,2,2],['de22','axis',82,1,2],['cw17','cw',88,6,4]]) {
  test('§20.66, §20.78C | '+id+' resets at both half-month boundaries', () => {
    const o = oracle[id]
    assert.deepEqual(o.weeks,[0,1,2,3].map(i => (t+i+1)%4+1))
    assert.deepEqual(o.booked,[n,n,n])
    assert.deepEqual(o.due,[t+delay,t+1+delay,t+3+delay])
    const c = pool(side,t)
    const old = P.score(c)
    const prefix = 'buy-'+id+'-'
    const offers = () => P.options(c).filter(x => x.id.startsWith(prefix)).map(x => x.id)
    let spent = 0
    for (const offset of [0,1,2,3]) {
      c.turn = t+offset
      if (offset) P.begin(c)
      if (offset!==2) {
        assert.ok(offers().includes(prefix+n),'Expected '+prefix+n+' at GT'+c.turn)
        P.act(c,prefix+n)
        spent += n
      }
      assert.deepEqual(offers(),[])
      const before = JSON.stringify(c.production)
      assert.throws(() => P.act(c,prefix+1))
      assert.equal(JSON.stringify(c.production),before)
      assert.equal(P.score(c),old-spent)
      P.finish(c)
      c.production = JSON.parse(JSON.stringify(c.production))
      assert.equal(P.validate(c.production),true)
      if (offset===2) {
        // Still below the campaign cap, but this half is full.
        const bad = structuredClone(c.production)
        bad[side].orders[id][t+2] = 1
        assert.throws(() => P.validate(bad),/Invalid production order/)
      }
    }
    const a = c.production[side]
    assert.deepEqual(a.orders[id],{[t]:n,[t+1]:n,[t+3]:n})
    assert.deepEqual(o.due.map(due => a.incoming.filter(x => x.id===id && x.due===due)
      .reduce((sum,x) => sum+x.n,0)),o.booked)
  })
}

test('§20.72 | GT111 is playable, the R GT112 delivery is beyond the native campaign', () => {
  const c = pool('cw',107)
  const id = 'buy-cw3-1'
  P.act(c,id)
  P.finish(c)
  const first = c.production.cw.incoming.find(x => x.id==='cw3')
  assert.equal(first.due,oracle.endpoint[0])
  c.turn = 108
  P.begin(c)
  assert.equal(oracle.endpoint[1],112)
  assert.ok(!P.options(c).some(x => x.id===id))
  const before = JSON.stringify(c.production)
  assert.throws(() => P.act(c,id))
  assert.equal(JSON.stringify(c.production),before)
})

test('F155 | a gun uncrates in a school without an instructor, infantry waits', () => {
  const c = pool('cw',1)
  c.training = {}
  c.phase = 'arrivals'
  P.land(c,'E1430',{cw3:5,cwInf:1})
  const ready = id => c.production.cw.stocks.find(x => x.id===id).ready
  const before = [ready('cw3'),ready('cwInf')]
  assert.deepEqual(before,[2,4])
  c.phase = 'training'
  P.closeStage(c)
  assert.equal(1+before[0]-ready('cw3'),oracle.gun[0])
  assert.equal(ready('cwInf'),before[1]+1)
  const after = structuredClone(c.production)
  P.closeStage(c)
  assert.deepEqual(c.production,after)
})

test('F147 | a missed raid still bars a second plan under the native reading', t => {
  const g = Game.newGame('campaign-game',5n)
  t.after(()=>g.free())
  LandOrders.deploy(g)
  issue(g,'axis',{'declare-initiative':{player_a:'axis'}})
  const dated = (game,game_turn) => {
    const s = JSON.parse(game.save())
    Object.assign(s.clock,{game_turn,stage:1})
    return reopen(t,JSON.stringify(s))
  }
  // Skip the resolution step to isolate an outstanding, unattempted older plan.
  const planned = dated(g,45)
  issue(planned,'axis','plan-chariot-raid')
  const late = dated(planned,50)
  const before = late.save()
  assert.deepEqual(JSON.parse(before).chariot_raid.axis,{game_turn:45,stage:1})
  const result = JSON.parse(late.apply('axis',JSON.stringify('plan-chariot-raid')))
  assert.equal(Boolean(result.ok),oracle.raid[0])
  assert.equal(result.illegal.case,'30.41')
  assert.ok(late.save()===before)
})

test('F154 | the regimental HQ carries the costliest fire of a 65/17 gun', () => {
  const c = pool('axis',1)
  const L = globalThis.SandLogistics
  c.phase = 'logistics'
  c.view.pieces.g = {id:'g',name:'Guns',kind:'hq',nation:'it',side:'axis',
    unit_type:'Headquarters',location:{hex:'C3823'},toe:1,equivalent:'headquarters',
    cp_spent:0,cpa:'10',weapons:[{weapon:'65/17 Gun',points:1}]}
  c.logistics = L.create(c)
  L.begin(c)
  assert.equal(c.logistics.axis.units.g.ammo,oracle.load[0])
  assert.equal(L.fireCost(c,['g'],'barrage'),4)
  assert.equal(L.fireCost(c,['g'],'close_assault'),2)
})
