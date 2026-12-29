import assert from 'node:assert/strict'
import {test} from 'node:test'
import {Game,LandOrders} from '../land-runtime.mjs'
import {readJourneys,describe,plate} from '../theatre3d/journeys.js'
import {issue,view,roundTrip} from './video-tools.mjs'

test('§60.37 | the port shows booked cargo before sailing and hides it at handover',t=>{
  const g=Game.combinedWithOpening('grazianis-offensive',7n,true,{})
  t.after(()=>g.free())
  LandOrders.deploy(g)
  const row=()=>view(g).lanes.find(r=>r.lane===6)
  const boats=()=>readJourneys(g.journeys()).list.filter(j=>j.kind==='convoy'&&j.port==='Tobruk')
  const post=(...ids)=>ids.forEach(id=>issue(g,view(g).to_act,{campaign:id}))
  assert.deepEqual(row().planned,[])
  post('custom-1','lane-1-6','stage-1-6-2','load-1-6-2-fuel-100','back')
  assert.deepEqual(row().planned,[{turn:1,stage:2}])
  assert.deepEqual(row().sailing,[])
  assert.equal(boats().length,1)
  assert.equal(plate(boats()[0]),'Booked GT 1 st 2')
  assert.match(describe(boats()[0]),/^Booked convoy lane 6 .*Tobruk/)
  assert.ok(!('cargo' in row()))
  roundTrip(g)
  post('custom-2','lane-2-6','stage-2-6-1','load-2-6-1-stores-100','back','end')
  assert.deepEqual(row().planned,[{turn:1,stage:2},{turn:2,stage:1}])
  assert.equal(boats().length,2)
  post('end')
  assert.equal(view(g).to_act,'cw')
  assert.ok(view(g).lanes.every(l=>!('planned' in l)&&!('sailing' in l)))
  assert.deepEqual(boats(),[])
  post('end')
  assert.equal(view(g).to_act,'axis')
  assert.deepEqual(row().planned,[{turn:2,stage:1}])
  assert.deepEqual(row().sailing,[2])
  assert.deepEqual(boats().map(plate),['Convoy GT 1 st 2','Booked GT 2 st 1'])
  roundTrip(g)
})
