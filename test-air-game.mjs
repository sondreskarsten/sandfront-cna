// The real supplied JSON is used here. Small synthetic positions isolate
// combat and stocks from the land engine's cycle.
import assert from 'node:assert/strict'
import test from 'node:test'
import {readFileSync} from 'node:fs'
import './sim-data.js'
import {Game,LandOrders} from './land-runtime.mjs'

const air=globalThis.SandAir
const chart=name=>JSON.parse(readFileSync(new URL('./vendor/cna/data/map/'+name+'.json',import.meta.url)))[name]
const hexes=chart('hexes'),edges=chart('hexsides')
// A campaign rolls its own dice for the records it keeps. Copies of the
// records take the dice of the test.
function loadDice(c,roll){
  for(const k of ['logistics','air','convoys','production','training'])if(c[k])c[k]=structuredClone(c[k])
  c.roll=roll
}
const name=q=>SimData.aircraft.aircraft[q.model].name
const total=(xs,key)=>xs.reduce((n,x)=>n+x[key],0)
const game=(group=1,scenario='grazianis-offensive',die=3)=>{
  const c={group,scenario,phase:'air',stage:[1,3,3,1][group-1],turn:[1,26,57,102][group-1],side:'axis',
    logs:[],effects:[],bombed:[],view:{weather:'normal',pieces:{},initiative:'axis'},roll:max=>Math.min(max,die),
    emit:x=>c.logs.push(x),effect:x=>x.kind==='bombed'?c.bombed.push(x.hex):c.effects.push(x)}
  c.air=air.create(c)
  return c
}
const put=(c,id,side,h)=>c.view.pieces[id]={side,id,kind:'combat',location:{hex:h},toe:6,unit_type:'Infantry Bn-Eq'}
const ids=c=>air.options(c).map(x=>x.id)
const aside=(c,...sides)=>{for(const s of sides)for(const q of c.air[s].squadrons)q.assigned=c.turn}
const close=(c,s)=>{c.side=s;c.lastSide=s==='cw';air.finish(c)}
// The planes that meet are paired as printed: neither side gives an order.
const settle=c=>{
  const phase=c.phase
  c.phase='scramble'
  for(const s of ['axis','cw'])close(c,s)
  c.phase=phase
}
const finish=(c,s)=>{
  close(c,s)
  if(c.air.joined)settle(c)
}
function flight(c,h,role,filter=x=>true){
  air.act(c,'sector.'+h)
  const pick=air.options(c).find(o=>o.id.includes('.'+role+'.')&&filter(o))
  assert.ok(pick,'Expected a '+role+' option at '+h)
  air.act(c,pick.id)
  return c.air[c.side].orders.at(-1)
}

test('Air strength is derived from each of the four scenario groups, including Malta',()=>{
  for(const [i,[a,cw,ar,cr]] of [[394,174,127,130],[325,113,245,113],[431,702,281,530],[747,925,457,887]].entries()){
    const c=game(i+1,'the-long-retreat')
    for(const [x,n,m] of [[c.air.axis,a,ar],[c.air.cw,cw,cr]]){
      assert.equal(total(x.squadrons,'qty'),n)
      assert.equal(total(x.squadrons,'ready'),m)
      for(const q of x.squadrons)assert.ok(x.bases[q.base])
      for(const b of Object.values(x.bases))assert.ok(x.squadrons.filter(q=>q.base===b.hex).length<=b.capacity)
    }
    assert.ok(air.validate(JSON.parse(JSON.stringify(c.air))))
  }
})

test('§§44.11, 63.46 Malta fields and aircraft are independent of Axis raid permission',()=>{
  const sites=['M0802','M0704','M0604','M0505','M0506','M0805']
  for(const [group,scenario,levels] of [
    [1,'grazianis-offensive',[0,5,0,0,0,0]],
    [2,'rommels-arrival',[1,6,0,0,1,0]],
    [3,'operation-crusader',[6,6,0,2,0,0]],
    [4,'the-long-retreat',[6,6,6,6,3,1]],
    [4,'the-last-chance',[6,6,6,6,3,1]]
  ]){
    const c=game(group,scenario),{cw,axis}=c.air
    assert.equal(cw.bases.Malta,undefined)
    assert.deepEqual(sites.map(h=>cw.bases[h].capacity),levels)
    assert.deepEqual(sites.map(h=>cw.bases[h].maximum),[6,6,6,6,3,1])
    for(const h of sites)assert.ok(total(cw.squadrons.filter(q=>q.base===h),'qty')<=18*cw.bases[h].capacity)
    assert.deepEqual(['Tunis','Gabes','Tripoli','Tripolitania'].map(h=>axis.bases[h].aa),[15,10,26,10])
    const old=structuredClone(c.air)
    for(const h of ['Tunis','Gabes','Tripoli','Tripolitania'])delete old.axis.bases[h].aa
    assert.ok(air.validate(old))
    old.axis.bases.Gabes.aa=11
    assert.throws(()=>air.validate(old),/Invalid box anti-aircraft points/)
    if(group!==4)continue
    const roster=cw.squadrons.filter(q=>sites.includes(q.base))
    assert.deepEqual([total(roster,'qty'),total(roster,'ready')],[118,80])
    // Neither opening has an Italian-box bomber. Put the same Ju 88 in
    // Sicily in both to isolate permission from aircraft availability.
    axis.squadrons.find(q=>q.model===77).base='Sicily'
    c.phase='strategic-air'
    aside(c,'axis')
    air.begin(c)
    const offers=ids(c).filter(id=>id.startsWith('level.'))
    assert.deepEqual(offers.sort(),scenario==='the-long-retreat'?['level.0','level.1']:[])
    if(scenario==='the-last-chance')assert.throws(()=>air.act(c,'level.1'))
    else air.act(c,'level.1')
  }
})

test('Only the active commander sees sealed orders. Aircraft cannot fly twice and strikes pin live units.',()=>{
  const c=game(1,undefined,6)
  put(c,'target','cw','C4021')
  air.begin(c)
  const f=flight(c,'C4021','pin',o=>o.title.includes('Bomb troops'))
  assert.equal(c.effects.length,0)
  air.act(c,'sector.C4021')
  assert.ok(ids(c).every(id=>!id.startsWith(f.id+'.')))
  assert.throws(()=>air.act(c,f.id+'.pin.day.C4021'))
  finish(c,'axis')
  c.side='cw'
  air.begin(c)
  assert.ok(!air.summary(c).join(' ').includes(f.id+' '))
  finish(c,'cw')
  assert.deepEqual(c.effects,[{kind:'pin',amount:1,piece:'target'}])
  assert.equal(c.air.axis.sorties,f.count)
  assert.equal(c.air.axis.squadrons.find(q=>q.id===f.id).fuelled,12-f.count)
  assert.equal(c.air.axis.orders.length,0)
})

test('A storm blocks departure and arrival, sand also disrupts 20% of fitted aircraft',()=>{
  const c=game()
  put(c,'target','cw','C4021')
  c.view.weather={sandstorm:{sheets:['C']}}
  const q=c.air.axis.squadrons.find(q=>q.ready&&q.base.startsWith('C'))
  const ready=q.ready
  air.begin(c)
  assert.equal(q.ready,ready-Math.ceil(ready/5))
  assert.ok(!ids(c).includes('sector.C4021'))
  assert.throws(()=>air.act(c,'sector.C4021'))
})

test('The 1979 early Commonwealth correction, range and one flight per plane and turn are enforced',()=>{
  const c=game()
  c.side='cw'
  assert.equal(air.convoyPlanes(c).length,0,'41.0: only squadrons set aside fly strategic missions')
  for(const q of c.air.cw.squadrons)if(['Sunderland','Blenheim Mk. I'].includes(name(q)))q.assigned=c.turn
  const boats=air.convoyPlanes(c).find(o=>o.name==='Sunderland')
  assert.equal(boats.range,176)
  assert.equal(boats.reconRange,238)
  const bomber=air.convoyPlanes(c).find(o=>o.name==='Blenheim Mk. I')
  assert.equal(bomber.quantity,12)
  assert.throws(()=>air.flyConvoy(c,bomber.id,13))
  air.flyConvoy(c,bomber.id,5,2)
  assert.equal(air.convoyPlanes(c).find(o=>o.id===bomber.id).quantity,7,'39.16: the rest of the squadron may take another lane')
  assert.throws(()=>air.flyConvoy(c,bomber.id,8))
  air.flyConvoy(c,bomber.id,7)
  assert.ok(!air.convoyPlanes(c).some(o=>o.id===bomber.id))
  assert.throws(()=>air.flyConvoy(c,bomber.id,1))
  put(c,'axis','axis','C4020')
  air.act(c,'sector.C4020')
  assert.ok(!ids(c).some(id=>id.startsWith(bomber.id+'.')))
  assert.equal(c.air.cw.losses,2)
})

