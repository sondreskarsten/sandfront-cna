// Player-facing advice and the supplied records have different provenance.
import assert from 'node:assert/strict'
import test from 'node:test'
import '../sim-data.js'
import '../sim-library.js'

const {read,search}=globalThis.SimLibrary
test('Case guidance is searchable and leaves source readings intact',()=>{
  for(const [id,needle] of [['17.35','one third'],['20.55','turn 39'],['29.1','second week of June']]) {
    const row=read(id)
    assert.ok(row.playNote.includes(needle))
    assert.equal(read(row.key).playNote,row.playNote)
    assert.ok(search(needle,Infinity).some(x=>x.key===row.key))
    assert.equal(search(id,1)[0].key,row.key)
    assert.equal(row.record.playNote,undefined)
  }
  for(const [key,needle] of [['chart:19.32','not a company'],['chart:19.33','heavy weapons'],['chart:50.2','strafing'],['chart:54.5','above the full strength']])
    assert.ok(read(key).playNote.includes(needle))
  assert.equal(read('17.35').record.params.instructor_min_strength,0.5)
  assert.equal(read('20.55').record.params.earliest,undefined)
  assert.equal(read('29.1').record.params.seasons.spring[1],'June I')
  assert.ok(read('29.1').corrections.length)
  assert.equal(read('8.17').playNote,undefined)
})
