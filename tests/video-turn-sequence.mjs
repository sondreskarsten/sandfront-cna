import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import test from 'node:test'
import {Game} from '../land-runtime.mjs'

// All rows from sequence_of_play in the independent 55b3aee checkout.
// Reproduce the four digests with audit/video-examples/sequence.R.
const reference=[
  [false,false,124,'cbfddedab381f3b557da9866fc9e74c7863afe54ffcbb44f6478ed2af1f23cf1'],
  [false,true,142,'3c9a4965487130c046d7fe86dbcab8985e573582fb6338d0ab7df2621e136e52'],
  [true,false,128,'c31b2b5031a05e0bd4b055e8bf19cf5b2c048e8bfa0e011263f83bcedab812b7'],
  [true,true,146,'3169ff741ee03d4d9975f22abfea0dd78c10e3309fbb29b267c695441d879e1d'],
]
test('1:13:35 | every checkpoint with air and logistics independently included or omitted',()=>{
  for(const [logistics,air,n,digest] of reference){
    const plan=JSON.parse(Game.turnSequence(logistics,air))
    const bytes=plan.map(s=>[s.step,s.stage,s.player??'NA',s.key].join('/')+'\n').join('')
    assert.equal(plan.length,n)
    assert.equal(createHash('sha256').update(bytes).digest('hex'),digest)
    assert.equal(plan.filter(s=>s.key==='water').length,logistics?3:0)
    assert.equal(plan.filter(s=>s.key==='air assignment').length,air?3:0)
    assert.equal(plan.filter(s=>s.key==='supply distribution').length,3)
    assert.equal(plan.filter(s=>s.key==='truck convoy').length,6)
    for(const stage of [1,2,3]){
      const at=plan.filter(s=>s.stage===stage&&s.player)
      assert.equal(at.map(s=>s.player).join(''),'A'.repeat(15)+'B'.repeat(15))
      assert.deepEqual(at.slice(0,15).map(s=>s.key),at.slice(15).map(s=>s.key))
    }
  }
})
