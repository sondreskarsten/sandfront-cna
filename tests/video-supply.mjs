import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import '../land-runtime.mjs'

const {SandLogistics:L,SandConvoys:C,SandAir:A,SimData}=globalThis
const mapPart=id=>JSON.parse(readFileSync(new URL('../vendor/cna/data/map/'+id+'.json',import.meta.url)))[id]
const map={hexes:mapPart('hexes'),edges:mapPart('hexsides'),places:mapPart('places')}
const chart=id=>SimData.tables_01.tables.find(t=>t.id===id)
const hex='C3919'

// Isolated native support module. No land turn is advanced by these cases.
// The dice, stock and single infantry unit are controlled inputs.
function context(pieces={},side='axis',turn=1) {
  const changes=[],messages=[]
  const c={turn,side,stage:1,group:1,scenario:'campaign-game',phase:'stores',map,
    view:{pieces,weather:'normal',zoc:{}},changes,messages,roll:()=>2,
    effect:e=>changes.push(e),emit:m=>messages.push(m)}
  c.logistics=L.create(c)
  for(const army of ['axis','cw'])Object.assign(c.logistics[army],{trucks:[],dumps:{},dummies:[]})
  return c
}
function order(module,c,id){
  assert.ok(module.options(c).some(x=>x.id===id),'Unavailable order '+id)
  module.act(c,id)
}
function budget(c){L.begin(c);L.finish(c)}

test('2:03:28–2:05:16 | full and half rations, six consecutive missed turns, replenishment', ()=>{
  const unit={id:'i',name:'Infantry',unit_type:'Infantry Bn-Eq',nation:'it',kind:'combat',
    equivalent:'battalion',location:{hex},toe:25,cp_spent:0,cpa:'10',side:'axis'}
  const c=context({i:unit})
  const stock=L.deposit(c,hex,{stores:100})
  L.begin(c)
  assert.throws(()=>L.act(c,'half-'+hex))
  L.finish(c)
  assert.equal(stock.stores,0)
  assert.equal(c.logistics.axis.units.i.short,0)
  c.turn++
  stock.stores=50
  L.begin(c)
  order(L,c,'half-'+hex)
  L.finish(c)
  assert.equal(stock.stores,0)
  assert.ok(L.restrictions(c,['i']).noEnemyZoc)
  assert.ok(L.restrictions(c,['i']).noExcess)
  for(let missed=1;missed<=6;missed++){
    c.turn++
    c.changes.length=0
    budget(c)
    assert.equal(c.logistics.axis.units.i.short,missed)
    assert.equal(c.changes.filter(e=>e.kind==='cohesion').length,1)
    const expected=missed%2===0 ? Math.round(unit.toe*missed/100) : 0
    const lost=c.changes.filter(e=>e.kind==='loss').reduce((n,e)=>n+e.amount,0)
    assert.equal(lost,expected,'Short turn '+missed)
    unit.toe-=lost // Apply the effect to this controlled board before the next week.
  }
  c.turn++
  stock.stores=unit.toe*4
  budget(c)
  assert.equal(c.logistics.axis.units.i.short,0)
  assert.equal(stock.stores,0)
})

test('2:05:31–2:06:23 | whole losses are taken first at stores and again on the remaining hot-stage stock',()=>{
  for(const [side,turn,weekly,hot] of [['cw',46,91,87],['cw',47,94,90],['axis',1,94,90]]){
    const c=context({},side,turn)
    const stock=L.deposit(c,hex,{fuel:100,water:100,ammo:1})
    budget(c)
    assert.deepEqual([stock.fuel,stock.water],[weekly,weekly])
    c.phase='logistics'
    c.view.weather='hot'
    budget(c)
    assert.deepEqual([stock.fuel,stock.water,stock.ammo],[hot,hot,1])
    budget(c)
    assert.equal(stock.water,hot,'no repeated evaporation for re-opening a stage')
    c.stage=2
    budget(c)
    assert.equal(stock.fuel,hot-Math.floor(hot*0.05))
  }
})

