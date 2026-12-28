import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'

const pairs = JSON.parse(readFileSync(new URL('./campaigns.json',import.meta.url)))
assert.deepEqual(pairs.map(row => row.seed), [7,19,23,41])

const sides = ['axis','cw']
const totals = {standard:{axis:{},cw:{}},reserve:{axis:{},cw:{}}}
for (const {seed,standard,reserve,firstDifference} of pairs) {
  assert.equal(firstDifference,5)
  assert.equal(standard.relay,null)
  assert.equal(reserve.relay.mode,'reserve')
  for (const file of ['land-orders.js','campaign.js','land/src/pkg/cna_web_bg.wasm']) {
    assert.match(standard.hashes[file],/^[a-f0-9]{64}$/)
    assert.equal(standard.hashes[file],reserve.hashes[file])
  }
  assert.notEqual(standard.hashes['test-computer-play.mjs'], reserve.hashes['test-computer-play.mjs'])
  for (const [mode,game] of Object.entries({standard,reserve})) {
    assert.equal(game.axis.result,'strategic')
    assert.equal(game.cw.result,null)
    assert.ok(game.axis.objectives>game.cw.objectives)
    for (const side of sides) {
      const row=game[side], t=totals[mode][side]
      assert.equal(row.score,row.objectives+row.unused)
      assert.equal(row.declinedAttacks,0)
      for (const key of ['cp','deliveries','resolvedAssaults','late','purchases','objectives','unused','score']) {
        assert.ok(Number.isFinite(row[key]) && row[key]>=0, [seed,mode,side,key].join(' '))
        t[key]=(t[key]??0)+row[key]
      }
    }
  }
}
assert.deepEqual(totals.standard.axis,{cp:10311.5,deliveries:128,resolvedAssaults:66,late:0,purchases:631,objectives:380,unused:8907,score:9287})
assert.deepEqual(totals.reserve.axis,{cp:20792.5,deliveries:786,resolvedAssaults:68,late:1,purchases:784,objectives:560,unused:8622,score:9182})
assert.deepEqual([totals.standard.cw.resolvedAssaults,totals.reserve.cw.resolvedAssaults],[55,51])
assert.equal(totals.standard.cw.late+totals.reserve.cw.late,2)
console.log('Verified four paired campaigns, both sides and both score components')
