// Convoy lane rows: each side sees only what the rules let it know (41.64, 42.53, 56.16).
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import test from 'node:test'
import {Game,LandOrders} from './land-runtime.mjs'

test('lane rows keep each side to its own knowledge',async()=>{
  const game=Game.load(await readFile(new URL('./theatre3d/journeys-example.json',import.meta.url),'utf8'))
  try{
    const view=JSON.parse(game.view())
    assert.equal(view.to_act,'axis')
    assert.deepEqual(view.lanes.map(r=>r.lane),[2,3,4,5,6])
    assert.deepEqual(view.lanes.find(r=>r.lane===3).planned,[{turn:60,stage:1}])
    assert.ok(view.lanes.every(r=>!('cargo' in r)&&!('tons' in r)))
    const sea=structuredClone(game.state.convoys)
    sea.sailing=[{lane:3,stage:1,cargo:{fuel:100,ammo:600}}]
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
    // One gun to 1,000 tons (56.16), told only to the side whose convoy it is.
<<<<<<< HEAD
    assert.deepEqual([row(axis,2).guns,row(axis,3).guns],[0,2])
    assert.ok(cw.every(r=>!('guns' in r)))
    // The printed figures of lane 4 from Benghazi, Derna and Tobruk (56.18).
    assert.deepEqual(row(cw,4).figures,[['A4827',27],['B5925',22],['C4807',42]])
=======
    const own=game.reaches('axis'),theirs=game.reaches('cw')
    assert.deepEqual([row(own,2).guns,row(own,3).guns],[0,2])
    assert.ok(theirs.every(r=>r.guns===null))
    assert.ok(cw.every(r=>!('reach' in r)))
    // The printed figures of lane 4 from Benghazi, Derna and Tobruk (56.18).
    assert.deepEqual(row(theirs,4).figures,[['A4827',27],['B5925',22],['C4807',42]])
>>>>>>> origin/main
  }finally{game.free()}
})

test('the way to a lane adds up to the distance that the orders use',()=>{
  const game=Game.combinedGame('grazianis-offensive',7n)
  try{
    let view=LandOrders.deploy(game).view
    while(view.support?.key!=='convoys'||view.to_act!=='cw'){
      const {order}=LandOrders.candidates(game,view)[0]
      assert.ok(JSON.parse(game.apply(view.to_act,JSON.stringify(order))).ok)
      view=JSON.parse(game.view())
    }
    const {airDistance,distance}=globalThis.SandConvoys
    let hexes=0,named=0
<<<<<<< HEAD
    for(const side of ['axis','cw'])for(const r of game.lanes(side))for(const b of r.reach){
=======
    for(const side of ['axis','cw'])for(const r of game.reaches(side))for(const b of r.reach){
>>>>>>> origin/main
      assert.equal(b.distance,airDistance(b.base,r.lane))
      assert.equal(b.hexes+b.figure,b.distance)
      if(!b.rally){named++;assert.equal(b.hexes,0);continue}
      assert.equal(b.figure,r.figures.find(f=>f[0]===b.rally)[1])
      if(/^[A-E]\d{4}$/.test(b.base)){
        hexes++
        assert.equal(b.distance,Math.min(...r.figures.map(f=>distance(b.base,f[0])+f[1])))
      }
      if(side==='axis')assert.deepEqual([b.search,b.strike],[0,0])
    }
    assert.ok(hexes>0&&named>0)
    // Lane 1 is out of reach from Crete: the chart prints a dash.
    assert.equal(airDistance('Crete',1),Infinity)
  }finally{game.free()}
})
