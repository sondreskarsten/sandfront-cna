// Accept either a completed campaign or two equally long prefixes of it.
// Running the standard harness as the third input checks the neutral arm.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {gunzipSync} from 'node:zlib'
import {summarize} from '../2026-12-27-play/summarize.mjs'

const [control,resume,original]=process.argv.slice(2)
assert.ok(control&&resume,'Expected control.jsonl resume.jsonl [ordinary.jsonl]')
function read(file) {
  const raw=readFileSync(file)
  const data=file.endsWith('.gz')?gunzipSync(raw,{maxOutputLength:12000000}):raw
  return data.toString('utf8').replace(/^\uFEFF/,'').trim().split(/\r?\n/).map(x=>JSON.parse(x))
}
const a=read(control),b=read(resume),seed=a[0].seed
const sides=['axis','cw']
const withoutTrial=({march,...rest})=>rest
if(original)assert.deepEqual(a.map(withoutTrial),read(original),'Control changed original reports')
assert.equal(a.length,b.length)
assert.ok(a.length>0&&a.length<=333)
function check(rows,mode){
  let last,firstArrival
  for(const [i,r] of rows.entries()){
    assert.equal(r.slug,'campaign-game')
    assert.equal(r.completed,i+1)
    assert.equal(r.seed,seed)
    assert.ok(r.decisions>(last?.decisions??0))
    assert.equal(r.march.mode,mode)
    assert.ok(!r.relay)
    assert.ok(!r.score||i===rows.length-1)
    if(last?.march.first)assert.deepEqual(r.march.first,last.march.first)
    for(const side of [...sides,'unattributed']){
      const m=r.march[side]
      for(const [k,x] of Object.entries(m)){
        assert.ok(Number.isFinite(x)&&x>=(last?.march[side][k]??0),side+' '+k+' at '+r.completed)
      }
      if(side==='unattributed')continue
      assert.ok(m.interruptions>=m.finalSteps&&m.finalSteps>=m.replies&&m.replies>=m.offered+m.ordinary)
      assert.ok(m.offered>=m.enemyZones&&m.stepCP<=r.totals[side].cp)
      assert.ok(m.combatObservations>=m.zeroSpent&&m.zeroSpent>=m.zeroSpentWithAmmo)
      assert.equal(m.arrivals,mode==='control'?0:m.offered)
      if(m.arrivals)firstArrival??=r.completed
    }
    last=r
  }
  if(rows.length===333||last.score)summarize(rows,seed)
  const summary={mode,firstArrival,first:last.march.first,unattributed:last.march.unattributed}
  for(const side of sides){
    const t=last.totals[side]
    summary[side]={...last.march[side],moves:t.moves,cp:t.cp,fuel:t.fuel,assaults:t.resolvedAssaults,
      lateAssaults:t.resolvedAssaults-(rows[221]?.totals[side].resolvedAssaults??t.resolvedAssaults)}
  }
  return {...summary,score:last.score,adjudication:last.adjudication}
}
const standard=check(a,'control'),continuation=check(b,'resume')
assert.deepEqual(standard.first,continuation.first,'The same offer must trigger both arms')
const n=continuation.firstArrival
assert.equal(n,a.find(r=>r.march.first)?.completed)
for(let i=0;i<(n?n-1:a.length);i++){
  const normalize=r=>({...r,march:{...r.march,mode:undefined}})
  assert.deepEqual(normalize(a[i]),normalize(b[i]),'Divergence before any trial order')
}
console.log(JSON.stringify({seed,stages:a.length,complete:!!(standard.score&&continuation.score),standard,continuation}))
