import assert from 'node:assert/strict'
import {test} from 'node:test'
import {summarize} from './summarize.mjs'

function sample(){
  const rows=[1,2,3,4].map(completed=>{
    const cw={moves:completed,cp:2*completed,batteries:0,assaults:0,
      resolvedAssaults:0,assaultOrdersWithSurrender:0,unitsRaised:0,repeatRaises:0}
    return {completed,decisions:completed*50,slug:'campaign-game',seed:'19',totals:{cw,axis:{...cw,
      batteries:completed>=2?1:0,assaults:completed>=3?2:1,
      assaultOrdersWithSurrender:completed>=3?2:1,resolvedAssaults:completed>=3?1:0}}}
  })
  // A game can be adjudicated before stage 333.
  Object.assign(rows.at(-1),{score:{axis:100,cw:120},adjudication:{automatic:'cw'}})
  return rows
}

test('Separate assault orders, surrenders, rolls and battery orders',()=>{
  const {axis,cw}=summarize(sample(),19)
  assert.equal(axis.stagesWithAssaultOrders,2)
  assert.equal(axis.totals.assaultOrdersWithSurrender,2)
  assert.equal(axis.stagesWithAssaults,1)
  assert.equal(axis.firstAssault,3)
  assert.equal(axis.lastAssault,3)
  assert.equal(axis.closingWithoutAssault,1)
  assert.equal(axis.longestWithoutAssault,2)
  assert.equal(axis.longestWithoutAssaultOrderOrBattery,1)
  assert.equal(cw.firstAssault,null)
  assert.equal(cw.longestWithoutAssaultOrderOrBattery,4)
})

test('Keep older stage reports usable without inventing surrender counts',()=>{
  const rows=sample()
  for(const entry of rows)delete entry.totals.axis.assaultOrdersWithSurrender
  const {axis}=summarize(rows,19)
  assert.equal(axis.totals.assaultOrdersWithSurrender,undefined)
  assert.equal(axis.stagesWithAssaultOrders,2)
})

test('Reject a partial campaign, different seed, invalid cumulative totals or duplicate stage',()=>{
  assert.throws(()=>summarize(sample().slice(0,3),19))
  assert.throws(()=>summarize(sample(),41))
  for(const bad of [r=>r[1].completed--,r=>r[2].totals.cw.moves=1,
    r=>r[1].totals.axis.assaultOrdersWithSurrender++,r=>delete r[2].totals.axis.assaultOrdersWithSurrender]){
    const rows=sample()
    bad(rows)
    assert.throws(()=>summarize(rows,19))
  }
})
