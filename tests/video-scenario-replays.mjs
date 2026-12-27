import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {Game,LandOrders} from '../land-runtime.mjs'
import {campaign,roundTrip,view} from './video-tools.mjs'

const data=path=>JSON.parse(readFileSync(new URL('../vendor/cna/data/'+path+'.json',import.meta.url)))
const scenario=name=>data('scenarios/'+name)
const sum=values=>values.reduce((a,b)=>a+b,0)

function play(g,v){
  // Decline optional activity. Combat on the opening front still requires
  // decisions, which the live commander supplies when passing fails.
  const attempt=order=>JSON.parse(g.apply(v.to_act,JSON.stringify(order)))
  let order=v.support?{campaign:'end'}:v.clock.phase==='initiative-declaration'
    ?{'declare-initiative':{player_a:'axis'}}:'pass'
  let result=attempt(order)
  if(result.illegal&&v.clock.segment==='movement'){
    order='end-segment'
    result=attempt(order)
  }
  if(!result.ok){
    const [choice]=LandOrders.candidates(g,v)
    assert.ok(choice,JSON.stringify(v.clock))
    order=choice.order
    result=attempt(order)
  }
  assert.ok(result.ok,JSON.stringify({phase:v.clock.phase,order,error:result.illegal}))
  return {order,events:result.ok}
}

test('0:29:21 | The Last Chance plays every stage and scores strength across the two map sheets',t=>{
  const slug='the-last-chance'
  const rule=scenario(slug).victory
  const g=campaign(t,slug)
  const declarations=[],assaults=[],actors=new Set()
  for(let n=0;n<400;n++){
    const v=view(g)
    if(v.over)break
    assert.equal(v.clock.game_turn,102)
    actors.add(v.to_act)
    const {order,events}=play(g,v)
    if(order['declare-initiative'])declarations.push(v.clock.stage)
    if(order.assault)assaults.push(order.assault.target)
    if(events.some(e=>e.assault))assert.ok(events.some(e=>e['die-rolled']))
  }
  assert.deepEqual(declarations,[1,2,3])
  assert.deepEqual(actors,new Set(['axis','cw']))
  assert.ok(assaults.includes('D3033'))
  const end=JSON.parse(g.save())
  // phases.rs sets the report as the clock first passes the end.
  assert.deepEqual([end.clock.game_turn,end.clock.stage],[103,1])
  assert.ok(end.over)
  assert.deepEqual(end.over.unchecked,[])
  const [objective]=end.over.checked
  assert.deepEqual(objective.hexes,['E3613','E3714'])
  assert.equal(objective.met,false)
  const units=Object.values(end.pieces)
  assert.ok(!units.some(p=>p.side==='axis'&&p.kind==='combat'&&objective.hexes.includes(p.location?.hex)))
  const {sheets,exclude,hq,guns,broken_down}=rule.toe_on_sheet
  assert.deepEqual(sheets,{axis:'E',cw:'D'})
  assert.deepEqual([hq,guns,broken_down],[true,true,false])
  const total=side=>sum(units.filter(p=>p.side===side&&['hq','combat'].includes(p.kind)
    &&p.location?.hex?.startsWith(sheets[side])&&!exclude.includes(p.id)).map(p=>p.toe))
  const points={axis:total('axis'),cw:total('cw')}
  assert.deepEqual(points,{axis:15,cw:0})
  assert.deepEqual(end.over.points,points)
  assert.deepEqual([end.over.axis,end.over.cw],['tactical',null])
  roundTrip(g)
})

function expectedForces(nation,rows){
  const roster=data('oa/'+nation).formations
  const children=roster.flatMap(f=>f.units).filter(u=>u.arrives==='deployed')
  const ids=new Set()
  function include(id,absent,alone=false){
    if(absent.includes(id)||ids.has(id))return
    ids.add(id)
    if(!alone)for(const u of children)if(u.parent===id)include(u.id,absent)
  }
  for(const entry of rows.flatMap(r=>r.units)){
    const absent=[...(entry.less??[]),...(entry.detached??[])]
    if(entry.unit)include(entry.unit,absent,entry.alone)
    if(entry.formation){
      const f=roster.find(f=>nation+':'+f.id===entry.formation)
      assert.ok(f,entry.formation)
      for(const u of f.units)if(u.arrives==='deployed')include(u.id,absent,true)
    }
    for(const id of [...(entry.attached??[]),...(entry.assigned??[])])include(id,[])
  }
  return [...ids].sort()
}

