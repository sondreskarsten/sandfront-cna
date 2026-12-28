// Verify the historical matched runs without loading the game or rerunning play.
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {join} from 'node:path'
import {isDeepStrictEqual} from 'node:util'
import {summarize} from '../2026-12-27-play/summarize.mjs'

const [root,mode='--verify']=process.argv.slice(2)
assert.ok(root&&['--verify','--tables','--json'].includes(mode),'Expected campaign20 directory then optional --tables or --json')
const common={
  'test-computer-play.mjs':'7fa80ed1d577dcc1f11a40dcabc04f3a8c7c330267770e145a259c20c43227f8',
  'campaign.js':'b43144c8987963e0dee25cdec46f0e53f42bea7b08ddb64fa08efe6d589182f6',
  'land/src/pkg/cna_web_bg.wasm':'2768a72efa57a5413c19e45e03c3a99760831ff2cd1cc55d032d1cb133a615b9'
}
const pins={
  base25:['c6b535d183a2bd0dc918b778565be79b575c6491','8a6032f6a2651a32496065ec303ab941367791a6ec051badb80478ca24fd9724'],
  guarded25:['814fe214afca98b730729869f41dd00a3f93ae03','84e24a6a496a5c4584d871e8f6bc8e90c6ecd3f0373d51081ab4662167e6b533']
}
const keys='moves steps cp fuel crossings assaults batteries supply convoy purchases deliveries returns raiders decoys raids roadStores roadFuel draftsToNofilia draftsOnward rebuilds unitsRaised repeatRaises assaultOrdersWithSurrender noAssaultTargets declinedAttacks siteOnlyHolds rearmed resolvedAssaults'.split(' ').sort()
const sides=['axis','cw']
function read(seed,build){
  const file=name=>readFileSync(join(root,build,'campaign-'+seed,name),'utf8').replaceAll('\r\n','\n').trim()
  const [commit,node,...lines]=file('provenance.txt').split('\n')
  assert.equal(commit,pins[build][0])
  assert.equal(node,'v24.22.3')
  assert.equal(lines.length,4)
  assert.deepEqual(Object.fromEntries(lines.map(l=>l.split(/\s+/).reverse())),{...common,'land-orders.js':pins[build][1]})
  const text=file('stages.jsonl')
  const rows=text.split('\n').map(JSON.parse)
  assert.equal(rows.length,333)
  const outcome=summarize(rows,seed)
  assert.deepEqual(outcome,JSON.parse(file('outcome.json')))
  for(const side of sides){
    const a=outcome.adjudication[side]
    assert.equal(outcome.score[side],a.objectives+a.unused)
    for(const [i,row] of rows.entries()){
      const counts=row.totals[side],r=row.readiness[side]
      assert.deepEqual(Object.keys(counts).sort(),keys)
      for(const k of keys){
        assert.ok(Number.isSafeInteger(counts[k]*(k==='cp'?2:1))&&counts[k]>=(rows[i-1]?.totals[side][k]??0),[build,seed,i+1,side,k].join(' '))
      }
      assert.equal(r.stage,Math.floor(i/3)+1+'.'+(i%3+1))
      assert.ok(Number.isSafeInteger(r.combat)&&r.reported<=r.combat)
      for(const k of ['reported','dry','short','carryingAmmo','carryingFuel'])assert.ok(Number.isSafeInteger(r[k])&&r[k]>=0&&r[k]<=r.reported)
    }
  }
  assert.deepEqual(outcome.adjudication.levels,{axis:'strategic',cw:null})
  assert.equal(outcome.cw.lastMovementReport.reported,outcome.cw.lastMovementReport.combat)
  const missing=sides.map(s=>rows.map(r=>r.readiness[s].combat-r.readiness[s].reported))
  return {rows,outcome,missing:missing.map(m=>[m.filter(Boolean).length,m.reduce((a,b)=>a+b,0)]),hash:createHash('sha256').update(text).digest('hex')}
}
const samples=[7,19,23,41].map(seed=>{
  const a=read(seed,'base25'),b=read(seed,'guarded25')
  const i=a.rows.findIndex((row,j)=>!isDeepStrictEqual(row,b.rows[j]))
  return {seed,firstDifference:i===-1?null:i+1,base:a.outcome,guarded:b.outcome,missing:[a.missing,b.missing],hashes:[a.hash,b.hash]}
})
const lines=[]
function row(...v){lines.push('| '+v.join(' | ')+' |')}
function header(...labels){row(...labels);row(...labels.map((_,i)=>i?'---:':'---'))}
header('Seed','First difference','Decisions','Axis score','CW score','Axis unused','CW unused','Axis objectives','CW objectives')
for(const {seed,firstDifference,base:a,guarded:b} of samples){
  const pair=f=>[f(a),f(b)].join(' / ')
  row(seed,firstDifference??'none',pair(x=>x.decisions),...sides.map(s=>pair(x=>x.score[s])),
    ...['unused','objectives'].flatMap(k=>sides.map(s=>pair(x=>x.adjudication[s][k]))))
}
lines.push('')
header('Seed and side','Orders','Surrender','Resolved','Longest gap','Closing gap','Fires','Moves','Fuel','Final dry / reported (base → guarded)')
for(const side of sides){
  const rows=samples.map(s=>[s.base[side],s.guarded[side]])
  for(const [i,group] of [...rows.map(r=>[r]),rows].entries()){
    const pair=f=>[0,1].map(j=>group.reduce((t,r)=>t+f(r[j]),0)).join(' / ')
    const metric=k=>pair(x=>x.totals[k])
    const dry=pair(x=>x.lastMovementReport.dry).split(' / '),combat=pair(x=>x.lastMovementReport.reported).split(' / ')
    row((samples[i]?.seed??'All')+' '+side,metric('assaults'),metric('assaultOrdersWithSurrender'),metric('resolvedAssaults'),
      ...['longestWithoutAssault','closingWithoutAssault'].map(k=>group.length===1?pair(x=>x[k]):'—'),
      metric('batteries'),metric('moves'),metric('fuel'),dry.map((d,j)=>d+'/'+combat[j]).join(' → '))
  }
}
lines.push('','Normalized stage SHA-256 (base then guarded)','', '~~~')
for(const s of samples)lines.push(s.seed+' '+s.hashes.join(' '))
lines.push('~~~')
const tables=lines.join('\n')
if(mode==='--json')console.log(JSON.stringify(samples,null,2))
else if(mode==='--tables')console.log(tables)
else{
  assert.ok(readFileSync(new URL('guarded.md',import.meta.url),'utf8').replaceAll('\r\n','\n').includes(tables),'Historical tables or stage hashes changed')
  console.log('Verified all eight outcomes, 2664 stages, provenance, totals, tables and stage hashes.')
}