test('1:55:06–1:58:37 | September lift, legal lanes and weighted cargo across the opening and next shipment',()=>{
  const c=context()
  c.phase='convoys'
  c.convoys=C.create(c)
  C.begin(c)
  assert.equal(chart('56.18').rows.length,6)
  assert.deepEqual(C.lanes(c).map(l=>l.lane),[2,3,6])
  assert.equal(chart('54.5').tons['ammunition point'],4)
  assert.equal(chart('54.5').tons['fuel point'],1/8)
  for(const t of [1,2]){
    const p=c.convoys.scheduled[t]
    assert.deepEqual([p.rate,p.die,p.tons],['B',2,7000+1500*2])
  }
  order(C,c,'dispatch-1-front')
  order(C,c,'dispatch-2-rear')
  C.finish(c)
  assert.equal(c.convoys.scheduled[2].sealed,true)
  assert.ok(c.convoys.sailing.length>0)
  c.phase='arrivals'
  C.begin(c)
  const stock=c.logistics.axis.dumps.C4807
  const mass=stock.ammo*4+stock.fuel/8+stock.stores
  const port=c.convoys.ports.find(p=>p.name==='Tobruk')
  assert.equal(port.used,24*mass,'port measure uses 24 units per ton')
  assert.ok(mass>0 && mass<=10000)
})

test('1:59:45–2:02:40 | four Sunderlands miss at 41, locate at 32, and cannot attack before lane assignment',()=>{
  const c=context()
  c.phase='convoys'
  c.convoys=C.create(c)
  c.air=A.create(c)
  for(const side of ['axis','cw'])for(const q of c.air[side].squadrons)q.assigned=1
  C.begin(c)
  order(C,c,'dispatch-1-front')
  C.finish(c)
  c.side='cw'
  C.begin(c)
  assert.equal(C.airDistance('C4807',6),21+38)
  const search=C.options(c).find(x=>x.id.startsWith('recon-6-')&&x.id.endsWith('-8')&&x.detail.includes('Sunderland'))
  assert.ok(search)
  const squadron=c.air.cw.squadrons.find(x=>search.id==='recon-6-'+x.id+'-8')
  assert.ok(squadron)
  Object.assign(squadron,{qty:4,ready:4,armed:4,fuelled:4})
  assert.equal(chart('42.53').success[3],32)
  for(const [a,b,result] of [[4,1,'missed'],[3,2,'small'],[3,3,'missed']]){
    const pair=[a,b]
    const r={...c,convoys:structuredClone(c.convoys),air:structuredClone(c.air),roll:()=>pair.shift()??1}
    const id='recon-6-'+squadron.id+'-4'
    order(C,r,id)
    assert.equal(r.convoys.reports[6],result)
    assert.equal(pair.length,0)
    assert.ok(c.messages.some(s=>s.includes((10*a+b)+' vs 32')&&s.includes(result)))
    assert.ok(!C.options(r).some(opt=>opt.id.startsWith('strike-')))
    C.finish(r)
    r.phase='lanes'
    r.side='axis'
    C.begin(r)
    C.finish(r)
    r.side='cw'
    C.begin(r)
    assert.equal(C.options(r).some(o=>o.id==='strike-all-6'),result==='small')
    if(result==='small'){
      order(C,r,'strike-all-6')
      C.finish(r)
      assert.ok(r.air.cw.sorties>4)
    }
  }
})

const foot=(h,changes={})=>({id:'i',name:'Infantry',unit_type:'Infantry Bn-Eq',
  kind:'combat',nation:'it',side:'axis',equivalent:'battalion',location:{hex:h},toe:4,
  cp_spent:0,cpa:'10',...changes})
function field(h,rolls=[],changes={}){
  const c=context({i:foot(h,changes)})
  c.phase='logistics'
  c.roll=()=>rolls.shift()??2
  L.begin(c)
  return c
}
const offers=(c,id)=>L.options(c).some(x=>x.id===id)