test('Flak uses d66, the corrected one-column-per-extra-dozen rule and weaker night fire',()=>{
  const c=game(1,undefined,6)
  assert.deepEqual(air.flak(c,1,12),{destroyed:1,aborted:1})
  assert.deepEqual(air.flak(c,1,24),{destroyed:2,aborted:2})
  assert.deepEqual(air.flak(c,1,36),{destroyed:2,aborted:2})
  assert.deepEqual(air.flak(c,1,48),{destroyed:3,aborted:3})
  assert.deepEqual(air.flak(c,1,12,false,true),{destroyed:0,aborted:0})
  assert.deepEqual(air.flak(c,37,36,true),{destroyed:3,aborted:0})
  assert.deepEqual(air.flak(c,37,1,false),{destroyed:1,aborted:0})
})

test('CAP engages before bombardment. Battle outcomes, recoveries and reports replay identically.',()=>{
  const run=()=>{
    const c=game(1,undefined,1)
    put(c,'troops','cw','C4021')
    const f=flight(c,'C4021','pin',o=>o.title.includes('Sparviero'))
    finish(c,'axis')
    c.side='cw'
    flight(c,'C4021','cap',o=>o.title.includes('Gladiator'))
    finish(c,'cw')
    assert.ok(c.air.cw.queue.length>0 || c.air.axis.losses>0)
    assert.ok(c.logs.some(x=>x.includes(f.id)))
    return c.air
  }
  assert.deepEqual(run(),run())
})

test('Strategic air availability has scenario limits and a raid only uses permitted aircraft',()=>{
  const c=game(2,'rommels-arrival',3)
  c.phase='strategic-air'
  aside(c,'axis')
  air.begin(c)
  air.act(c,'level.3')
  assert.deepEqual(c.air.axis.commitment.row,[100,100])
  const option=air.options(c).find(o=>o.id.includes('.base.'))
  assert.ok(option)
  air.act(c,option.id)
  assert.throws(()=>air.act(c,option.id))
  finish(c,'axis')
  finish(c,'cw')
  c.side='axis';c.turn++;air.begin(c)
  assert.ok(!ids(c).includes('level.3'))
})

test('Air reinforcement schedules, aircraft aliases and pilot arrivals run to the final turn',()=>{
  const c=game(1,'campaign-game')
  for(c.turn=1;c.turn<=111;c.turn++){
    for(c.phase of ['strategic-air','air','maintenance'])for(const side of ['axis','cw']){
      c.side=side
      air.begin(c)
      finish(c,side)
    }
    assert.ok(air.validate(c.air))
    if(c.turn===29)assert.ok(c.air.axis.squadrons.some(q=>q.pilots.includes(6)))
  }
  assert.ok(c.air.axis.squadrons.some(q=>name(q).includes('109G')))
  assert.ok(c.air.cw.squadrons.some(q=>name(q).includes('Tomahawk')))
})

test('A withdrawn squadron has twelve planes or more (34.86)',()=>{
  const c=game(1,'campaign-game')
  c.turn=3
  c.phase='air'
  c.side='cw'
  c.air=structuredClone(c.air)
  const fighters=c.air.cw.squadrons.filter(q=>/Hurricane|Gladiator/.test(name(q))&&q.qty)
  assert.ok(fighters.length>=2)
  const [small,full]=fighters
  Object.assign(small,{base:'E3613',qty:4,fuelled:0,armed:0,ready:0})
  Object.assign(full,{base:'E3613',qty:12,fuelled:0,armed:0,ready:0})
  for(const q of c.air.cw.squadrons)if(q!==small&&q!==full)q.base='D3714'
  air.begin(c)
  const left=id=>c.air.cw.squadrons.find(q=>q.id===id)?.qty??0
  assert.equal(left(full.id),0)
  assert.ok(left(small.id)>=4)
})


function inventory(c){
  c.map={hexes,edges}
  const state=()=>({dumps:{},units:{},pipe:{},trucks:[],dummies:[]})
  c.logistics={axis:state(),cw:state()}
}
// These controls use A7 alone at C4414. With Sidi Omar on the
// Commonwealth side the deployment fills that strip with A6 instead.
// Exchange their stations and any ground crews, keeping both rosters.
function stationA7(c){
  const a=c.air.axis
  const q=a.squadrons.find(q=>q.id==='A7')
  const strip='C4414',old=q.base
  const stationed=a.squadrons.filter(x=>x.base===strip)
  assert.equal(stationed.length,1)
  const move=(x,h)=>{
    x.base=h
    if(c.crews)c.view.pieces[x.crew].location.hex=h
  }
  move(stationed[0],old)
  move(q,strip)
  assert.ok(air.validate(c.air))
  return q
}
test('SGSU servicing, aircraft fuel consumption and bomb ammunition are separate, with first-stage refit barred',()=>{
  const c=game(1,undefined,6)
  inventory(c)
  put(c,'target','cw','C4021')
  const q=stationA7(c)
  const bin=c.logistics.axis.dumps[q.base]={fuel:100,ammo:100,stores:100,water:100}
  const order=flight(c,'C4021','pin',o=>o.id.startsWith(q.id+'.'))
  finish(c,'axis');finish(c,'cw')
  assert.equal(order.count,9)
  assert.deepEqual(bin,{fuel:100,ammo:100,stores:100,water:100})
  assert.equal(q.ready,3)
  c.stage++
  finish(c,'axis');finish(c,'cw')
  assert.deepEqual(bin,{fuel:90,ammo:91,stores:98,water:99}) // 9 planes with bombs, no gun fired (§50.2).
  assert.equal(q.ready,6) // Italian 6+2 means 33% refitted, round up.
  c.stage++
  finish(c,'axis');finish(c,'cw')
  assert.deepEqual(bin,{fuel:89,ammo:91,stores:97,water:98})
})
test('§54.12 a dummy dump is a target like any other until it is bombed',()=>{
  const c=game(1,undefined,6)
  inventory(c)
  c.logistics.cw.dummies=['C3920']
  air.begin(c)
  flight(c,'C3920','dump')
  finish(c,'axis');finish(c,'cw')
  assert.deepEqual(c.logistics.cw.dummies,[])
  assert.ok(c.logs.some(x=>x.includes('dummy dump revealed')),c.logs.join('\n'))
})
test('Airdropped stores are immediately available. A fuel airlift waits for distribution.',()=>{
  for(const kind of ['drop-stores','carry-fuel']){
    const c=game()
    inventory(c)
    c.side='cw'
    const h='C4131'
    put(c,'friendly','cw',h)
    const q=c.air.cw.squadrons.find(q=>q.model===32)
    const bin=c.logistics.cw.dumps[q.base]={fuel:1200,ammo:0,stores:500,water:0}
    const order=flight(c,h,kind,o=>o.id.startsWith(q.id+'.'))
    assert.equal(order.count,12)
    if(kind==='drop-stores'){
      assert.equal(bin.stores,380)
      assert.equal(order.cargo,120)
    }else{
      assert.equal(bin.fuel,240)
      assert.equal(order.cargo,960)
    }
    finish(c,'cw')
    const at=()=>c.logistics.cw.dumps[h]
    if(kind==='drop-stores')assert.equal(at().stores,120)
    else{
      assert.equal(at(),undefined)
      air.deliver(c)
      assert.equal(at().fuel,960)
      air.deliver(c)
      assert.equal(at().fuel,960)
    }
  }
})

