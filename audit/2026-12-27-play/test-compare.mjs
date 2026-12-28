import assert from 'node:assert/strict'
import {test} from 'node:test'
import {provenance,checkPair,firstDifference} from './compare.mjs'

const report=(n,known=true)=>({completed:n,totals:{
  axis:{cp:n,...(known?{assaultOrdersWithSurrender:n}:{})},
  cw:{cp:2*n,assaultOrdersWithSurrender:0}
}})

test('Keep missing surrender reports separate from a measured difference',()=>{
  assert.equal(firstDifference([report(1,false)],[report(1)]),null)
  const rows=[report(1),report(2)]
  rows[1].totals.cw.assaultOrdersWithSurrender=1
  assert.equal(firstDifference([report(1,false),report(2,false)],rows),2)
  assert.equal(firstDifference([report(1)],rows),2)
  rows[0].totals.axis.cp=2
  assert.equal(firstDifference([report(1,false)],rows),1)
})

function record(commit,policy='a',engine='b',runner='c'){
  return [commit.repeat(40),'v24.22.3',engine.repeat(64)+'  land/src/pkg/cna_web_bg.wasm',
    policy.repeat(64)+'  land-orders.js','d'.repeat(64)+'  campaign.js',
    runner.repeat(64)+'  test-computer-play.mjs'].join('\n')
}
test('Only change the intended file for each pair',()=>{
  const before=provenance(record('1')),other=provenance(record('2','f'))
  checkPair(before,other,'commander')
  checkPair(before,provenance(record('2','a','f')),'calendar')
  assert.throws(()=>checkPair(before,other,'calendar'))
  assert.throws(()=>checkPair(before,provenance(record('2','a','f','1')),'calendar'))
  assert.throws(()=>checkPair(before,provenance(record('2','f','0')),'commander'))
  assert.throws(()=>checkPair(before,{...other,node:'v22.0.1'},'commander'))
  assert.throws(()=>provenance(record('1').replace('campaign.js','land-orders.js')))
})
