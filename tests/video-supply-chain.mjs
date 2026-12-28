import {test} from 'node:test'
import {readFileSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {gunzipSync} from 'node:zlib'
import assert from 'node:assert/strict'
import {LandOrders} from '../land-runtime.mjs'
import {soluchOrder,checkedStages} from './soluch-orders.mjs'
import {campaign,fixture,issue,reopen,roundTrip,view} from './video-tools.mjs'

const groups=globalThis.SimData.scenarios.groups
const schedule=groups[0]
// §§24.77–24.78. Each Cairo hex has an airfield, including those omitted from the scenario list.
const places=JSON.parse(readFileSync(new URL('../vendor/cna/data/map/places.json',import.meta.url))).places
const cairo=places.find(p=>p.id==='cairo').hexes
assert.deepEqual(cairo,['E1730','E1829','E1830','E1930','E1931'])
const goods=['ammo','fuel','stores','water']
const empty=()=>({ammo:0,fuel:0,stores:0,water:0})
const sum=rows=>Object.fromEntries(goods.map(k=>[k,rows.reduce((n,x)=>n+(x[k]??0),0)]))
const ports=g=>['Tobruk','Benghazi','Tripoli'].map(name=>g.state.convoys.ports.find(p=>p.name===name))
const tons=({ammo,fuel,stores})=>4*ammo+fuel/8+stores
const slug='grazianis-offensive'
const share=(total,count,index)=>Math.floor(total/count)+Number(index<total%count)

test('1:58:15 | deployed dumps and air facility allowances precede the first sailing',t=>{
  const g=campaign(t,slug)
  assert.equal(schedule.case,'60.0')
  assert.deepEqual(g.state.convoys.sailing,[])
  for(const [side,source,locations,dummies,count] of [
    ['axis',schedule.axis.supply,['C4807','C4321','A4827','B5925','Tripoli','C4218','C4707','C0716'],['C4308','C4706'],26],
    ['cw',schedule.commonwealth.supply,['D3714','C4131','C3922'],['D3701'],24+cairo.length]
  ]){
    const actual=g.state.logistics[side]
    const fields=Object.values(g.state.air[side].bases).filter(b=>!b.offmap).map(b=>b.hex)
    assert.equal(fields.length,count)
    const air=source.airfields_total??source.air_facilities_total
    const expected={}
    assert.equal(source.dumps.length,locations.length)
    source.dumps.forEach((d,i)=>{expected[locations[i]]=sum([d])})
    // Air facilities share a separate allowance. Whole-point remainders go
    // to the first bases. Some airfields sit on top of a named land dump.
    fields.forEach((h,i)=>{
      const d=expected[h]??=empty()
      for(const k of goods){
        const n=air[k]??0
        d[k]+=share(n,count,i)
      }
    })
    assert.deepEqual(sum(Object.values(actual.dumps)),sum([...source.dumps,air]))
    for(const [h,d] of Object.entries(expected))assert.deepEqual(actual.dumps[h],d,side+' '+h)
    for(const h of Object.keys(actual.dumps))if(!expected[h])assert.deepEqual(actual.dumps[h],empty())
    assert.deepEqual(actual.dummies,dummies)
    for(const h of dummies)assert.equal(actual.dumps[h],undefined)
  }
})

function seek(g,side,phase,stage,turn){
  for(let i=0;i<(turn?720:90);i++){
    const v=view(g)
    if(v.support?.phase===phase && v.clock.stage===stage && v.to_act===side &&
       (turn===undefined||v.clock.game_turn===turn))return v
    const order=v.support?{campaign:'end'}:v.clock.phase==='initiative-declaration'
      ?{'declare-initiative':{player_a:'axis'}}:'pass'
    const act=o=>JSON.parse(g.apply(v.to_act,JSON.stringify(o)))
    const first=act(order)
    if(first.ok)continue
    const choice=v.scenario===slug ? {order:soluchOrder(g,v)} : LandOrders.candidates(g,v)[0]
    assert.ok(choice,JSON.stringify(first.illegal))
    const result=act(choice.order)
    assert.ok(result.ok,JSON.stringify(result.illegal))
  }
  assert.fail('missing '+side+' '+phase+' stage '+stage)
}
function dispatch(g,...ids){
  for(const id of ids){
    const v=view(g)
    assert.equal(v.to_act,'axis')
    assert.ok(v.support.commands.some(c=>c.id===id),id)
    const result=JSON.parse(g.apply('axis',JSON.stringify({campaign:id})))
    assert.ok(result.ok,JSON.stringify(result.illegal))
  }
}
function requisition(t,g){
  // A separate branch from the exact same convoy window. The walkthrough
  // uses gallons illustratively. Its paperwork specifies no truck or port.
  const small=reopen(t,g.save())
  const rule=globalThis.SimData['sandfront_rules_48-58'].rules.find(r=>r.id==='49.11')
  assert.match(rule.text,/35 gallons/)
  assert.equal(Math.ceil(100/35),3)
  const before=small.state.logistics.axis.dumps
  dispatch(small,'plot-T32','set-count-1','cargo-fuel','set-amount-1','set-amount-2',
    'set-amount-3','direct-route','send-A4130')
  const after=small.state.logistics.axis.dumps
  assert.equal(after.A4827.fuel,before.A4827.fuel-3)
  assert.equal(after.A4130.fuel,before.A4130.fuel+3)
}

test('1:14:41, 1:32:10, 1:42:15 | sea lift, port and truck to a named unit, then fresh stage capacity',t=>{
  const g=campaign(t,slug)
  seek(g,'axis','convoys',1)
  dispatch(g,'dispatch-1-front')
  const plan=g.state.convoys.scheduled[1]
  assert.deepEqual([plan.turn,plan.rate,plan.die,plan.tons],[1,'B',2,10000])
  const manifest=plan.orders
  assert.deepEqual(manifest.map(o=>[o.lane,o.stage,tons(o.cargo)]),[[6,1,680],[3,1,2500],[2,1,6820]])
  assert.equal(manifest.reduce((n,o)=>n+tons(o.cargo),0),plan.tons)
  seek(g,'axis','logistics',1)
  assert.deepEqual(g.state.convoys.sailing,manifest)
  const base=g.state.logistics.axis.dumps
  assert.equal(base.A4827.fuel,224)
  seek(g,'axis','convoy',1)
  const l=g.state.logistics.axis
  assert.deepEqual(g.state.convoys.sailing,[])
  const receipts=g.state.convoys.lastUnloaded
  assert.equal(receipts.length,3)
  for(const [i,p] of ports(g).entries()){
    const {lane,cargo}=manifest[i]
    assert.ok(receipts[i].includes(p.name+' · lane '+lane+' · '+tons(cargo)+' t'))
    assert.equal(p.used,24*tons(cargo))
    assert.equal(p.supplied,p.used)
    assert.ok(p.used<=24*p.tons*(p.max-p.blocked)/p.max)
    if(i<2)assert.deepEqual(l.dumps[p.hex],sum([base[p.hex],cargo]))
  }
  const [tobruk,benghazi]=ports(g)
  assert.deepEqual([tobruk.tons,tobruk.blocked,tobruk.max],[1700,3,5])
  assert.equal(tobruk.used,24*1700*2/5)
  assert.equal(benghazi.used,24*benghazi.tons)
  requisition(t,g)
  const from=l.trucks.find(t=>t.id==='T32')
  assert.deepEqual([from.hex,from.type,from.count,from.fuel],['A4827','medium',34,192])
  // The starting fuel alone cannot fill the two-truck cargo space.
  assert.ok(base.A4827.fuel<240)
  assert.equal(l.dumps.A4827.fuel,224+5016)
  dispatch(g,'plot-T32','set-count-1','set-count-2','cargo-fuel','retain-load','direct-route','send-A4130')
  const army=g.state.logistics.axis
  const parked=army.trucks.find(t=>t.id==='T32')
  const sent=army.trucks.find(t=>t.hex==='A4130' && t.staged && t.cargo.fuel)
  assert.equal(army.dumps.A4827.fuel,l.dumps.A4827.fuel-240)
  assert.deepEqual([parked.count,sent.count,sent.drive,sent.cp,sent.bp],[32,2,6.5,8.5,9.5])
  assert.equal(from.fuel-parked.fuel-sent.fuel,2*Math.ceil(sent.drive/5))
  assert.equal(sent.cargo.fuel,240)
  assert.deepEqual(army.dumps.A4130,l.dumps.A4130)
  seek(g,'axis','logistics',2)
  checkedStages(g,1)
  const id='unit:it:soluch-garrison-arty-regt'
  assert.equal(view(g).pieces[id].location.hex,'A4130')
  const before=g.state.logistics.axis
  const aboard=a=>a.trucks.find(t=>t.id===sent.id).cargo.fuel
  assert.deepEqual([before.units[id].fuel,aboard(before),before.dumps.A4130.fuel],[34,240,31])
  dispatch(g,'fill-fuel-A4130')
  const after=g.state.logistics.axis
  assert.deepEqual([after.units[id].fuel,aboard(after),after.dumps.A4130.fuel],[36,238,31])
  assert.ok(!view(g).support.commands.some(c=>c.id==='fill-fuel-A4130'))
  assert.deepEqual(ports(g).map(p=>p.used),[16320,60000,163680])
  seek(g,'cw','harbour',2)
  for(const p of ports(g)){
    assert.equal(p.usageStage,benghazi.usageStage+1)
    assert.equal(p.used,0)
    assert.ok(!Object.hasOwn(p,'supplied'),'the previous stage supply receipt must clear')
  }
  seek(g,'axis','air',2)
  assert.deepEqual(g.state.convoys.lastUnloaded,[])
  assert.equal(aboard(g.state.logistics.axis),238)
  roundTrip(g)
})

test('1:43:37 | Tripoli manifest survives handover and sails at its exact gross weight',t=>{
  const g=campaign(t)
  const snapshot=(name)=>{
    roundTrip(g)
    if(process.env.SANDFRONT_FIELD_SAVES)
      writeFileSync(join(process.env.SANDFRONT_FIELD_SAVES,name+'.json'),g.save())
  }
  seek(g,'axis','convoys',1)
  dispatch(g,'custom-2','lane-2-2','stage-2-2-2','load-2-2-2-stores-1000',
    'load-2-2-2-ammo-100','load-2-2-2-fuel-10','back')
  const booked=view(g)
  const line='L2 · Tripoli · stage 2 · 100 ammo, 10 fuel, 1000 stores'
  const weight=tons({ammo:100,fuel:10,stores:1000})
  assert.equal(weight,1401.25)
  assert.ok(booked.support.lines.includes(line))
  // The opening production draw follows the first convoy bookings.
  const {turn,rate,die,tons:capacity}=g.state.convoys.scheduled[2]
  assert.deepEqual([turn,rate,die,capacity],[2,'B',5,15000])
  assert.ok(booked.support.lines.includes('Turn 2 · B · die 5 · '+(capacity-weight)+' t left of 15000 t'))
  snapshot('manifest')
  const sailing=seek(g,'axis','convoys',1,2)
  assert.ok(sailing.support.lines.includes('Sailing · Tripoli · '+weight+' t'))
  assert.deepEqual(sailing.lanes.find(r=>r.lane===2).sailing,[2])
  snapshot('sailing')
})

// R grants a common pool in groups 1 and 2. The game distributes
// whole points in field order. Cairo extends that order by five slots.
function fieldStock(group,index){
  const source=groups[group-1].commonwealth.supply
  const pool=source.airfields_total??source.air_facilities_total
  const count=(group===1?24:30)+cairo.length
  assert.deepEqual(pool,group===1?{ammo:200,fuel:250,stores:50}:{ammo:250,fuel:180,stores:50})
  const stock=empty()
  for(const k of goods){
    const n=pool[k]??0
    stock[k]=share(n,count,index)
  }
  return stock
}

function checkAmiriya(g,group){
  const {air,logistics}=g.state
  assert.equal(g.state.group,group)
  const fields=Object.values(air.cw.bases).filter(b=>!b.offmap)
  // E1730 already appears in the El Alamein allocation.
  assert.equal(fields.length,[0,29,35,15,21][group])
  for(const hex of cairo){
    assert.deepEqual(air.cw.bases[hex],{hex,capacity:6,maximum:6,offmap:false,water:false})
  }
  const site=air.cw.bases.E3212
  assert.deepEqual(site,{hex:'E3212',capacity:6,maximum:6,offmap:false,water:false})
  for(const wing of [air.cw,air.axis])assert.equal(wing.bases.E2212,undefined)
  assert.equal(air.axis.bases.E3212,undefined)
  const supplies=logistics.cw.dumps
  const stock={
    1:fieldStock(1,5),
    2:fieldStock(2,6),
    3:{ammo:150,fuel:350,stores:25,water:50},
    4:empty()
  }
  if(group<=2){
    assert.equal(fields[group===1?5:6].hex,'E3212')
    assert.deepEqual(fields.slice(-5).map(b=>b.hex),cairo)
  }
  assert.deepEqual(supplies.E3212,stock[group])
  assert.deepEqual(supplies.E2212,group===4?{ammo:200,fuel:600,stores:100,water:400}:undefined)
  const stationed=air.cw.squadrons.filter(q=>q.base===site.hex)
  const sumPlanes=key=>stationed.reduce((n,q)=>n+q[key],0)
  assert.deepEqual([stationed.length,sumPlanes('qty'),sumPlanes('ready')],
    group===4?[6,136,136]:group===3?[6,86,80]:[0,0,0])
}

function checkAirOpening(g,side,source){
  const wing=g.state.air[side]
  const bases=Object.values(wing.bases).filter(b=>!b.offmap)
  const expected=source.facilities.filter(p=>p.hex).map(p=>{
    const hex=p.hex
    const water=p.kind.startsWith('flying-boat-')
    const maximum=p.kind==='airfield'?6:p.kind==='flying-boat-basin'?3:1
    return {hex,capacity:maximum,maximum,water,offmap:false}
  })
  if(side==='cw')for(const hex of cairo)
    expected.push({hex,capacity:6,maximum:6,water:false,offmap:false})
  assert.deepEqual(bases,expected)
  const pieces=JSON.parse(g.save()).pieces
  for(const b of bases){
    const at=wing.squadrons.filter(q=>q.base===b.hex&&q.qty>0)
    assert.ok(at.length<=b.capacity,b.hex)
    for(const q of at){
      if(q.crew)assert.deepEqual(pieces[q.crew].location,{hex:b.hex})
    }
  }
  // Compare by model and theatre, keeping the Malta detachment separate.
  const totals=new Map()
  for(const q of wing.squadrons){
    const type=globalThis.SimData.aircraft.aircraft[q.model].name
    const key=type.split(' (')[0].toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/-$/,'')
    const id=(q.base.startsWith('M0')?'malta:':'')+'aircraft:'+q.nation+':'+key
    const counts=totals.get(id)??[0,0]
    totals.set(id,[counts[0]+q.qty,counts[1]+q.ready])
  }
  const roster=new Map()
  for(const row of source.planes??source.north_africa.planes){
    roster.set(row.aircraft_id,[row.available,row.refitted])
  }
  if(source.malta)for(const row of source.malta.planes){
    roster.set('malta:'+row.aircraft_id,[row.count,row.ready])
  }
  assert.deepEqual(totals,roster)
}

