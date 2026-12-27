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
    let orders=0,quiet=0,longestQuiet=0
    const tracksSurrender=Object.hasOwn(rows[0].totals[side],'assaultOrdersWithSurrender')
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
      // Older logs lack this field. Keep it absent rather than implying zero.
      assert.equal(Object.hasOwn(counts,'assaultOrdersWithSurrender'),tracksSurrender)
      if(tracksSurrender){
        const delta=counts.assaultOrdersWithSurrender-(previous?.assaultOrdersWithSurrender??0)
        assert.ok(Number.isSafeInteger(delta)&&delta>=0&&delta<=counts.assaults-(previous?.assaults??0))
      }
      const ordered=counts.assaults>(previous?.assaults??0)
      if(ordered)orders++
      if(ordered||counts.batteries>(previous?.batteries??0))quiet=0
      else longestQuiet=Math.max(longestQuiet,++quiet)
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
    out[side]={totals:previous,stagesWithAssaultOrders:orders,longestWithoutAssaultOrderOrBattery:longestQuiet,
      stagesWithAssaults:busy,firstAssault:first,lastAssault:end,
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