test('2:20–2:25 | B3406 and Fort Capuzzo have distinct yields and second-die thresholds',()=>{
  for(const [h,kind,yields,threshold] of [
    ['B3406','bir',[50,100,150,200,300,400],4],
    ['C4020','village',[100,150,200,300,350,500],5]
  ]){
    assert.equal(map.places.find(x=>x.hex===h).kind,kind)
    assert.equal(map.hexes.find(x=>x.id===h).settlement,kind)
    for(const [i,water] of yields.entries()){
      for(const reroll of [1,2]){
        const rolls=[i+1,reroll],c=field(h,rolls)
        order(L,c,'draw-'+h)
        const second=i+1>=threshold
        assert.equal(rolls.length,second?0:1)
        assert.equal(c.logistics.axis.dumps[h].water,water)
        assert.equal(!!c.logistics.wells[h].depleted,second&&reroll===1)
        assert.ok(!offers(c,'draw-'+h))
        assert.deepEqual(c.changes,[],'§6.3 makes organization draws free')
      }
    }
  }
})

test('2:24:56–2:25:13 | concealed dry wells, discovery and rain only on the affected sheet',()=>{
  const h='B3406',c=field(h,[6,1])
  order(L,c,'draw-'+h)
  assert.equal(c.logistics.wells[h].secretDry,'axis')
  assert.ok(L.summary(c).some(x=>x.includes('B3406 dry')))
  // Model the instant after ownership changes. No combat is being resolved here.
  c.side='cw'
  c.stage=2
  c.view.pieces={b:foot(h,{id:'b',side:'cw',nation:'cw'})}
  c.view.weather={rainstorm:{sheets:['C']}}
  L.begin(c)
  assert.ok(c.logistics.wells[h].depleted)
  assert.ok(!L.summary(c).some(x=>x.includes('B3406 dry')))
  // The captured 400 points remain stock even while the well itself is dry.
  const captured=L.available(c,h,'water')
  assert.equal(captured,400)
  order(L,c,'draw-'+h)
  assert.match(c.messages.at(-1),/depleted/)
  assert.ok(L.summary(c).some(x=>x.includes('B3406 dry')))
  assert.equal(L.available(c,h,'water'),captured)
  c.stage=3
  c.view.weather={rainstorm:{sheets:['B']}}
  L.begin(c)
  assert.equal(c.logistics.wells[h].depleted,false)
  order(L,c,'draw-'+h)
  assert.equal(L.available(c,h,'water'),captured+100)
})

test('2:25:41–2:26:30 | Italian cooking water at −9, −10 and −11 cohesion',()=>{
  for(const level of [-9,-10,-11]){
    const c=context({i:foot(hex,{cohesion:{level}})})
    const stock=L.deposit(c,hex,{stores:32})
    budget(c)
    assert.equal(stock.stores,16)
    assert.equal(L.restrictions(c,['i']).noExcess,true)
    assert.equal(L.restrictions(c,['i']).pastaDisorganised,level<=-10)
    c.turn++
    stock.water=1
    budget(c)
    assert.deepEqual([stock.stores,stock.water],[0,0])
    assert.equal(L.restrictions(c,['i']).noExcess,false)
    assert.equal(L.restrictions(c,['i']).pastaDisorganised,false)
    assert.equal(c.view.pieces.i.cohesion.level,level)
  }
})

test('2:27:51–2:28:59 | hidden well denial, discovery on draw, 5 CP per sweetening attempt',()=>{
  const h='C4020',c=field(h,[1,4,3,1])
  order(L,c,'poison-'+h)
  assert.deepEqual(c.changes.map(x=>x.amount),[1])
  assert.ok(c.logistics.wells[h].poisoned)
  c.side='cw'
  c.stage++
  c.view.pieces={b:foot(h,{id:'b',side:'cw',nation:'cw'})}
  L.begin(c)
  assert.ok(!offers(c,'sweeten-'+h))
  assert.ok(!L.summary(c).some(x=>x.includes('poisoned')))
  order(L,c,'draw-'+h)
  assert.match(c.messages.at(-1),/poisoned/)
  assert.equal(L.available(c,h,'water'),0)
  order(L,c,'sweeten-'+h)
  assert.ok(c.logistics.wells[h].poisoned)
  order(L,c,'sweeten-'+h)
  assert.equal(c.logistics.wells[h].poisoned,false)
  assert.deepEqual(c.changes.map(x=>[x.piece,x.amount]),[['i',1],['b',5],['b',5]])
  order(L,c,'draw-'+h)
  assert.equal(L.available(c,h,'water'),100)
})

