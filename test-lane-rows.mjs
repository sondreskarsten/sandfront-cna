// Convoy lane rows: each side sees only what the rules let it know (41.64, 42.53, 56.16).
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import test from 'node:test'
import {Game} from './land-runtime.mjs'

test('lane rows keep each side to its own knowledge',async()=>{
  const game=Game.load(await readFile(new URL('./theatre3d/journeys-example.json',import.meta.url),'utf8'))
  try{
    const view=JSON.parse(game.view())
    assert.equal(view.to_act,'axis')
    assert.deepEqual(view.lanes.map(r=>r.lane),[2,3,4,5,6])
    assert.deepEqual(view.lanes.find(r=>r.lane===3).planned,[{turn:60,stage:1}])
    assert.ok(view.lanes.every(r=>!('cargo' in r)&&!('tons' in r)))
    const sea=structuredClone(game.state.convoys)
    sea.sailing=[{lane:3,stage:1,cargo:{fuel:100}}]
    sea.reports={2:'missed',3:'medium',5:'empty'}
    sea.patrols={3:[{id:'a',count:6,mission:''}]}
    sea.escorts={3:[{id:'b',count:4,mission:'bomb'},{id:'c',count:2,mission:'suppress'}]}
    sea.raids={3:true}
    game.state.convoys=sea
    const axis=game.lanes('axis'),cw=game.lanes('cw'),row=(list,n)=>list.find(r=>r.lane===n)
    // The Axis answers a successful search (42.53) and is told nothing of a failed one.
    assert.deepEqual([row(axis,2).searched,row(axis,3).searched,row(axis,5).searched],[null,'located','searched'])
    assert.deepEqual([row(axis,3).cover,row(axis,3).sailing,row(axis,3).attacked],[6,[1],true])
    // The Commonwealth has its own search results and aircraft and never the plan.
    assert.deepEqual([row(cw,2).searched,row(cw,3).searched,row(cw,5).searched],['missed','medium','empty'])
    assert.equal(row(cw,3).cover,6)
    assert.ok(cw.every(r=>!('planned' in r)&&!('sailing' in r)))
  }finally{game.free()}
})
