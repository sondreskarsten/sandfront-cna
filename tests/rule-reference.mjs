import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Game} from '../land-runtime.mjs'
import {readFileSync} from 'node:fs'

const catalogue=JSON.parse(readFileSync(new URL('../crates/cna-game/src/reading-profiles.json',import.meta.url)))
test('Both train windows survive reload with their corresponding R reference',()=>{
  for(const naval of [true,false]){
    const game=Game.combinedWithRail('campaign-game',18446744073709551610n,naval)
    try{
      const save=game.save(),s=JSON.parse(save),ref=s.rule_reference
      assert.equal(s.ruleset['R-072'],naval?2:1)
      assert.equal(ref.version,'spi-1979')
      assert.equal(ref.catalogue_commit,catalogue.catalogue_commit)
      assert.equal(ref.rules_hash,catalogue.reference_hashes[naval?'AB':'AA'])
      assert.equal(ref.reference_points,90)
      assert.deepEqual(ref.rulings,{...catalogue.rulings,F20:'A',F204:'A',F206:naval?'B':'A'})
      const reopened=Game.load(save)
      try{assert.ok(reopened.save()===save)}finally{reopened.free()}
    }finally{game.free()}
  }
})
test('Native switch values control the game and refresh a stale reference',()=>{
  const g=Game.combinedGame('grazianis-offensive',7n)
  try{
    const state=JSON.parse(g.save())
    assert.equal(state.ruleset['R-072'],2)
    state.rule_reference.rules_hash='invalid'
    state.ruleset['R-015']=2
    const custom=Game.load(JSON.stringify(state))
    try{
      const x=JSON.parse(custom.save())
      assert.equal(x.rule_reference.rules_hash,null)
      assert.equal(x.rule_reference.rulings.F204,null)
    }finally{custom.free()}
    assert.throws(()=>Game.combinedWithRail('campaign-game',7n,'A'))
    delete state.ruleset['R-072']
    const legacy=Game.load(JSON.stringify(state))
    try{assert.equal(JSON.parse(legacy.save()).rule_reference,undefined)}finally{legacy.free()}
  }finally{g.free()}
})
