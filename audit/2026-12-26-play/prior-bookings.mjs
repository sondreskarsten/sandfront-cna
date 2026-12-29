import assert from 'node:assert/strict'

// The September manifest is now visible to its owner before sailing.
// Verify each new booking, then compare all other bytes (including GT2)
// with the original recording. The saved plan and events are never edited.
export let bookingViews=0
export function priorBookings(raw,v,slug,i){
 if(![6,7].includes(i) ||
    !['campaign-game','grazianis-offensive','italian-campaign'].includes(slug))return raw
 assert.deepEqual([v.clock.game_turn,v.to_act,v.support?.phase],[1,'axis','convoys'])
 const lanes=JSON.parse(raw).lanes
 assert.deepEqual(lanes.map(l=>l.lane),[2,3,6])
 for(const row of lanes){
  assert.deepEqual(row.planned[0],{turn:1,stage:1})
  assert.deepEqual(row.sailing,[])
  row.planned.shift()
 }
 bookingViews++
 return raw.replace('"lanes":'+JSON.stringify(v.lanes),'"lanes":'+JSON.stringify(lanes))
}
