import {test} from 'node:test'
import assert from 'node:assert/strict'
import {campaign, fixture, issue, reopen, roundTrip, view} from './video-tools.mjs'

test('09:31–09:56 | campaign opens on turn 1 stage 1 and both air staff can act', t=>{
  const g=campaign(t)
  const start=view(g)
  assert.equal(start.scenario,'campaign-game')
  assert.equal(start.clock.game_turn,1)
  assert.equal(start.clock.stage,1)
  for (const side of ['axis','cw']) {
    assert.equal(view(g).support.phase,'air-plan')
    issue(g,side,{campaign:'end'})
    roundTrip(g)
  }
  assert.equal(view(g).support.phase,'production')
  assert.equal(view(g).to_act,'cw')
})

test('09:40–09:56 | §64.2 campaign ends on the last decision of turn 111 stage 3', t=>{
  const g=reopen(t,fixture('campaign-game-7-last-order.json'))
  const v=view(g)
  assert.equal(v.scenario,'campaign-game')
  assert.equal(v.clock.game_turn,111)
  assert.equal(v.clock.stage,3)
  assert.equal(v.clock.phase,'patrol')
  assert.ok(!v.over)
  issue(g,'axis','pass')
  assert.ok(view(g).over)
  assert.ok(!view(g).to_act)
  roundTrip(g)
})
