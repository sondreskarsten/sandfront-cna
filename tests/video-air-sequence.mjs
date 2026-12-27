import assert from 'node:assert/strict'
import {test} from 'node:test'
import {readFileSync} from 'node:fs'
import {Game} from '../land-runtime.mjs'

const {rows}=JSON.parse(readFileSync(new URL('../vendor/cna/data/tables/logistics-sequence.json',import.meta.url)))
const schedule=()=>JSON.parse(Game.turnSequence(true,true))

test('1:26:59 and 1:30:25 | four strategic phases end with Malta before convoy resolution',()=>{
  const strategic=rows.filter(x=>x.stage==='II'&&x.phase)
  assert.deepEqual(strategic.map(x=>[x.phase,x.name,x.actor]),[
    ['A','air-designation','both'],['B','axis-malta-availability','axis'],
    ['C','strategic-mission-assignment','both'],['D','malta-raid','axis']
  ])
  const convoy=rows.filter(x=>x.stage==='III'&&x.segment)
  assert.ok(strategic.at(-1).order<convoy[0].order)
  assert.deepEqual(convoy.map(x=>[x.phase,x.segment,x.name]),[
    ['B',1,'convoy-reconnaissance'],['B',2,'convoy-lane-assignment'],['B',3,'convoy-bombing']
  ])
  // Native planning groups II.A–C, then has a separate II.D checkpoint.
  assert.deepEqual(schedule().slice(0,5).map(x=>x.key),
    ['initiative','air planning','malta raid','convoy schedule','convoy resolution'])
})

test('3:50:01 | seven joint segments run once in each stage, never once per land player',()=>{
  const steps=rows.filter(x=>x.stage==='V'&&x.phase==='F'&&x.segment)
  assert.deepEqual(steps.map(x=>[x.segment,x.name]),[
    [1,'mission-assignment'],[2,'mission-deployment'],[3,'air-to-air-combat'],[4,'flak'],
    [5,'mission-completion'],[6,'return-to-base'],[7,'tactical-maintenance']
  ])
  assert.ok(steps.every(x=>x.frequency==='stage'&&x.actor==='both'))
  const plan=schedule()
  // Assignment and deployment share the first checkpoint. Return and
  // service share the last. Peterhead checks their actual event order.
  const phases=['air assignment','air combat','flak','air missions','air maintenance']
  for(const stage of [1,2,3]){
    const active=plan.filter(x=>x.stage===stage&&phases.includes(x.key))
    assert.deepEqual(active.map(x=>x.key),phases)
    assert.ok(active.every(x=>!x.player))
  }
})
