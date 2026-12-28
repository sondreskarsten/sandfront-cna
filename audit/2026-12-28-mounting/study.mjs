// Opt-in diagnostic only. The recommendation sees only the acting player's
// position and transport report. No save, seed, event stream or future rolls.
import assert from 'node:assert/strict'
import {pathToFileURL} from 'node:url'
import {Game,LandOrders} from '../../land-runtime.mjs'

// Same map geometry as land-orders.js. Count visible combat hexes, not
// inferred enemy ZOCs or attack orders.
function xy(h){const r=+h.slice(1,3),x=33*(h.charCodeAt(0)-65)+ +h.slice(3);return [x-Math.ceil(r/2),r]}
function nearest(h,enemies){const [x,y]=xy(h);return Math.min(500,...enemies.map(e=>{const [a,b]=xy(e);return Math.max(Math.abs(x-a),Math.abs(y-b),Math.abs(x+y-a-b))}))}
const threats=(v,s)=>[...new Set(Object.values(v.pieces).filter(p=>p.side!==s&&p.kind==='combat'&&p.location?.hex).map(p=>p.location.hex))]

const at=p=>p?.location?.hex
const unique=xs=>[...new Set(xs)]
function lead(v,id){
  const seen=new Set()
  while(v.pieces[id]?.attached_to){
    assert.ok(!seen.has(id),'cycle in chain of command')
    seen.add(id)
    id=v.pieces[id].attached_to
  }
  return id
}
export function offers(v,transport){
  const side=v.to_act
  if(v.support?.phase!=='logistics'||!v.combined||transport?.side!==side)return []
  const enemies=threats(v,side)
  return v.support.commands.filter(x=>x.id.startsWith('mount-')).map(x=>{
    const [,unit,truck]=x.id.match(/^mount-(.+)-(T\d+)$/)
    const p=v.pieces[unit],leader=lead(v,unit),h=x.hex
    const t=transport.pages.transport.find(q=>q.id===truck&&q.hex===h)
    const matched=x.detail.match(/^(\d+) (\w+) trucks? from T\d+ · [\d.]+ TOE · (\d+) CPA$/)
    const eligible=t?.label==='Attached'&&t.detail.endsWith(' · Empty')
    const blockers=Object.values(v.pieces).filter(q=>q.side===side&&q.id!==unit&&
      at(q)===h&&+q.toe>0&&parseInt(q.cpa,10)<=10&&!q.motorised&&lead(v,q.id)===leader)
    return {id:x.id,priority:x.priority,unit,leader,truck,h,distance:nearest(h,enemies),
      count:Number(matched?.[1]),class:matched?.[2],cpa:Number(matched?.[3]),
      dedicated:!!eligible,otherFoot:blockers.length}
  })
}

// Deliberately permits a formation with another foot unit for a negative
// control. "dedicated" means attached in the transport report AND offered
// for this unit by the engine, never an unassigned depot or freight truck.
export function sample(v,transport,ordinary){
  if(ordinary?.campaign!=='end')return
  return offers(v,transport).filter(x=>{
    const p=v.pieces[x.unit],u=v.field.units[x.unit]
    return x.dedicated&&x.distance===2&&x.count>0&&x.cpa>parseInt(p.cpa,10)&&
      u?.ammo>0&&!u.dry&&!u.short&&p.side===v.to_act&&at(p)===x.h&&
      !p.contact&&!p.engaged&&!p.reserve&&!p.status&&p.cohesion.level>=0&&
      !v.field.pins.includes(x.unit)
  }).sort((a,b)=>a.otherFoot-b.otherFoot||a.count-b.count||Number(a.class==='heavy')-Number(b.class==='heavy')||a.id.localeCompare(b.id,'en'))[0]
}

