// Historical paired run. Reject other revisions even if both directories agree.
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {join} from 'node:path'
import {isDeepStrictEqual} from 'node:util'
import {summarize} from '../2026-12-27-play/summarize.mjs'

const [policy,stall,mode]=process.argv.slice(2)
assert.ok(policy&&stall&&(!mode||mode==='--print'),'Expected POLICY_DIR STALL_DIR [--print]')
const common={
  node:'v24.22.3',
  'test-computer-play.mjs':'7fa80ed1d577dcc1f11a40dcabc04f3a8c7c330267770e145a259c20c43227f8',
  'campaign.js':'1b792efffe8b39cd0290e076117cb8b5afe6317391d3a486dfe57169c767dbc7',
  'land/src/pkg/cna_web_bg.wasm':'40872deabe04d07e105155f165a20ecd3d8a431a17df465edb6f7f0418261ce6'
}
const builds={
  policy:{commit:'65bc71356d6a25881d626982086533564364f31d',
    'land-orders.js':'4311f532e9a7ddfa3db57172ed90521e93cba9a8f6aaec802ae22d6757ddc5bb'},
  stall:{commit:'4cdf06fa6a6789e8e522f7e72962dfc613bd5368',
    'land-orders.js':'684ba6ea426034cac920fecd24d36301d822351e204a4b8b3e495cd4c4efc10d'}
}
function run(dir,build,seed){
  const read=name=>readFileSync(join(dir,'campaign-'+seed,name),'utf8').replaceAll('\r\n','\n').trim()
  const [commit,node,...lines]=read('provenance.txt').split('\n')
  assert.equal(lines.length,4)
  const hashes=Object.fromEntries(lines.map(line=>{
    const [,sha,name]=line.match(/^([a-f0-9]{64})\s+(.+)$/)
    return [name,sha]
  }))
  assert.deepEqual({commit,node,...hashes},{...common,...build})
  const raw=read('stages.jsonl')
  const rows=raw.split('\n').map(JSON.parse)
  assert.equal(rows.length,333)
  const out=summarize(rows,seed)
  assert.deepEqual(out,JSON.parse(read('outcome.json')))
  const result={stageSha256:createHash('sha256').update(raw).digest('hex'),decisions:out.decisions}
  for(const side of ['axis','cw']){
    const s=out[side],t=s.totals,a=out.adjudication[side]
    for(const row of rows)for(const k of ['assaults','resolvedAssaults','assaultOrdersWithSurrender']){
      assert.ok(Number.isSafeInteger(row.totals[side][k]))
    }
    assert.equal(a.objectives+a.unused,out.score[side])
    result[side]={orders:t.assaults,withSurrender:t.assaultOrdersWithSurrender,resolved:t.resolvedAssaults,
      stagesWithOrders:s.stagesWithAssaultOrders,stagesWithResults:s.stagesWithAssaults,
      longestGap:s.longestWithoutAssault,closingGap:s.closingWithoutAssault,
      moves:t.moves,movementFuel:t.fuel,batteries:t.batteries,score:out.score[side],
      ...a,level:out.adjudication.levels[side]}
  }
  return {rows,result}
}
const samples=[7,19,23,41].map(seed=>{
  const a=run(policy,builds.policy,seed),b=run(stall,builds.stall,seed)
  const i=a.rows.findIndex((row,j)=>!isDeepStrictEqual(row,b.rows[j]))
  return {seed,firstDifferentReport:i<0?null:i+1,policy:a.result,stall:b.result}
})
const report={common,builds,stagesPerRun:333,samples}
if(mode==='--print') console.log(JSON.stringify(report,null,2))
else{
  assert.deepEqual(report,JSON.parse(readFileSync(new URL('paired.json',import.meta.url),'utf8')))
  console.log('Verified 8 runs, 2664 stages and all paired results.')
}