function checkLocations(pieces,rows){
  const places=data('map/places').places
  for(const {units,placement:r} of rows){
    const placesHere=[r.place].flat()
    const hexes=r.hexes??places.filter(p=>placesHere.includes(p.id)).map(p=>p.hex)
    // The gazetteer labels one Cairo hex. The city has five hexes.
    if(placesHere.includes('cairo'))hexes.push('E1829','E1830','E1930','E1931')
    for(const u of units.filter(x=>x.unit)){
      const p=pieces[u.unit]
      const {hex,box}=p.location
      if(r.box)assert.equal(box,r.box)
      if(r.sheets)assert.ok(r.sheets.includes(hex[0]))
      if(r.region==='libya')assert.ok(['C4120','C3919'].includes(hex))
      if(r.within)assert.equal(hex,r.within.of)
      if(hexes.length)assert.ok(hexes.includes(hex),p.id+' at '+hex)
      for(const id of u.attached??[]){
        assert.deepEqual(pieces[id].location,p.location)
        assert.equal(pieces[id].attached_to,u.unit)
      }
      for(const id of u.assigned??[])assert.equal(pieces[id].parent,u.unit)
      for(const id of u.detached??[])assert.notEqual(pieces[id]?.attached_to,u.unit)
    }
  }
}

test('1:03:38, 1:13:09 | campaign starts with the field forces, transport and aircraft in its deployment schedules',t=>{
  const {extends:base}=scenario('campaign-game')
  assert.equal(base,'scenario:grazianis-offensive')
  const {sides}=scenario('grazianis-offensive')
  const g=campaign(t)
  const {pieces}=JSON.parse(g.save())
  for(const [side,nation,n,counts,air] of [
    ['axis','it',217,[120,550,110],[394,127]],
    ['cw','cw',68,[60,255,57],[174,130]]
  ]){
    const d=sides[side]
    const actual=Object.values(pieces).filter(p=>p.side===side&&['combat','hq'].includes(p.kind))
    const ids=expectedForces(nation,d.deployments)
    assert.equal(ids.length,n)
    assert.deepEqual(actual.map(p=>p.id).sort(),ids)
    checkLocations(pieces,d.deployments)
    const rows=[...d.deployments,...d.trucks]
    const lorries=g.state.logistics[side].trucks
    for(const [i,kind] of ['light','medium','heavy'].entries()){
      const scheduled=sum(rows.map(d=>d.trucks?.[kind]??0))
      assert.equal(scheduled,counts[i])
      assert.equal(sum(lorries.filter(t=>t.type===kind).map(t=>t.count)),scheduled)
    }
    const planes=d.air.planes??[...d.air.north_africa.planes,...d.air.malta.planes]
    const booked=[sum(planes.map(a=>a.available??a.count)),sum(planes.map(a=>a.refitted??a.ready))]
    const squadrons=Object.values(g.state.air[side].squadrons)
    assert.deepEqual(booked,air)
    assert.deepEqual([sum(squadrons.map(s=>s.qty)),sum(squadrons.map(s=>s.ready))],booked)
  }
  const ship=pieces['unit:it:the-san-giorgio']
  assert.deepEqual([ship.kind,ship.location.hex],['blockship','C4807'])
  roundTrip(g)
})

test('0:29:21 | nine starts select distinct objective checks even where deployment is shared',()=>{
  const slugs=JSON.parse(Game.scenarios()).map(s=>s.slug)
  const levelGames=['grazianis-offensive','rommels-arrival','the-last-chance']
  const margins=[
    ['italian-campaign',8,[1,0],[50,25]],
    ['operation-crusader',9,[10,6,1,0],[6,4]],
    ['the-long-retreat',7,[10,4,1,0],[5,0]]
  ]
  const campaigns=['campaign-game','short-campaign-game','desert-fox-campaign']
  assert.deepEqual([...levelGames,...margins.map(r=>r[0]),...campaigns].sort(),slugs.sort())
  const victory=name=>scenario(name).victory
  for(const [i,name] of levelGames.entries()){
    const v=victory(name)
    assert.equal(v.kind,'levels')
    assert.equal(v.levels.length,[6,5,1][i])
    assert.ok(v.levels.every(level=>level.all_of.length>0))
  }
  for(const [name,count,bands,tobruk] of margins){
    const v=victory(name)
    assert.equal(v.kind,'points')
    assert.equal(v.points.length,count)
    assert.deepEqual(v.margins.map(t=>t.min),bands)
    const t=v.points.find(r=>r.place==='tobruk')
    assert.deepEqual([t.axis,t.cw],tobruk)
  }
  for(const name of campaigns){
    const v=victory(name)
    assert.equal(v.points.length,10)
    assert.deepEqual(v.ratios.map(t=>t.over),[2.5,1.5,1,0])
    assert.deepEqual(v.levels[0].all_of.map(o=>o.hold.place),['alexandria-east','alexandria-west','cairo'])
    const t=v.points.find(r=>r.place==='tobruk')
    assert.deepEqual([t.axis,t.cw],[200,100])
  }
  assert.equal(scenario('italian-campaign').extends,'scenario:grazianis-offensive')
  assert.equal(scenario('the-long-retreat').extends,'scenario:the-last-chance')
})