export function inventory(v,transport,choices){
  const all=offers(v,transport)
  return {legal:all.length,units:unique(all.map(x=>x.unit)).length,
    columns:unique(all.map(x=>x.leader)).length,attached:all.filter(x=>x.unit!==x.leader).length,
    close:all.filter(x=>x.distance<=2).length,ownTransport:all.filter(x=>x.dedicated).length,
    otherFoot:all.filter(x=>x.otherFoot>0).length,
    priority:unique(all.map(x=>x.priority)),first:choices[0].order.campaign,
    inMenu:choices.filter(x=>x.order.campaign?.startsWith('mount-')).length}
}
export function approve(game,v,order){
  const encoded=JSON.stringify(order)
  const preview=JSON.parse(game.preview(v.to_act,encoded))
  assert.ok(!preview.illegal&&!!(preview.ok||preview.hidden),JSON.stringify(preview.illegal??order))
  const events=JSON.parse(game.apply(v.to_act,encoded))
  assert.ok(events.ok,JSON.stringify(events.illegal??order))
  return events.ok
}

function reach(game,v,q){
  const enemies=threats(v,v.to_act),piece=v.pieces[q.unit]
  const r=JSON.parse(game.reachable(v.to_act,JSON.stringify([q.leader]),'move'))
  if(!r.ok)return {refused:r.illegal}
  const paths=r.ok.filter(x=>x.path.length&&x.hex!==at(piece))
  const clean=paths.filter(x=>!x.short&&!x.dp)
  const adjacent=xs=>xs.filter(x=>nearest(x.hex,enemies)===1)
  const close=adjacent(clean)
  return {origin:at(piece),distance:nearest(at(piece),enemies),
    hexes:paths.length,adjacent:adjacent(paths).length,clean:clean.length,cleanAdjacent:close.length,
    immediate:close.filter(x=>!x.may_be_interrupted).length,
    cheapest:close.length?Math.min(...close.map(x=>x.cp)):null,
    maxCleanCP:Math.max(0,...clean.map(x=>x.cp))}
}

function stocks(game,side){
  // Outcome accounting only. Distinguish tanks, cargo and the owner's dumps.
  const l=game.state.logistics[side],d=Object.values(l.dumps)
  const sum=(xs,key)=>xs.reduce((n,x)=>n+(x[key]||0),0)
  const totals=xs=>Object.fromEntries(['ammo','fuel','water','stores'].map(k=>[k,sum(xs,k)]))
  return {depot:totals(d),trucks:sum(l.trucks,'count'),tanks:sum(l.trucks,'fuel'),
    cargo:totals(l.trucks.map(t=>t.cargo)),held:totals(Object.values(l.units))}
}


// Outcome counterfactual from the following logistics window. The controller
// never sees these results before deciding. Apply a real order on each fork.
function issue(game,v,side,x,release){
  const copy=game.fork()
  try{
    const l=()=>copy.state.logistics[side]
    const carrier=l().units[x.unit]?.carrier
    if(release){
      approve(copy,v,{campaign:'dismount-'+x.unit})
      assert.ok(!l().units[x.unit].carrier)
      v=JSON.parse(copy.view())
      assert.equal(v.to_act,side)
      assert.equal(v.support?.phase,'logistics')
    }
    const prev=stocks(copy,side)
    const events=approve(copy,v,{campaign:'end'})
    const post=stocks(copy,side)
    const u=l().units[x.unit],t=l().trucks.find(t=>t.id===carrier)
    const water=s=>s.depot.water+s.cargo.water
    assert.ok(events.some(e=>e.campaign?.startsWith('Water · ')))
    return {vehicleWater:u?.issue||0,dry:u?.dry||0,engineDry:!!u?.engineDry,
      truckKept:!!u?.carrier,attached:t?.attached,armyWaterUsed:water(prev)-water(post),
      armyDry:Object.values(l().units).filter(q=>q.dry||q.engineDry).length}
  }finally{copy.free()}
}

