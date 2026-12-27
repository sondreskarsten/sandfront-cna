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
