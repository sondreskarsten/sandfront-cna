import assert from 'node:assert/strict'
import {Game,LandOrders} from '../../land-runtime.mjs'

// Isolate the profile migration. Compare the full save, including placement
// history and random generator, after checking each versioned rule setting.
const switches=['F75','F118','F122','F136']
function opening(slug,current){
  const game=current?Game.combinedWithReadings(slug,7n,true,{}):Game.combinedWithRail(slug,7n,true)
  try{
    LandOrders.deploy(game)
    const saved=game.save(),state=JSON.parse(saved)
    assert.equal(state.sandfront.ready,true,slug)
    assert.equal(state.rule_reference.reference_points,current?98:90,slug)
    // A new readings-aware launch uses required damage for captures.
    // Nothing is captured during deployment. Compare the entire remaining
    // position with the old constructor, which must still omit this flag.
    assert.equal(state.modules.capture_by_damage,current?true:undefined,slug)
    delete state.modules.capture_by_damage
    for(const id of switches){
      assert.equal(state.ruleset[id],current?1:undefined,slug+' '+id)
      delete state.ruleset[id]
    }
    delete state.rule_reference
    const copy=Game.load(saved)
    try{
      assert.ok(copy.save()===saved,slug+' changed on reload')
      assert.ok(copy.view()===game.view(),slug+' view changed on reload')
    }finally{copy.free()}
    return state
  }finally{game.free()}
}
const scenarios=JSON.parse(Game.scenarios())
assert.equal(scenarios.length,9)
for(const {slug} of scenarios){
  const old=opening(slug,false),current=opening(slug,true)
  assert.deepEqual(Object.keys(current),Object.keys(old),slug)
  for(const key of Object.keys(old))
    assert.ok(JSON.stringify(old[key])===JSON.stringify(current[key]),slug+' changed '+key)
  console.log(slug,Object.keys(current.pieces).length,'pieces',current.sandfront.queue.length,'support windows')
}
