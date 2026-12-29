import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {Game} from '../land-runtime.mjs'

const json=file=>JSON.parse(readFileSync(new URL(file,import.meta.url),'utf8'))
const catalogue=json('../crates/cna-game/src/reading-profiles-155.json')
const notes=json('../land/src/reading-notes-155.json')
const slug='grazianis-offensive'
function read(game){
  try{return JSON.parse(game.save())}finally{game.free()}
}
const reload=state=>read(Game.load(JSON.stringify(state)))
const choice=value=>value?'B':'A'

test('Rules #155 | all sixteen browser profiles agree with their campaign and survive reload',()=>{
  assert.equal(catalogue.catalogue_commit,'b57ee7261769b31a1d77d0549f502fcc23e14b4c')
  assert.equal(notes.commit,catalogue.catalogue_commit)
  assert.equal(notes.count,98)
  assert.deepEqual(notes.hashes,catalogue.reference_hashes)
  assert.equal(new Set(Object.values(notes.hashes)).size,64)
  assert.equal(notes.variants.F122.B.base,'B')
  const seen=new Set()
  for(const naval of [false,true]){
    const standard=read(Game.combinedCampaign(slug,7n,naval))
    assert.equal(standard.rule_reference.rules_hash,(naval?notes.naval:notes.truck).hash)
    assert.equal(standard.ruleset.F122,2)
    for(let mask=0;mask<8;mask++){
      const flags={F118:!!(mask&4),F122:!!(mask&2),F136:!!(mask&1)}
      const state=read(Game.combinedCampaign(slug,7n,naval,flags))
      assert.ok(state.modules.catalogue_155 && state.modules.chariot_deadline)
      const letters=Object.fromEntries(Object.entries(flags).map(([id,value])=>[id,choice(value)]))
      const key='A'+choice(naval)+'A'+Object.values(letters).join('')
      const expected={catalogue_commit:notes.commit,version:'spi-1979',reference_points:98,
        rulings:{...catalogue.rulings,F20:'A',F204:'A',F206:choice(naval),F75:'A',...letters},
        rules_hash:catalogue.reference_hashes[key]}
      assert.deepEqual(state.rule_reference,expected)
      seen.add(expected.rules_hash)
      state.rule_reference={...state.rule_reference,rules_hash:'stale',rulings:{F122:choice(!flags.F122)}}
      const restored=reload(state)
      assert.deepEqual(restored.rule_reference,expected)
      assert.deepEqual(restored.ruleset,state.ruleset)
    }
  }
  assert.equal(seen.size,16)
})

test('Rules #155 | earlier starts keep their original catalogue, options and clock',()=>{
  for(const choices of [{},{F122:true}]){
    const before=read(Game.combinedWithOpening(slug,7n,true,choices))
    const saved=reload(before)
    assert.deepEqual(saved.rule_reference,before.rule_reference)
    assert.equal(saved.rule_reference.catalogue_commit,'d7b9bb404b18a072f49b5802066b9c3b06ebba65')
    assert.equal(saved.ruleset.F122,choices.F122?2:1)
    assert.equal(saved.modules.catalogue_155,undefined)
    assert.equal(saved.modules.chariot_deadline,undefined)
  }
  for(const readings of [{F122:1},{F222:true},null,{F75:true}]){
    assert.throws(()=>read(Game.combinedCampaign(slug,7n,true,readings)))
  }
})

test('Land | monthly transport is independent of the deployment choice and survives load',()=>{
  for(const attached of [true,false]){
    const old=read(attached?Game.landWithAttachedTrucks(slug,7n):Game.landWithSupplyFuel(slug,7n))
    const now=read(Game.landWithMonthlyTransport(slug,7n,attached))
    assert.equal(old.modules.monthly_transport,undefined)
    assert.equal(now.modules.monthly_transport,true)
    assert.equal(now.modules.chariot_deadline,true)
    assert.equal(!!now.modules.attached_trucks,attached)
    assert.deepEqual(reload(now).modules,now.modules)
    assert.deepEqual(reload(old).modules,old.modules)
    assert.deepEqual(now.pieces,old.pieces)
  }
})

test('F132 | stores count each partial five, by camp, apart from guard upkeep',()=>{
  const L=globalThis.SandLogistics
  const game=Game.combinedCampaign(slug,7n,true)
  try{
    const {map,group,scenario}=game.ctx()
    for(const side of ['cw','axis'])for(const [n,expected] of [[1,1],[3,1],[5,1],[6,2],[12,3]]){
      const view={pieces:{},weather:'normal',zoc:{},prisoners:{[side]:{C3918:n}}}
      const c={scenario,turn:1,stage:1,group,phase:'stores',side,map,view,emit(){},effect(){},roll(){throw Error('unexpected roll')}}
      c.logistics=L.create(c)
      for(const who of ['cw','axis'])Object.assign(c.logistics[who],{trucks:[],dumps:{}})
      const dump=L.deposit(c,'C3919',{stores:20})
      L.begin(c)
      L.finish(c)
      assert.equal(20-dump.stores,expected,side+' camp of '+n)
    }
  }finally{game.free()}
})