function next(game,v,side,x){
  const l=game.state.logistics[side],p=v.pieces[x.unit]
  const t=l.trucks.find(q=>q.rider===x.unit),u=v.field.units[x.unit]
  return {position:at(p),strength:p?.toe,dp:p?.cohesion?.level,carried:p?.motorised||0,
    carrier:t?.id,points:t?.count,fuel:t?.fuel,issue:u,canRelease:
      v.support.commands.some(q=>q.id==='dismount-'+x.unit),stocks:stocks(game,side),
    keep:issue(game,v,side,x,false),release:t&&v.support.commands.some(q=>q.id==='dismount-'+x.unit)?
      issue(game,v,side,x,true):undefined}
}

const totals=()=>({rows:0,cp:0,commandFuel:0,escortFuel:0,escortWater:0,
  delivered:{fuel:0,ammo:0,water:0,stores:0},routes:0,convoyFuel:0,convoyWater:0,
  leftBehind:0,approvals:0,interruptions:0,segmentEnds:0})
export function measure(a,v,order,events){
  const side=v.to_act,q=a.sample,t=a.totals,own=q?.unit
  if(order.move)t.approvals++
  const part=order.move&&order.move.pieces.includes(q?.leader)
  const paid=events.map(e=>e.moved).filter(Boolean)
  for(const m of paid){
    t.rows++
    t.cp+=m.cost
    if(m.pieces.includes(own))a.steps.push([m.from,m.to,m.cost])
  }
  if(part&&events.some(e=>e['move-interrupted']))t.interruptions++
  for(const {campaign:s} of events){
    if(!s)continue
    if(order.move){
      const bill=s.match(/· ([\d.]+) fuel for [\d.]+ movement CP/)
      const escort=s.match(/^T\d+ followed .+ · ([\d.]+) fuel, ([\d.]+) water\.$/)
      if(bill)t.commandFuel+=+bill[1]
      if(escort){t.escortFuel+=+escort[1];t.escortWater+=+escort[2]}
      if(s.includes('left behind'))t.leftBehind++
      if(part)a.notes.push(s)
    }
    if(v.support?.phase==='convoy'){
      const route=s.match(/^\S+ → \S+ · [\d.]+ \w+ trucks?, ([\d.]+) (ammo|fuel|water|stores), [\d.]+ CP, ([\d.]+) fuel, ([\d.]+) water\.$/)
      if(route){
        t.delivered[route[2]]+=+route[1]
        if(route[2]==='water'&&+route[1]>0)(a.waterRuns??=[]).push([s.split(' · ')[0],+route[1]])
        t.routes++
        t.convoyFuel+=+route[3]
        t.convoyWater+=+route[4]
      }else if(s.includes(' → ')&&s.includes('truck'))(a.otherRoutes??=[]).push(s)
    }
  }
  if(!v.pending&&!v.support&&v.clock.segment==='movement'&&['pass','end-segment'].includes(order)){
    const p=v.pieces[own]
    t.segmentEnds++
    a.after={hex:at(p),spent:p?.cp_spent,adjacent:at(p)&&nearest(at(p),threats(v,side))===1,
      strength:p?.toe,carried:p?.motorised||0,issue:v.field.units[own]}
  }
}

const arm=()=>({totals:totals(),steps:[],notes:[]})
export function run(seed,treatment='control'){
  assert.ok(['control','axis','cw'].includes(treatment))
  const report={seed,treatment,axis:arm(),cw:arm()}
  const g=Game.combinedGame('campaign-game',BigInt(seed))
  try{
    let v=LandOrders.deploy(g).view
    for(let n=0;n<200;n++){
      const side=v.to_act,a=report[side]
      let order=LandOrders.candidates(g,v)[0]?.order
      assert.ok(order)
      if(v.support?.phase==='logistics'&&order.campaign==='end'){
        if(v.clock.stage===1&&!a.sample){
          const transport=g.situation()
          a.inventory=inventory(v,transport,LandOrders.candidates(g,v))
          a.sample=sample(v,transport,order)
          assert.ok(a.sample)
          if(treatment===side)order={campaign:a.sample.id}
        }else if(v.clock.stage===2&&!a.next){
          a.next=next(g,v,side,a.sample)
          if(report.axis.next&&report.cw.next)return report
        }
      }
      if(!v.support&&!v.pending&&v.clock.segment==='movement'&&!a.reach){
        a.reach=reach(g,v,a.sample)
      }
      const checked=order.move||order.campaign?.startsWith('mount-')
      const events=checked?approve(g,v,order):JSON.parse(g.apply(side,JSON.stringify(order))).ok
      assert.ok(events,JSON.stringify(order))
      if(v.clock.stage===1)measure(a,v,order,events)
      if(order.campaign?.startsWith('mount-')){
        const rider=g.state.logistics[side].trucks.find(t=>t.rider===a.sample.unit)
        assert.equal(rider.count,a.sample.count)
        a.issued={id:rider.id,points:rider.count,fuel:rider.fuel}
      }
      v=JSON.parse(g.view())
    }
    throw Error('did not reach the next distribution')
  }finally{g.free()}
}

