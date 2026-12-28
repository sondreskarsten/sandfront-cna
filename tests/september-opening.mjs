// §60.37 with actual deployment, shipping, air orders and reloads.
// Exercise the versioned native constructor independently of the client default.
import test from 'node:test'
import assert from 'node:assert/strict'
import {isDeepStrictEqual} from 'node:util'
import {Game,LandBatch,LandOrders} from '../land-runtime.mjs'
import {issue,roundTrip,view} from './video-tools.mjs'

const september=['grazianis-offensive','italian-campaign','campaign-game']
const later=['rommels-arrival','short-campaign-game','desert-fox-campaign',
  'operation-crusader','the-last-chance','the-long-retreat']
const fresh=(scenario=september[0],naval=true,readings={})=>Game.combinedWithOpening(scenario,7n,naval,readings)
const save=g=>JSON.parse(g.save())
const orders=g=>view(g).support?.commands.map(c=>c.id)??[]
const cargo=g=>g.state.convoys
const step=g=>[view(g).to_act,view(g).support?.phase??view(g).clock.phase]
function book(g,...ids){
  for(const id of ids)issue(g,view(g).to_act,{campaign:id})
}
function blocked(g,id){
  const before=g.save()
  for(const m of ['preview','apply']){
    const res=JSON.parse(g[m]('axis',JSON.stringify({campaign:id})))
    assert.ok(res.illegal,id+' was accepted')
    assert.ok(g.save()===before,id+' mutated state')
  }
}
function dieTable(g){
  return Object.values(cargo(g).scheduled).map(p=>[p.turn,p.die,p.tons,p.sealed])
}

test('§60.37 | Group 1 books before either air plan. Other opening schedules stay identical',()=>{
  for(const slug of later){
    const a=fresh(slug),b=Game.combinedWithReadings(slug,7n,true,{})
    try{
      if(slug==='operation-crusader'){
        // Only the end-of-game objective changes here.
        const state=save(a)
        assert.equal(state.modules.crusader_pass,true)
        delete state.modules.crusader_pass
        assert.ok(isDeepStrictEqual(state,save(b)),slug)
      }else assert.ok(a.save()===b.save(),slug)
      // Exercise the same batch deployment and restore used by the client.
      // Earlier launch comparisons use the historical constructor.
      const freshStart=LandBatch.deploy(a),priorStart=LandBatch.deploy(b)
      assert.ok(freshStart.count>0)
      assert.equal(freshStart.count,priorStart.count,slug)
      const firstOrder=({save})=>{
        const restored=Game.load(save)
        try{
          assert.ok(restored.save()===save,slug+' deployment reload')
          const v=view(restored)
          assert.ok(v.to_act&&!v.pending?.['set-up'],slug)
          const order=LandOrders.candidates(restored,v)[0].order
          issue(restored,v.to_act,order)
          return [v.to_act,v.support?.phase??v.clock.phase,order,step(restored)]
        }finally{restored.free()}
      }
      assert.deepEqual(firstOrder(freshStart),firstOrder(priorStart),slug)
    }finally{a.free();b.free()}
  }
  for(const slug of september){
    const start=fresh(slug)
    assert.equal(save(start).sandfront.september_opening,true)
    const g=Game.load(start.save())
    try{
      assert.ok(g.save()===start.save())
      LandOrders.deploy(g)
      assert.deepEqual(step(g),['axis','convoys'])
      assert.equal(view(g).support.rule,'60.37')
      assert.match(view(g).support.hint,/turns 1 and 2/)
      assert.deepEqual(dieTable(g),[[1,2,10000,false],[2,5,15000,false]])
      assert.equal(view(g).player_a,null)
      const s=save(g)
      assert.equal(s.sandfront.rng,2958092634)
      assert.equal(s.rng.draws,0)
      assert.deepEqual(s.sandfront.queue.slice(0,7).map(w=>[w.phase,w.side,w.lastSide]),[
        ['convoys','axis',true],['air-plan','axis',false],['air-plan','cw',true],
        ['strategic-air','axis',false],['strategic-air','cw',true],
        ['convoys','axis',false],['convoys','cw',true]])
      assert.ok(orders(g).includes('dispatch-1-front'))
      assert.ok(orders(g).includes('dispatch-2-front'))
      blocked(g,'dispatch-3-front')
      roundTrip(g)
      book(g,'custom-1')
      assert.deepEqual(orders(g).filter(id=>id.startsWith('lane-')).sort(),['lane-1-2','lane-1-3','lane-1-6'])
      book(g,'back','end')
      assert.deepEqual(step(g),['axis','air-plan'])
      assert.deepEqual(dieTable(g),[[1,2,10000,true],[2,5,15000,false]])
      assert.equal(cargo(g).sailing.length,0)
      assert.equal(cargo(g).scheduled[1].orders.length,0)
      roundTrip(g)
    }finally{start.free();g.free()}
  }
})