test('Invalid aircraft, flight, inventory and recovery records fail save validation',()=>{
  const c=game()
  for(const edit of [
    a=>a.squadrons[0].qty=-1,a=>a.squadrons[0].fuelled=123,a=>a.squadrons[0].model=123,
    a=>a.orders.push({id:'A77',count:1}),a=>a.queue.push({id:'nobody',pilot:9}),
    a=>a.deliveries.push({good:'ammo',h:'C4020',amount:-5})
  ]){
    const copy=structuredClone(c.air)
    edit(copy.axis)
    assert.throws(()=>air.validate(copy))
  }
})


test('Every offered sector has a real mission, map availability excludes sealed aircraft, and forged flights fail',()=>{
  const c=game(1,undefined,3)
  put(c,'target','cw','C4021')
  put(c,'friendly','axis','C4017')
  const sectors=air.options(c).filter(o=>o.id.startsWith('sector.'))
  assert.ok(sectors.length)
  for(const sector of sectors){
    assert.ok(sector.section)
    air.act(c,sector.id)
    assert.ok(air.options(c).some(o=>o.id!=='back'&&o.section),sector.id)
    air.act(c,'back')
  }
  const f=flight(c,'C4021','pin',o=>o.id.startsWith('A7.'))
  const squad=c.air.axis.squadrons.find(q=>q.id===f.id)
  assert.ok(squad.ready>0)
  assert.equal(air.ready(c,squad),0)
  assert.ok(air.validate(c.air))
  for(const edit of [{cargo:1},{night:true},{h:'nowhere'},{count:0},{mission:'transfer'}]){
    const x=structuredClone(c.air)
    Object.assign(x.axis.orders[0],edit)
    assert.throws(()=>air.validate(x))
  }
})


test('Split the ready aircraft among destinations without assigning the reserve, pilot or supplies twice',()=>{
  const c=game()
  put(c,'first','cw','C4021')
  put(c,'second','cw','C4022')
  const q=c.air.axis.squadrons.find(q=>q.id==='A7')
  air.act(c,'sector.C4021')
  assert.ok(air.options(c).some(o=>o.section==='Flight size'&&o.id==='size.4'))
  air.act(c,'size.4')
  assert.ok(air.validate(structuredClone(c.air)))
  air.act(c,'A7.pin.day.C4021.4')
  assert.equal(air.ready(c,q),5)
  assert.equal(q.flying,4)
  const rest=flight(c,'C4022','pin',o=>o.id.startsWith('A7.'))
  assert.equal(rest.count,5)
  assert.equal(air.ready(c,q),0)
  assert.ok(air.validate(structuredClone(c.air)))
  const x=structuredClone(c.air)
  x.axis.orders[0].count=5
  assert.throws(()=>air.validate(x))
  finish(c,'axis');finish(c,'cw')
  assert.equal(q.flying,0)
  assert.equal(q.qty,12)
  assert.equal(q.fuelled,3)
  assert.equal(q.fuelDebt.length,9)
  assert.equal(q.armDebt,9)
  assert.equal(c.air.axis.sorties,9)
})

test('An enemy approach causes one emergency attempt per fuelled plane, including reserves, with pilots following survivors',()=>{
  const c=game(),a=c.air.axis
  const q=stationA7(c),h=q.base
  a.squadrons=[q]
  q.pilots=[4,2,1]
  const p=put(c,'enemy','cw','E3312'),before=structuredClone(c.view)
  p.location.hex='C4415'
  assert.equal(h,'C4414')
  let rolls=0
  c.roll=()=>++rolls%2?3:4
  air.emergency(c,before)
  const det=a.squadrons[1]
  assert.equal(rolls,12)
  assert.equal(q.qty,6)
  assert.equal(det.qty,6)
  assert.equal(det.ready,0)
  assert.equal(det.fuelled,0)
  assert.equal(det.armed,0)
  assert.notEqual(det.base,q.base)
  assert.deepEqual(q.pilots,[2])
  assert.deepEqual(det.pilots,[4,1])
  assert.ok(air.validate(c.air))
  const second=structuredClone(c.view)
  p.location.hex='C4413'
  air.emergency(c,second)
  assert.equal(rolls,12)
  p.location.hex=h
  air.emergency(c,second)
  assert.equal(q.qty,0)
  assert.equal(det.qty,6)
  assert.equal(a.losses,6)
  assert.equal(a.bases[h].capacity,0)
  assert.ok(air.validate(c.air))
})

test('Only the short-range Hurricane IID attack can strafe armor, with mixed losses applied against exact weapon entries',()=>{
  const c=game(4,'the-long-retreat',6)
  c.side='cw'
  const unit=put(c,'tank','axis','E3113')
  Object.assign(unit,{nation:'de',unit_type:'Tank Bn-Eq',weapons:[{weapon:'PzIIIH',points:4},{weapon:'PzII',points:2}]})
  put(c,'far','axis','C3110').weapons=unit.weapons
  Object.assign(c.view.pieces.far,{nation:'de',unit_type:'Tank Bn-Eq'})
  air.act(c,'sector.C3110')
  assert.ok(!ids(c).some(id=>id.includes('.strafe-armor.')))
  air.act(c,'back')
  air.act(c,'sector.E3113')
  const opts=air.options(c).filter(o=>o.id.includes('.strafe-armor.'))
  assert.ok(opts.length&&opts.every(o=>o.title.includes('Hurricane Mk. IID')))
  air.act(c,opts[0].id)
  finish(c,'cw')
  const losses=c.effects.filter(x=>x.kind==='weapon')
  assert.equal(losses.reduce((total,x)=>total+x.amount*(x.weapon==='PzIIIH'?4:2),0),18)
  assert.deepEqual(c.effects.at(-1),{kind:'dummy',hex:'E3113',side:'axis',amount:1})
})

test('Water pipeline strafing requires a result of at least two and disconnects the target',()=>{
  const c=game(1,undefined,6)
  inventory(c)
  c.logistics.cw.pipeline={C4021:true}
  flight(c,'C4021','strafe-pipe',x=>x.id.startsWith('A7.'))
  finish(c,'axis');finish(c,'cw')
  assert.equal(c.logistics.cw.pipeline.C4021,undefined)
  assert.ok(c.logs.some(x=>x.includes('pipeline destroyed')))
})


test('Returning crews divert when their field closes, or crash-land with no alternate in range',()=>{
  for(const isolated of [false,true]){
    const c=game(1,undefined,1)
    put(c,'target','cw','C4021')
    const q=c.air.axis.squadrons.find(q=>q.id==='A7')
    const a=c.air.axis
    a.squadrons=[q]
    flight(c,'C4021','pin',o=>o.id.startsWith('A7.'))
    for(const b of Object.values(a.bases))if(isolated||b.hex===q.base)b.capacity=0
    finish(c,'axis');finish(c,'cw')
    assert.equal(q.qty,3)
    assert.equal(q.ready,3)
    if(isolated){
      assert.equal(a.queue.length,9)
      assert.equal(a.losses,0)
      assert.ok(a.queue.every(x=>x.crash&&x.due===2))
      c.side='axis'
      c.stage=2
      air.begin(c)
      assert.equal(q.qty,12)
      assert.equal(q.ready,3)
    }else{
      const newGroup=a.squadrons.at(-1)
      assert.notEqual(q.base,newGroup.base)
      assert.equal(newGroup.ready,0)
      assert.equal(newGroup.qty,9)
      assert.ok(c.logs.some(x=>x.includes('diverted')))
    }
    assert.ok(air.validate(c.air))
  }
})

test('A city cannot lose more than one level to day and night missions in the same operations stage',()=>{
  const c=game(1,undefined,6)
  const target='C4321'
  c.map={hexes}
  put(c,'garrison','cw',target)
  air.act(c,'sector.'+target)
  assert.ok(!ids(c).some(x=>x.includes('.pin.')||x.includes('.strafe-')))
  const day=air.options(c).find(o=>o.id.includes('.fort.day.'))
  assert.ok(day)
  air.act(c,day.id)
  flight(c,target,'fort',o=>o.id.includes('.night.'))
  finish(c,'axis');finish(c,'cw')
  assert.deepEqual(c.effects.filter(x=>x.kind==='fortification'),[{kind:'fortification',amount:1,hex:target}])
  assert.ok(c.logs.some(x=>x.includes('already lost')))
})

