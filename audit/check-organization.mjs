// Read-only campaign audit. Exercise the same WebAssembly-backed runtime as the game.
// Some assertions pin differences from the video. Review the ledger if a ruling changes.
import assert from 'node:assert/strict'
import {Game, LandOrders} from '../land-runtime.mjs'

const games = []
const read = game => JSON.parse(game.view())
function start(scenario) {
  const game = Game.combinedGame(scenario, 7n)
  games.push(game)
  LandOrders.deploy(game)
  return game
}
function play(game, order) {
  const view = read(game)
  const action = order ?? LandOrders.candidates(game, view)[0]?.order
  assert.ok(action, JSON.stringify(view.clock))
  const reply = JSON.parse(game.apply(view.to_act, JSON.stringify(action)))
  assert.ok(reply.ok, JSON.stringify(reply.illegal))
  return reply.ok
}
function reach(game, phase) {
  for (let i = 0; i < 32; i++) {
    if (game.ctx().phase === phase) return
    play(game)
  }
  assert.fail('Did not reach ' + phase)
}
function groups(game) {
  const {air} = game.ctx()
  return ['axis','cw'].map(side => air[side].squadrons.map(q =>
    [q.model, q.base, q.qty, q.ready, q.pilots]))
}
try {
  const g = start('grazianis-offensive')
  const campaign = start('campaign-game')
  assert.deepEqual(groups(g).map(x => x.length), [36,19])
  assert.deepEqual(groups(campaign), groups(g))
  const {ports} = g.ctx().convoys
  assert.equal(ports.length, 14)
  assert.equal(ports.some(p => /cairo/i.test(p.name)), false)
  const tobruk = ports.find(p => p.name === 'Tobruk')
  assert.deepEqual([tobruk.max, tobruk.blocked, tobruk.damage, tobruk.mines], [5,3,0,0])
  const flak = (...dice) => globalThis.SandAir.flak({roll: () => dice.shift()}, 6, 22, false, false)
  assert.deepEqual(flak(4,6,1,1), {destroyed:1, aborted:0})
  assert.deepEqual(flak(4,6,4,6), {destroyed:1, aborted:1})
  console.log('EF.1, EG.1, EK.3 · identical opening squadrons, Cairo inland, abort roll independent')

  const {hexes} = g.ctx().map
  assert.equal(hexes.find(h => h.id === 'B3406').settlement, 'bir')
  assert.deepEqual(hexes.filter(h => h.settlement === 'bir').map(h => h.id).sort(), ['A1622','A1825','B3406','B4223','C0812','C3020','C3029','C3419','C3630','C4102','C4108','D2814','D2903','D2909','D3015','E2520'])
  const p = read(g).pieces, div = 'unit:it:1st-ccnn-div-hq', leg = 'unit:it:219th-legion-hq'
  const members = id => Object.values(p).filter(q => q.attached_to === id)
  const legion2 = 'unit:it:233rd-legion-hq'
  assert.equal(members(div).length, 7)
  for (const id of [leg,legion2]) {
    assert.equal(p[id].attached_to, div)
    assert.equal(members(id).length, 3)
    assert.ok(members(id).every(q => q.id.endsWith('infantry-bn')))
  }
  const formation = [p[div], ...members(div), ...members(leg), ...members(legion2)]
  assert.ok(formation.every(q => q.location.hex === 'C4218'))
  assert.deepEqual(formation.filter(q => q.kind === 'hq').map(q => q.toe), [1,1,1])
  const tank = p['unit:it:im-tank-bn']
  assert.deepEqual([tank.parent,tank.attached_to,tank.toe], ['unit:it:aresca-1st-regt-hq',div,7])
  const bn = p['unit:it:129th-infantry-bn']
  assert.deepEqual([bn.id_code,bn.toe,bn.cpa,bn.attached_to], ['x',5,'10',leg])
  for (const id of ['unit:cw:4-rha','unit:cw:1-rtr']) {
    assert.equal(p[id].equivalent, 'battalion')
    assert.equal(p[p[id].parent].parent, 'unit:cw:7th-armored-div-hq')
  }
  const aus = p['unit:cw:6-aus-hq']
  assert.deepEqual([aus.location.hex,aus.status,aus.morale,aus.max_morale], ['E1730','in-training',-3,1])
  const wreck = p['unit:it:the-san-giorgio']
  assert.deepEqual([wreck.kind,wreck.location.hex,wreck.cpa], ['blockship','C4807',null])
  console.log('B3406 bir · 16 birs · 14 CCNN pieces · both I(M) links to CCNN · Tobruk 5 less 3')

  const {SandProduction: prod} = globalThis
  assert.deepEqual(['de0','de16','it0','it2','it13'].map(id => prod.product(id).periods[0].first_turn),
    [38,41,5,2,96])
  assert.deepEqual(['de0','de16','it2'].map(id => prod.product(id).train), [3,6,1])
  assert.equal(prod.score({...campaign.ctx(),side:'axis'}), 2493)
  console.log('Production · earliest German infantry turn 38, Italian infantry turn 5, opening Axis score component 2493')

  reach(g, 'initiative-declaration')
  const choices = LandOrders.candidates(g)
  assert.deepEqual(choices.map(q => q.order['declare-initiative'].player_a).sort(), ['axis','cw'])
  assert.equal(read(g).to_act, 'axis')
  const events = play(g, {'declare-initiative':{player_a:'axis'}})
  const rolls = events.map(e => e['die-rolled']).filter(e => e?.purpose === 'weather')
  assert.deepEqual(rolls.map(e => e.value), [4,1])
  assert.equal(read(g).weather, 'hot')
  assert.equal(g.ctx().phase, 'training')
  reach(g, 'logistics')
  reach(g, 'organisation')
  play(g, {detach:{piece:leg}})
  const after = read(g).pieces
  assert.equal(after[leg].parent, div)
  assert.equal(after[leg].attached_to ?? null, null)
  assert.equal(after[leg].cp_spent, 1)
  assert.equal(after[bn.id].attached_to, leg)
  reach(g, 'air')
  assert.equal(Object.keys(read(g).fleet).length, 11)
  console.log('Actual orders · weather 41 hot, training before logistics, 219th detached for 1 CP, 11 fleet entries')
} finally {
  for (const game of games) game.free()
}
