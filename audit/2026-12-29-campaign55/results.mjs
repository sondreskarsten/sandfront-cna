import {summarize} from '../2026-12-27-play/summarize.mjs'
import {readFileSync} from 'node:fs'
import {gunzipSync} from 'node:zlib'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'

const read=name=>readFileSync(new URL(name,import.meta.url))
const run=JSON.parse(read('run.json'))
const sides=['axis','cw'], totals={axis:{},cw:{}}
let decisions=0
assert.deepEqual(Object.keys(run.artifacts),['7','19','23','41'])
for(const [seed,artifact] of Object.entries(run.artifacts)){
  const bytes=gunzipSync(read(seed+'.jsonl.gz'),{maxOutputLength:8000000})
  assert.equal(createHash('sha256').update(bytes).digest('hex'),artifact.stagesSha256)
  const rows=bytes.toString().trim().split(/\r?\n/).map(JSON.parse)
  const result=summarize(rows,seed)
  assert.equal(result.stages,333)
  assert.deepEqual(result.adjudication.levels,{axis:'strategic',cw:null})
  decisions+=result.decisions
  for(const side of sides){
    const a=result[side], t=a.totals, award=result.adjudication[side]
    assert.equal(result.score[side],award.objectives+award.unused)
    const active=rows.filter((r,i)=>r.totals[side].cp>(rows[i-1]?.totals[side].cp??0))
    assert.ok(active.length>0)
    const last=rows.at(-1)
    const late=t.resolvedAssaults-rows[221].totals[side].resolvedAssaults
    const dry=a.lastMovementReport
    assert.equal(dry.stage,'111.3')
    assert.equal(dry.reported,dry.combat)
    const data={moves:t.moves,cp:t.cp,fuel:t.fuel,active:active.length,closing:333-active.at(-1).completed,
      attacks:t.assaults,resolved:t.resolvedAssaults,late,batteries:t.batteries,declined:t.declinedAttacks,
      deliveries:t.deliveries,road:last.convoyChoices[side].roadChosen,roadWindows:last.convoyChoices[side].withRoad,
      dry:dry.dry,combat:dry.combat,objectives:award.objectives,unused:award.unused,score:result.score[side]}
    for(const [k,n] of Object.entries(data)){
      assert.ok(Number.isFinite(n)&&n>=0,seed+' '+side+' '+k)
      totals[side][k]=(totals[side][k]??0)+n
    }
    console.log(seed,side,'last assault',a.lastAssault,JSON.stringify(data))
  }
}
assert.equal(decisions,102839)
for(const [side,expected] of [['axis',[10095,426,61,0,537,775,8877,9237]],['cw',[53887,1215,51,1,146,583,3148,3158]]]){
  const t=totals[side]
  assert.deepEqual([t.cp,t.active,t.resolved,t.late,t.dry,t.combat,t.unused,t.score],expected)
}
console.log(decisions,JSON.stringify(totals))
