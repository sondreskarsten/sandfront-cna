import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Game,LandOrders} from '../land-runtime.mjs'
import {issue,view,reopen} from '../tests/video-tools.mjs'
import {caution,compareRoutes,fuelCost,routeWarnings} from './route-comparison.js'

test('Graziani | comparing two equal prices and a longer approach to Sollum issues no order',t=>{
  const g=Game.newGame('grazianis-offensive',7n)
  t.after(()=>g.free())
  LandOrders.deploy(g)
  issue(g,'axis',{'declare-initiative':{player_a:'axis'}})
  for(let i=0;i<4&&view(g).clock.segment!=='movement';i++)issue(g,view(g).to_act,'pass')
  const pieces=Object.values(view(g).pieces).filter(p=>p.side==='axis'&&p.location.hex==='C4020'&&
    ['combat','hq'].includes(p.kind)).map(p=>p.id)
  assert.equal(pieces.length,11)
  const initial=g.save()
  const targets=JSON.parse(g.reachable('axis',JSON.stringify(pieces),'move')).ok
  const rows=targets.sort((a,b)=>a.cp-b.cp||a.path.length-b.path.length||a.hex.localeCompare(b.hex))
    .map(route=>({id:route.hex,route}))
  const low=rows.find(row=>!caution(row.route))
  const current=rows.find(row=>row.id==='C4021')
  const picks=compareRoutes(rows,current,null,low)
  assert.deepEqual(picks.map(({route:r})=>[r.path,r.cp,fuelCost(r),routeWarnings(r)]),[
    [['C4021'],1,1,'May stop early'],
    [['C3920'],1,1,'No listed warning'],
    [['C4021','C4121'],3,1,'May stop early']
  ])
  assert.deepEqual(compareRoutes(rows,picks[2],null,low).map(row=>row.id),['C4121','C3920','C4021'])
  // The comparison must not claim that either warned order will get
  // through. The actual handover names a hex absent from the quote.
  for(const {route} of picks){
    const branch=reopen(t,initial)
    const events=issue(branch,'axis',{move:{pieces,path:route.path}})
    if(route.hex==='C3920'){
      const {moved}=events[0]
      assert.deepEqual([moved.to,moved.cost,events[1]['fuel-spent'].fuel],['C3920',1,1])
    }else{
      const stopped=events[0]['move-interrupted']
      assert.deepEqual([stopped.at,stopped.before,stopped.declare],['C4020','C4021',['C3922']])
      assert.equal(events.some(e=>e['fuel-spent']),false)
    }
  }
  assert.ok(g.save()===initial)
})

test('Carrier fuel and simultaneous warnings are retained, including a short retreat',()=>{
  const r={fuel:2,carrier_fuel:9,dp:3,ends_in_zoc:true,may_be_interrupted:true,short:1}
  assert.equal(fuelCost(r),11)
  assert.equal(routeWarnings(r),'1 hex short · Enemy control · Up to 3 DP · May stop early')
  assert.equal(routeWarnings({short:2}),'2 hexes short')
  assert.equal(routeWarnings({}),'No listed warning')
})

test('A previous destination takes priority, never adding an intermediate hex from a path',()=>{
  const row=(...path)=>({id:path.at(-1),route:{path,cp:path.length,may_be_interrupted:true}})
  const a=row('C3920'),b=row('C4021','C4121'),c=row('C4019'),d=row('C3921')
  assert.deepEqual(compareRoutes([],null),[])
  assert.deepEqual(compareRoutes([a],a,a),[a])
  assert.deepEqual(compareRoutes([a,b],b,a),[b,a])
  assert.deepEqual(compareRoutes([a,c,d,b],b,d),[b,d,a])
  assert.deepEqual(compareRoutes([a,c,d],c,c),[c,a,d])
})