test('1:58:15 | Sidi Omar belongs to the Commonwealth in all three group 1 openings',t=>{
  const {sides}=JSON.parse(readFileSync(new URL('../vendor/cna/data/scenarios/grazianis-offensive.json',import.meta.url)))
  for(const name of [slug,'italian-campaign','campaign-game']){
    const g=campaign(t,name)
    const {air,logistics}=g.state
    checkAmiriya(g,1)
    for(const side of ['cw','axis'])checkAirOpening(g,side,sides[side].air)
    const openingAircraft=wing=>wing.squadrons.filter(q=>q.base==='C3618')
      .map(q=>[q.id,globalThis.SimData.aircraft.aircraft[q.model].name,q.qty,q.ready])
    assert.deepEqual(openingAircraft(air.cw),[['C5','Blenheim Mk. I',16,16]])
    assert.equal(air.axis.bases.C3618,undefined)
    assert.equal(air.axis.squadrons.some(q=>q.base==='C3618'),false)
    assert.equal(logistics.axis.dumps.C3618,undefined)
    assert.deepEqual(air.cw.bases.C3618,{hex:'C3618',capacity:1,maximum:1,offmap:false,water:false})
    assert.equal(Object.values(air.cw.bases).filter(b=>!b.offmap)[16].hex,'C3618')
    assert.deepEqual(logistics.cw.dumps.C3618,fieldStock(1,16))
    assert.deepEqual(logistics.axis.dumps.C4807,{ammo:246,fuel:2032,stores:504,water:4})
    roundTrip(g)
  }
})

