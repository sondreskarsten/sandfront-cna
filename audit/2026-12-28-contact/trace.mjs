import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {pathToFileURL} from 'node:url'
import {Game,LandOrders} from '../../land-runtime.mjs'

// Optional local supplement to test-computer-play --compare. Observe the
// actual engagement, including a retreat that overruns an airfield.
const [file,prior,field]=process.argv.slice(2)
assert.ok(file,'Expected a campaign checkpoint and optionally an earlier land-orders.js')
const saved=readFileSync(file,'utf8')
if(prior){
  await import(pathToFileURL(prior))
  assert.notEqual(globalThis.LandOrders,LandOrders)
  trace('earlier',globalThis.LandOrders)
}
trace('current',LandOrders)

function trace(policy,staff){
  const game=Game.load(saved)
  try{
    const stages=new Set()
    for(let i=0;i<1200;i++){
      const v=JSON.parse(game.view()), side=v.to_act, stage=v.clock.game_turn+'.'+v.clock.stage
      stages.add(stage)
      if(v.over || stages.size>2)return
      const {order,description}=staff.candidates(game,v)[0]
      if(field && v.support?.phase==='air' && !v.support.target && !v.support.routes?.length){
        const air=game.situation().pages.air.filter(q=>q.hex===field)
        if(air.length)console.log(policy,stage,side,'before flights',field,air.map(q=>[q.id,q.detail,q.label]))
      }
      if(order.campaign?.includes('.transfer.'))console.log(policy,stage,side,description)
      if(field && order.retreat){
        const ids=v.pending['forced-retreat'].pieces
        const paths=JSON.parse(game.reachable(side,JSON.stringify(ids),'forced-retreat')).ok
        console.log(policy,stage,side,'legal retreats',paths.length,'via',field,
          paths.filter(x=>x.path.includes(field)).length,'chosen',order.retreat.path)
      }
      const out=JSON.parse(game.apply(side,JSON.stringify(order)))
      assert.ok(out.ok,JSON.stringify(out.illegal))
      if(order.move || order.assault || order.barrage?.fires.length)
        console.log(policy,stage,side,description)
      for(const e of out.ok){
        if(e.assault || e['retreat-ordered'] || e.surrendered || e.barrage ||
            e.campaign?.match(/aircraft lost|captures .*aircraft|ammunition for (combat|barrage)/i))
          console.log(policy,stage,JSON.stringify(e))
      }
    }
    assert.fail('Two stages did not complete within the decision limit')
  }finally{game.free()}
}
