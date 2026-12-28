import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Game} from '../land-runtime.mjs'
import {readFileSync} from 'node:fs'

const catalogue=JSON.parse(readFileSync(new URL('../crates/cna-game/src/reading-profiles-legacy.json',import.meta.url)))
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

const current=JSON.parse(readFileSync(new URL('../crates/cna-game/src/reading-profiles.json',import.meta.url)))
const notes=JSON.parse(readFileSync(new URL('../land/src/reading-notes.json',import.meta.url)))
const flags=['F75','F118','F122','F136']
const slug='grazianis-offensive'
const read=game=>{try{return JSON.parse(game.save())}finally{game.free()}}
const reload=state=>read(Game.load(JSON.stringify(state)))

test('R #138 | all supported reading combinations survive reload and refresh stale references',()=>{
  assert.equal(current.catalogue_commit,'d7b9bb404b18a072f49b5802066b9c3b06ebba65')
  assert.equal(current.reference_points,98)
  assert.equal(Object.keys(current.reference_hashes).length,64)
  assert.equal(new Set(Object.values(current.reference_hashes)).size,64)
  assert.deepEqual(notes.hashes,current.reference_hashes)
  for(const id of flags){
    const supported=id==='F75'?['A']:['A','B']
    assert.deepEqual(Object.keys(notes.variants[id]),supported)
    for(const choice of supported){
      const item=notes.variants[id][choice]
      assert.deepEqual([item.flag,item.choice,item.base],[id,choice,'A'])
      assert.ok(item.standing.length)
    }
  }
  for(const naval of [false,true]){
    const rail=naval?'B':'A'
    const opening=read(Game.combinedWithReadings(slug,7n,naval,{}))
    const banner=naval?notes.naval:notes.truck
    assert.deepEqual([notes.commit,notes.version,notes.count,banner.hash,banner.rail.choice],
      [current.catalogue_commit,current.version,98,opening.rule_reference.rules_hash,rail])
    assert.deepEqual(Object.fromEntries(notes.fixed.map(row=>[row.flag,row.choice])),current.rulings)
    for(let mask=0;mask<8;mask++){
      const choices={F75:false,F118:!!(mask&4),F122:!!(mask&2),F136:!!(mask&1)}
      const saved=read(Game.combinedWithReadings(slug,7n,naval,choices))
      if(!mask)assert.deepEqual(saved.rule_reference,opening.rule_reference)
      for(const id of flags)assert.equal(saved.ruleset[id],choices[id]?2:1)
      const selected=Object.fromEntries(flags.map(id=>[id,choices[id]?'B':'A']))
      for(const [option,fire] of [[1,'A'],[3,'B']]){
        const key=fire+rail+flags.map(id=>selected[id]).join('')
        const expected={catalogue_commit:current.catalogue_commit,version:'spi-1979',reference_points:98,
          rulings:{...current.rulings,F20:'A',F204:fire,F206:rail,...selected},
          rules_hash:current.reference_hashes[key]}
        if(option===1)assert.deepEqual(saved.rule_reference,expected,key)
        saved.ruleset['R-015']=option
        saved.rule_reference.rules_hash='stale'
        const copy=reload(saved)
        assert.deepEqual(copy.rule_reference,expected,key)
        assert.deepEqual(copy.ruleset,saved.ruleset,key)
      }
    }
  }
})

test('R #138 | inactive, unmapped and unsupported readings are distinct',()=>{
  const launch=choices=>Game.combinedWithReadings('the-long-retreat',7n,true,choices)
  const s=read(launch({F122:true}))
  s.ruleset['R-001']=2
  const other=reload(s)
  assert.equal(other.rule_reference.rulings.F20,'B')
  assert.equal(other.rule_reference.rules_hash,s.rule_reference.rules_hash)
  s.ruleset['R-015']=2
  const unsupported=reload(s)
  assert.equal(unsupported.rule_reference.rulings.F204,null)
  assert.equal(unsupported.rule_reference.rules_hash,null)
  for(const invalid of [{F75:true},{F118:'B'},{F999:false},{'R-072':true},null]){
    assert.throws(()=>read(launch(invalid)),invalid?.F75?/F75/:undefined)
  }
  s.ruleset.F75=2
  assert.throws(()=>reload(s),/F75|invalid/i)
})