test('§56.21–22 | book 14,990 t, then only 10 t on the ordinary schedule. No second sailing or reroll',t=>{
  const g=fresh()
  t.after(()=>g.free())
  LandOrders.deploy(g)
  const initial=save(g)
  const batch={side:'axis',ply:38,ids:['campaign-custom-1']}
  assert.deepEqual(LandBatch.validate(g,batch,'convoys')[0].order,{campaign:'custom-1'})
  book(g,'custom-1','lane-1-2','stage-1-2-1','load-1-2-1-fuel-100','back')
  // Use only advertised loads. A lane reaching its capacity closes the
  // stage menu. The next stage of the same port is still available.
  let left=14990
  for(let stage=1;stage<=3&&left>0;stage++){
    book(g,'custom-2','lane-2-2','stage-2-2-'+stage)
    const prefix='load-2-2-'+stage+'-stores-'
    for(let i=0;i<40&&left>0;i++){
      const sizes=orders(g).filter(x=>x.startsWith(prefix)).map(x=>Number(x.slice(prefix.length)))
      const size=Math.max(...sizes.filter(n=>n<=left))
      if(!(size>0))break
      book(g,prefix+size)
      left-=size
    }
    if(orders(g).includes('back'))book(g,'back')
  }
  assert.equal(left,0)
  const original=structuredClone(cargo(g).scheduled[2].orders)
  assert.equal(original.reduce((sum,o)=>sum+o.cargo.stores,0),14990)
  roundTrip(g)
  book(g,'end')
  blocked(g,'dispatch-1-front')
  assert.equal(cargo(g).sailing.length,0)
  assert.deepEqual(step(g),['axis','air-plan'])
  const saved=g.save()
  for(const corrupt of [
    x=>delete x.convoys.scheduled[1],x=>x.convoys.scheduled[1].sealed=false,
    x=>x.convoys.scheduled[1].orders[0].lane=4,x=>delete x.september_opening,
  ]){
    const copy=JSON.parse(saved)
    corrupt(copy.sandfront)
    assert.throws(()=>Game.load(JSON.stringify(copy)),/September/)
  }
  book(g,'end')
  assert.deepEqual(step(g),['cw','air-plan'])
  assert.ok(!view(g).lanes?.some(l=>l.planned?.length||l.sailing?.length))
  book(g,'end')
  assert.deepEqual(step(g),['axis','convoys'])
  assert.deepEqual(dieTable(g),[[2,5,15000,false]])
  assert.deepEqual(cargo(g).scheduled[2].orders,original)
  assert.deepEqual(cargo(g).sailing,[{lane:2,stage:1,cargo:{fuel:100}}])
  assert.equal(save(g).sandfront.rng,initial.sandfront.rng)
  assert.throws(()=>LandBatch.validate(g,batch,'convoys'),/Stale/)
  blocked(g,'custom-1')
  blocked(g,'clear-2')
  blocked(g,'custom-3')
  roundTrip(g)
  book(g,'custom-2','lane-2-3','stage-2-3-2')
  assert.ok(orders(g).includes('load-2-3-2-stores-10'))
  blocked(g,'load-2-3-2-stores-100')
  book(g,'load-2-3-2-stores-10')
  blocked(g,'load-2-3-2-stores-1')
  assert.deepEqual(cargo(g).scheduled[2].orders,[...original,{lane:3,stage:2,cargo:{stores:10}}])
  // Neither side assigned any air units. Search and lane windows still
  // execute their bookkeeping and need no player decision.
  assert.deepEqual(step(g),['axis','stores'])
  assert.equal(cargo(g).stamps['end-convoys-cw'],4)
  assert.equal(cargo(g).stamps['end-lanes-cw'],4)
  assert.deepEqual(dieTable(g),[[2,5,15000,true]])
  assert.deepEqual(cargo(g).sailing,[{lane:2,stage:1,cargo:{fuel:100}}])
  roundTrip(g)

  // The first sailing unloads once after both sides finish Organisation.
  // The lane 3 addition is for GT2 only and must not enter this delivery.
  const tripoli=()=>g.state.logistics.axis.dumps.Tripoli.fuel
  for(let i=0;i<16&&cargo(g).sailing.length;i++){
    const v=view(g)
    assert.equal(tripoli(),5000)
    if(v.support)book(g,'end')
    else if(v.clock.phase==='initiative-declaration')issue(g,'axis',{'declare-initiative':{player_a:'axis'}})
    else {
      assert.equal(v.clock.phase,'organisation')
      issue(g,v.to_act,'pass')
    }
  }
  assert.equal(cargo(g).sailing.length,0)
  assert.equal(tripoli(),5100)
  assert.equal(cargo(g).scheduled[2].orders.length,original.length+1)
  roundTrip(g)
  assert.equal(tripoli(),5100)
})

