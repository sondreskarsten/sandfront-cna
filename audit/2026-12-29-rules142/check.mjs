import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
const local=file=>new URL(file,import.meta.url)
const families=JSON.parse(readFileSync(local('families.json')))
const rows=readFileSync(local('changes.csv'),'utf8').trim().split(/\r?\n/).slice(1)
const keys=new Set(),totals={}
for(const line of rows){
  const match=/^(139|142),"([^",]+)",("[^",]+:\d+")?,"([^",]+:\d+)","(added|changed)"$/.exec(line)
  assert.ok(match,line)
  const [,pr,name,prior,,status]=match
  assert.equal(!!prior,status==='changed')
  totals[pr+'-'+status]=(totals[pr+'-'+status]??0)+1
  keys.add(name)
}
assert.deepEqual(totals,{'139-added':20,'139-changed':10,'142-added':29,'142-changed':29})
assert.equal(keys.size,75)
for (const f of families) {
  assert.ok(f.topic && f.limit && f.functions.length>0)
  assert.ok(readFileSync(local('../../'+f.check),'utf8').length)
  for(const name of f.functions)assert.ok(keys.delete(name),'unknown or repeated '+name)
}
assert.deepEqual([...keys],[])
console.log('88 changes, 75 functions, 11 review topics. The inventory is separate from behavioral parity.')