export function verifyPair(control,result){
  const side=result.treatment,seed=result.seed
  assert.ok(['axis','cw'].includes(side)&&control.treatment==='control'&&control.seed===seed)
  const off=control[side],on=result[side]
  const axis=side==='axis'
  assert.deepEqual(off.inventory,on.inventory)
  assert.deepEqual(off.sample,on.sample)
  assert.ok(on.issued&&!off.issued)
  assert.equal(on.issued.points,axis?5:3)
  assert.deepEqual(off.steps,on.steps)
  assert.equal(on.steps.length,axis?2:1)
  assert.equal(on.after.hex,axis?'C4021':'C3821')
  assert.equal(on.after.spent,axis?3:1)
  assert.equal(on.after.adjacent,true)
  assert.equal(on.after.carried,on.issued.points)
  assert.equal(on.totals.cp,off.totals.cp)
  assert.equal(on.totals.delivered.fuel,off.totals.delivered.fuel)
  assert.equal(on.totals.escortFuel-off.totals.escortFuel,on.issued.points)
  assert.equal(on.totals.delivered.fuel,axis?(seed===7?0:31):16)
  assert.equal(on.totals.commandFuel,off.totals.commandFuel)
  assert.equal(on.totals.convoyFuel,off.totals.convoyFuel)
  assert.equal(on.totals.segmentEnds,1)
  assert.equal(off.otherRoutes,undefined)
  assert.equal(on.otherRoutes,undefined)
  assert.equal(on.next.stocks.trucks,off.next.stocks.trucks)
  assert.equal(off.next.stocks.tanks-on.next.stocks.tanks,on.issued.points)
  assert.equal(off.next.stocks.cargo.water-on.next.stocks.cargo.water,on.issued.points*(seed===7?2:1))
  assert.equal(on.next.canRelease,true)
  assert.equal(on.next.keep.truckKept,true)
  assert.equal(on.next.release.truckKept,false)
  assert.equal(on.next.release.attached,on.sample.unit)
  assert.equal(on.reach.cheapest,off.reach.cheapest)
  if(axis)assert.deepEqual(on.reach,off.reach)
  else{
    assert.equal(on.reach.adjacent,37)
    assert.equal(on.reach.cleanAdjacent,31)
    assert.equal(off.reach.cleanAdjacent,seed===7?13:15)
  }
  const {keep,release}=on.next
  assert.equal(keep.vehicleWater,on.issued.points)
  assert.equal(keep.armyWaterUsed-release.armyWaterUsed,on.issued.points)
  assert.equal(keep.armyDry,release.armyDry)
  assert.equal(keep.engineDry,false)
  assert.ok(on.notes.some(line=>line.startsWith(on.issued.id+' followed ')))
  assert.equal(on.next.stocks.depot.fuel,off.next.stocks.depot.fuel)
  assert.equal(on.totals.delivered.water-off.totals.delivered.water,axis&&seed===53?20:0)
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  for(const seed of [7,53]){
    const control=run(seed)
    console.log(JSON.stringify(control))
    for(const side of ['axis','cw']){
      const result=run(seed,side)
      verifyPair(control,result)
      console.log(JSON.stringify(result))
    }
  }
}
