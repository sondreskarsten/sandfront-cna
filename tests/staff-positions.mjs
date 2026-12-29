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

let game=Game.combinedGame('operation-crusader',7n)
const axis=order=>issue(game,'axis',order)
const cw=order=>issue(game,'cw',order)
const end={campaign:'end'}

function capture(role,side,phase,...orders) {
  const v=view(game)
  assert.equal(v.to_act,side,role)
  assert.equal(v.support?.phase ?? v.clock.segment ?? v.clock.phase,phase,role)
  assert.ok(!v.pending,role)
  writeFileSync(join(dir,role+'.json'),game.save(),{flag:'wx',mode:0o600})
  assert.ok(orders.length,role)
  const copy=game.fork()
  try{
    for(const order of orders)issue(copy,side,typeof order==='string'?{campaign:order}:order)
    writeFileSync(join(dir,role+'-done.json'),copy.save(),{flag:'wx',mode:0o600})
  }finally{copy.free()}
  return v
}

try {
  LandOrders.deploy(game)
  // Crusader opens with three Axis production windows and convoy planning.
  for(let i=0;i<4;i++)axis(end)
  capture('chief','cw','initiative-declaration',{'declare-initiative':{player_a:'cw'}})
  cw({'declare-initiative':{player_a:'cw'}})

  const supply=capture('logistics','axis','logistics','draw-C4102')
  assert.ok(supply.support.commands.some(c=>c.id==='draw-C4102'))
  axis(end)
  capture('logistics-cw','cw','logistics','pipe-C3532')
  cw(end)
  const works=capture('rear','axis','works','airworks.water.A10')
  assert.ok(works.support.commands.some(c=>c.id==='airworks.water.A10'))
  axis(end)
  const demolish='railroad.unit:cw:1-2-ff.D3714'
  capture('rear-cw','cw','works',demolish)
  // The project persists at handover but only its owner gets a count and site.
  const handover=game.fork()
  try {
    issue(handover,'cw',{campaign:demolish})
    issue(handover,'cw',end)
    issue(handover,'cw',end)
    issue(handover,'cw','pass')
    assert.equal(view(handover).to_act,'axis')
    assert.ok(JSON.parse(handover.save()).sandfront.works.some(w=>w.hex==='D3714' && w.side==='cw'))
    const report=handover.situation()
    assert.equal(report.side,'axis')
    assert.equal(report.engineeringProjects,0)
    assert.ok(!report.pages.works.some(r=>r.hex==='D3714' && r.label==='Under way'))
  } finally {
    handover.free()
  }
  cw(end)
  cw(end) // Harbour
  cw('pass')
  axis('pass')
  axis(end) // Arrivals
  cw(end)
  cw('pass')

  for(const campaign of ['sector.A4829','size.5','A1.transfer.day.A4829.5'])axis({campaign})
  const air=capture('air','axis','air','sector.C3814','A9.pin.day.C3814')
  assert.deepEqual(air.support.routes,[{from:'C4414',to:'A4829',mission:'transfer'}])
  axis(end)
  capture('air-cw','cw','air','sector.C4606','C7.pin.day.C4606')
  cw(end)
  cw('pass') // Reserve designation
  axis({'declare-zoc':{exerting:[]}})
  const front=capture('front','cw','movement',{move:{pieces:['unit:cw:29-in-hq'],path:['C0915']}})
  assert.ok(front.raids.length)
  // Exercise a real move after saving, leaving the choice open in the fixture.
  cw({move:{pieces:['unit:cw:2-pol'],path:['C4709','C4609']}})
  assert.ok(view(game).pending?.['declare-zoc'])
} finally {
  game.free()
}

// The Axis holds the first initiative decision in Graziani's Offensive.
game=Game.combinedGame('grazianis-offensive',7n)
try {
  LandOrders.deploy(game)
  axis(end)
  cw(end)
  axis(end)
  axis(end)
  const first={'declare-initiative':{player_a:'axis'}}
  capture('chief-axis','axis','initiative-declaration',first)
  axis(first)
  cw(end) // Training
  for(let i=0;i<2;i++){
    axis(end)
    cw(end)
  }
  cw(end) // Harbour
  axis('pass')
  cw('pass')
  axis(end) // Air
  cw(end)
  axis('pass')
  capture('front-axis','axis','movement',{move:{pieces:['unit:it:libyan-parachute-regt-hq'],path:['B5404']}})
} finally {
  game.free()
}
