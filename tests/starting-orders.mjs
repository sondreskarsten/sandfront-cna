import assert from 'node:assert/strict'
import {test} from 'node:test'
import {spawnSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import {Game,LandOrders,brief,apply} from '../land-runtime.mjs'
import {choose} from '../audit/2026-12-28-replay/choices.mjs'

const supply='supply-2-C4807', ride='equip-unit:it:i-libyan-mtr-bn-1-3'
const next='equip-unit:it:iii-libyan-mtr-bn-1-3'
const answer=({side,ply},id)=>({side,ply,id})
const scenario='italian-campaign'

test('Setup briefs price both pools independently and keep the normal placement first',t=>{
  const game=Game.newGame(scenario,1n)
  t.after(()=>game.free())
  const first=brief(game)
  assert.equal(first.recommended,'place-C4118')
  assert.equal(first.ply,0)
  assert.match(first.legal[supply],/40 ammo \+ 60 fuel · 30 of 100 medium points/)
  assert.match(first.legal[ride],/7 of 30 points/)
  const before=game.save()
  assert.throws(()=>apply(game,{side:'axis',ply:0,ids:[ride,ride]}),/not available/)
  assert.ok(game.save()===before)
  choose(game,answer(first,supply))
  const second=brief(game)
  assert.match(second.legal[supply],/30 of 70 medium points/)
  assert.equal(second.legal[ride],first.legal[ride])
  assert.throws(()=>choose(game,answer(first,ride)),/Stale ply/)
  choose(game,answer(second,ride))
  const third=brief(game)
  assert.equal(third.legal[ride],undefined)
  assert.match(third.legal[next],/7 of 23 points/)
  assert.equal(third.legal[supply],second.legal[supply])
  assert.equal(third.recommended,first.recommended)
  const previous=game.save()
  assert.throws(()=>apply(game,{side:'axis',ply:third.ply,ids:[supply,supply]}),/not available/)
  assert.ok(previous===game.save())
  choose(game,answer(third,supply))
  const fourth=brief(game)
  assert.equal(fourth.legal[supply],undefined)
  assert.match(fourth.legal['supply-2-C4120'],/30 of 40 medium points/)
  choose(game,answer(fourth,'supply-2-C4120'))
  assert.ok(!Object.keys(brief(game).legal).some(id=>id.startsWith('supply-')))
  LandOrders.deploy(game,undefined,null,'axis')
  const cw=brief(game)
  assert.equal(cw.side,'cw')
  assert.equal(cw.legal[next],undefined)
  const pools=Object.keys(cw.legal).filter(id=>id.startsWith('supply-'))
  assert.equal(pools.length,2)
  assert.notEqual(cw.legal[pools[0]],cw.legal[pools[1]])
  choose(game,answer(cw,pools[0]))
  assert.deepEqual(Object.keys(brief(game).legal).filter(id=>id.startsWith('supply-')),[pools[1]])
})

test('JSON lines accepts an optional setup order before auto deployment',()=>{
  const cli=fileURLToPath(new URL('../audit/2026-12-28-replay/choices.mjs',import.meta.url))
  const r=spawnSync(process.execPath,[cli,scenario,'1','--setup'],{
    input:JSON.stringify({side:'axis',ply:0,id:supply})+'\n',encoding:'utf8'
  })
  assert.equal(r.status,0,r.stderr)
  const [a,b]=r.stdout.trim().split('\n').map(line=>JSON.parse(line))
  assert.equal(a.ply,0)
  assert.equal(b.ply,1)
  assert.equal(a.recommended,b.recommended)
  assert.match(b.legal[supply],/30 of 70 medium points/)
})
