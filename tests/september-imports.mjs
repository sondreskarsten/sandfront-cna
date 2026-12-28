// September imports through both public clients. The only simulated time
// jump is from the first Organisation to the last patrol of the same turn.
import assert from 'node:assert/strict'
import test from 'node:test'
import {Game,LandOrders} from '../land-runtime.mjs'
import {Game as Native} from '../land/src/pkg/cna_web.js'
import {issue,roundTrip,view} from './video-tools.mjs'

const slug='grazianis-offensive'
const fresh=()=>Game.combinedWithOpening(slug,7n,true,{})
const state=g=>JSON.parse(g.save())
const sea=g=>g.state.convoys
const book=(g,...ids)=>ids.forEach(id=>issue(g,view(g).to_act,{campaign:id}))
const reject=(g,edit,why=/September/)=>{
  const copy=state(g)
  edit(copy.sandfront.convoys,copy)
  const text=JSON.stringify(copy)
  for(const loader of [Game,Native]){
    assert.throws(()=>loader.load(text).free(),why)
  }
}

test('a saved deployment retains the launch clock and scenario',()=>{
  for(const constructor of ['combinedWithOpening','combinedWithReadings']){
    const first=Game[constructor](slug,7n,true,{})
    try{
      const v=view(first)
      issue(first,v.to_act,LandOrders.candidates(first,v)[0].order)
      roundTrip(first)
      const g=Game.load(first.save())
      try{
        LandOrders.deploy(g)
        const opening=constructor==='combinedWithOpening'
        assert.equal(view(g).support.phase,opening?'convoys':'air-plan')
        assert.equal(state(g).sandfront.september_opening,opening||undefined)
        roundTrip(g)
        reject(g,(_,s)=>s.modules.crusader_pass=true,/Crusader/)
        if(!opening){
          book(g,'end','end')
          assert.equal(view(g).support.phase,'convoys')
          assert.ok(!('booking-axis' in sea(g).stamps))
          roundTrip(g)
        }
      }finally{g.free()}
    }finally{first.free()}
  }
})

function bookFirstTurn(g){
  LandOrders.deploy(g)
  book(g,'custom-1','lane-1-2','stage-1-2-1','load-1-2-1-fuel-100','back',
    'custom-2','lane-2-2','stage-2-2-1','load-2-2-1-fuel-1000','back')
  const before=state(g).sandfront.convoys.scheduled[1]
  book(g,'end','end','end')
  assert.equal(view(g).support.phase,'convoys')
  assert.deepEqual(sea(g).sailing,before.orders)
  roundTrip(g)
  return before
}

function addToSecondTurn(g){
  book(g,'custom-2','lane-2-3','stage-2-3-2')
  roundTrip(g)
  book(g,'load-2-3-2-stores-100','back','end')
  assert.equal(view(g).support.phase,'stores')
  assert.equal(sea(g).scheduled[2].sealed,true)
  roundTrip(g)
}

test('the ordinary turn 1 schedule cannot restore spent lift or alter the sailing date',t=>{
  const g=fresh()
  t.after(()=>g.free())
  const spent=bookFirstTurn(g)
  reject(g,s=>s.scheduled[1]=spent)
  reject(g,s=>delete s.scheduled[2])
  reject(g,s=>s.scheduled[2].sealed=true)
  reject(g,s=>s.scheduled[2].orders[0].lane=4)
  reject(g,s=>s.sailing[0].lane=5)
  reject(g,s=>s.stamps['convoys-axis']=7)
  book(g,'custom-2','lane-2-3','stage-2-3-2')
  reject(g,s=>s.menu.lane=4)
  book(g,'back')
  addToSecondTurn(g)
  reject(g,s=>delete s.scheduled[2])
  reject(g,s=>s.scheduled[2].sealed=false)
  reject(g,s=>s.scheduled[2].orders[0].lane=4)
  reject(g,s=>delete s.stamps['end-convoys-axis'])
})

test('both bookings travel once on turn 2 and the new planner offers turn 3 only',t=>{
  const g=fresh()
  t.after(()=>g.free())
  bookFirstTurn(g)
  addToSecondTurn(g)
  book(g,'end')
  issue(g,'axis',{'declare-initiative':{player_a:'axis'}})
  for(let i=0;i<20&&view(g).support;i++)book(g,'end')
  assert.equal(view(g).clock.phase,'organisation')
  assert.ok(!view(g).support)
  const position=state(g)
  const booked=position.sandfront.convoys.scheduled[2]
  Object.assign(position.clock,{stage:3,phase:'patrol',half:'B',segment:null})
  const q=Game.load(JSON.stringify(position))
  t.after(()=>q.free())
  issue(q,view(q).to_act,'pass')
  assert.equal(view(q).clock.game_turn,2)
  for(let i=0;i<12&&view(q).support?.phase!=='convoys';i++){
    assert.deepEqual(sea(q).scheduled[2],booked)
    roundTrip(q)
    book(q,'end')
  }
  assert.equal(view(q).support.phase,'convoys')
  assert.deepEqual(sea(q).sailing,booked.orders)
  assert.deepEqual(Object.keys(sea(q).scheduled),['3'])
  assert.ok(view(q).support.commands.some(o=>o.id==='dispatch-3-front'))
  assert.ok(!view(q).support.commands.some(o=>o.id.startsWith('dispatch-2-')))
  roundTrip(q)
  reject(q,s=>s.scheduled[2]={...booked,sealed:false})
  reject(q,s=>s.sailing[0].lane=4)
  reject(q,s=>s.stamps['convoys-axis']=4)
  book(q,'end')
  assert.deepEqual(sea(q).sailing,booked.orders)
  roundTrip(q)
})

