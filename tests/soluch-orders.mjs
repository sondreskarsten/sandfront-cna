import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'

// Both supply examples use the same unrelated land orders from ad2149b.
// A different march changes the reaction and the dice consumed before
// the next heat check. Keep the convoy, weather and all costs live.
const rows=JSON.parse(readFileSync(new URL('../audit/2026-12-27-contact/soluch-orders.json',import.meta.url)))
const cursor=new WeakMap()
export function soluchOrder(g,v){
  const i=cursor.get(g)??0
  const row=rows[i]
  assert.ok(row,'Unexpected additional order in the Soluch journey')
  assert.deepEqual([v.clock.stage,String(v.clock.segment),v.to_act],row.slice(0,3),'Soluch order '+(i+1))
  cursor.set(g,i+1)
  return row[3]
}

export function checkedStages(g,count){
  assert.equal(cursor.get(g),rows.filter(r=>r[0]<=count).length,'Incomplete Soluch orders')
}