test('Land engine receives exact armor losses, separate torpedo and bomb hits, and city damage',async()=>{
  const {Game,LandOrders}=await import('./land-runtime.mjs')
  for(const slug of ['the-long-retreat','grazianis-offensive']){
    const game=Game.combinedGame(slug,7n)
    try{
      LandOrders.deploy(game)
      for(let i=0;i<100;i++){
        const view=JSON.parse(game.view())
        if(view.support?.phase==='air')break
        const order=view.support?{campaign:'end'}:LandOrders.candidates(game,view)[0].order
        assert.ok(JSON.parse(game.apply(view.to_act,JSON.stringify(order))).ok)
      }
      const c=game.ctx({side:slug==='the-long-retreat'?'cw':'axis'})
      assert.equal(c.phase,'air')
      if(c.side==='cw'){
        loadDice(c,n=>n)
        const before=game.board.pieces['unit:de:i-5-pz-bn']
        const strength=(p,w)=>p.weapons.find(x=>x.weapon===w).points
        flight(c,'D2831','strafe-armor')
        finish(c,'cw')
        game.flush()
        const after=game.board.pieces[before.id]
        assert.equal(strength(before,'PzIIIH')-strength(after,'PzIIIH'),4)
        // The fifth point is one of the six Marders the hex starts with (63.48).
        assert.equal(after.toe,before.toe-4)
        assert.equal(game.board.pieces['unit:de:605-sp-pzjg-bn'].toe,5)
      }else{
        // Two flak groups. Each rolls two d66 pairs, destroys one
        // and aborts two on the 37+ column. Then use 66 for all strikes.
        let calls=0
        loadDice(c,n=>++calls<=14?1:n)
        for(const k of ['torpedo','fleet','fort'])flight(c,'E3613',k,o=>o.title.includes('Sparviero'))
        finish(c,'axis');finish(c,'cw')
        game.flush()
        assert.equal(game.board.pieces['ship:cw:airedale'].location,'eliminated')
        assert.equal(game.board.fortifications.E3613,2)
        assert.ok(game.report.some(e=>e.campaign?.includes('108 bomb pts, 36 torpedo pts')))
      }
      assert.ok(air.validate(c.air))
    }finally{game.free()}
  }
})


test('A combat air patrol intercepts an inbound formation once. A waypoint outside its zone avoids the encounter',()=>{
  function fly(detour){
    const c=game(1,undefined,1)
    stationA7(c)
    put(c,'target','cw','C4426')
    put(c,'route','cw','C4420')
    put(c,'bend','cw','C4720')
    put(c,'further','cw','C4623')
    for(const h of detour?['C4720','C4623']:[]){
      air.act(c,'sector.'+h)
      air.act(c,'via.'+h)
    }
    const order=flight(c,'C4426','pin',o=>o.id.startsWith('A7.'))
    assert.equal(order.via,detour?'C4720 C4623':undefined)
    assert.ok(air.validate(JSON.parse(JSON.stringify(c.air))))
    finish(c,'axis')
    c.side='cw'
    flight(c,'C4420','cap',o=>o.title.includes('Gladiator'))
    finish(c,'cw')
    assert.ok(air.validate(c.air))
    return c.logs.filter(x=>x.includes('intercepted flights to C4426'))
  }
  assert.equal(fly(false).length,1)
  assert.equal(fly(true).length,0)
})

test('D-capable planes can bomb and strafe the same target with one charge for the aircraft',()=>{
  const c=game(1,undefined,6)
  put(c,'target','cw','C4021')
  const f=flight(c,'C4021','pin',o=>o.id.startsWith('A7.')&&o.id.endsWith('.dual'))
  assert.equal(f.strafe,'strafe-infantry')
  finish(c,'axis');finish(c,'cw')
  assert.equal(c.air.axis.sorties,9)
  assert.deepEqual(c.effects.map(x=>x.kind),['pin','loss'])
  assert.equal(c.air.axis.squadrons.find(q=>q.id==='A7').fuelled,3)
})

test('Six permanent Malta locations use independent capacity, air defence and construction. African augmentation observes type limits.',()=>{
  const c=game(2,'rommels-arrival',3),a=c.air.cw
  const sites=Object.values(a.bases).filter(b=>b.hex.startsWith('M0'))
  assert.equal(sites.length,6)
  assert.equal(total(sites,'maximum'),28)
  assert.equal(total(sites,'capacity'),8)
  assert.equal(total(sites,'aa'),26)
  assert.ok(a.squadrons.filter(q=>q.base==='M0506').some(q=>name(q)==='Sunderland'))
  c.phase='strategic-air'
  aside(c,'axis')
  air.begin(c)
  air.act(c,'level.3')
  air.act(c,'A24.base.day.M0802')
  air.act(c,'A27.base.day.M0802')
  assert.equal(c.air.axis.orders[0].extra,12)
  assert.equal(c.air.axis.orders[1].extra,0)
  assert.ok(air.validate(c.air))
  finish(c,'axis');finish(c,'cw')
  assert.equal(a.bases.M0802.capacity,0)
  assert.equal(a.bases.M0704.capacity,6)
  c.phase='maintenance'
  finish(c,'cw')
  assert.equal(a.bases.M0802.capacity,0)
  c.turn++
  finish(c,'cw')
  assert.equal(a.bases.M0802.capacity,1)
  assert.equal(a.bases.M0704.capacity,6)
  c.phase='air'
  air.begin(c)
  const move=air.options(c).find(x=>x.id.startsWith('move.'))
  assert.ok(move)
  air.act(c,move.id)
  assert.throws(()=>air.act(c,move.id))
  const gun=air.options(c).find(x=>x.id.startsWith('aa.'))
  air.act(c,gun.id)
  assert.equal(total(sites,'aa'),26)
})

test('Crete has a four-stage Suez commitment, no African escort and one-stage Mediterranean postings',()=>{
  const c=game(3,'operation-crusader',3)
  c.map={hexes}
  c.turn=59;c.stage=1
  put(c,'objective','cw','C4409')
  air.begin(c)
  const a=c.air.axis,crete=a.squadrons.find(q=>q.base==='Crete'&&q.ready>0)
  const matching=()=>ids(c).filter(id=>id.startsWith(crete.id+'.pin.'))
  air.act(c,'sector.C4409')
  assert.equal(matching().length,0)
  air.act(c,'back')
  air.act(c,'suez')
  assert.throws(()=>air.act(c,'suez'))
  air.act(c,'sector.C4409')
  assert.ok(matching().length)
  air.act(c,matching()[0])
  air.act(c,'sector.C4409')
  assert.ok(!air.options(c).some(o=>o.id.includes('.escort.')&&/[A-E]\d{4} →/.test(o.detail)))
  finish(c,'axis');finish(c,'cw')
  for(let i=1;i<12;i++){
    c.turn=59+Math.floor(i/3)
    c.stage=i%3+1
    c.side='axis'
    air.begin(c)
    if(i===1){
      const post=air.options(c).find(x=>x.id.startsWith('post.'))
      assert.ok(post)
      air.act(c,post.id)
      const q=a.squadrons.find(q=>q.id===post.id.split('.')[1])
      assert.equal(air.ready(c,q),0)
    }
    finish(c,'axis');finish(c,'cw')
  }
  assert.equal(a.suez.used,4)
  assert.ok(air.validate(c.air))
})

test('A troop drop uses only trained troops, a recognized feature, a legal stack and a twelve-stage interval',()=>{
  const c=game(1,undefined,3)
  c.side='cw'
  const person=put(c,'sas','cw','C3926'),target='C4131'
  person.name='Special Air Service Bde';person.toe=4
  put(c,'regular','cw','C3926')
  put(c,'guard','cw',target)
  c.airLandable=()=>true
  c.map={hexes,edges:[]}
  air.act(c,'sector.'+target)
  assert.ok(!ids(c).some(id=>id.includes('airdrop')&&id.endsWith('regular')))
  c.airLandable=()=>false
  assert.ok(!ids(c).some(id=>id.includes('airdrop')))
  c.airLandable=()=>true
  air.act(c,'C2.airdrop.C4131.sas')
  assert.equal(c.air.cw.orders[0].count,4)
  finish(c,'cw')
  assert.deepEqual(c.effects,[{kind:'airdrop',piece:'sas',hex:target,amount:1}])
  air.act(c,'sector.'+target)
  assert.ok(!ids(c).some(id=>id.includes('airdrop')))
  c.turn+=4
  assert.ok(ids(c).some(id=>id.includes('airdrop')))
})

