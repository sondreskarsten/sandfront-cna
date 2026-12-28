// node audit/2026-12-28-contact-probe/check.mjs before.jsonl after.jsonl
import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
const rows=file=>readFileSync(file,'utf8').trim().split(/\r?\n/).map(JSON.parse)
const before=rows(process.argv[2]),after=rows(process.argv[3])
assert.ok(before.length>0)
assert.equal(before.length,after.length)
for(const [i,{contact,...row}] of after.entries()){
  assert.deepEqual(row,before[i])
  assert.deepEqual(Object.keys(contact),['axis','cw'])
  for(const side of Object.values(contact)){
    for(const section of Object.values(side)){
      assert.ok(Object.values(section).every(n=>Number.isFinite(n)&&n>=0))
    }
    const a=side.attack
    if(a){
      assert.equal(a.nativeTargets??0,(a.filtered??0)+(a.targets??0))
      assert.equal(a.targets??0,(a.close??0)+(a.atOnly??0)+(a.unusable??0))
    }
  }
}
console.log('Matched all existing measurements across',after.length,'stages')