test('1:08:47, 4:27:17 | fourteen Commonwealth ground crews leave one squadron without its own crew',t=>{
  const g=campaign(t,slug)
  if(process.env.SANDFRONT_CREW_OPENING)writeFileSync(process.env.SANDFRONT_CREW_OPENING,g.save())
  const squad=(a,id)=>a.squadrons.find(q=>q.id===id)
  const q=g.state.air.cw.squadrons.filter(s=>s.crew)
  const italian=g.state.air.axis.squadrons.filter(s=>s.crew)
  assert.equal(new Set(q.map(u=>u.crew)).size,14)
  assert.equal(new Set(italian.map(u=>u.crew)).size,36)
  const all=Object.values(JSON.parse(g.save()).pieces).filter(p=>p.kind==='ground-support')
  assert.equal(all.filter(p=>p.side==='cw').length,14)
  assert.equal(all.filter(p=>p.side==='axis').length,36)
  const status=game=>{
    const s=squad(game.state.air.cw,'C15')
    return [s.base,s.crew,s.qty,s.ready,s.fuelled,s.armed]
  }
  assert.deepEqual(status(g),['D3416',undefined,3,1,3,3])
  // The §34.82 allowance is already full. No automatic fifteenth counter
  // arrives before the first maintenance that can process this flight.
  for(let i=0;i<80;i++){
    const v=view(g),side=v.to_act
    assert.equal(v.clock.game_turn,1)
    if(v.clock.stage===2&&side==='cw'&&v.support?.phase==='air')break
    if(v.support)issue(g,side,{campaign:'end'})
    else if(!JSON.parse(g.apply(side,'"pass"')).ok){
      const choices=LandOrders.candidates(g,v)
      const next=choices.find(c=>['back','hold','decline','end','pass'].includes(c.id))??choices[0]
      issue(g,side,next.order)
    }
  }
  assert.deepEqual([g.current?.stage,g.current?.side,g.current?.phase],[2,'cw','air'])
  assert.deepEqual(status(g),['D3416',undefined,3,1,3,3])
  const snap=JSON.parse(g.save())
  const stock={ammo:8,fuel:10,water:30,stores:30}
  // Isolate ground support from water availability. Move only the counter
  // of the neighbouring Potez squadron in the second copy.
  snap.sandfront.logistics.cw.dumps.D3416=stock
  const crew=squad(snap.sandfront.air.cw,'C14').crew
  assert.deepEqual(snap.pieces[crew].location,{hex:'D3516'})
  for(const present of [false,true]){
    if(present)snap.pieces[crew].location={hex:'D3416'}
    const copy=reopen(t,JSON.stringify(snap))
    issue(copy,'cw',{campaign:'end'})
    const d=copy.state.logistics.cw.dumps.D3416
    // Stage 2 under §35.14. One fuel and one water for the crew, one
    // store for aircraft repair. No stage 1 crew stores carry forward.
    assert.deepEqual(d,present?{ammo:8,fuel:9,stores:29,water:29}:stock)
    // C15 goes last with borrowed support. Its die is the next unused
    // roll in the absent control. 3+1 gives 60% of two, rounded up.
    assert.deepEqual(status(copy),['D3416',undefined,3,present?3:1,3,3])
    roundTrip(copy)
    assert.deepEqual(Array.from({length:5},()=>copy.raw.campaignRoll(6)),
      present?[5,2,3,5,6]:[3,5,2,3,5])
  }
})