test('2:29:17–2:30:15 | city and oasis wells are inexhaustible, oasis upkeep does not fund construction',()=>{
  for(const h of ['C4807','C0919']){
    const c=field(h)
    assert.equal(L.available(c,h,'water'),Infinity)
    assert.ok(!offers(c,'draw-'+h))
    assert.ok(!offers(c,'poison-'+h))
    order(L,c,'water-now')
    assert.equal(c.logistics.axis.units.i.dry,0)
    assert.equal(L.available(c,h,'water'),Infinity)
  }
  const oasis='C0919'
  const c=context({i:foot(oasis)})
  for(const turn of [1,2]){
    c.turn=turn
    budget(c)
    assert.equal(c.logistics.axis.units.i.short,0)
    assert.equal(c.logistics.axis.units.i.pasta,false)
    assert.equal(L.available(c,oasis,'stores'),0)
  }
})

test('2:30:40–2:31:20 | build for 10 stores per hex, cut and restore the upstream hex',()=>{
  const upstream='C4707',end='C4607'
  const c=field(upstream,[],{unit_type:'Engineer battalion'})
  for(const h of [upstream,end]){
    if(h===end){
      L.finish(c)
      c.stage++
      c.view.pieces.i.location.hex=h // Controlled position at the next construction site.
      L.begin(c)
    }
    const stock=L.deposit(c,h,{stores:9})
    assert.ok(!offers(c,'pipe-'+h))
    stock.stores++
    order(L,c,'pipe-'+h)
    assert.equal(stock.stores,0)
    assert.equal(L.available(c,h,'water'),0)
    L.finish(c)
    c.view.workers_rested=['i']
    SandWorks.complete(c)
    assert.equal(L.available(c,h,'water'),0)
    SandWorks.complete(c,null,[],true)
    assert.equal(L.available(c,h,'water'),Infinity)
    assert.ok(!offers(c,'poison-'+h))
  }
  assert.ok(L.breakPipe(c,'axis',upstream))
  assert.equal(L.available(c,end,'water'),0)
  assert.equal(c.logistics.axis.pipeline[end],true)
  L.finish(c)
  c.stage++
  c.view.pieces.i.location.hex=upstream
  L.begin(c)
  L.deposit(c,upstream,{stores:10})
  order(L,c,'pipe-'+upstream)
  assert.equal(L.available(c,end,'water'),0)
  L.finish(c)
  SandWorks.complete(c)
  assert.equal(L.available(c,end,'water'),0)
  SandWorks.complete(c,null,[],true)
  assert.equal(L.available(c,end,'water'),Infinity)
  assert.equal(L.available(c,upstream,'stores'),0)
})

test('2:31:03–2:31:20 | Commonwealth railway water follows the connected line',()=>{
  const cut='D3133',end='D3714'
  const c=context({i:foot(cut,{nation:'cw',side:'cw',unit_type:'Engineer battalion'})},'cw')
  c.phase='logistics'
  L.begin(c)
  assert.equal(L.available(c,end,'water'),Infinity)
  assert.ok(!L.breakPipe(c,'cw',cut))
  assert.ok(L.breakPipe({...c,side:'axis'},'cw',cut,true))
  L.refresh(c)
  assert.equal(L.available(c,end,'water'),0)
  assert.ok(L.railAllowed(c,end,'E3613'))
  L.deposit(c,cut,{stores:10})
  order(L,c,'pipe-'+cut)
  assert.equal(L.available(c,end,'water'),0)
  L.finish(c)
  c.view.workers_rested=['i']
  SandWorks.complete(c)
  assert.equal(L.available(c,end,'water'),0)
  SandWorks.complete(c,null,[],true)
  assert.equal(L.available(c,end,'water'),Infinity)
})

