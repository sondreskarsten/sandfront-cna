// Run this script from two checkouts, using their respective engines.
// Every candidate (including those never chosen) contributes in offer order.
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {readdirSync} from 'node:fs'
import {resolve} from 'node:path'
import {pathToFileURL} from 'node:url'

const {Game,LandOrders}=await import(pathToFileURL(resolve('land-runtime.mjs')))
const slugs=readdirSync('vendor/cna/data/scenarios').filter(s=>s.endsWith('.json')).sort().map(s=>s.slice(0,-5))
assert.equal(slugs.length,9)
const seed=BigInt(process.argv[2]??83)
for(const scenario of slugs)for(const mode of ['land','combined']){
  const game=mode==='land'?Game.landWithSupplyFuel(scenario,seed):
    Game.combinedWithReadings(scenario,seed,true,{F118:false,F122:false,F136:false})
  const hash=createHash('sha256')
  let offers=0,hexes=0
  try{
    const real=game.placements.bind(game)
    game.placements=piece=>{
      const list=real(piece)
      hash.update(JSON.stringify([piece,list])+'\n')
      offers++
      hexes+=JSON.parse(list).length
      return list
    }
    const {count,view}=LandOrders.deploy(game,undefined,(side,order,events)=>{
      hash.update(JSON.stringify([side,order,events])+'\n')
    })
    assert.ok(count>0)
    assert.ok(!view.pending?.['set-up'])
    hash.update(game.save())
    console.log(JSON.stringify({scenario,mode,seed:String(seed),offers,hexes,count,sha256:hash.digest('hex')}))
  }finally{game.free()}
}
