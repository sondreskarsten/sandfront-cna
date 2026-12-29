// node tests/staff-positions.mjs <new-temp-folder>
// Local Playwright inputs only. Each save contains both sides' private orders.
import assert from 'node:assert/strict'
import {mkdirSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {Game,LandOrders} from '../land-runtime.mjs'
import {issue,view} from './video-tools.mjs'

const dir=process.argv[2]
assert.ok(dir && process.argv.length===3,'Usage: node tests/staff-positions.mjs <new-temp-folder>')
mkdirSync(dir,{mode:0o700})

const game=Game.combinedGame('operation-crusader',7n)
const axis=order=>issue(game,'axis',order)
const cw=order=>issue(game,'cw',order)
const end={campaign:'end'}

function capture(role,side,phase) {
  const v=view(game)
  assert.equal(v.to_act,side,role)
  assert.equal(v.support?.phase ?? v.clock.segment ?? v.clock.phase,phase,role)
  assert.ok(!v.pending,role)
  writeFileSync(join(dir,role+'.json'),game.save(),{flag:'wx',mode:0o600})
  return v
}

try {
  LandOrders.deploy(game)
  // Crusader opens with three Axis production windows and convoy planning.
  for(let i=0;i<4;i++)axis(end)
  capture('chief','cw','initiative-declaration')
  cw({'declare-initiative':{player_a:'cw'}})

  const supply=capture('logistics','axis','logistics')
  assert.ok(supply.support.commands.some(c=>c.id==='draw-C4102'))
  axis(end)
  cw(end)
  const works=capture('rear','axis','works')
  assert.ok(works.support.commands.some(c=>c.id==='airworks.water.A10'))
  axis(end)
  cw(end)
  cw(end) // Harbour
  cw('pass')
  axis('pass')
  axis(end) // Arrivals
  cw(end)
  cw('pass')

  for(const campaign of ['sector.A4829','size.5','A1.transfer.day.A4829.5'])axis({campaign})
  const air=capture('air','axis','air')
  assert.deepEqual(air.support.routes,[{from:'C4414',to:'A4829',mission:'transfer'}])
  axis(end)
  cw(end)
  cw('pass') // Reserve designation
  axis({'declare-zoc':{exerting:[]}})
  const front=capture('front','cw','movement')
  assert.ok(front.raids.length)
  // Exercise a real move after saving, leaving the choice open in the fixture.
  cw({move:{pieces:['unit:cw:2-pol'],path:['C4709','C4609']}})
  assert.ok(view(game).pending?.['declare-zoc'])
} finally {
  game.free()
}