test('2:31:36–2:31:53 | first dry stage and each further loss, then double water demand in heat',()=>{
  const i=foot(hex),tank=foot(hex,{id:'t',unit_type:'Tank Bn-Eq'})
  const c=context({i,t:tank})
  c.phase='logistics'
  for(const stage of [1,2,3]){
    c.stage=stage
    c.changes.length=0
    budget(c)
    const losses=c.changes.filter(e=>e.kind==='loss')
    assert.deepEqual(losses,stage===1?[]:[{piece:'i',kind:'loss',amount:1}])
    i.toe-=losses.length
    for(const id of ['i','t']){
      const limits=L.restrictions(c,[id])
      assert.equal(limits.noMove,id==='t')
      assert.ok(limits.noAssault)
      assert.equal(limits.defenceMultiplier,.5)
    }
  }
  c.stage=1
  c.turn++
  c.view.weather='hot'
  const stock=L.deposit(c,hex,{water:10})
  L.begin(c)
  order(L,c,'water-now')
  assert.equal(stock.water,0,'(one infantry battalion + four vehicle points) × 2')
  assert.ok(!offers(c,'water-now'))
  assert.equal(L.restrictions(c,['t']).noMove,false)
  assert.equal(L.restrictions(c,['i']).noAssault,false)
  assert.equal(c.logistics.axis.units.i.dry,0)
})

test('3:25:14–3:26:55 | newly arrived stores cannot leapfrog onto a second waiting truck',()=>{
  const source='C4020',relay='C4021',front='C3921'
  const c=context({i:foot(relay),j:foot(front,{id:'j'})})
  c.phase='convoy'
  const origin=L.deposit(c,source,{stores:100,fuel:10,water:10,trucks:{medium:2}})
  const middle=L.deposit(c,relay,{fuel:10,water:10,trucks:{medium:2}})
  const army=c.logistics.axis
  L.begin(c)
  const first=army.trucks.find(t=>t.hex===source)
  const second=army.trucks.find(t=>t.hex===relay)
  assert.deepEqual([first.fuel,second.fuel],[12,12])
  assert.equal(L.route(c,source,relay).cp,.5)
  order(L,c,'run-'+first.id+'-'+relay+'-stores')
  assert.deepEqual([origin.stores,origin.fuel,origin.water],[84,10,8])
  assert.deepEqual([first.hex,first.count,first.fuel,first.cp],[relay,2,10,4.5])
  assert.equal(middle.stores,16)
  assert.equal(army.received[relay].stores,16)
  assert.deepEqual([second.cp,second.fuel],[0,12])
  const forward='run-'+second.id+'-'+front+'-stores'
  assert.ok(!offers(c,forward))
  assert.throws(()=>L.act(c,forward),/unavailable/)
  assert.equal(middle.stores,16)
  // Positive control. Add independent stock without changing vehicle readiness.
  L.deposit(c,relay,{stores:16})
  order(L,c,forward)
  assert.equal(middle.stores,16)
  assert.equal(second.hex,front)
  assert.equal(second.cargo.stores,0)
  assert.equal(army.dumps[front].stores,16)
  assert.equal(army.received[front].stores,16)
})

