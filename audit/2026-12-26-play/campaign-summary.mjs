// node campaign-summary.mjs 333 runs/*/output.log
// Accept only complete test-computer-play stage logs. No private saves are needed.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {basename,dirname} from 'node:path'

const [limit,...files]=process.argv.slice(2)
const stages=Number(limit)
assert.ok(Number.isSafeInteger(stages)&&stages>0&&files.length,
  'Pass the expected stage count and one or more output.log files')

for(const path of files){
  const lines=readFileSync(path,'utf8').replace(/^\uFEFF/,'').trim().split(/\r?\n/)
  const rows=lines.map(s=>JSON.parse(s))
  assert.equal(rows.length,stages,path+' stage count')
  const end=rows.at(-1)
  const {slug,seed,decisions,score,adjudication}=end
  for(const [i,row] of rows.entries()){
    assert.deepEqual([row.slug,row.seed,row.completed],[slug,seed,i+1],path+' stage '+(i+1))
    assert.ok(Number.isSafeInteger(row.decisions)&&row.decisions>(rows[i-1]?.decisions??0))
    if(i+1<stages)assert.equal(row.score,undefined,'continued past adjudication')
  }
  if(slug==='campaign-game'&&stages===333)assert.ok(score&&adjudication,'missing final score')
  const result={run:basename(dirname(path)),slug,seed,stages,decisions,score,adjudication}
  for(const side of ['axis','cw']){
    const {combat,dry,stage}=end.readiness[side]
    const totals=end.totals[side]
    const last={}
    for(const [i,r] of rows.entries()){
      for(const key of Object.keys(totals)){
        const value=r.totals[side][key],prior=rows[i-1]?.totals[side][key]??0
        assert.ok(Number.isFinite(value)&&value>=prior,[path,side,key,i+1].join(' '))
        if(value>prior)last[key]=i+1
      }
    }
    assert.ok(dry>=0&&dry<=combat)
    result[side]={totals,last,combat,dry,readinessAt:stage,
      stagesSinceAssault:stages-(last.resolvedAssaults??0)}
  }
  console.log(JSON.stringify(result))
}
