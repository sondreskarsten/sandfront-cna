import assert from 'node:assert/strict'
import {Game,LandOrders} from '../../land-runtime.mjs'
import {nextPurchase,purchaseStaff} from './policy.mjs'
import {submit} from './trial.mjs'

export function check(snapshot) {
  const game=Game.load(snapshot)
  const staff=purchaseStaff(LandOrders)
  try {
    const view=JSON.parse(game.view())
    const turn=view.clock.game_turn
    assert.equal(view.to_act,'axis')
    assert.equal(view.support.phase,'production')
    if(turn===3){
      const first=staff.candidates(game,view)[0]
      assert.equal(first.id,'campaign-buy-it16-4')
      submit(game,'axis',first)
      assert.equal(staff.candidates(game)[0].id,'campaign-end')
      return {turn,case:'extra-tank-control'}
    }
    const plan=nextPurchase(game,view,LandOrders)
    assert.ok(plan,'No extra purchase recommended at selected decision')
    assert.equal(LandOrders.candidates(game,view)[0].id,'campaign-end')
    assert.ok(plan.gap>=1 && plan.tons<=plan.free)
    assert.equal(purchaseStaff(LandOrders,{turn:turn+1}).choose(game),'campaign-end')
    // A missing command in the staff shortlist must not leave us halfway
    // through a destination change. No new gameplay orders are injected.
    const limited={candidates:(g,v)=>LandOrders.candidates(g,v).filter(x=>x.order.campaign!==plan.buy)}
    assert.equal(purchaseStaff(limited).choose(game),'campaign-end')
    assert.ok(game.save()===snapshot)
    const ids=[]
    for(let step=0;step<6;step++){
      const v=JSON.parse(game.view()),before=game.save()
      const base=LandOrders.candidates(game,v)
      const proposed=staff.candidates(game,v)
      assert.ok(before===game.save())
      assert.deepEqual(proposed.map(x=>x.id).sort(),base.map(x=>x.id).sort())
      const id=proposed[0].order.campaign
      if(id==='end')break
      const copy=Game.load(before)
      try {assert.equal(staff.choose(copy),proposed[0].id)}finally{copy.free()}
      ids.push(id)
      submit(game,'axis',proposed[0])
    }
    assert.deepEqual(ids,['destination','port-'+plan.lane+'-1',plan.buy,'destination','port-2-1'])
    const pool=game.state.production.axis
    assert.equal(pool.lane,2)
    assert.equal(pool.stage,1)
    assert.equal(staff.candidates(game)[0].id,'campaign-end')
    const due=pool.incoming.filter(x=>x.due===plan.due)
    assert.equal(due.filter(x=>x.lane===2).reduce((n,x)=>n+x.n,0),6)
    assert.equal(due.filter(x=>x.lane===plan.lane && x.stage===1 &&
      'buy-'+x.id+'-'+x.n===plan.buy).length,1)
    return {turn,case:'one-more-gun',plan}
  }finally{game.free()}
}