test('§42.53 | using the last ton can still unlock a choice of size report',t=>{
  const g=fresh()
  t.after(()=>g.free())
  LandOrders.deploy(g)
  book(g,'dispatch-1-front','custom-2','lane-2-2','stage-2-2-1',
    ...Array(12).fill('load-2-2-1-stores-1000'),'back',
    'custom-2','lane-2-3','stage-2-3-1',...Array(2).fill('load-2-3-1-stores-1000'),
    'back','end','end','end')
  assert.deepEqual(step(g),['axis','convoys'])
  assert.ok(!orders(g).some(id=>id.startsWith('reply-')))
  book(g,'custom-2','lane-2-3','stage-2-3-2','load-2-3-2-stores-1000')
  assert.ok(orders(g).includes('reply-2-3-medium'))
  assert.ok(!orders(g).includes('clear-2'))
  book(g,'reply-2-3-medium')
  roundTrip(g)
  book(g,'end')
  assert.equal(cargo(g).scheduled[2].replies[3],'medium')
  assert.equal(cargo(g).scheduled[2].sealed,true)
  assert.deepEqual(step(g),['axis','stores'])
  roundTrip(g)
})

test('default commander | the same two plans move ahead of air orders, with unchanged search, attack and stores',()=>{
  function reachInitiative(g){
    try{
      LandOrders.deploy(g)
      for(let i=0;i<14;i++){
        const v=view(g)
        assert.ok(v.support)
        if(i===8){
          assert.deepEqual(step(g),['cw','convoys'])
          assert.ok(!v.lanes?.some(l=>l.planned?.length||l.sailing?.length))
          assert.equal(cargo(g).sailing.length,3)
        }
        issue(g,v.to_act,LandOrders.candidates(g,v)[0].order)
      }
      assert.deepEqual(step(g),['axis','initiative-declaration'])
      assert.equal(view(g).player_a,null)
      assert.equal(g.logSize()+g.ply,52)
      roundTrip(g)
      return save(g)
    }finally{g.free()}
  }
  const a=reachInitiative(fresh())
  const b=reachInitiative(Game.combinedWithReadings(september[0],7n,true,{}))
  assert.equal(a.sandfront.rng,2741856216)
  assert.equal(a.sandfront.actions.length,14)
  assert.deepEqual(a.sandfront.actions.slice(0,3),[
    [38,'axis','convoys','dispatch-1-front'],
    [38,'axis','convoys','dispatch-2-front'],
    [38,'axis','convoys','end']])
  assert.deepEqual(a.sandfront.actions.slice(0,3),b.sandfront.actions.slice(5,8))
  assert.deepEqual(a.sandfront.actions.slice(3,8),b.sandfront.actions.slice(0,5))
  assert.deepEqual(a.sandfront.actions.slice(8),b.sandfront.actions.slice(8))
  assert.equal(a.sandfront.convoys.stamps['booking-axis'],4)
  assert.equal(a.sandfront.convoys.stamps['end-booking-axis'],4)
  // Compare everything except the tested order permutation and its
  // explicit version and phase stamps. Do not rewrite either saved game.
  delete a.sandfront.convoys.stamps['booking-axis']
  delete a.sandfront.convoys.stamps['end-booking-axis']
  delete a.sandfront.september_opening
  delete a.sandfront.actions
  delete b.sandfront.actions
  assert.ok(isDeepStrictEqual(a,b),'other opening state drift')
})

test('the same readings and rail choices apply before deployment',()=>{
  for(const naval of [true,false]){
    const g=fresh('campaign-game',naval,{F118:true,F122:true,F136:true})
    const old=Game.combinedWithReadings('campaign-game',7n,naval,{F118:true,F122:true,F136:true})
    try{
      const a=save(g)
      assert.equal(a.sandfront.september_opening,true)
      delete a.sandfront.september_opening
      assert.ok(isDeepStrictEqual(a,save(old)))
    }finally{g.free();old.free()}
  }
  assert.throws(()=>fresh('campaign-game','yes'),/rail timing/)
  assert.throws(()=>fresh('campaign-game',true,{F118:1}),/true or false/)
  assert.throws(()=>fresh('campaign-game',true,{F75:true}),/F75/)
})
