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
// With --fresh run the same setup from the current desktop Land constructor.
// Preserve the default path for comparison with older checkouts. Only the
// explicit movement rule may differ in the opening and after the first order.
const fresh=process.argv.includes('--fresh')
for(const slug of slugs)for(const mode of ['land','combined']){
  const land=fresh&&mode==='land'
  const digest=save=>{
    if(!land)return sha(save)
    const state=JSON.parse(save)
    assert.equal(state.modules.supply_move_fuel,true,slug+' supply charge not active')
    delete state.modules.supply_move_fuel
    // Keep the writer's original whitespace and number formats for an
    // exact comparison with the previously archived deployment hashes.
    const old=save.replace(/,\s*"supply_move_fuel":\s*true/,'')
    assert.deepEqual(JSON.parse(old),state)
    return sha(old)
  }
  const start=land?Game.landWithSupplyFuel(slug,seed):mode==='land'?Game.newGame(slug,seed):Game.combinedWithReadings(slug,seed,true,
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
    console.log(JSON.stringify({seed:String(seed),slug,mode,count,seat:v.to_act,setup:digest(save),
      order,after:digest(copy.save())}))
  }finally{copy.free()}
}