test('Tobruk accepts two full stages separately and rejects excess in either stage',t=>{
  const g=fresh()
  t.after(()=>g.free())
  LandOrders.deploy(g)
  book(g,'custom-1','lane-1-6','stage-1-6-1','load-1-6-1-fuel-100','back')
  reject(g,s=>s.scheduled[1].orders[0].cargo.fuel=8000,/port stage capacity/)
  reject(g,s=>s.scheduled[1].orders[0].stage=4,/manifest/i)
  reject(g,s=>{
    s.scheduled[1].tons=20000
    s.scheduled[1].orders[0].cargo.fuel=96000
  },/shipping allocation/i)
  // A valid but different die and corresponding chart allowance must
  // also be refused. The two September dice belong to this seed.
  reject(g,s=>Object.assign(s.scheduled[1],{die:5,tons:15000}),/convoy roll/)
  for(const stage of [1,2]){
    book(g,'custom-2','lane-2-6','stage-2-6-'+stage,'load-2-6-'+stage+'-fuel-5440')
  }
  const split=sea(g).scheduled[2].orders
  assert.deepEqual(split,[{lane:6,stage:1,cargo:{fuel:5440}},{lane:6,stage:2,cargo:{fuel:5440}}])
  roundTrip(g)
  reject(g,s=>s.scheduled[2].orders[1].stage=1,/port stage capacity/)
  reject(g,s=>s.scheduled[2].orders[0].cargo.fuel++,/port stage capacity/)
  book(g,'end','end','end','end')
  assert.deepEqual(sea(g).sailing,[{lane:6,stage:1,cargo:{fuel:100}}])
  reject(g,s=>s.sailing[0].cargo.fuel=400000,/port stage capacity/)
  reject(g,s=>s.sailing.push({lane:6,stage:1,cargo:{fuel:5341}}),/port stage capacity/)
  // Controls on copies of a closed schedule. A damaged or captured port
  // can still have an incoming order. Cancellation is resolved in play.
  for(const change of [{damage:1},{owner:'cw'}]){
    const copy=state(g)
    Object.assign(copy.sandfront.convoys.ports.find(p=>p.name==='Tobruk'),change)
    for(const loader of [Game,Native]){
      const restored=loader.load(JSON.stringify(copy))
      try{
        if(loader===Game)assert.deepEqual(sea(restored).scheduled[2].orders,split)
      }finally{restored.free()}
    }
  }
  roundTrip(g)
})

test('the rolled limit survives sailing independently of port capacity',t=>{
  const g=fresh()
  t.after(()=>g.free())
  LandOrders.deploy(g)
  book(g,'custom-1','lane-1-2','stage-1-2-1','load-1-2-1-fuel-80000',
    'dispatch-2-front','end','end','end')
  // Tripoli itself accepts 15,000 t. This turn rolled 10,000.
  assert.deepEqual(sea(g).sailing,[{lane:2,stage:1,cargo:{fuel:80000}}])
  roundTrip(g)
  reject(g,s=>s.sailing[0].cargo.fuel++,/rolled capacity/)
  reject(g,s=>s.sailing.push({lane:3,stage:2,cargo:{stores:1}}),/rolled capacity/)
})

test('a real strike can reduce a valid sailing before the save',()=>{
  const g=fresh()
  try{
    LandOrders.deploy(g)
    const fuel=()=>sea(g).sailing.find(o=>o.lane===2)?.cargo.fuel
    let before
    for(let i=0;i<24;i++){
      const v=view(g)
      if(!v.support)break
      if(v.to_act==='cw'&&v.support.phase==='convoys')before??=fuel()
      issue(g,v.to_act,LandOrders.candidates(g,v)[0].order)
    }
    assert.equal(before,13656)
    assert.equal(fuel(),12973)
    roundTrip(g)
  }finally{g.free()}
})

test('reload keeps the actual September rolls with a 64-bit seed',()=>{
  const g=Game.combinedWithOpening('campaign-game',981237981231238814n,true,{})
  try{
    LandOrders.deploy(g)
    assert.deepEqual(Object.values(sea(g).scheduled).map(p=>p.die),[1,6])
    roundTrip(g)
    book(g,'dispatch-1-front','dispatch-2-front','end','end','end')
    roundTrip(g)
  }finally{g.free()}
})
