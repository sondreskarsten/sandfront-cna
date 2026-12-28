// Check each archived stage and both controllers before aggregating outcomes.
import {readFileSync} from 'node:fs'
import {gunzipSync} from 'node:zlib'
import {execFileSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'

const local=file=>fileURLToPath(new URL(file,import.meta.url))
const run=JSON.parse(readFileSync(local('run.json'),'utf8'))
const seeds=[7,19,23,41,53],arms=['control','resume'],sides=['axis','cw']
assert.equal(Object.keys(run.artifacts).length,seeds.length*arms.length)
const results=[],totals={}
for(const seed of seeds){
  const files=arms.map(arm=>{
    const name='campaign-'+arm+'-'+seed
    const file=local('reports/'+name+'.jsonl.gz')
    const data=gunzipSync(readFileSync(file),{maxOutputLength:12000000})
    assert.equal(createHash('sha256').update(data).digest('hex'),run.artifacts[name].stagesSha256,name)
    return file
  })
  const pair=JSON.parse(execFileSync(process.execPath,[local('check.mjs'),...files],{encoding:'utf8'}))
  assert.equal(pair.seed,String(seed))
  assert.equal(pair.complete,true)
  assert.equal(pair.stages,333)
  for(const arm of [pair.standard,pair.continuation]){
    assert.ok(Object.values(arm.unattributed).every(value=>value===0))
    results.push({seed,mode:arm.mode,axis:arm.axis.assaults,cw:arm.cw.assaults,
      axisCP:arm.axis.cp,cwCP:arm.cw.cp,axisScore:arm.score.axis,cwScore:arm.score.cw})
    for(const side of sides){
      assert.equal(arm[side].movementEnds,333)
      const sum=totals[arm.mode+'-'+side]??={}
      const metrics={...arm[side],unused:arm.adjudication[side].unused,score:arm.score[side]}
      for(const [key,count] of Object.entries(metrics))sum[key]=(sum[key]||0)+count
    }
  }
}
console.table(results)
console.log(JSON.stringify(totals))
