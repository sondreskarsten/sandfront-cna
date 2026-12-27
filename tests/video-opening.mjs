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

test('13:40–14:34 | the 1 KRRC counter belongs to 7 Spt/7 and has a separate logistics record', t=>{
  const g=campaign(t)
  issue(g,'axis',{campaign:'end'})
  const v=view(g)
  assert.equal(v.to_act,'cw')
  const rifles=v.pieces['unit:cw:1-krrc']
  assert.equal(rifles.abbreviation,'1 KRRC')
  assert.equal(rifles.equivalent,'battalion')
  assert.equal(rifles.carriable,'infantry')
  assert.equal(rifles.toe,6)
  const support=v.pieces[rifles.parent]
  assert.equal(support.abbreviation,'7 Spt')
  assert.equal(v.pieces[support.parent].abbreviation,'7')

  const hex='C3922'
  assert.equal(rifles.location.hex,hex)
  const occupants=Object.values(v.pieces).filter(p=>p.location?.hex===hex).map(p=>p.id).sort()
  assert.deepEqual(occupants,['unit:cw:1-krrc','unit:cw:3-cldgds','unit:cw:4-rha','unit:cw:7-med'])
  assert.deepEqual(v.pieces['unit:cw:4-rha'].weapons,[{points:6,weapon:'18/25-pounders'}])
  const l=g.state.logistics.cw
  assert.equal(l.units[rifles.id].ammo,6)
  assert.equal(l.units[rifles.id].stores,0)
  assert.equal(l.dumps[hex].stores,500)
  const firstLine=l.trucks.filter(tr=>tr.hex===hex && tr.attached===rifles.id)
  assert.deepEqual(firstLine.map(tr=>[tr.type,tr.count]).sort(),[['heavy',5],['medium',15]])
  roundTrip(g)
})
