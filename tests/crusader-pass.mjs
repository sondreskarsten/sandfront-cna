// Paired end-of-game positions. The only rule switch is selected at launch.
import assert from 'node:assert/strict'
import test from 'node:test'
import {Game} from '../land-runtime.mjs'
import {checks,patrol,finish} from '../audit/2026-12-28-adjudication50/halfaya.mjs'

test('§62.8 | Halfaya is one point for both occupied and supplied hexes',()=>{
  const old=patrol()
  const current=patrol(Game.combinedWithOpening.bind(Game))
  assert.equal(current.modules.crusader_pass,true)
  assert.equal(old.modules.crusader_pass,undefined)
  for(const [name,row] of Object.entries(checks)){
    const legacy=finish(old,row)
    const result=finish(current,row)
    const point=result.scored.find(o=>o.hexes.includes('C3922'))
    assert.deepEqual(point.hexes,['C3922','C3821'])
    assert.equal(point.points,Number(name==='both'||name==='cw'),name)
    assert.equal(point.holder,({both:'axis',dry_second:'axis',cw:'cw'})[name]??null,name)
    assert.deepEqual(point.unsupplied??[],name==='dry_second'?['unit:de:2-mg-bn']:[],name)
    assert.ok(!result.unchecked.some(text=>text.startsWith('Halfaya Pass is printed')))
    assert.deepEqual(result.points,{axis:name==='both'?5:4,cw:name==='cw'?6:5},name)
    assert.equal(result.cw,name==='both'?null:'tactical',name)
    assert.equal(result.axis,null,name)
    assert.deepEqual(legacy.points,{axis:4+Number(row[0]==='axis'),cw:5+Number(row[0]==='cw')},name)
    const elsewhere=report=>report.scored.filter(o=>!o.hexes.includes('C3922'))
    assert.deepEqual(elsewhere(result),elsewhere(legacy))
  }
})