test('Native road and railway closures and a detached French Marine company airlift persist after load',async()=>{
  const {Game,LandOrders}=await import('./land-runtime.mjs')
  const g=Game.combinedGame('grazianis-offensive',7n)
  const apply=id=>{
    const v=JSON.parse(g.view()),result=JSON.parse(g.apply(v.to_act,JSON.stringify({campaign:id})))
    assert.ok(result.ok,JSON.stringify(result.illegal))
  }
  try{
    LandOrders.deploy(g)
    for(let i=0;i<100;i++){
      const v=JSON.parse(g.view()),side=v.to_act
      if(v.support?.phase==='air')break
      if(v.support)apply(v.support.commands.find(x=>x.id==='detach-T2'&&side==='cw')?.id||'end')
      else assert.ok(JSON.parse(g.apply(side,JSON.stringify(LandOrders.candidates(g,v)[0].order))).ok)
    }
    for(const kind of ['railroad','road']){
      for(const id of ['grid.D','grid.D31','sector.D3133'])apply(id)
      const pick=JSON.parse(g.view()).support.commands.find(x=>x.id.includes('.'+kind+'.'))
      assert.ok(pick)
      apply(pick.id)
    }
    apply('end')
    apply('sector.C4131')
    apply('C2.airlift.C4131.unit:cw:1-fr-mtr-marine')
    const saved=g.save()
    const loaded=Game.load(saved)
    try{
      assert.equal(loaded.save(),saved)
      const ctx=loaded.ctx()
      loadDice(ctx,n=>n)
      air.finish(ctx)
      loaded.flush()
      const v=loaded.board,p=v.pieces['unit:cw:1-fr-mtr-marine']
      assert.deepEqual(v.destroyed_roads,['D3133'])
      assert.deepEqual(v.destroyed_railroads,['D3133'])
      assert.equal(p.location.hex,'C4131')
      assert.equal(p.cp_spent,10)
    }finally{loaded.free()}
  }finally{g.free()}
})


test('Engineers pay at construction start, spend three rested stages on an airfield, and restore one level per repair',()=>{
  const c=game()
  c.phase='works'
  inventory(c)
  const h='C4122'
  const unit=put(c,'eng','axis',h)
  Object.assign(unit,{engineer:true,equivalent:'battalion',name:'Air engineers'})
  const depot=c.logistics.axis.dumps[h]={fuel:120,stores:220,water:50,ammo:0}
  c.view.weather='hot'
  c.worksAllowed=()=>true
  c.busy=['eng']
  assert.deepEqual(ids(c),[])
  c.busy=[]
  air.act(c,'airworks.field.eng')
  assert.deepEqual(depot,{fuel:70,stores:120,water:40,ammo:0})
  assert.deepEqual(air.builders(c),['eng'])
  assert.ok(air.validate(structuredClone(c.air)))
  const tick=(rests=true,pinned=false,done=true)=>{
    if(++c.stage>3){c.stage=1;c.turn++}
    c.view.workers_rested=rests?['eng']:[]
    air.completeWorks(c,c.view,pinned?['eng']:[])
    if(!done)return
    // The next construction segment opens (24.11).
    air.completeWorks(c,c.view,[],true)
  }
  tick(false)
  tick(true,true)
  tick()
  tick()
  assert.equal(c.air.axis.bases[h],undefined)
  tick(true,false,false)
  assert.equal(c.air.axis.bases[h],undefined)
  assert.ok(air.validate(structuredClone(c.air)))
  air.completeWorks(c,c.view,[],true)
  const base=c.air.axis.bases[h]
  assert.equal(base.capacity,6)
  assert.deepEqual(air.builders(c),[])
  base.capacity=3
  air.act(c,'airworks.repair.eng')
  tick()
  assert.equal(base.capacity,4)
  assert.deepEqual(depot,{fuel:60,stores:100,water:30,ammo:0})
  unit.equivalent='company'
  assert.ok(!ids(c).includes('airworks.basin.eng'))
  air.act(c,'airworks.water.eng')
  tick()
  assert.equal(base.second.capacity,1)
  assert.equal(base.second.water,true)
  unit.equivalent='battalion'
  air.act(c,'airworks.basin.eng')
  assert.equal(base.second.upgrading,true)
  tick();tick();tick()
  assert.equal(base.second.capacity,3)
  assert.equal(base.second.upgrading,undefined)
  assert.equal(base.capacity,4)
  assert.ok(air.validate(c.air))
})

test('A working ground crew suspends maintenance and flights and cancellation does not refund stores',()=>{
  const c=game()
  inventory(c)
  const q=c.air.axis.squadrons.find(q=>q.id==='A7'),a=c.air.axis,h=q.base
  a.squadrons=[q]
  a.bases[h].maximum=6
  a.bases[h].capacity=4
  c.phase='works'
  c.worksAllowed=()=>true
  const depot=c.logistics.axis.dumps[h]={fuel:100,ammo:100,stores:100,water:100}
  air.act(c,'airworks.repair.A7')
  assert.equal(air.ready(c,q),0)
  assert.deepEqual(air.builders(c),[])
  air.act(c,'airworks.cancel.A7.repair')
  assert.equal(air.ready(c,q),9)
  assert.equal(a.bases[h].capacity,4)
  assert.equal(depot.stores,80)
})

test('Malta assignments draw new aircraft from the current intake and genuine trained AA points only',async()=>{
  await import('./production-game.js')
  const c=game(1,'campaign-game')
  c.turn=3;c.stage=1;c.side='cw'
  c.production={cw:{stocks:[{id:'cw2',n:2,uid:1,hex:'E3613',ready:1}]}}
  const a=c.air.cw
  air.begin(c)
  const qty=total(a.squadrons,'qty')
  assert.equal(a.intake.quota,3)
  const order=ids(c).find(id=>id.startsWith('arrival.')&&id.endsWith('.3'))
  assert.ok(order)
  air.act(c,order)
  assert.ok(!ids(c).some(id=>id.startsWith('arrival.')))
  assert.equal(total(a.squadrons,'qty'),qty)
  air.act(c,'defend.1.M0802')
  assert.equal(a.aa,21)
  assert.equal(c.production.cw.stocks[0].n,1)
  assert.ok(!ids(c).some(id=>id.startsWith('defend.')))
  assert.ok(air.validate(c.air))
})

test('Older pooled-island saves retain aircraft and upgrade at the next strategic planning window',()=>{
  const c=game()
  const a=c.air.cw,quantity=total(a.squadrons,'qty')
  for(const q of a.squadrons)if(q.base.startsWith('M'))q.base='Malta'
  for(const h of Object.keys(a.bases))if(h.startsWith('M'))delete a.bases[h]
  a.bases.Malta={hex:'Malta',capacity:5,maximum:18,offmap:true,water:false}
  assert.ok(air.validate(c.air))
  c.phase='strategic-air'
  air.begin(c)
  assert.equal(a.bases.Malta,undefined)
  assert.equal(total(a.squadrons,'qty'),quantity)
  assert.ok(air.validate(c.air))
})


