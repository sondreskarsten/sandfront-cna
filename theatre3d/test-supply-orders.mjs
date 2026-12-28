// A real convoy decision in The Last Chance. Optional argv[2] writes the
// position for python theatre3d/test-supply-orders.py <save> [screenshots].
import assert from 'node:assert/strict'
import {readFileSync,writeFileSync} from 'node:fs'
import {Game,LandOrders} from '../land-runtime.mjs'
import {delivery,roadDelivery,roadArrival,supplySites,describeSite,optionLabel,reliefOrders} from './supply-orders.js'

const replay=JSON.parse(readFileSync(new URL('./test-supply-trace.json',import.meta.url)))
const game=Game.combinedGame('the-last-chance',1433256349n)
const view=()=>JSON.parse(game.view())
const apply=order=>{
  const result=JSON.parse(game.apply(view().to_act,JSON.stringify(order)))
  assert.ok(result.ok,JSON.stringify(result.illegal))
  return result.ok
}
try{
  LandOrders.deploy(game)
  for(const [index,order] of replay.entries()){
    if(index!==33 && index!==36){apply(order);continue}
    // Retain both old paths as negative controls. Dry vehicles cannot
    // take these retreats under §52.51. Stand and accept the losses.
    const v=view(),saved=game.save()
    assert.deepEqual(v.pending['forced-retreat'].from,index===33?['E2501','E2601']:['E3101'])
    assert.deepEqual(order.retreat.path,index===33?['D2632','D2732','D2831']:['D3132','D3231','D3331'])
    const raw=JSON.stringify(order)
    assert.equal(JSON.parse(game.preview(v.to_act,raw)).illegal?.case,'52.51')
    assert.equal(JSON.parse(game.apply(v.to_act,raw)).illegal?.case,'52.51')
    assert.equal(game.save(),saved)
    assert.deepEqual(LandOrders.candidates(game,v).map(c=>c.order),['pass'])
    apply('pass')
  }
  const v=view(),before=game.save()
  assert.equal(v.to_act,'axis')
  assert.equal(v.support.phase,'convoy')
  const onBoard=new Set(JSON.parse(readFileSync(new URL('../vendor/cna/data/map/hexes.json',import.meta.url))).hexes.map(x=>x.id))
  const valid=h=>onBoard.has(h)
  const road={id:'road-T26-ammo',section:'Off-map road',haul:{
    from:'Tripoli',to:'A2703',park:'T26',class:'medium',kind:'ammo',amount:4,
    count:1,stages:2,fuel:12,extra:6,keep:false,dump:true}}
  assert.equal(roadDelivery(road,valid),road.haul)
  assert.match(roadArrival(road.haul),/one stage after arrival/)
  assert.match(roadArrival({...road.haul,dump:false}),/loose supplies/)
  assert.match(roadArrival({...road.haul,kind:'water',dump:false,keep:true}),/stays on the trucks/)
  for(const override of [{park:'T31'},{to:'Z0000'},{count:0},{stages:-1},{fuel:5},{extra:null},{kind:'water'}]){
    assert.equal(roadDelivery({...road,haul:{...road.haul,...override}},valid),null)
  }
  assert.equal(roadDelivery({...road,haul:null},valid),null)
  assert.equal(roadDelivery(road,()=>false),null)
  const bySite=new Map()
  for(const command of v.support.commands){
    const trip=delivery(command,valid)
    if(!trip)continue
    for(const h of [trip.from,trip.to]){
      if(!bySite.has(h))bySite.set(h,[])
      bySite.get(h).push({...command,trip})
    }
  }
  const needs=Object.entries(v.field.units).flatMap(([id,u])=>{
    const piece=v.pieces[id]
    if(piece?.side!==v.to_act||!piece.location?.hex||(!u.dry&&!u.short))return []
    return [{hex:piece.location.hex,name:id,water:u.dry>0,stores:u.short>0}]
  })
  const sites=supplySites({needs,sites:v.field.markers},bySite,valid)
  // Compare different depots at D3332, then two truck classes from
  // the same depot at D3031 on the corrected map.
  const origins=sites.get('D3332').incoming.filter(r=>r.trip.kind==='water')
  assert.deepEqual(origins.map(r=>r.trip.from).sort(),['D2831','D3329'])
  assert.ok(origins.every(r=>r.trip.cargo==='13 water'))
  const deliveries=sites.get('D3031').incoming.filter(r=>r.trip.kind==='water')
  assert.deepEqual(deliveries.map(r=>r.id).sort(),['run-T49-D3031-water','run-T54-D3031-water'])
  const row=deliveries.find(r=>r.id==='run-T49-D3031-water')
  assert.equal(row.trip.from,'D2831')
  assert.equal(row.trip.cargo,'4 water')
  assert.match(optionLabel(row,'D3031'),/from D2831/)
  assert.match(optionLabel(row,'D2831'),/to D3031/)
  assert.equal(sites.get('D2831').stock.water,188)
  assert.equal(sites.get('D3031').water,1)
  assert.ok(sites.get('C4120').water>0)
  for(const [h,kind,n] of [['D2831','water',19],['D2831','stores',0],['D3329','stores',22]]){
    const choices=bySite.get(h),ids=choices.map(c=>c.id)
    const relief=reliefOrders(choices,sites,kind)
    const affected=r=>needs.filter(n=>n.hex===r.trip.to&&n[kind]).length
    const actual=relief.map(affected)
    const expected=choices.filter(r=>r.trip.kind===kind&&affected(r)>0)
    assert.equal(actual.length,n)
    assert.deepEqual(actual,[...actual].sort((a,b)=>b-a))
    assert.deepEqual(relief.map(c=>c.id).sort(),expected.map(c=>c.id).sort())
    assert.deepEqual(choices.map(c=>c.id),ids)
    assert.ok(!relief.some(r=>r.trip.to==='D2733'))
    console.log(h,kind,'deliveries to affected stacks',actual.length,'maximum units',actual[0]??0)
  }
  assert.deepEqual(reliefOrders(bySite.get('D3031'),sites,'water').map(x=>x.id).sort(),deliveries.map(x=>x.id).sort())
  assert.deepEqual(reliefOrders([{id:'unrecognised'}],sites,'water'),[])
  assert.match(describeSite(sites.get('D2733'),'convoy'),/No truck delivery to D2733/)
  assert.equal(delivery({...row,hex:'D2832'},valid),null,'Conflicting destination must not imply a route')
  assert.equal(delivery({...row,title:'caption unavailable'},valid),null)
  assert.equal(game.save(),before)
  if(process.argv[2])writeFileSync(process.argv[2],before)
  const result=apply({campaign:row.id})
  assert.match(result[0].campaign,/4 water, 4 CP, 1 fuel, 1 water/)
  const next=view()
  assert.equal(next.field.markers.find(m=>m.hex==='D2831').water,183)
  assert.equal(next.field.markers.find(m=>m.hex==='D3031').truck,1)
  assert.equal(next.field.units['unit:it:31-guastatori-engineer-bn'].dry,1,'Shipment and issue differ')
  console.log('PASS',replay.length,'orders, two blocked retreats, two origins, unserved stack, 4 water cargo plus 1 water for travel')
}finally{game.free()}