test('1:37:27–1:41:25, 3:15:47, 3:33:34 | reserve on turn 5, ship on 6 for 7, train three stages',()=>{
  const production=globalThis.SandProduction
  const c=context({},'axis',5)
  c.phase='production'
  c.roll=()=>1
  c.view.replacement_room={}
  c.production=production.create(c)
  c.production.axis.stocks=[]
  c.convoys=C.create(c)
  production.begin(c)
  for(const id of ['destination','port-6-1','buy-it0-5'])order(production,c,id)
  production.finish(c)
  c.turn=6
  c.phase='convoys'
  C.begin(c)
  const shipment=c.convoys.scheduled[7]
  assert.deepEqual(shipment.orders,[{lane:6,stage:1,cargo:{it0:5}}])
  order(C,c,'dispatch-7-rear')
  C.finish(c)
  assert.ok(shipment.sealed)
  assert.equal(c.production.axis.stocks.length,0)
  c.turn=7
  C.begin(c)
  C.finish(c)
  c.phase='arrivals'
  C.begin(c)
  const cargo=c.logistics.axis.dumps.Tripoli
  assert.equal(4*cargo.ammo+cargo.fuel/8+cargo.stores,9000-5*30)
  assert.equal(c.production.axis.stocks[0].n,5)
  c.view.pieces.i=foot('C4807',{toe:3})
  c.view.replacement_room.i=2
  c.phase='replacement'
  c.stage=3
  production.begin(c)
  assert.ok(!production.options(c).some(o=>o.id.startsWith('attach-it0-')))
  c.turn=8
  c.stage=1
  production.begin(c)
  order(production,c,'attach-it0-i-2')
  assert.ok(c.changes.some(x=>x.kind==='replacement'&&x.piece==='i'&&x.amount===2))
})

test('3:27:53–3:28:20 | Alexandria to Tobruk debits both Commonwealth port capacities',()=>{
  const c=context({},'cw')
  c.phase='harbour'
  c.shippingWindows=true
  c.convoys=C.create(c)
  const origin=c.convoys.ports.find(p=>p.name==='Alexandria')
  const target=c.convoys.ports.find(p=>p.name==='Tobruk')
  // A controlled transfer after occupation and clearance of the harbour.
  Object.assign(target,{owner:'cw',blocked:0})
  C.begin(c)
  assert.equal(L.available(c,origin.hex,'ammo'),Infinity)
  L.deposit(c,target.hex,{stores:1})
  const ships=structuredClone(c.convoys.ships)
  order(C,c,'cargo-'+origin.hex)
  assert.equal(target.tons,1700)
  const cargo='cargo-'+origin.hex+'-'+target.hex+'-ammo-'
  assert.throws(()=>C.act(c,cargo+'426'))
  order(C,c,cargo+'425')
  assert.equal(L.available(c,origin.hex,'ammo'),Infinity)
  assert.equal(c.logistics.cw.dumps[target.hex].ammo,425)
  assert.equal(origin.used,425*4*24)
  assert.equal(target.used,origin.used)
  assert.deepEqual(c.convoys.ships,ships)
})

test('3:28:20–3:29:58 | F110 A reserves Axis coastal ships for the truck convoy phase',()=>{
  const c=context()
  c.shippingWindows=true
  c.convoys=C.create(c)
  const stock=L.deposit(c,'Tripoli',{ammo:300,fuel:2000})
  for(const phase of ['harbour','arrivals']){
    c.phase=phase
    C.begin(c)
    assert.throws(()=>C.act(c,'ship-A'))
    C.finish(c)
  }
  c.phase='coastal'
  C.begin(c)
  const ship=c.convoys.ships.find(x=>x.id==='A')
  order(C,c,'ship-A')
  order(C,c,'embark-A-ammo-250')
  assert.equal(stock.ammo,50)
  assert.equal(ship.cp,45)
  assert.throws(()=>C.act(c,'embark-A-fuel-1'))
  order(C,c,'sail-A-A2703')
  assert.equal(ship.cp,20)
  order(C,c,'discharge-A')
  assert.equal(ship.cp,15)
  assert.equal(ship.amount,225)
  assert.equal(c.logistics.axis.dumps.A2703.ammo,25)
  assert.equal(stock.fuel,2000)
})

