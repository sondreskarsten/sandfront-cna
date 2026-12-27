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