test('1:58:15 | Amiriya on sheet E agrees with the later openings, including the separate E2212 dump',t=>{
  const read=kind=>JSON.parse(readFileSync(new URL('../vendor/cna/data/map/'+kind+'.json',import.meta.url)))[kind]
  assert.equal(places.find(p=>p.id==='amiriya').hex,'E3212')
  const map=read('hexes')
  assert.equal(map.find(h=>h.id==='E3212').settlement,'village')
  assert.equal(map.find(h=>h.id==='E2212').settlement,null)
  for(const [name,group] of [
    ['rommels-arrival',2],['desert-fox-campaign',2],['short-campaign-game',2],
    ['operation-crusader',3],['the-last-chance',4],['the-long-retreat',4]
  ]){
    const g=campaign(t,name)
    checkAmiriya(g,group)
    roundTrip(g)
  }
})

test('1:58:15 | an archived campaign keeps its original E2212 airfield and stock',t=>{
  const archived=fixture('campaign-game-7.json')
  const g=reopen(t,archived)
  assert.deepEqual(g.state.air.cw.bases.E2212,{hex:'E2212',capacity:6,maximum:6,offmap:false,water:false})
  assert.equal(g.state.air.cw.bases.E3212,undefined)
  assert.deepEqual(g.state.logistics.cw.dumps.E2212,{ammo:9,fuel:11,stores:2,water:0})
  assert.equal(g.state.logistics.cw.dumps.E3212,undefined)
  roundTrip(g)
})

// Keep the pre-Cairo allocations frozen alongside the new deployments.
test('1:58:15 | pre-Cairo saves retain the original Sidi Omar and Amiriya allocations',t=>{
  const archived=file=>reopen(t,gunzipSync(readFileSync(new URL(file,import.meta.url))).toString())
  const first=archived('./fixtures/airfield-openings/grazianis-offensive.json.gz')
  const second=archived('../audit/2026-12-26-play/openings/choices-rommels-arrival.json.gz')
  for(const [g,n] of [[first,24],[second,30]]){
    assert.equal(Object.values(g.state.air.cw.bases).filter(b=>!b.offmap).length,n)
    roundTrip(g)
  }
  assert.deepEqual(first.state.logistics.cw.dumps.C3618,{ammo:8,fuel:10,stores:2,water:0})
  assert.deepEqual(first.state.logistics.cw.dumps.E3212,{ammo:9,fuel:11,stores:2,water:0})
  assert.deepEqual(second.state.logistics.cw.dumps.E3212,{ammo:9,fuel:6,stores:2,water:0})
})
