import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'

// R #108. In the old seed 7 positions on dc60bd1, these headquarters
// offered 3–6 anti-tank points before GT75. Verify their absence today
// before reconstructing the old view for the original byte-level check.
const formerRooms=JSON.parse(readFileSync(new URL('./prior-gun-rooms.json',import.meta.url)))
export let earlyViews=0
export function priorGunRooms(raw,v,slug,i){
 const crusader=slug==='operation-crusader'
 const first=crusader?13:15
 if(!['campaign-game','grazianis-offensive','italian-campaign','operation-crusader'].includes(slug)
    ||i<first||i>(crusader?23:26))return raw
 assert.equal(v.clock.phase,'organisation')
 assert.equal(v.clock.game_turn,crusader?57:1)
 assert.deepEqual(v.gun_room,{})
 const rooms={}
 for(const id of formerRooms[v.clock.game_turn]){
   const p=v.pieces[id]
   assert.ok(p.kind==='hq'&&p.side==='axis'&&p.location?.hex,id)
   rooms[id]={least:3,most:6}
 }
 earlyViews++
 return raw.replace('"gun_room":{}','"gun_room":'+JSON.stringify(rooms))
}
