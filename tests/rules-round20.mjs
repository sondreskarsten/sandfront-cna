// Run from the game root with SANDFRONT_RULES set to the pinned source checkout.
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {test} from 'node:test'
import {fileURLToPath} from 'node:url'
import '../land-runtime.mjs'

const rules = process.env.SANDFRONT_RULES
assert.ok(rules, 'Set SANDFRONT_RULES to the local sandfront-rules checkout')
const git = (...args) => execFileSync('git',['-C',rules,...args],{encoding:'utf8'}).trim()
assert.equal(git('rev-parse','HEAD'),'15c342cad04e06f800bce5d1847d7692d3af5384')
assert.equal(git('status','--porcelain','--','R','data','NAMESPACE','data-raw/json'),'','Use a clean oracle')

const loader = fileURLToPath(new URL('../audit/2026-12-26-functions/load.R',import.meta.url))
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
cat(jsonlite::toJSON(out,auto_unbox=TRUE))
`
const oracle = JSON.parse(execFileSync(process.env.RSCRIPT || 'Rscript',
  ['--vanilla','-',rules,loader], {input:source, encoding:'utf8'}))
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
    assert.deepEqual(o.weeks,t===88 || t===48 ? [2,3,4,1] : [4,1,2,3])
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
    }
    const a = c.production[side]
    assert.deepEqual(a.orders[id],{[t]:n,[t+1]:n,[t+3]:n})
    assert.deepEqual(o.due.map(due => a.incoming.filter(x => x.id===id && x.due===due)
      .reduce((sum,x) => sum+x.n,0)),o.booked)
    const bad = structuredClone(c.production)
    bad[side].orders[id][t+2] = 1
    assert.throws(() => P.validate(bad),/Invalid production order/)
  })
}
