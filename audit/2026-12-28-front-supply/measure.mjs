// Optional check against private test-computer-play stage traces only.
// No replay and no save extrapolation.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {join} from 'node:path'
const root=process.argv[2]
assert.ok(root,'Expected the contact artifact directory')
for(const seed of [41,23]){
  const dir=join(root,'campaign-'+seed)
  const provenance=readFileSync(join(dir,'provenance.txt'),'utf8').split(/\r?\n/)[0]
  assert.equal(provenance,'593e429618ed016bffe8f0d2d366a6c48cf99385')
  const rows=readFileSync(join(dir,'stages.jsonl'),'utf8').trim().split(/\r?\n/).map(s=>JSON.parse(s))
  assert.deepEqual(rows.map(r=>r.completed),Array.from({length:333},(_,i)=>i+1))
  const tail=rows.slice(-111)
  for(const side of ['axis','cw']){
    const observations={}
    for(const k of ['atCombat','dry','short','emptyAmmo','emptyFuel','twoFromCombat','queries','empty'])
      observations[k]=tail.reduce((n,r)=>n+(r.contact[side].move?.[k]||0),0)
    const totals={}
    for(const k of ['supply','convoy','deliveries','returns','rearmed','assaults'])
      totals[k]=rows.at(-1).totals[side][k]-rows.at(-112).totals[side][k]
    console.log(JSON.stringify({seed,side,observations,totals}))
  }
}
