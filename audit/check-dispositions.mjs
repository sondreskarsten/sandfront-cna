// Every row of the audit that reads Conflict or Missing says what became of it.
// A row in audit/*.md without a line in dispositions.csv, or the reverse, fails.
import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync,readdirSync} from 'node:fs'

const at=name=>new URL(name,import.meta.url)
const split=line=>[...line.matchAll(/("(?:[^"]|"")*"|[^,]*)(?:,|$)/g)].map(m=>m[1].replace(/^"|"$/g,'').replaceAll('""','"'))
const [head,...lines]=readFileSync(at('dispositions.csv'),'utf8').trim().split('\n')
const listed=lines.map(l=>Object.fromEntries(split(l).slice(0,6).map((v,i)=>[head.split(',')[i],v])))
const key=r=>[r.file,r.time,r.status].join(' ')

test('every Conflict or Missing row of the audit has a disposition',()=>{
  const rows=readdirSync(at('.')).filter(f=>f.endsWith('.md')).flatMap(f=>readFileSync(at(f),'utf8').split('\n')
    .map(l=>l.match(/^\| ([0-9:]+) \|.*\| (Conflict|Missing) \|/)).filter(Boolean)
    .map(m=>key({file:f.slice(0,-3),time:m[1],status:m[2]})))
  assert.deepEqual(rows.sort(),listed.map(key).sort())
})

test('an open row says why the print does not settle it',()=>{
  for(const r of listed)if(r.disposition==='open')assert.match(r.note,/^The print /,key(r))
})

test('the coverage list of the land engine is the same in both places',()=>{
  const list=readFileSync(at('../NOT_SIMULATED.md'),'utf8')
  assert.ok(readFileSync(at('../land/NOT_SIMULATED.md'),'utf8').endsWith(list))
})

test('a disposition is one of four, and a rule fault names its case',()=>{
  for(const r of listed){
    assert.ok(['open','fixed','not a fault','outside'].includes(r.disposition),key(r))
    if(r.disposition==='open'||r.disposition==='fixed')assert.match(r.case,/^\d+(\.\d+)?$/,key(r))
  }
})