test('Workshop strikes neutralize exposed repair facilities, city repairs use the fortified level',()=>{
  for(const city of [false,true]){
    const c=game(1,undefined,6),h=city?'C4807':'C4021'
    inventory(c)
    c.view.repair_sites={cw:{[h]:city?'major':'temporary'}}
    if(city)c.view.fortifications={[h]:2}
    c.logistics.cw.temporarySites=['C4022','C4023']
    c.logistics.cw.removedSites=['C4023']
    assert.deepEqual(air.targets(c,'cw','workshop'),[h,'C4022'])
    flight(c,h,'workshop',o=>o.id.includes('.day.'))
    finish(c,'axis');finish(c,'cw')
    if(city){
      assert.deepEqual(c.effects,[{kind:'fortification',hex:h,amount:1}])
      assert.equal(air.artillery(c,'cw',h,'workshop',12),0)
      assert.equal(c.effects.length,1)
      assert.equal(c.logistics.cw.closedSites,undefined)
    }else{
      assert.deepEqual(c.logistics.cw.closedSites,[h])
      assert.deepEqual(air.targets(c,'cw','workshop'),['C4022'])
      assert.throws(()=>air.artillery(c,'cw',h,'workshop',12))
    }
    assert.equal(air.artillery(c,'cw','C4022','workshop',12),1)
    assert.ok(c.logistics.cw.closedSites.includes('C4022'))
    assert.ok(air.validate(JSON.parse(JSON.stringify(c.air))))
  }
})

test('Barrage attacks use printed columns, apply left shifts and share the stage limit for fortified works',()=>{
  const c=game(1,undefined,6),h='C4021'
  inventory(c)
  const base=c.air.cw.bases[h],q=c.air.cw.squadrons.find(x=>x.base===h)
  const before=q.qty
  c.view.fortifications={[h]:2}
  assert.ok(air.targets(c,'cw','base').includes(h))
  assert.equal(air.artillery(c,'cw',h,'fort',1,-1),0)
  assert.equal(air.artillery(c,'cw',h,'fort',1,1),0)
  assert.equal(air.artillery(c,'cw',h,'fort',1),1)
  assert.equal(air.artillery(c,'cw',h,'fort',1),0)
  assert.equal(air.artillery(c,'cw',h,'base',21),1)
  assert.equal(base.capacity,0)
  assert.ok(!air.targets(c,'cw','base').includes(h))
  assert.equal(q.qty,before-Math.floor(before/10))
  assert.equal(air.artillery(c,'cw',h,'road',1),1)
  assert.equal(air.artillery(c,'cw',h,'railroad',1),1)
  assert.deepEqual(c.effects.map(x=>x.kind),['fortification','road','railroad'])
  const dump=c.logistics.cw.dumps[h]={fuel:100,ammo:100,water:100,stores:100}
  assert.equal(air.artillery(c,'cw',h,'dump',21),10)
  assert.equal(dump.ammo,90)
  c.stage++
  assert.equal(air.artillery(c,'cw',h,'fort',1),1)
  assert.ok(air.validate(c.air))
})

test('Voluntary aborts can recall part of a flight, use the full bomb and fuel load and keep orders secret',()=>{
  for(const [condition,count,expected] of [['now',9,0],['now',4,60],['contact',9,108]]){
    const c=game(1,undefined,6)
    put(c,'troops','cw','C4021')
    flight(c,'C4021','pin',o=>o.id.startsWith('A16.'))
    air.act(c,'recall.0')
    assert.throws(()=>air.act(c,'abort.now.10'))
    air.act(c,'abort.'+condition+'.'+count)
    const forged=structuredClone(c.air)
    forged.axis.orders[0].abort.count=10
    assert.throws(()=>air.validate(forged))
    c.air=JSON.parse(JSON.stringify(c.air))
    assert.ok(air.validate(c.air))
    finish(c,'axis')
    c.side='cw'
    assert.ok(!ids(c).includes('recall.0'))
    assert.ok(!air.summary(c).join(' ').includes('recall'))
    finish(c,'cw')
    const q=c.air.axis.squadrons.find(q=>q.id==='A16')
    assert.deepEqual([q.fuelled,q.armed,q.armDebt,q.fuelDebt.length],[3,3,9,9])
    assert.equal(c.air.axis.sorties,9)
    if(!expected)assert.equal(c.effects.length,0)
    else assert.ok(c.logs.some(x=>x.includes(expected+' bomb points')))
  }
})

test('Against twelve hostile CAP a slower bomber needs three fighters, who cannot themselves withdraw',()=>{
  for(const screen of [false,true]){
    const c=game(1,undefined,6)
    put(c,'troops','cw','C4021')
    flight(c,'C4021','pin',o=>o.id.startsWith('A16.'))
    air.act(c,'recall.0')
    air.act(c,'abort.contact.9')
    if(screen){
      flight(c,'C4021','escort',o=>o.id.startsWith('A7.'))
      air.act(c,'recall.1')
      air.act(c,'abort.contact.9')
    }
    finish(c,'axis');c.side='cw'
    flight(c,'C4021','cap',o=>o.id.startsWith('C9.'))
    assert.ok(!ids(c).includes('recall.0'))
    finish(c,'cw')
    assert.ok(c.logs.some(x=>x.includes((screen?9:0)+' of 9 recalled')))
    if(screen)assert.ok(c.logs.some(x=>x.includes('6 of 9 recalled')))
    assert.equal(c.effects.length,screen?0:1)
  }
})

test('Two defensive patrols that avoid combat cancel the missions over the hex (45.14)',()=>{
  for(const both of [true,false]){
    const c=game(1,undefined,6)
    put(c,'troops','cw','C4021')
    flight(c,'C4021','pin',o=>o.id.startsWith('A16.'))
    flight(c,'C4021','escort',o=>o.id.startsWith('A7.'))
    air.act(c,'recall.1')
    air.act(c,'abort.contact.9')
    finish(c,'axis');c.side='cw'
    flight(c,'C4021','escort',o=>o.id.startsWith('C9.'))
    if(both){
      air.act(c,'recall.0')
      air.act(c,ids(c).find(id=>id.startsWith('abort.contact.')))
    }
    finish(c,'cw')
    assert.equal(c.logs.some(x=>x.includes('§45.14')),both)
    assert.equal(c.logs.some(x=>x.includes('bomb points')),!both)
    assert.ok(air.validate(c.air))
  }
})

test('A target class, dropped tanks and held flak fire are sealed orders of their owner (41.31, 45.7, 46.27)',()=>{
  const c=game(1,undefined,6)
  put(c,'troops','cw','C4021')
  flight(c,'C4021','pin',o=>o.id.startsWith('A16.'))
  assert.deepEqual(ids(c).filter(id=>id.startsWith('aim.')),['aim.0.infantry','aim.0.armor','aim.0.gun'])
  air.act(c,'aim.0.gun')
  assert.equal(c.air.axis.orders[0].aim,'gun')
  assert.ok(!ids(c).includes('aim.0.gun'))
  c.air=JSON.parse(JSON.stringify(c.air))
  assert.ok(air.validate(c.air))
  const forged=structuredClone(c.air)
  forged.axis.orders[0].aim='fleet'
  assert.throws(()=>air.validate(forged))
  forged.axis.orders[0].aim='gun'
  forged.axis.orders[0].jettison=true
  assert.throws(()=>air.validate(forged))
  put(c,'guns','axis','C4030')
  Object.assign(c.view.pieces.guns,{nation:'de',unit_type:'Heavy Anti-air Bn-Eq',weapons:[{weapon:'88mm',points:4}],toe:4})
  air.act(c,'aa.hold')
  assert.ok(c.air.axis.holdFire&&ids(c).includes('aa.fire'))
  finish(c,'axis');c.side='cw'
  assert.ok(!ids(c).some(id=>id.startsWith('aim.')||id==='aa.fire'))
  finish(c,'cw')
  assert.ok(!c.air.axis.holdFire)
})

test('A partial cargo recall returns stores to origin and lands only the balance',()=>{
  const c=game()
  inventory(c)
  c.side='cw'
  const h='C4131',q=c.air.cw.squadrons.find(q=>q.model===32)
  put(c,'friendly','cw',h)
  const bin=c.logistics.cw.dumps[q.base]={fuel:1200,ammo:0,stores:500,water:0}
  flight(c,h,'drop-stores',o=>o.id.startsWith(q.id+'.'))
  air.act(c,'recall.0')
  air.act(c,'abort.now.7')
  finish(c,'cw')
  assert.equal(bin.stores,450)
  assert.equal(c.logistics.cw.dumps[h].stores,50)
  assert.ok(air.validate(c.air))
})

