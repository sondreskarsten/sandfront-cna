import assert from 'node:assert/strict'
import {test} from 'node:test'
import {Game,LandOrders} from '../land-runtime.mjs'
import {issue,reopen,roundTrip,view} from './video-tools.mjs'

const libyan='unit:it:i-libyan-mtr-bn', rnf='unit:cw:1-rnf'
const order=(piece,ammo=0,fuel=0)=>({'load-starting-points':{piece,ammo,fuel}})
const preview=(g,side,...args)=>JSON.parse(g.preview(side,JSON.stringify(order(...args))))

function opening(t){
  const g=Game.newGame('italian-campaign',1n)
  t.after(()=>g.free())
  return g
}

// Test oracle only. Clients receive all eligible counters in one view.
function checkOffers(g,side){
  const before=g.save(),v=view(g),pool=v.motorisation?.[side]??{}
  assert.equal(v.to_act,side)
  const expected=[]
  for(const p of Object.values(v.pieces)){
    const hex=p.location?.hex
    if(p.side!==side||!pool[hex]||!preview(g,side,p.id).ok)continue
    const spare=pool[hex]-p.toe
    expected.push({piece:p.id,hex,points:p.toe,spare})
    assert.ok(preview(g,side,p.id,0,3*spare).ok)
    assert.equal(preview(g,side,p.id,0,3*spare+1).illegal.case,'32.54')
  }
  if(!expected.length)assert.equal(v.starting_options,undefined)
  const byId=(a,b)=>a.piece.localeCompare(b.piece)
  assert.deepEqual([...(v.starting_options??[])].sort(byId),expected.sort(byId))
  assert.ok(g.save()===before)
  return v.starting_options
}

test('§59.66 | offers follow real pool debits and exclude allocated units',t=>{
  const g=opening(t)
  const offers=checkOffers(g,'axis')
  assert.deepEqual(offers.find(o=>o.piece===libyan),{piece:libyan,hex:'C3617',points:5,spare:25})
  issue(g,'axis',order(libyan,1,3))
  assert.equal(view(g).motorisation.axis.C3617,23)
  assert.ok(!checkOffers(g,'axis').some(o=>o.piece===libyan))
  assert.equal(preview(g,'axis',libyan).illegal.case,'59.66')
  roundTrip(g)
})

test('§59.66 | handoff, historical priority and completion update the options',t=>{
  const g=opening(t)
  LandOrders.deploy(g,view(g),null,'axis')
  const priority=checkOffers(g,'cw')
  assert.ok(!priority.some(o=>o.piece===rnf))
  assert.equal(preview(g,'cw',rnf).illegal.case,'32.54')
  for(const k of ['1-fr-mtr-marine','1-krrc','2-rflbde'])issue(g,'cw',order('unit:cw:'+k))
  assert.deepEqual(checkOffers(g,'cw').find(o=>o.piece===rnf),
    {piece:rnf,hex:'C3721',points:3,spare:2})
  issue(g,'cw',order(rnf,1,3))
  assert.ok(!view(g).starting_options.some(o=>o.hex==='C3721'))
  LandOrders.deploy(g)
  assert.equal(view(g).starting_options,undefined)
  roundTrip(g)
})

test('§59.66 | exact rider capacity, depleted pools and combined play',t=>{
  const state=JSON.parse(opening(t).save())
  state.motorisation.axis={C3617:4}
  const short=reopen(t,JSON.stringify(state))
  assert.equal(preview(short,'axis',libyan).illegal.case,'32.54')
  assert.equal(view(short).starting_options,undefined)
  state.motorisation.axis={C3617:5}
  const g=reopen(t,JSON.stringify(state))
  assert.deepEqual(checkOffers(g,'axis').find(o=>o.piece===libyan),
    {piece:libyan,hex:'C3617',points:5,spare:0})
  issue(g,'axis',order(libyan))
  assert.equal(view(g).starting_options,undefined)
  const combined=Game.combinedGame('italian-campaign',1n)
  t.after(()=>combined.free())
  assert.equal(view(combined).starting_options,undefined)
  assert.equal(preview(combined,'axis',libyan).illegal.case,'59.66')
})

test('§59.66 | each abstract opening agrees with its legal orders',()=>{
  for(const {slug} of JSON.parse(Game.scenarios())){
    const g=Game.newGame(slug,1n)
    try{
      checkOffers(g,view(g).to_act)
    }finally{
      g.free()
    }
  }
})