test('3:35:25–3:37:21 | San Giorgio lowers Tobruk from five to two until three clearance stages',()=>{
  const hex='C4807'
  const id='unit:it:the-san-giorgio'
  const sheet=JSON.parse(readFileSync(new URL('../vendor/cna/data/oa/it.json',import.meta.url)))
  const unit=sheet.formations.flatMap(x=>x.units).find(u=>u.id===id)
  assert.deepEqual([unit.blockship.hex,unit.blockship.gun_rating,unit.blockship.aa_rating],[hex,2,6])
  const wreck={id,kind:'blockship',nation:'it',side:'axis',location:{hex},toe:0,cp_spent:0}
  const eng=foot(hex,{side:'cw',nation:'cw',kind:'hq',name:'2nd NZ Div ^E',engineering:true,toe:0})
  const c=context({[id]:wreck,i:eng},'cw')
  c.phase='harbour'
  c.shippingWindows=true
  c.convoys=C.create(c)
  const port=c.convoys.ports.find(p=>p.name==='Tobruk')
  assert.equal(port.max,5)
  assert.equal(port.max-port.blocked,2)
  port.owner='cw'
  const stock=L.deposit(c,hex,{ammo:75,stores:30})
  for(const stage of [1,2,3]){
    c.stage=stage
    C.begin(c)
    order(C,c,'unblock-C4807')
    assert.equal(port.max-port.blocked,2+stage)
    assert.deepEqual([stock.ammo,stock.stores],[(3-stage)*25,(3-stage)*10])
    assert.throws(()=>C.act(c,'unblock-C4807'))
    assert.equal(c.changes.filter(e=>e.kind==='wreck'&&e.piece===id).length,Number(stage===3))
  }
})

test('1:37:27–1:37:41 | the unlimited city source still needs an actual truck delivery',()=>{
  const source='E1730',dest='E1729'
  const c=context({i:foot(dest,{nation:'cw',side:'cw',toe:6})},'cw')
  c.phase='convoy'
  const cairo=map.places.find(p=>p.id==='cairo').hexes
  const alex=map.places.filter(p=>p.id.startsWith('alexandria-')).map(p=>p.hex)
  assert.deepEqual([cairo.length,alex.length],[5,2])
  for(const h of [...cairo,...alex]){
    for(const k of ['ammo','fuel','stores','water'])assert.equal(L.available(c,h,k),Infinity)
  }
  L.deposit(c,source,{trucks:{medium:2}})
  L.begin(c)
  const truck=c.logistics.cw.trucks[0]
  assert.equal(L.available(c,dest,'stores'),0)
  assert.deepEqual(L.route(c,source,dest).path,['E1830','E1829',dest])
  order(L,c,'run-'+truck.id+'-'+dest+'-stores')
  assert.deepEqual([truck.hex,truck.cp,truck.drive,truck.fuel],[dest,5.5,1.5,10])
  assert.equal(L.available(c,dest,'stores'),24)
  assert.equal(L.available(c,source,'stores'),Infinity)
})

const P=globalThis.SandProduction
function pool(side,turn,die=2){
  const c=context({},side,turn)
  c.phase='production'
  c.roll=()=>die
  c.view.replacement_room={}
  c.production=P.create(c)
  c.production[side].stocks=[]
  c.convoys=C.create(c)
  return c
}
const offered=(c,id)=>P.options(c).some(o=>o.id===id)

test('1:38:05, 1:41:08, 3:33:50 | CW equipment and automatic draws take four turns, with three arrival stages',()=>{
  // Same planning turn as the Axis example. All five controlled dice read 2.
  const c=pool('cw',5)
  const a=c.production.cw
  P.begin(c)
  assert.deepEqual(a.roll,{draws:[2,12,0],infantry:15,due:9})
  order(P,c,'trucks')
  order(P,c,'buy-cw0-2')
  P.finish(c)
  assert.ok(a.incoming.every(r=>r.due===9&&!r.lane))
  const total=rows=>rows.reduce((sum,r)=>sum+r.n,0)
  assert.deepEqual([1,2,3].map(k=>total(a.incoming.filter(r=>r.stage===k))),[11,10,10])
  assert.equal(total(a.incoming.filter(r=>r.hex==='E3613')),3)
  assert.equal(total(a.incoming.filter(r=>r.hex==='E1730')),28)
  c.phase='arrivals'
  for(const [turn,stage,n] of [[8,3,0],[9,1,11],[9,2,21],[9,3,31]]){
    Object.assign(c,{turn,stage})
    P.arrivals(c)
    P.arrivals(c)
    const trucks=c.logistics.cw.trucks.reduce((sum,t)=>sum+t.count,0)
    assert.equal(total(a.stocks)+trucks,n)
    assert.equal(total(a.incoming),31-n)
  }
  assert.deepEqual(a.stocks.map(x=>[x.id,x.n,x.ready]),[
    ['cw0',1,31],['cwInf',5,28],['cw0',1,32],['cwInf',5,29],['cwInf',5,30]
  ])
})