test('Pilot reassignments skip this stage or strategic phase, conversions require three stages, and saves preserve the wait',()=>{
  for(const [phase,to,wait] of [['air','A8',1],['strategic-air','A8',0],['air','A1',3]]){
    const c=phase==='strategic-air'?game(2,'rommels-arrival'):game()
    c.phase=phase
    const start=c.air.start
    const squad=id=>c.air.axis.squadrons.find(q=>q.id===id)
    const count=id=>squad(id).pilots.filter(x=>x===3).length
    const before=count(to)
    assert.equal(count('A7'),1)
    air.act(c,'pilots');air.act(c,'pilot.A7.3')
    assert.ok(air.validate(c.air))
    assert.ok(!ids(c).includes('post.A16'))
    assert.ok(!ids(c).includes('post.A7'))
    air.act(c,'post.'+to)
    assert.equal(count('A7'),0)
    assert.equal(count(to),before)
    assert.equal(c.air.axis.training[0].due,start+wait)
    const forged=structuredClone(c.air)
    forged.axis.training[0].to='A16'
    assert.throws(()=>air.validate(forged))
    c.air=JSON.parse(JSON.stringify(c.air))
    assert.ok(air.validate(c.air))
    finish(c,'axis');finish(c,'cw')
    for(let i=wait?1:0;i<=wait;i++){
      c.stage=(start-1+i)%3+1
      c.turn=Math.floor((start-1+i)/3)+1
      c.phase='air';c.side='axis';air.begin(c)
      assert.equal(count(to),before+Number(i===wait))
    }
    assert.equal(c.air.axis.training.length,0)
    assert.ok(air.validate(c.air))
  }
})

test('§§41.34 and 44.21 land support attacks ships at Valletta, the strategic raid does not',()=>{
  const c=game(2,'rommels-arrival')
  c.view.pieces['ship:cw:valiant']={id:'ship:cw:valiant',side:'cw',kind:'ship',location:{port:'valletta'},toe:0,unit_type:'Warship'}
  c.view.fleet={'ship:cw:valiant':{guns:6,aa:12}}
  assert.ok(ids(c).includes('sector.M0805'))
  const o=flight(c,'M0805','fleet')
  assert.equal(o.h,'M0805')
  finish(c,'axis')
  finish(c,'cw')
  assert.ok(c.logs.some(x=>/bomb pts, .*gun points lost/.test(x)))
  const raid=game(2,'rommels-arrival')
  Object.assign(raid.view,{pieces:c.view.pieces,fleet:c.view.fleet})
  raid.phase='strategic-air'
  aside(raid,'axis')
  for(let i=0;i<4;i++){
    const list=air.options(raid)
    assert.ok(!list.some(x=>/\.(fleet|torpedo)\./.test(x.id)))
    const next=list.find(x=>/raid|level|commit/i.test(x.id))
    if(!next)break
    air.act(raid,next.id)
  }
  delete c.view.pieces['ship:cw:valiant']
  const none=game(2,'rommels-arrival')
  assert.ok(!ids(none).includes('sector.M0805')||(air.act(none,'sector.M0805'),!ids(none).some(x=>/\.fleet\./.test(x))))
})

test('Squadrons are set aside for strategic missions before the roll for Malta and stay there for the game turn',()=>{
  const c=game(2,'rommels-arrival',3)
  c.phase='air-plan'
  for(const side of ['axis','cw']){c.side=side;air.begin(c)}
  c.side='axis'
  assert.ok(!ids(c).some(id=>id.startsWith('level.')))
  air.act(c,'assign.home')
  const home=c.air.axis.squadrons.filter(q=>q.assigned===c.turn)
  assert.ok(home.length>1&&home.every(q=>['Italy','Sicily'].includes(q.base)))
  assert.ok(air.validate(c.air))
  const back=home[0].id
  air.act(c,'release.'+back)
  assert.equal(c.air.axis.squadrons.find(q=>q.id===back).assigned,undefined)
  finish(c,'axis');finish(c,'cw')
  assert.equal(c.air.axis.sorties,0)
  c.phase='strategic-air';c.side='axis';air.begin(c)
  air.act(c,'level.3')
  const raids=air.options(c).filter(o=>o.id.includes('.base.')).map(o=>o.id.split('.')[0])
  assert.ok(raids.length&&raids.some(id=>home.some(q=>q.id===id)))
  c.phase='air';air.begin(c)
  put(c,'target','cw','C4021')
  air.act(c,'sector.C4021')
  assert.ok(!ids(c).some(id=>home.some(q=>q.id!==back&&id.startsWith(q.id+'.'))))
})

test('The extra planes for Malta are a share of those in play, also when none of these is ready',()=>{
  const c=game(3,'operation-crusader',3)
  c.phase='strategic-air'
  for(const q of c.air.axis.squadrons)if(['Italy','Sicily'].includes(q.base))q.ready=0
  air.begin(c)
  air.act(c,'level.3')
  const [real,extra]=c.air.axis.commitment.row,sent={}
  assert.ok(extra>0)
  for(let o;o=air.options(c).find(o=>o.id.includes('.base.'));)air.act(c,o.id)
  for(const o of c.air.axis.orders){
    const q=c.air.axis.squadrons.find(q=>q.id===o.id),key=q.model+q.nation
    assert.equal(o.count,0)
    sent[key]=(sent[key]||0)+o.extra
    assert.notEqual(q.strategic,c.turn)
  }
  assert.ok(Object.keys(sent).length)
  for(const [key,n] of Object.entries(sent)){
    const own=c.air.axis.squadrons.filter(q=>['Italy','Sicily'].includes(q.base)&&q.model+q.nation===key)
    assert.equal(n,Math.floor(total(own,'qty')*extra/100))
  }
  assert.ok(air.validate(c.air))
  finish(c,'axis');finish(c,'cw')
  assert.equal(c.air.axis.losses,0)
})

test('A storm of the last operations stage does not ground the strategic missions',()=>{
  const c=game()
  c.side='cw';c.phase='convoys';aside(c,'cw')
  const all=air.convoyPlanes(c).length
  c.view.weather={sandstorm:{sheets:['A','B','C','D','E']}}
  assert.equal(air.convoyPlanes(c).length,all)
})

test('Supplies are dropped on open ground beside a feature, also in an empty hex, never on a city (42.43, 42.46)',()=>{
  const c=game()
  inventory(c)
  c.side='cw'
  const q=c.air.cw.squadrons.find(q=>q.model===32)
  c.logistics.cw.dumps[q.base]={fuel:1200,ammo:0,stores:500,water:0}
  const city='C4321'
  assert.equal(hexes.find(h=>h.id===city).terrain,'major-city')
  put(c,'garrison','cw',city)
  const drops=h=>{
    air.act(c,'sector.'+h)
    const open=ids(c).some(id=>id.startsWith(q.id+'.drop-stores.'))
    air.act(c,'back')
    return open
  }
  assert.ok(!drops(city))
  assert.ok(drops('C4131'))
  put(c,'enemy','axis','C4131')
  assert.ok(!drops('C4131'))
})

test('Fighters without ammunition may escort but not strafe, and it is marked in the order (37.17, 38.43)',()=>{
  const c=game(1,undefined,6)
  put(c,'troops','cw','C4021')
  const q=c.air.axis.squadrons.find(q=>q.id==='A7')
  q.armed=0
  const order=flight(c,'C4021','escort',o=>o.id.startsWith('A7.'))
  assert.equal(order.bare,order.count)
  assert.ok(!ids(c).some(id=>id.startsWith('A7.strafe')))
  c.air=JSON.parse(JSON.stringify(c.air))
  assert.ok(air.validate(c.air))
  const forged=structuredClone(c.air)
  forged.axis.orders[0].bare=order.count+1
  assert.throws(()=>air.validate(forged))
  finish(c,'axis');finish(c,'cw')
  assert.ok(!c.air.axis.orders.length)
})

