// Run from the repository root with SANDFRONT_RULES pointing at the clean R checkout.
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {test} from 'node:test'
import {fileURLToPath} from 'node:url'
import {Game,LandOrders} from '../land-runtime.mjs'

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
# scenario_game defaults to a ten-hex example network. Use the board.
set.seed(7)
s <- r$scenario_game("The Last Chance", r$printed_map(), logistics=TRUE,air=TRUE)
axis <- function(state) I(sort(r$rail_water(state,"axis")))
a <- axis(s)
w <- sort(r$rail_water(s,"commonwealth"))
other <- r$add_custom_unit(s,"Occupation","Commonwealth","C4707")
torn <- r$add_work(s,"C4707","destroyed railroad",0,NA_character_,1)
cut <- r$cut_pipeline(s,"C4707","axis")
out <- list(group=s$options$setup_group,turn=s$clock$turn,torn=sort(r$torn_rails(s)),
            axis=a,cw=w,after=axis(cut),damaged=axis(torn),occupied=axis(other),
            intact="C4707" %in% r$rail_hexes(cut),gone=!"C4707" %in% r$rail_hexes(torn),
            cityWell=r$pipeline_connected(torn,"C4807","axis"),
            cities=sort(setdiff(r$pipeline_sources(s,"axis"),a)))
# Change only the scenario exception, holding the printed line and pieces fixed.
s$options$setup_group <- 3
out$ordinaryAxis <- axis(s)
cat(jsonlite::toJSON(out,auto_unbox=TRUE))
`
const oracle = JSON.parse(execFileSync(process.env.RSCRIPT || 'Rscript',
  ['--vanilla','-',rules,loader], {input:source, encoding:'utf8'}))
const L = globalThis.SandLogistics
const line = (c,side) => Object.keys(c.logistics[side].pipe).sort()
const wet = (c,h) => L.available(c,h,'water')===Infinity

test('2:30:55–2:31:03 | §§52.21–25, 63.73 Tobruk supplies only the intact Axis network at El Alamein', () => {
  const g = Game.combinedGame('the-last-chance',7n)
  try {
    LandOrders.deploy(g)
    const c = g.ctx({side:'axis'})
    assert.equal(c.turn,oracle.turn)
    assert.equal(c.group,oracle.group)
    assert.deepEqual([...g.board.destroyed_railroads].sort(),oracle.torn)
    assert.deepEqual(oracle.torn,['D3133','E3001','E3101'])
    assert.equal(oracle.axis.length,76)
    assert.deepEqual(line(c,'axis'),oracle.axis)
    assert.ok(wet(c,'C4807') && wet(c,'C4707') && wet(c,'D3516'))
    for (const city of oracle.cities) assert.ok(wet(c,city),'major city '+city)
    const fork = (group=4) => ({scenario:'the-last-chance',side:'axis',group,turn:c.turn,
      stage:c.stage,phase:'logistics',view:structuredClone(c.view),logistics:structuredClone(c.logistics),
      works:[],emit() {},effect() {},roll:()=>assert.fail('unexpected roll')})
    const ordinary = fork(3)
    L.refresh(ordinary)
    assert.deepEqual(oracle.ordinaryAxis,[])
    assert.deepEqual(line(ordinary,'axis'),oracle.ordinaryAxis)
    assert.ok(wet(ordinary,'C4807'),'Tobruk remains a major city')
    assert.ok(!wet(ordinary,'D3516'))

    // Keep the scope of the Commonwealth match explicit. The native board
    // uses the military line west from Alexandria. R also counts other
    // tracks and uses major cities beyond the scenario's named source.
    const cw = g.ctx({side:'cw'})
    const east = oracle.cw.filter(h=>h.startsWith('E') && Number(h.slice(3))<=13)
    assert.equal(east.length,17)
    assert.deepEqual(line(cw,'cw'),east)
    assert.ok(wet(cw,'E3002') && wet(cw,'E3613'))
    assert.ok(oracle.cw.includes('D3714') && !wet(cw,'D3714'))
    assert.ok(oracle.cw.includes('E0127') && !line(cw,'cw').includes('E0127'))

    for (const cause of ['damaged','occupied']) {
      const d = fork()
      if (cause==='damaged') d.view.destroyed_railroads.push('C4707')
      else d.view.pieces.check={id:'check',side:'cw',kind:'combat',toe:1,location:{hex:'C4707'}}
      L.refresh(d)
      // Destroying C4707 removes the last incident track from Tobruk in
      // R. The native network keeps that isolated endpoint. The city well
      // still supplies C4807 in both cases.
      assert.deepEqual(oracle[cause],cause==='damaged'?[]:['C4807'])
      assert.deepEqual(line(d,'axis'),['C4807'])
      assert.equal(wet(d,'C4807'),oracle.cityWell)
      assert.ok(!wet(d,'D3516'))
    }

    assert.deepEqual([oracle.intact,oracle.gone],[true,true])
    assert.equal(L.breakPipe(c,'axis','C4707',true),true)
    assert.deepEqual(oracle.after,['C4807'])
    assert.deepEqual(line(c,'axis'),oracle.after)
    assert.ok(!g.board.destroyed_railroads.includes('C4707'))
    assert.ok(!wet(c,'D3516'))
    assert.ok(wet(c,'C4807'))
    const saved = Game.load(g.save())
    try {
      const restored = saved.ctx({side:'axis'})
      L.refresh(restored)
      assert.deepEqual(line(restored,'axis'),oracle.after)
      assert.ok(!wet(restored,'D3516'))
      assert.equal(L.breakPipe(restored,'axis','C4707',true),false)
      assert.equal(L.validate(restored.logistics),true)
    } finally { saved.free() }
  } finally { g.free() }
})
