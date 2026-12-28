import assert from 'node:assert/strict'
import {pathToFileURL} from 'node:url'
import {LandOrders} from '../../land-runtime.mjs'
import {check} from './check.mjs'
import {extraTank,play,start} from './trial.mjs'
import {purchaseStaff} from './policy.mjs'

// Compare one decision only. Both sides resume their usual commander for
// the remainder of the window. The same save includes the same random state.
export function pair(snapshot) {
  const decision=check(snapshot),turn=decision.turn,until=turn+3
  assert.ok([3,5].includes(turn),'This fixture expects the GT3 or GT5 opening')
  const control=play(snapshot,LandOrders,until)
  const staff=turn===3?extraTank():purchaseStaff(LandOrders,{turn})
  const intervention=play(snapshot,staff,until)
  verify(decision,control,intervention)
  return {decision,until,control,intervention}
}

export function verify(decision,a,b) {
  assert.equal(a.initial,b.initial)
  assert.equal(a.next,b.next)
  assert.equal(a.next,(decision.turn+2)*3+1)
  assert.equal(b.credits,a.credits-1)
  for(const metric of ['moves','attacks','losses'])assert.equal(b.counts[metric],a.counts[metric],metric)
  if(decision.turn===3){
    assert.equal(a.history[0][2],'buy-it16-4')
    assert.equal(b.history[0][2],'buy-it16-5')
    const tanks=run=>run.stock.find(([id,,at])=>id==='it16' && at==='Tripoli')
    assert.equal(tanks(b)[1],tanks(a)[1]+1)
    assert.ok(tanks(b)[3]>b.next)
    assert.equal(b.counts.absorbed,a.counts.absorbed)
  }else{
    const {plan}=decision
    assert.equal(plan.buy,'buy-it2-1')
    assert.equal(plan.receiver,'unit:it:benina-aa-battery')
    assert.equal(plan.port,'A4827')
    assert.equal(plan.hex,'A4829')
    assert.deepEqual(b.trace.slice(-2),[
      [7,2,2,[[plan.port,1,plan.ready-1]]],
      [7,3,2,[[plan.hex,1,plan.ready]]]
    ])
    assert.match(b.history.at(-2)[2],/^move-\d+-A4829$/)
    assert.deepEqual(b.history.at(-1),[7,3,'attach-it2-'+plan.receiver+'-1'])
    assert.equal(b.counts.absorbed,a.counts.absorbed+1)
    assert.deepEqual([a.benina,b.benina],[2,3])
  }
}

if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
  const turn=Number(process.argv[2]??5)
  assert.ok([3,5].includes(turn),'Choose game-turn 3 or 5')
  console.log(JSON.stringify(pair(start(turn)),null,2))
}