test('§§37.13, 40.32 the counters go down before a scramble is decided, and it may stay on the ground',()=>{
  const ready=()=>{
    const c=game(1,undefined,1)
    air.begin(c)
    const near=c.air.axis.squadrons.find(q=>{
      if(SimData.aircraft.aircraft[q.model].class!=='fighter'||!q.ready||!/^[A-E]/.test(q.base))return false
      c.side='cw';air.act(c,'sector.'+q.base)
      const reach=ids(c).some(id=>id.includes('.cap.'))
      c.air.cw.target=null;c.side='axis'
      return reach
    })
    const f=flight(c,near.base,'scramble',o=>o.id.startsWith(near.id+'.'))
    finish(c,'axis')
    c.side='cw';air.begin(c)
    flight(c,near.base,'cap')
    finish(c,'cw')
    assert.equal(c.air.placed,true)
    assert.equal(c.air.axis.orders.length,1)
    assert.ok(c.logs.some(x=>x.startsWith(near.base+' · Commonwealth counters · fighter')),c.logs.join('\n'))
    assert.ok(!c.logs.some(x=>x.includes('Axis counters')))
    c.phase='scramble';c.side='axis';c.lastSide=true
    air.begin(c)
    assert.ok(air.summary(c).some(x=>x==='Commonwealth counters · '+near.base+' fighter'))
    return {c,f,near}
  }
  const stay=ready()
  assert.deepEqual(ids(stay.c).filter(x=>x.startsWith('scramble.'+stay.f.id)).sort(),
    ['scramble.'+stay.f.id+'.'+stay.near.base,'scramble.'+stay.f.id+'.stay'].sort())
  const fuel=stay.c.air.axis.squadrons.find(q=>q.id===stay.f.id).fuelled
  air.act(stay.c,'scramble.'+stay.f.id+'.stay');air.finish(stay.c)
  const kept=stay.c.air.axis.squadrons.find(q=>q.id===stay.f.id)
  assert.deepEqual([kept.fuelled,kept.flying,stay.c.air.placed],[fuel,0,undefined])
  const go=ready()
  air.act(go.c,'scramble.'+go.f.id+'.'+go.near.base);air.finish(go.c)
  assert.equal(go.c.air.joined,true)
  settle(go.c)
  assert.ok(go.c.logs.some(x=>x.includes(go.f.id+' scramble')),go.c.logs.join('\n'))
  assert.equal(go.c.air.axis.orders.length,0)
})

test('§§35.12, 35.17 planes are refitted by the ground support unit where they stand, and not without one',()=>{
  const refit=(...ids)=>{
    const c=game(1,undefined,3)
    c.crews=true
    c.air=air.create(c)
    for(const e of c.effects.filter(e=>e.kind==='ground-support'))
      c.view.pieces[e.piece]={side:e.side,id:e.piece,kind:'ground-support',location:{hex:e.hex},toe:0,cpa:String(e.cpa),cp_spent:0}
    inventory(c)
    const q=stationA7(c),mate=c.air.axis.squadrons.find(q=>q.id==='A8')
    mate.base=c.view.pieces[mate.crew].location.hex=q.base
    Object.assign(c.air.axis.bases[q.base],{maximum:2,capacity:2})
    c.logistics.axis.dumps[q.base]={fuel:900,ammo:900,stores:900,water:900}
    for(const x of [q,mate])Object.assign(x,{ready:3,qty:12})
    for(const x of [q,mate].filter(x=>ids.includes(x.id)))c.view.pieces[x.crew].location.hex='C0101'
    c.stage++
    finish(c,'axis');finish(c,'cw')
    return q.ready
  }
  assert.equal(refit(),8) // Italian 3+2 refits half of nine.
  assert.equal(refit('A7'),5) // 3+2+1 refits 40% of the three that the unit of A8 has room for.
  assert.equal(refit('A7','A8'),3)
})

test('§42.37 a camel unit is not flown, infantry on foot is',()=>{
  const c=game()
  inventory(c)
  c.side='cw'
  c.airLandable=()=>true
  const q=c.air.cw.squadrons.find(q=>q.model===32)
  c.logistics.cw.dumps[q.base]={fuel:1200,ammo:0,stores:500,water:0}
  Object.assign(put(c,'foot','cw',q.base),{name:'1 Foot',weapons:[],motorised:0,cp_spent:0,carriable:''})
  Object.assign(put(c,'camels','cw',q.base),{name:'1 Camel Coy',unit_type:'Camel Recce Coy',weapons:[],motorised:0,cp_spent:0,carriable:''})
  air.act(c,'sector.C4131')
  const cargo=ids(c).filter(id=>id.includes('airlift'))
  assert.ok(cargo.some(id=>id.endsWith('.foot')),cargo.join(' ')||ids(c).join(' '))
  assert.ok(!cargo.some(id=>id.endsWith('.camels')))
})

test('§§42.32, 42.33 transports that stay where they land fly twice as far and stand there afterwards',()=>{
  const c=game()
  inventory(c)
  c.side='cw'
  const q=c.air.cw.squadrons.find(q=>q.model===32)
  c.logistics.cw.dumps[q.base]={fuel:1200,ammo:0,stores:500,water:0}
  const all=total(c.air.cw.squadrons.filter(x=>x.model===32),'qty')
  air.begin(c)
  const trips=h=>{if(!ids(c).includes('sector.'+h))return [];air.act(c,'sector.'+h);return air.options(c).filter(o=>o.id.startsWith(q.id+'.carry-fuel.')).map(o=>o.id)}
  const free=Object.keys(c.air.cw.bases).filter(h=>/^[A-E]/.test(h)&&h!==q.base)
  const list=free.map(h=>[h,trips(h)])
  assert.ok(list.some(([,x])=>x.some(id=>id.endsWith('.stay'))),JSON.stringify(list))
  assert.ok(list.every(([,x])=>x.every(id=>!id.endsWith('.stay'))||x.length))
  const [h,ways]=list.find(([,x])=>x.some(id=>id.endsWith('.stay')))
  trips(h)
  air.act(c,ways.find(id=>id.endsWith('.stay')))
  const order=c.air.cw.orders.at(-1)
  assert.equal(order.stay,true)
  assert.ok(air.validate(structuredClone(c.air)))
  c.air.axis.orders=[]
  finish(c,'cw')
  assert.equal(total(c.air.cw.squadrons.filter(x=>x.base===h&&x.model===32),'qty'),order.count)
  assert.equal(total(c.air.cw.squadrons.filter(x=>x.model===32),'qty'),all)
  assert.ok(c.logs.some(x=>x.includes('stay at '+h)),c.logs.join('\n'))
  assert.ok(c.logs.some(x=>x.includes('fuel awaiting distribution')))
})

test('§42.24 the owner may misstate a unit by two points to enemy reconnaissance, and only for this flight',()=>{
  const h='C4021'
  const scouted=()=>{
    const c=game(1,undefined,6)
    put(c,'target','cw',h)
    c.view.pieces.target.name='Target'
    air.begin(c)
    flight(c,h,'recon')
    finish(c,'axis')
    c.side='cw';air.begin(c)
    finish(c,'cw')
    assert.equal(c.air.placed,true)
    c.phase='scramble';c.side='cw';c.lastSide=true
    return c
  }
  const c=scouted()
  assert.deepEqual(ids(c).filter(x=>x.startsWith('state.')),['state.target.-2','state.target.-1','state.target.1','state.target.2'])
  air.act(c,'state.target.-2')
  assert.equal(ids(c).filter(x=>x.startsWith('state.')).length,0)
  assert.ok(air.validate(structuredClone(c.air)))
  air.finish(c)
  assert.ok(c.logs.some(x=>x.includes('Infantry Bn-Eq 4 (§42.27)')),c.logs.join('\n'))
  assert.deepEqual([c.air.cw.stated,c.air.cw.scouted],[undefined,undefined])
  const plain=scouted()
  air.finish(plain)
  assert.ok(plain.logs.some(x=>x.includes('Infantry Bn-Eq 6 (§42.27)')))
})
test('§§63.3 and 63.33 before El Alamein the Commonwealth has airfields at Dekheila and Idku, and the Albacores stand at Dekheila',t=>{
  const g=Game.combinedGame('the-last-chance',7n)
  t.after(()=>g.free())
  LandOrders.deploy(g)
  const {cw}=g.state.air
  for(const h of ['E3512','E3817'])assert.equal(cw.bases[h].maximum,6)
  assert.equal(cw.squadrons.filter(q=>q.base==='E3512').reduce((n,q)=>n+q.qty,0),24)
})
