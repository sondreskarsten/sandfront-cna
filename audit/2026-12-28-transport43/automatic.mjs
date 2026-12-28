// Run once in each checkout. Keep the runtime and its globals in separate
// processes. The working directory identifies the checkout under test.
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {readdirSync} from 'node:fs'
import {resolve} from 'node:path'
import {pathToFileURL} from 'node:url'

const {Game,LandBatch,LandOrders}=await import(pathToFileURL(resolve('land-runtime.mjs')))
const slugs=readdirSync('vendor/cna/data/scenarios').filter(s=>s.endsWith('.json')).sort().map(s=>s.slice(0,-5))
assert.equal(slugs.length,9)
const sha=s=>createHash('sha256').update(s).digest('hex')
const seed=BigInt(process.argv[2]??53)
for(const slug of slugs)for(const mode of ['land','combined']){
  const start=mode==='land'?Game.newGame(slug,seed):Game.combinedWithReadings(slug,seed,true,
    {F118:false,F122:false,F136:false})
  let opened
  try{
    opened=LandBatch.deploy(start)
  }finally{start.free()}
  const {save,count}=opened
  assert.ok(save&&count>0,slug+' deployment')
  const state=JSON.parse(save)
  assert.equal(state.supply_convoys,undefined,'No new paid rows in automatic setup')
  assert.ok(state.log.every(e=>!e.order['place-starting-trucks']))
  const copy=Game.load(save)
  try{
    assert.ok(copy.save()===save,'Deployment round trip')
    const v=JSON.parse(copy.view())
    assert.ok(v.to_act&&!v.pending?.['set-up'])
    const order=LandOrders.candidates(copy,v)[0].order
    const result=JSON.parse(copy.apply(v.to_act,JSON.stringify(order)))
    assert.ok(result.ok,JSON.stringify(result.illegal))
    console.log(JSON.stringify({seed:String(seed),slug,mode,count,seat:v.to_act,setup:sha(save),
      order,after:sha(copy.save())}))
  }finally{copy.free()}
}
