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

const loader = fileURLToPath(new URL('../audit/2026-12-26-functions/load.R', import.meta.url))
const source = String.raw`
args <- commandArgs(TRUE)
source(args[2])
r <- load_rules(args[1])
# Hold map control and every other score constant. Reduce the eligible Axis
# production balance from 400 to 399 and measure each scenario's VP change.
delta <- function(name) {
  s <- r$game_new(turn=57,stage=3,logistics=TRUE)
  s$options$scenario <- name
  score <- function(used) {
    value <- r$replacement_victory_points(400,used,"Infantry","axis")
    r$victory(s,unused_replacements=c(axis=value,commonwealth=0),
              axis_supply_line=TRUE,withdrawal_points=0)$points[["axis"]]
  }
  score(0)-score(1)
}
out <- list(crusader=delta("Operation Crusader"),campaign=delta("Full campaign"))
cat(jsonlite::toJSON(out,auto_unbox=TRUE))
`
const oracle = JSON.parse(execFileSync(process.env.RSCRIPT || 'Rscript',
  ['--vanilla','-',rules,loader], {input:source, encoding:'utf8'}))
const P = globalThis.SandProduction
function planning(scenario,side='axis') {
  const turn = side === 'cw' ? 1 : 55
  const c = {scenario,turn,side,stage:side==='cw'?1:3,phase:'production',
    group:scenario==='operation-crusader'?3:1,view:{pieces:{},replacement_room:{}},
    messages:[],roll:() => 2,effect() {}}
  c.emit = text => c.messages.push(text)
  c.convoys = globalThis.SandConvoys.create(c)
  c.production = P.create(c)
  P.begin(c)
  return c
}
for (const [slug,ref,count] of [['operation-crusader','crusader',0],['campaign-game','campaign',1]]) {
  test('§64.74 | show VP only when the order affects the '+slug+' score', () => {
    const c = planning(slug)
    const start = P.score(c)
    const summary = P.summary(c).join(' ')
    const order = P.options(c).find(x => x.id === 'buy-de0-1')
    assert.ok(order)
    assert.equal(oracle[ref],count)
    assert.equal(/\bVP\b/.test(summary),Boolean(count))
    assert.equal(/\bVP\b/.test(order.detail),Boolean(count))
    assert.match(order.detail,/400 left/)
    P.act(c,order.id)
    assert.equal(start-P.score(c),oracle[ref])
    assert.equal(c.production.axis.orders.de0[55],1)
    assert.match(c.messages.at(-1),count ? /1 fewer unused replacement VP/ : /399 left in the pool/)
    assert.equal(/\bVP\b/.test(c.messages.at(-1)),Boolean(count))
  })
}

test('The arrival editor distinguishes one truck from a group', () => {
  const c = planning('campaign-game','cw')
  P.act(c,'stages')
  const options = P.options(c)
  assert.match(options.find(x => x.id === 'stage-light-1').title,/1 light truck$/)
  assert.match(options.find(x => x.id === 'stage-medium-3').title,/4 medium trucks$/)
  P.act(c,'stage-light-1')
  const swap = P.options(c).find(x => x.id === 'swap-medium-3-1')
  assert.match(swap.title,/1 light truck to stage 3/)
  assert.match(swap.detail,/1 medium truck to stage 1/)
})
