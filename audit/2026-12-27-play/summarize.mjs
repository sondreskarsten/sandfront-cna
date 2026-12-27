// Aggregate the real, cumulative staff reports. A stage with no resolved
// assault may still have involved fire, support or other campaign decisions.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {pathToFileURL} from 'node:url'

export function summarize(rows,seed){
  assert.ok(rows.length>0 && rows.length<=333,'Invalid campaign length')
  const last=rows.at(-1)
  assert.ok(last.score && last.adjudication,'The game did not report a result')
  const out={seed:String(seed),stages:rows.length,decisions:last.decisions,
    score:last.score,adjudication:last.adjudication}
  for(const side of ['axis','cw']){
    let previous,first=null,end=null,gap=0,longest=0,busy=0
    for(const [index,r] of rows.entries()){
      assert.equal(r.slug,'campaign-game')
      assert.equal(r.seed,String(seed))
      assert.equal(r.completed,index+1,'Missing or duplicated stage')
      assert.ok(Number.isSafeInteger(r.decisions)&&r.decisions>(rows[index-1]?.decisions??0))
      assert.ok(r===last||!r.score,'Report after adjudication')
      const counts=r.totals[side]
      for(const key of ['moves','cp','batteries','assaults','resolvedAssaults','unitsRaised','repeatRaises']){
        assert.ok(Number.isFinite(counts[key])&&counts[key]>=(previous?.[key]??0),
          side+' '+key+' missing or decreasing at stage '+r.completed)
      }
      if(counts.resolvedAssaults>(previous?.resolvedAssaults??0)){
        first??=r.completed
        end=r.completed
        gap=0
        busy++
      }else{
        longest=Math.max(longest,++gap)
      }
      previous=counts
    }
    out[side]={totals:previous,stagesWithAssaults:busy,firstAssault:first,lastAssault:end,
      longestWithoutAssault:longest,closingWithoutAssault:gap,lastMovementReport:last.readiness?.[side]??null}
  }
  return out
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const [, ,file,seed]=process.argv
  assert.ok(file&&seed,'Pass the stage report file and the expected campaign seed')
  const rows=readFileSync(file,'utf8').trim().split(/\r?\n/).map(JSON.parse)
  console.log(JSON.stringify(summarize(rows,seed)))
}
