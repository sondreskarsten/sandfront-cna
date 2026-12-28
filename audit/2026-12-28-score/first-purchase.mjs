import assert from 'node:assert/strict'
import {Game,LandOrders} from '../../land-runtime.mjs'

// Seed 7, ordinary staff decisions through the first time the Axis can
// buy a larger quantity of the very equipment the staff recommends.
const credits=g=>['axis','cw'].map(side=>globalThis.SandProduction.score(g.ctx({side})))
const apply=(g,side,order)=>{
  const result=JSON.parse(g.apply(side,JSON.stringify(order)))
  assert.ok(result.ok,JSON.stringify(result.illegal))
}
// Use --current on the build with explicit campaign readings.
const g=process.argv.includes('--current')
  ?Game.combinedWithReadings('campaign-game',7n,true,{})
  :Game.combinedGame('campaign-game',7n)
try{
  let v=LandOrders.deploy(g).view
  const purchases=[]
  let different=false
  for(let n=1;n<1200 && v.clock.game_turn<=3;n++){
    const side=v.to_act,choices=LandOrders.candidates(g,v),pick=choices[0]
    assert.ok(pick)
    if(side==='axis'&&v.support?.phase==='production'){
      const id=pick.order.campaign
      if(id.startsWith('buy-')){
        const [_,product,quantity]=id.split('-')
        const larger=v.support.commands.find(c=>c.id.startsWith('buy-'+product+'-')&&Number(c.id.split('-')[2])>Number(quantity))
        if(larger){
          console.log('First larger order',n,v.clock.game_turn,v.clock.stage,id,larger)
          assert.deepEqual(purchases,[[2,'buy-it2-2'],[3,'buy-it2-2']])
          assert.equal(id,'buy-it16-4')
          assert.equal(larger.id,'buy-it16-5')
          const cw=credits(g)[1]
          assert.deepEqual(credits(g),[2489,cw])
          const before=g.save(),trial=g.fork()
          try{
            const order={campaign:larger.id}
            assert.deepEqual(JSON.parse(g.preview('axis',JSON.stringify(order))),{hidden:'sealed'})
            assert.ok(before===g.save())
            apply(trial,side,order)
            assert.equal(trial.state.production.axis.orders.it16[3],5)
            assert.deepEqual(credits(trial),[2484,cw])
            const snapshot=trial.save(),reloaded=Game.load(snapshot)
            try{
              assert.ok(reloaded.save()===snapshot)
              assert.deepEqual(credits(reloaded),credits(trial))
            }finally{reloaded.free()}
            console.log('Alternative',credits(trial),trial.state.production.axis.incoming)
          }finally{trial.free()}
          assert.ok(before===g.save())
          apply(g,side,pick.order)
          const after=JSON.parse(g.view())
          assert.equal(LandOrders.candidates(g,after)[0].id,'campaign-end')
          assert.ok(after.support.commands.some(c=>c.id==='buy-it16-1'))
          assert.deepEqual(credits(g),[2485,cw])
          console.log('Staff',credits(g),g.state.production.axis.incoming)
          apply(g,side,{campaign:'buy-it16-1'})
          assert.deepEqual(credits(g),[2484,cw])
          different=true
          break
        }
        purchases.push([v.clock.game_turn,id])
      }
    }
    apply(g,side,pick.order)
    v=JSON.parse(g.view())
  }
  assert.ok(different,'No larger order observed in the first three turns')
}finally{g.free()}
