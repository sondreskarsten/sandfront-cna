// Prior menu and current engine use exactly the same seats and positions.
// Run from the project root with the recorded base commit available locally.
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {runInNewContext} from 'node:vm'
import {Game,LandOrders} from '../../land-runtime.mjs'
import {issue,view} from '../../tests/video-tools.mjs'

const base='dd01d8ad8d6c84125c6d599033adac9f901af159'
const source=execFileSync('git',['show',base+':land-orders.js'],{encoding:'utf8'})
const prior=runInNewContext(source+'\nglobalThis.LandOrders',{})
const same=(a,b)=>assert.deepEqual(a,JSON.parse(JSON.stringify(b)))
const scenarios=['grazianis-offensive','italian-campaign','campaign-game',
  'rommels-arrival','short-campaign-game','desert-fox-campaign',
  'operation-crusader','the-last-chance','the-long-retreat']

for(const slug of scenarios){
  const g=Game.combinedWithOpening(slug,19n,true,{})
  try{
    LandOrders.deploy(g)
    let visits=0
    for(let step=0;step<60&&visits<2;step++){
      const v=view(g),s=v.to_act,menu=LandOrders.candidates(g,v)
      if(!v.pending&&!v.support&&v.clock.phase==='organisation'){
        same(menu,prior.candidates(g,v))
        const local=Object.values(v.pieces).filter(p=>p.side===s&&p.location?.hex&&
          p.parent&&p.parent===p.attached_to&&v.pieces[p.parent]?.location?.hex===p.location.hex)
        let found=false
        for(const p of local){
          const copy=g.fork()
          try{
            const det=JSON.parse(copy.apply(s,JSON.stringify({detach:{piece:p.id}})))
            if(!det.ok)continue
            const order={attach:{piece:p.id,to:p.parent}}
            if(!JSON.parse(copy.preview(s,JSON.stringify(order))).ok)continue
            const now=view(copy)
            if(now.parent_shifts?.some(x=>x.piece===p.id)||now.withdrawals_due?.[p.id]||now.withdrawals_due?.[p.parent])continue
            const before=prior.candidates(copy,now),after=LandOrders.candidates(copy,now)
            assert.ok(before.some(e=>e.id==='pass'))
            assert.ok(!before.some(e=>e.order.attach?.piece===p.id))
            same(after.slice(0,-1),before)
            assert.deepEqual(after.at(-1).order,order)
            assert.equal(LandOrders.choose(copy,now),prior.choose(copy,now))
            const key=after.at(-1).id
            const short=LandOrders.brief(copy,now)
            assert.equal(short.legal[key],after.at(-1).description)
            const events=issue(copy,s,after.at(-1).order)
            assert.ok(events.some(e=>e.attached?.piece===p.id&&e.attached.to===p.parent))
            console.log(slug,s,p.location.hex,p.id,'slot',after.length,'first',before[0].id)
            found=true
            break
          }finally{copy.free()}
        }
        assert.ok(found,'No legal detach/rejoin pair for '+slug+' '+s)
        visits++
      }
      issue(g,s,menu[0].order)
    }
    assert.equal(visits,2)
  }finally{g.free()}
}