test('3:10:21–3:11:15 | national equipment limits apply on the planning turn before the voyage',()=>{
  const table=JSON.parse(readFileSync(new URL('../vendor/cna/data/tables/axis-replacement-pool.json',import.meta.url)))
  const first=r=>r.periods[0].from_turn
  assert.deepEqual(table.trucks.rows.map(x=>[x.item,x.total,x.tonnage,first(x),x.periods[0].max]),[
    ['light',835,45,4,4],['medium',2890,80,6,20],['heavy',525,150,5,3]
  ])
  assert.equal(Math.min(...table.german.rows.map(first)),38)
  assert.equal(Math.min(...table.italian.rows.map(first)),2)
  const c=pool('axis',1)
  for(const turn of [1,2,4,5,37,38]){
    c.turn=turn
    P.begin(c)
    assert.equal(offered(c,'buy-it2-1'),turn>=2)
    assert.equal(offered(c,'buy-it0-1'),turn>=5)
    assert.equal(offered(c,'buy-de0-1'),turn>=38)
    if(turn===38){
      assert.throws(()=>P.act(c,'buy-de0-13'))
      order(P,c,'buy-de0-12')
      assert.ok(!offered(c,'buy-de0-1'))
      assert.deepEqual(c.production.axis.incoming,[{id:'de0',n:12,due:40,lane:2,stage:1}])
      assert.equal(P.product('de0').tons*12,360)
    }
    P.finish(c)
  }
})

test('3:11:22–3:11:47 | CW monthly heavy AA quota, zero infantry and minimum truck draws',()=>{
  const c=pool('cw',11,1)
  P.begin(c)
  assert.deepEqual(c.production.cw.roll,{draws:[0,10,0],infantry:0,due:15})
  order(P,c,'buy-cw2-1')
  P.finish(c)
  for(const turn of [12,13,14,15]){
    c.turn=turn
    P.begin(c)
    assert.equal(offered(c,'buy-cw2-1'),turn===15)
    if(turn===15)order(P,c,'buy-cw2-1')
    else assert.throws(()=>P.act(c,'buy-cw2-1'))
    P.finish(c)
  }
  const due=c.production.cw.incoming.filter(o=>o.id==='cw2').map(o=>o.due)
  assert.deepEqual(due,[15,19])
})

test('6:24:43–6:25:07 | eleven escaped CW points return once, four turns later and still needing training',()=>{
  // Continue the 11 who rejoined at C3020 in video-prisoners with a
  // controlled first arrival checkpoint at GT5 stage 2.
  const c=pool('cw',5)
  c.phase='arrivals'
  c.view.escaped={cw:11}
  const a=c.production.cw
  for(const [turn,stage] of [[5,2],[5,3],[9,1]]){
    Object.assign(c,{turn,stage})
    P.arrivals(c)
    assert.deepEqual(a.returning,[{id:'cwInf',n:11,due:9,stage:2}])
    assert.deepEqual(a.stocks,[])
  }
  for(const stage of [2,3]){
    c.stage=stage
    P.arrivals(c)
    assert.deepEqual(a.returning,[])
    assert.deepEqual(a.stocks.map(r=>[r.id,r.n,r.hex,r.ready]),[['cwInf',11,'E1730',29]])
  }
})
