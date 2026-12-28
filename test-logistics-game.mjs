import {grazianiOpening} from './tests/graziani-opening.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Game, LandOrders } from './land-runtime.mjs'
import './sim-data.js'
import './logistics-game.js'

const L=globalThis.SandLogistics
const mapPart=k=>JSON.parse(readFileSync(new URL('vendor/cna/data/map/'+k+'.json',import.meta.url),'utf8'))[k]
const map={hexes:mapPart('hexes'),edges:mapPart('hexsides'),places:mapPart('places')}
const empty=()=>({fuel:0,ammo:0,water:0,stores:0})
function infantry(id,hex='C3919',extra={}){
  return {id,name:'Infantry',unit_type:'Infantry Bn-Eq',nation:'cw',kind:'combat',
    equivalent:'battalion',location:{hex},toe:4,cp_spent:0,cpa:'10',side:'axis',...extra}
}
function mock(pieces=[infantry('unit')],rolls=[]){
  const events=[],changes=[]
  const view={pieces:Object.fromEntries(pieces.map(p=>[p.id,p])),weather:'normal',zoc:{}}
  const c={scenario:'grazianis-offensive',turn:1,stage:1,group:1,phase:'stores',side:'axis',map,view,
    events,changes,emit:s=>events.push(s),effect:e=>changes.push(e),roll:()=>rolls.shift()??2}
  c.logistics=L.create(c)
  for(const side of ['axis','cw']){
    Object.assign(c.logistics[side],{trucks:[],dumps:{}})
  }
  return c
}
const choose=(c,id)=>{assert.ok(L.options(c).some(x=>x.id===id),id);L.act(c,id)}
const end=c=>{L.begin(c);L.finish(c)}
const fuel=(c,h,id)=>L.available(c,h,'fuel',[id])
test('Scenario deployment, default quartermaster decisions and portable saves in all nine games',()=>{
  const all=JSON.parse(Game.scenarios())
  assert.equal(all.length,9)
  const groups=new Set()
  for(const {slug} of all){
    const game=Game.combinedGame(slug,7n)
    try {
      LandOrders.deploy(game)
      const encoded=game.save(),restored=Game.load(encoded)
      try{
        assert.equal(restored.save()===encoded,true,slug)
        assert.equal(restored.view()===game.view(),true,slug+' view')
        assert.deepEqual(LandOrders.brief(restored),LandOrders.brief(game))
      }finally{restored.free()}
      const c=game.ctx()
      assert.ok(L.validate(c.logistics))
      if(groups.has(c.group))continue
      groups.add(c.group)
      for(const phase of ['stores','logistics','convoy'])for(const side of ['axis','cw']){
        Object.assign(c,{side,phase})
        L.begin(c)
        const before=JSON.stringify(c.logistics)
        const options=L.options(c)
        assert.equal(before===JSON.stringify(c.logistics),true,'query must never alter stock')
        assert.equal(options.length,new Set(options.map(x=>x.id)).size)
        let n=0
        for(let op=options[0];op?.priority>0;op=L.options(c)[0]){
          L.act(c,op.id)
          assert.ok(++n<20,'bounded auto-play')
        }
        L.finish(c)
        assert.ok(L.validate(JSON.parse(JSON.stringify(c.logistics))))
      }
    } finally {game.free()}
  }
  assert.deepEqual([...groups].sort(),[1,2,3,4])
})
test('§49.13 uses started groups of 5 CP and the printed weapon rate, including vehicle aliases',()=>{
  const c=mock([infantry('t','C3919',{toe:2,cpa:'25',nation:'de',unit_type:'Tank Bn-Eq',weapons:[{weapon:'PzIVD',points:2}]})])
  assert.equal(L.movementCost(c,['t'],0),0)
  assert.equal(L.movementCost(c,['t'],1),8)
  assert.equal(L.movementCost(c,['t'],5),8)
  assert.equal(L.movementCost(c,['t'],5.5),16)
  assert.equal(L.movementCost(c,['t'],12),24)
  assert.equal(fuel(c,'C3919','t'),40)
  assert.equal(fuel(c,'C3918','t'),0)
  assert.throws(()=>L.consume(c,'C3919','fuel',41,['t']),/49/)
  assert.equal(fuel(c,'C3919','t'),40)
  L.consume(c,'C3919','fuel',40,['t'])
  assert.equal(L.restrictions(c,['t']).fuelShift,2)
  assert.equal(L.restrictions(c,['t']).noAssault,true)
})
test('§50.2 charges the declared points for each actual combat function',()=>{
  const c=mock([infantry('g','C3919',{unit_type:'Artillery Bn-Eq'}),infantry('i')])
  assert.equal(L.fireCost(c,['g'],{barrage:{fires:[{piece:'g',points:4}]}}),16)
  const order={'assign-forces':{assignments:[
    {piece:'g',anti_armour:[{points:2}],close_assault:[{points:1}]},
    {piece:'i',close_assault:[{points:2}]}]}}
  assert.equal(L.fireCost(c,['g','i'],order),10)
  assert.equal(L.fireCost(c,['g'],order),8)
  assert.equal(L.fireCost(c,['i'],order),2)
  assert.equal(L.fireCost(c,['g'],'flak'),8)
  L.consume(c,'C3919','ammo',16,['g'])
  assert.equal(L.restrictions(c,['g']).noAmmo,true)
  assert.equal(L.restrictions(c,['i']).noAmmo,false)
})
test('§49.3 fuel and water evaporation is rounded down, changes after August 1941 and repeats only on heat',()=>{
  for(const [side,turn,pct] of [['axis',1,6],['cw',46,9],['cw',47,6]]){
    const c=mock([])
    Object.assign(c,{side,turn})
    const d=L.deposit(c,'C3919',{fuel:101,water:101,ammo:15})
    end(c);end(c)
    assert.equal(d.fuel,101-pct)
    assert.equal(d.water,101-pct)
    c.phase='logistics';c.view.weather='hot'
    end(c);end(c)
    assert.equal(d.fuel,101-pct-Math.floor(.05*(101-pct)))
    assert.equal(d.water,d.fuel)
    assert.equal(d.ammo,15)
  }
})
test('§51.2 ration orders require a shortage, and hunger escalates then clears',()=>{
  const c=mock([infantry('i','C3919',{toe:25})])
  const d=L.deposit(c,'C3919',{stores:100})
  L.begin(c)
  assert.throws(()=>L.act(c,'half-C3919'),/unavailable/)
  d.stores=50
  choose(c,'half-C3919');L.finish(c)
  assert.equal(d.stores,0)
  assert.ok(L.restrictions(c,['i']).noEnemyZoc)
  c.turn++;end(c);c.turn++;end(c)
  assert.equal(c.logistics.axis.units.i.short,2)
  assert.deepEqual(c.changes.map(e=>e.kind),['cohesion','cohesion','loss'])
  assert.equal(c.changes.at(-1).amount,1)
  d.stores=100
  c.turn++;end(c)
  assert.equal(c.logistics.axis.units.i.short,0)
  assert.equal(L.restrictions(c,['i']).noExcess,false)
})
test('§51.12 prisoner priority, guards, HQ and infantry stores debit from the expected place',()=>{
  const c=mock([infantry('i'),infantry('h','C3919',{kind:'hq'})])
  c.view.prisoners={axis:{C3918:11}}
  c.view.guards={axis:{C3918:1}}
  const d=L.deposit(c,'C3919',{stores:22})
  end(c)
  assert.equal(d.stores,0)
  assert.equal(c.logistics.axis.units.i.short,0)
  d.stores=10
  c.phase='logistics';end(c)
  assert.equal(d.stores,10)
  c.stage++;end(c)
  assert.equal(d.stores,7)
})
test('§52.41–53 thirsty infantry loses strength on consecutive stages and vehicles cannot move',()=>{
  const c=mock([infantry('i'),infantry('t','C3919',{unit_type:'Tank Bn-Eq'})])
  c.phase='logistics'
  end(c)
  assert.equal(L.restrictions(c,['t']).noMove,true)
  assert.equal(L.restrictions(c,['i']).noMove,false)
  assert.equal(L.restrictions(c,['i']).defenceMultiplier,.5)
  assert.equal(c.changes.length,0)
  c.stage++;end(c)
  assert.deepEqual(c.changes,[{kind:'loss',piece:'i',amount:1}])
  c.stage++;c.view.weather='hot'
  L.deposit(c,'C3919',{water:10})
  end(c)
  assert.equal(L.restrictions(c,['t']).noMove,false)
  assert.equal(L.restrictions(c,['i']).noExcess,false)
  assert.equal(c.logistics.axis.dumps.C3919.water,0)
})
test('§52.6 Italian battalion cooking water constrains CPA until restored',()=>{
  const c=mock([infantry('i','C3919',{nation:'it',cohesion:{level:-10}})])
  const d=L.deposit(c,'C3919',{stores:100})
  end(c)
  assert.ok(L.restrictions(c,['i']).pastaDisorganised)
  assert.ok(L.restrictions(c,['i']).noExcess)
  d.water=1;c.turn++
  end(c)
  assert.equal(d.water,0)
  assert.equal(L.restrictions(c,['i']).pastaDisorganised,false)
  assert.equal(L.restrictions(c,['i']).noExcess,false)
})
test('§52.7 village output, concealed depletion, rainfall and poison are deterministic',()=>{
  const c=mock([infantry('i','C4020')],[6,1,1,3])
  c.phase='logistics';L.begin(c)
  choose(c,'draw-C4020')
  assert.equal(c.logistics.axis.dumps.C4020.water,500)
  assert.equal(c.logistics.wells.C4020.depleted,true)
  assert.throws(()=>L.act(c,'draw-C4020'),/unavailable/)
  L.finish(c);c.stage++
  c.view.weather={rainstorm:{sheets:['C']}}
  L.begin(c)
  assert.equal(c.logistics.wells.C4020.depleted,false)
  choose(c,'poison-C4020');assert.equal(c.logistics.wells.C4020.poisoned,true)
  choose(c,'sweeten-C4020');assert.equal(c.logistics.wells.C4020.poisoned,false)
  assert.deepEqual(c.changes.map(e=>e.amount),[1,5])
})
test('§§50.16 and 51.16 capture keeps one third ammo and half stores, with all fuel',()=>{
  const c=mock()
  L.deposit({...c,side:'cw'},'C3919',{ammo:10,stores:10,fuel:90})
  L.begin(c)
  assert.deepEqual(c.logistics.axis.dumps.C3919,{ammo:4,stores:5,fuel:90,water:0})
  assert.equal(c.logistics.cw.dumps.C3919,undefined)
  assert.equal(L.damage(c,'axis','C3919',10),11)
  assert.deepEqual(c.logistics.axis.dumps.C3919,{ammo:3,stores:4,fuel:81,water:0})
})

test('§§53.24–25 a road delivery spends truck fuel, loading CP and water, and cannot immediately relay',()=>{
  const c=mock([infantry('i','C4021')])
  const s=c.logistics.axis
  const source=L.deposit(c,'C4020',{stores:100,fuel:10,water:10,trucks:{medium:10}})
  const target=L.deposit(c,'C4021',empty())
  const r=L.route(c,'C4020','C4021')
  assert.deepEqual(r,{cp:.5,bp:.5,storm:0,path:['C4021']})
  c.phase='convoy';L.begin(c)
  const id=s.trucks[0].id
  choose(c,'run-'+id+'-C4021-stores')
  assert.equal(source.stores,84);assert.equal(target.stores,16)
  assert.equal(source.water,8)
  const t=s.trucks.find(t=>t.hex==='C4021')
  assert.equal(t.count,2)
  assert.equal(t.fuel,10)
  assert.equal(t.cp,4.5)
  assert.equal(s.trucks.reduce((n,t)=>n+t.count,0),10)
  assert.equal(s.received.C4021.stores,16)
  assert.ok(!L.options(c).some(x=>x.id.startsWith('run-'+t.id+'-')))
  assert.throws(()=>L.act(c,'run-'+id+'-C4021-stores'))
  assert.equal(L.truckLoss(c,'axis','C4021',3),2)
  assert.ok(L.validate(c.logistics))
})
test('§§29.44, 29.56 and 8.37 route costs reflect storms and enemy-held destinations',()=>{
  const c=mock([])
  c.view.weather={sandstorm:{sheets:['C']}}
  assert.equal(L.route(c,'C4020','C4021').cp,1)
  c.view.weather={rainstorm:{sheets:['C']}}
  // Rain downgrades this road to a track over a downhill slope.
  assert.equal(L.route(c,'C4020','C4021').cp,2)
  c.view.pieces.enemy=infantry('enemy','C4021',{side:'cw'})
  assert.equal(L.route(c,'C4020','C4021'),null)
})
test('§§8.89 and 53.13 Tripoli cargo remains in transit for the intervening stage',()=>{
  const c=mock([])
  const d=L.deposit(c,'Tripoli',{stores:1500,fuel:500,trucks:{medium:10}})
  L.deposit(c,'A2703',{ammo:1}) // A built dump can receive the entire load.
  c.phase='convoy';L.begin(c)
  choose(c,'road-'+c.logistics.axis.trucks[0].id+'-stores')
  assert.equal(d.stores,1350)
  assert.equal(d.fuel,440)
  assert.equal(L.available(c,'A2703','stores'),0)
  L.finish(c);c.stage++;L.begin(c)
  assert.equal(L.available(c,'A2703','stores'),0)
  L.finish(c);c.stage++;L.begin(c)
  assert.equal(L.available(c,'A2703','stores'),150)
  L.begin(c)
  assert.equal(L.available(c,'A2703','stores'),150)
})
test('§54.13 Nofilia field room accounts for existing cargo, reservations and separate well water',()=>{
  for(const kind of ['stores','ammo']){
    const c=mock([]),h='A2703',s=c.logistics.axis
    L.deposit(c,'Tripoli',{stores:1500,ammo:1500,fuel:1000,trucks:{medium:20}})
    s.dumps[h]={...empty(),[kind]:3,water:31}
    s.loose={[h]:true}
    c.phase='convoy'; L.begin(c)
    const key='road-'+s.trucks[0].id+'-'+kind
    choose(c,key)
    const hauler=s.trucks.find(t=>t.transit)
    assert.equal(hauler.cargo[kind],47)
    assert.ok(!L.options(c).some(o=>o.id===key),'the first shipment reserves the room')
    for(let i=0;i<2;i++){L.finish(c);c.stage++;L.begin(c)}
    assert.deepEqual(s.dumps[h],{...empty(),[kind]:50,water:31})
    assert.ok(s.loose[h])
    assert.equal(hauler.cargo[kind],0)
  }
})

test('§54.13 Nofilia fuel and water remain on the trucks until there is a dump',()=>{
  for(const kind of ['water','fuel'])for(const build of [false,true]){
    const c=mock([]),h='A2703',s=c.logistics.axis
    L.deposit(c,'Tripoli',{fuel:1000,trucks:{medium:2}})
    c.phase='convoy'; L.begin(c)
    const t=s.trucks[0], id='road-'+t.id+'-'+kind
    const offer=L.options(c).find(o=>o.id===id)
    assert.match(offer.detail,/stays aboard/)
    assert.equal(offer.priority,-2)
    choose(c,id)
    const amount=t.cargo[kind]
    assert.ok(amount>0)
    L.finish(c); c.stage++; L.begin(c)
    if(build)L.deposit(c,h,{ammo:1})
    L.finish(c); c.stage++; L.begin(c)
    assert.equal(s.dumps[h]?.[kind]||0,build?amount:0)
    assert.equal(t.cargo[kind],build?0:amount)
    assert.equal(!!t.staged,!build)
    assert.ok(L.validate(JSON.parse(JSON.stringify(c.logistics))))
  }
})

test('§54.13 saved cargo survives the loss of its destination dump',()=>{
  const c=mock([]),h='A2703',s=c.logistics.axis
  L.deposit(c,'Tripoli',{stores:150,fuel:500,trucks:{medium:10}})
  L.deposit(c,h,{ammo:1})
  c.phase='convoy'; L.begin(c)
  choose(c,'road-'+s.trucks[0].id+'-stores')
  L.finish(c);c.stage++;L.begin(c)
  delete s.dumps[h]
  L.finish(c)
  c.logistics=JSON.parse(JSON.stringify(c.logistics))
  c.stage++;L.begin(c)
  const a=c.logistics.axis, t=a.trucks[0]
  assert.equal(t.hex,h)
  assert.ok(t.staged)
  assert.equal(t.cargo.stores,150)
  assert.equal(a.dumps[h]?.stores||0,0)
  assert.equal(a.dumps.Tripoli.stores,0)
  assert.ok(L.validate(c.logistics))
})

test('§§8.84, 54.13 unused return fuel cannot create an unbuilt Nofilia dump',()=>{
  for(const loaded of [false,true]){
    const c=mock([]),h='A2703',s=c.logistics.axis
    L.deposit(c,h,{fuel:18,trucks:{medium:1}})
    c.phase='convoy'; L.begin(c)
    const t=s.trucks[0]
    if(loaded)t.cargo.stores=15
    choose(c,'west-'+t.id+'-Tunisia')
    assert.equal(t.transit.left,3)
    choose(c,'return-'+t.id)
    delete s.dumps[h]
    L.finish(c);c.stage++;L.begin(c)
    assert.equal(s.dumps[h]?.fuel||0,0)
    assert.ok(L.validate(c.logistics))
    if(!loaded){
      assert.deepEqual([t.fuel,t.cargo.fuel,t.staged],[6,6,true])
      assert.equal(t.transit,undefined)
      continue
    }
    // The truck is full. The existing unload step holds the reserve
    // until a legal receiving dump becomes available, also after reload.
    assert.equal(t.transit.budget,12)
    assert.ok(t.transit.unloading)
    assert.equal(t.cargo.stores,15)
    L.finish(c)
    c.logistics=JSON.parse(JSON.stringify(c.logistics))
    L.deposit(c,h,{ammo:1})
    c.stage++;L.begin(c)
    const a=c.logistics.axis, truck=a.trucks[0]
    assert.equal(truck.transit,undefined)
    assert.deepEqual([truck.fuel,a.dumps[h].fuel,a.dumps[h].stores],[6,6,15])
    assert.ok(L.validate(c.logistics))
  }
})

test('§54.3 rail transfers cost no more than 1,500 tons and close for maintenance',()=>{
  const c=mock([])
  c.side='cw';c.phase='convoy'
  L.deposit(c,'D3714',empty());L.deposit(c,'E3613',empty())
  L.begin(c)
  choose(c,'rail-E3613-D3714-ammo')
  assert.equal(L.available(c,'D3714','ammo'),375)
  assert.ok(!L.options(c).some(x=>x.id.startsWith('rail-')))
  L.finish(c);c.turn=2;c.stage=3;L.begin(c)
  choose(c,'rail-close')
  assert.ok(!L.options(c).some(x=>x.id.startsWith('rail-')))
})
test('§§62.8, 63.92 and 64.73 end stock thresholds are independent of abstract supply reach',()=>{
  const c=mock([infantry('unit')])
  const d=L.deposit(c,'C3919',{ammo:8,stores:16,water:3})
  c.scenario='campaign-game'
  assert.equal(L.scoreReady(c,'unit'),true)
  d.water--
  assert.equal(L.scoreReady(c,'unit'),false)
  c.scenario='the-long-retreat'
  assert.equal(L.scoreReady(c,'unit'),true)
  c.scenario='operation-crusader'
  assert.equal(L.scoreReady(c,'unit'),false)
  d.water=12;d.stores=64
  assert.equal(L.scoreReady(c,'unit'),true)
})
test('Load validation rejects negative depot balances and impossible truck cargo',()=>{
  const c=mock()
  const d=L.deposit(c,'C3919',{stores:16,trucks:{light:1}})
  d.stores=-1
  assert.throws(()=>L.validate(c.logistics),/dump/)
  d.stores=0;c.logistics.axis.trucks[0].cargo.stores=7
  assert.throws(()=>L.validate(c.logistics),/capacity/)
})

test('§§49.16 and 53.24 attached trucks can load ammunition, supply a parent and unload in open terrain',()=>{
  const c=mock(),s=c.logistics.axis
  const d=L.deposit(c,'C3919',{trucks:{medium:2},ammo:8})
  const id=s.trucks[0].id
  c.phase='logistics';L.begin(c)
  choose(c,'attach-'+id)
  choose(c,'load-'+id+'-ammo')
  assert.equal(d.ammo,0)
  assert.equal(L.available(c,'C3919','ammo'),0)
  s.units.unit.ammo=0
  assert.equal(L.restrictions(c,['unit']).noAmmo,false)
  L.consume(c,'C3919','ammo',3,['unit'])
  assert.equal(s.trucks[0].cargo.ammo,5)
  L.finish(c)
  c.view.pieces.unit.location.hex='C3918';c.stage++;L.begin(c)
  choose(c,'unload-'+id)
  assert.equal(L.available(c,'C3918','ammo'),5)
  assert.equal(L.available(c,'C3919','ammo'),0)
  assert.ok(L.validate(c.logistics))
})
test('§54.12 a bombed dummy vanishes without creating supply',()=>{
  const c=mock()
  c.logistics.axis.dummies=['C3919']
  assert.equal(L.damage(c,'axis','C3919',20),0)
  assert.deepEqual(c.logistics.axis.dummies,[])
  assert.equal(c.logistics.axis.dumps.C3919,undefined)
})
test('Convoys protect local consumption before exporting a surplus',()=>{
  const c=mock([infantry('src','C4020'),infantry('dest','C4021')])
  const src=L.deposit(c,'C4020',{stores:16,fuel:50,water:10,trucks:{medium:2}})
  c.phase='convoy';L.begin(c)
  const op='run-'+c.logistics.axis.trucks[0].id+'-C4021-stores'
  assert.throws(()=>L.act(c,op),/unavailable/)
  src.stores+=7
  choose(c,op)
  assert.equal(src.stores,16)
  assert.equal(L.available(c,'C4021','stores'),7)
})

test('§§52.24–25 and 40.67 losing a pipe disconnects a downstream extension while preserving the branch',()=>{
  const c=mock([infantry('e','C4707',{unit_type:'Engineer battalion'})])
  c.phase='logistics'
  L.deposit(c,'C4707',{stores:10});L.begin(c)
  choose(c,'pipe-C4707')
  assert.equal(L.available(c,'C4707','water'),0)
  assert.equal(L.available(c,'C4707','stores'),0)
  L.finish(c)
  c.view.workers_rested=['e']
  SandWorks.complete(c)
  assert.equal(L.available(c,'C4707','water'),0)
  SandWorks.complete(c,null,[],true)
  assert.equal(L.available(c,'C4707','water'),Infinity)
  c.stage++
  c.view.pieces.e.location.hex='C4607'
  L.deposit(c,'C4607',{stores:10});L.begin(c)
  choose(c,'pipe-C4607')
  assert.equal(L.available(c,'C4607','water'),0)
  L.finish(c)
  SandWorks.complete(c)
  assert.equal(L.available(c,'C4607','water'),0)
  SandWorks.complete(c,null,[],true)
  assert.equal(L.available(c,'C4607','water'),Infinity)
  assert.equal(L.breakPipe(c,'axis','C4707'),true)
  assert.equal(L.available(c,'C4607','water'),0)
  assert.equal(c.logistics.axis.pipeline.C4607,true)
  assert.equal(L.breakPipe(c,'axis','C4707'),false)
  c.side='cw';L.begin(c)
  assert.equal(L.breakPipe(c,'cw','D3714'),false)
  assert.equal(L.available(c,'D3714','water'),Infinity)
})

test('§49.17 an emergency fuel transfer charges both units and never exceeds receiving capacity',()=>{
  const tank=(id,h='C3919')=>infantry(id,h,{toe:3,cpa:'10',unit_type:'Tank Bn-Eq'})
  const c=mock([tank('giver'),tank('receiver'),tank('far','C3918')])
  const s=c.logistics.axis
  c.phase='logistics';L.begin(c)
  s.units.receiver.fuel=2
  choose(c,'request-receiver')
  assert.throws(()=>L.act(c,'siphon-far-4'),/unavailable/)
  assert.throws(()=>L.act(c,'siphon-giver-5'),/unavailable/)
  choose(c,'siphon-giver-4')
  assert.equal(s.units.receiver.fuel,6)
  assert.equal(s.units.giver.fuel,2)
  assert.equal(s.units.receiver.cp,3)
  assert.equal(s.units.giver.cp,3)
  assert.deepEqual(c.changes.map(x=>[x.piece,x.kind,x.amount]),[['giver','cp',3],['receiver','cp',3]])
  s.units.giver.cp=8
  assert.throws(()=>L.act(c,'request-giver'),/unavailable/)
})
test('§§49.13, 52.42 and 53.11 first-line trucks follow interrupted moves and pay only once per water issue',()=>{
  const c=mock([infantry('i','C4020')]),s=c.logistics.axis
  const d=L.deposit(c,'C4020',{water:10,trucks:{medium:2}})
  c.phase='logistics';L.begin(c)
  const t=s.trucks[0]
  choose(c,'attach-'+t.id)
  L.escort(c,['i'],3,['C4021'])
  assert.equal(t.hex,'C4021');assert.equal(t.fuel,10);assert.equal(d.water,8)
  c.view.pieces.i.location.hex='C4021'
  L.escort(c,['i'],2,['C4020'])
  assert.equal(t.hex,'C4020');assert.equal(t.fuel,10)
  c.view.pieces.i.location.hex='C4020'
  L.escort(c,['i'],1,['C4021'],true)
  assert.equal(t.fuel,8);assert.equal(d.water,8)
  assert.equal(t.cp,6)
  c.view.pieces.i.location.hex='C4021';c.stage++
  L.escort(c,['i'],1,['C4020'])
  assert.equal(t.attached,null)
  assert.equal(t.hex,'C4021');assert.equal(t.fuel,8)
  assert.ok(L.validate(c.logistics))
})
test('Manual truck orders draft a split, a precise cargo and a legal path to an empty hex',()=>{
  const c=mock([]),s=c.logistics.axis
  const d=L.deposit(c,'C4020',{stores:300,fuel:30,water:8,trucks:{medium:4}})
  c.phase='convoy';L.begin(c)
  const t=s.trucks[0]
  choose(c,'plot-'+t.id);choose(c,'set-count-1');choose(c,'cargo-stores')
  choose(c,'set-amount-5');choose(c,'step-C4021')
  assert.throws(()=>L.act(c,'step-E3613'),/unavailable/)
  assert.equal(d.stores,300)
  c.logistics=JSON.parse(JSON.stringify(c.logistics))
  assert.ok(L.validate(c.logistics))
  choose(c,'undo-step');choose(c,'step-C4021');choose(c,'dispatch-route')
  assert.equal(L.available(c,'C4021','stores'),5)
  assert.equal(L.available(c,'C4020','stores'),295)
  assert.equal(L.available(c,'C4020','water'),7)
  const m=c.logistics.axis.trucks.find(x=>x.hex==='C4021')
  assert.equal(m.count,1);assert.equal(m.cp,4.5);assert.equal(m.fuel,5)
  choose(c,'plot-'+m.id);choose(c,'cargo-empty');choose(c,'direct-route')
  choose(c,'send-C4020')
  assert.equal(m.hex,'C4020');assert.equal(m.cp,5);assert.equal(m.fuel,5)
  assert.equal(L.available(c,'C4020','water'),7)
  assert.equal(c.logistics.axis.trucks.reduce((n,x)=>n+x.count,0),4)
})
test('§27.59 a patrol that lies in wait halts a convoy on its way, which keeps the rest of its load',()=>{
  const lay=(die,way,hidden=false)=>{
    const patrol={id:'unit:cw:lrdg-1',name:'LRDG',kind:'raider',side:'cw',toe:0,location:{hex:'C4021'},nation:'cw'}
    const c=mock([patrol],[die]),s=c.logistics.axis
    L.deposit(c,'C4020',{stores:300,fuel:60,water:8,trucks:{medium:4}})
    Object.assign(c,{raids:{watch:[patrol.id]},raidGuard:()=>-1,raiderWay:(id,h)=>way(h),raiderWatched:()=>false,raidAllowed:()=>true})
    if(hidden){c.view.pieces={};c.patrols=side=>JSON.stringify(side==='cw'?[[patrol.id,'C4021']]:[])}
    c.phase='convoy';L.begin(c)
    const t=s.trucks[0]
    choose(c,'plot-'+t.id);choose(c,'cargo-stores');choose(c,'step-C4021');choose(c,'step-C4121');choose(c,'dispatch-route')
    assert.ok(L.validate(c.logistics))
    return [c,s,t]
  }
  const [free,,gone]=lay(1,()=>-1)
  assert.equal(gone.hex,'C4121')
  assert.deepEqual(free.changes,[])
  const [c,,t]=lay(1,h=>h==='C4021'?0:-1)
  const [missed,,whole]=lay(6,h=>h==='C4021'?0:-1)
  assert.equal(t.hex,'C4021')
  assert.deepEqual(c.changes.map(e=>[e.kind,e.piece,e.hex]),[['intercept','unit:cw:lrdg-1','C4021']])
  assert.ok(t.count<4&&t.cargo.stores<whole.cargo.stores&&t.cargo.stores>0)
  assert.ok(t.cp>=5)
  assert.ok(t.fuel/t.count>=gone.fuel/gone.count)
  assert.equal(L.available(c,'C4121','stores'),0)
  assert.equal(lay(1,h=>h==='C4021'?0:-1,true)[2].hex,'C4021','a hidden patrol halts it too')
  assert.equal(whole.hex,'C4021')
  assert.equal(whole.count,4)
  assert.equal(missed.raids.used.length,1)
})
test('Retained cargo stays on board until a later leg and cannot be relayed that stage',()=>{
  const c=mock([]),s=c.logistics.axis
  const d=L.deposit(c,'C4020',{ammo:50,fuel:5,water:5,trucks:{medium:1}})
  c.phase='convoy';L.begin(c)
  const t=s.trucks[0]
  choose(c,'plot-'+t.id);choose(c,'cargo-ammo');choose(c,'retain-load')
  choose(c,'step-C4021');choose(c,'dispatch-route')
  assert.equal(d.ammo,46);assert.equal(t.cargo.ammo,4)
  assert.equal(L.available(c,'C4021','ammo'),0)
  assert.equal(t.cp,2.5)
  choose(c,'plot-'+t.id);choose(c,'step-C4020');choose(c,'dispatch-route')
  assert.equal(d.ammo,50);assert.equal(t.cargo.ammo,0)
  assert.equal(t.cp,5);assert.equal(d.water,4)
  assert.equal(s.received.C4020.ammo,4)
  assert.ok(L.validate(c.logistics))
})
test('A replacement shipment preview is read-only and the transfer charges loading, supplies and CP',()=>{
  const c=mock([]),s=c.logistics.axis
  const d=L.deposit(c,'C4020',{water:3,trucks:{medium:3}})
  c.phase='convoy';L.begin(c)
  const id=s.trucks[0].id,before=JSON.stringify(s)
  assert.equal(L.truckHop(c,id,'C4021',4),null)
  assert.equal(L.truckHop(c,id,'E3613',1),null)
  assert.equal(L.truckHop(c,id,'C4021',2).cp,4.5)
  assert.ok(L.reachDraft(c,'C4020').has('C4021'))
  assert.equal(JSON.stringify(s)===before,true)
  const q=L.truckHop(c,id,'C4021',2,true)
  assert.equal(q.arrived,2)
  assert.equal(q.cost,2);assert.equal(q.water,2)
  assert.equal(d.water,1)
  assert.equal(s.trucks.find(t=>t.id===q.truck).hex,'C4021')
  assert.ok(L.validate(c.logistics))
})

test('§§8.88–89 off-map personnel wait through loading and then travel at their truck rate',()=>{
  const c=mock([]),s=c.logistics.axis
  c.phase='convoy';L.begin(c)
  for(const [from,stages] of [['Tripoli',2],['Tunisia',4]]){
    L.deposit(c,from,{fuel:100,trucks:{medium:2}})
    const t=s.trucks.at(-1)
    assert.equal(L.truckHop(c,t.id,'C4021',2),null)
    const q=L.truckHop(c,t.id,'A2703',2,true)
    assert.equal(q.stages,stages)
    assert.equal(q.cost,12*stages)
    assert.equal(q.arrived,2)
    assert.equal(t.hex,from)
    assert.equal(t.transit.left,stages)
    assert.ok(L.validate(c.logistics))
  }
  for(let n=1;n<=4;n++){
    L.finish(c);c.stage=c.stage%3+1
    if(c.stage===1)c.turn++
    L.begin(c)
    assert.equal(s.trucks.filter(t=>t.hex==='A2703').length,n===1?0:n<4?1:2)
  }
})
test('Plotting or cancelling orders changes no balances and corrupted drafts are rejected',()=>{
  const c=mock([]),s=c.logistics.axis
  const d=L.deposit(c,'C4020',{fuel:10,ammo:20,water:15,trucks:{medium:1}})
  c.phase='convoy';L.begin(c)
  const before=JSON.stringify([d,s.trucks])
  choose(c,'plot-'+s.trucks[0].id)
  choose(c,'cargo-ammo')
  choose(c,'direct-route')
  const copy=structuredClone(c.logistics)
  copy.axis.plot.count=9000
  assert.throws(()=>L.validate(copy),/route/)
  assert.throws(()=>L.act(c,'send-E3613'),/unavailable/)
  choose(c,'cancel-route')
  assert.equal(JSON.stringify([d,s.trucks]),before)
  assert.equal(s.plot,undefined)
})

test('A live campaign resolves blind truck barrages, then issues and reopens a direct-route order',t=>{
  const game=Game.combinedGame('grazianis-offensive',7n)
  t.after(()=>game.free())
  const opening=grazianiOpening(7)
  LandOrders.deploy(game)
  const view=()=>JSON.parse(game.view())
  const act=order=>{
    const result=JSON.parse(game.apply(view().to_act,JSON.stringify(order)))
    assert.ok(result.ok,result.illegal?.reason)
    return result.ok
  }
  const restore=()=>{
    const save=game.save()
    const copy=Game.load(save)
    try{assert.equal(copy.save()===save,true)}
    finally{copy.free()}
  }
  let checkedBarrage=false
  for(let n=0;n<130&&!view().over;n++){
    const v=view()
    if(v.support?.phase==='convoy'){
      const group=game.choices().find(x=>x.id.startsWith('plot-'))
      if(group){
        act({campaign:group.id})
        if(game.choices().some(x=>x.id==='cargo-empty'))act({campaign:'cargo-empty'})
        act({campaign:'direct-route'})
        const route=game.choices().find(x=>x.id.startsWith('send-'))
        if(!route){act({campaign:'cancel-route'});act({campaign:'end'});continue}
        restore()
        const report=act({campaign:route.id})
        assert.ok(report.some(x=>x.campaign?.includes(route.hex)))
        restore()
        assert.ok(checkedBarrage,'No truck rolls in the opening blind barrage')
        return
      }
    }
    const pick=LandOrders.candidates(game,v)[0]
    assert.ok(pick)
    const events=act(opening(v,pick.order))
    if(events.some(x=>x.campaign?.includes('§12.46'))){
      assert.ok(events.some(x=>x.barrage?.target.startsWith('blind:')))
      assert.ok(events.every(x=>!x.barrage||!Object.hasOwn(x.barrage,'victim')))
      checkedBarrage=true
      restore()
    }
  }
  assert.fail('No truck transport order within 130 campaign plies')
})

test('§§8.74 and 54.31 rail freight reserves only its own direction and monthly closure blocks both',()=>{
  const c=mock([infantry('u','D3714',{side:'cw'})])
  c.side='cw';c.phase='convoy'
  L.deposit(c,'D3714',empty());L.deposit(c,'E3613',empty())
  L.begin(c)
  choose(c,'rail-E3613-D3714-ammo');L.finish(c)
  assert.equal(L.railAllowed(c,'E3613','D3714'),false)
  assert.equal(L.railAllowed(c,'D3714','E3613'),true)
  const rail=(from,to)=>L.landEvents(c,[{railed:{pieces:['u'],from,to}}])
  assert.throws(()=>rail('E3613','D3714'),/54.31/)
  rail('D3714','E3613')
  assert.equal(L.railAllowed(c,'D3714','E3613'),false)
  c.stage++;L.begin(c)
  assert.equal(L.railAllowed(c,'E3613','D3714'),true)
  choose(c,'rail-close');L.finish(c)
  assert.equal(L.railAllowed(c,'D3714','E3613'),false)
  assert.equal(L.railAllowed(c,'E3613','D3714'),false)
})
test('§§8.76, 24.52 and 52.25 a cut rail severs the pipeline and road craters remove the road discount',()=>{
  const c=mock([])
  c.side='cw';c.phase='convoy'
  L.deposit(c,'D3714',empty());L.deposit(c,'E3613',empty())
  L.begin(c)
  assert.equal(L.available(c,'D3714','water'),Infinity)
  const before=L.route(c,'C4020','C4021')
  c.view.destroyed_roads=['C4021']
  assert.equal(before.cp,.5)
  assert.equal(L.route(c,'C4020','C4021').cp,2)
  c.view.destroyed_roads=[]
  assert.equal(L.route(c,'C4020','C4021').cp,.5)
  c.view.destroyed_railroads=['D3133']
  L.refresh(c)
  assert.equal(L.available(c,'D3714','water'),0)
  assert.equal(L.railAllowed(c,'D3714','E3613'),false)
  assert.throws(()=>L.act(c,'rail-E3613-D3714-ammo'),/unavailable/)
  c.view.destroyed_railroads=[]
  L.refresh(c)
  assert.equal(L.available(c,'D3714','water'),Infinity)
  assert.ok(L.railAllowed(c,'D3714','E3613'))
})
test('§54.41 five connected rail hexes must remain in one contiguous line for rolling stock',()=>{
  const c=mock([])
  c.phase='convoy'
  const d=L.deposit(c,'D3714',{fuel:100,stores:250})
  L.begin(c)
  const line=['D3714','D3715','D3615','D3516','D3517']
  for(const to of line)L.landEvents(c,[{moved:{pieces:[],to}}])
  choose(c,'rolling-stock-D3714')
  assert.equal(d.fuel+d.stores,0)
  assert.equal(c.logistics.axis.rolling.D3714,300)
  c.view.destroyed_railroads=['D3516']
  L.refresh(c)
  assert.equal(c.logistics.axis.rolling.D3714,undefined)
})

test('§52.14 concealed poisoning and depletion require an enemy draw before disclosure',()=>{
  for(const poisoned of [false,true]){
    const c=mock([infantry('a','C4020')],poisoned?[1]:[6,1])
    c.phase='logistics';L.begin(c)
    choose(c,poisoned?'poison-C4020':'draw-C4020')
    assert.ok(!c.events.some(e=>/poisoned|depleted/.test(e)))
    assert.ok(L.summary(c).some(x=>x.includes(poisoned?'poisoned':'dry')))
    delete c.view.pieces.a
    c.view.pieces.b=infantry('b','C4020',{side:'cw'})
    c.side='cw';c.stage++
    L.begin(c)
    assert.ok(!L.summary(c).some(x=>x.includes(poisoned?'poisoned':'dry')))
    assert.throws(()=>L.act(c,'sweeten-C4020'),/unavailable/)
    choose(c,'draw-C4020')
    assert.ok(c.events.at(-1).includes(poisoned?'poisoned':'depleted'))
    assert.ok(L.summary(c).some(x=>x.includes(poisoned?'poisoned':'dry')))
    if(poisoned)choose(c,'sweeten-C4020')
  }
})
test('§8.96 the trucks of a headquarters carry the units under it that stand in its hex',()=>{
  const under=(hex,hq)=>mock([infantry('i',hex,{carriable:'infantry',attached_to:hq}),
    infantry('div','C4020',{kind:'hq',unit_type:'Division HQ',equivalent:'hq',toe:1})])
  for(const [hex,hq,able] of [['C4020','div',true],['C4021','div',false],['C4020',null,false]]){
    const c=under(hex,hq),s=c.logistics.axis
    for(const h of new Set([hex,'C4020']))L.deposit(c,h,{water:50})
    L.deposit(c,'C4020',{trucks:{heavy:3}})
    s.trucks[0].attached='div'
    c.phase='logistics';L.begin(c)
    assert.equal(L.options(c).some(x=>x.id==='mount-i-'+s.trucks[0].id),able,hex+' '+hq)
  }
})
test('§§49.15 to 49.17 each unit of a stack runs on its own tank or on the fuel of the hex',()=>{
  const tank=(id,extra)=>infantry(id,'C3919',{toe:3,cpa:'10',unit_type:'Tank Bn-Eq',...extra})
  const paid=(tanks,dump,cp=5)=>{
    const c=mock([tank('a'),tank('b')]),s=c.logistics.axis
    c.phase='logistics';L.begin(c)
    for(const id of ['a','b'])s.units[id].fuel=tanks[id]
    if(dump)L.deposit(c,'C3919',{fuel:dump})
    const moves=L.call(c,'land.affordable',[['a','b'],[{cp,path:['C3920']}]])
    return moves.map(([,fuel])=>fuel)
  }
  const bill=L.movementCost(mock([tank('a')]),['a'],5)
  assert.ok(bill>0)
  assert.deepEqual(paid({a:bill,b:bill}),[2*bill])
  assert.deepEqual(paid({a:2*bill,b:0}),[],'the tank of a cannot feed b')
  assert.deepEqual(paid({a:bill,b:0},bill),[2*bill],'the dump feeds b')
  assert.deepEqual(paid({a:bill,b:0},bill-1),[])
  const c=mock([tank('a'),tank('b')]),s=c.logistics.axis
  c.phase='logistics';L.begin(c)
  Object.assign(s.units.a,{fuel:bill});Object.assign(s.units.b,{fuel:0})
  L.deposit(c,'C3919',{fuel:bill+1})
  const move=[{moved:{pieces:['a','b'],from:'C3919',to:'C3920',cost:5}}]
  L.call(c,'land.settle',[{move:{pieces:['a','b'],path:['C3920']}},move,[]],c.view)
  assert.equal(s.dumps.C3919?.fuel??0,0)
  assert.equal(s.units.a.fuel,1)
  assert.equal(s.units.b.fuel,0)
})
test('§§50.14 and 50.15 the defender pays ammunition for the points that fired, not for those that were plotted',()=>{
  const c=mock([infantry('a','C4020',{toe:6})]),s=c.logistics.axis
  L.deposit(c,'C4020',{ammo:60,water:50})
  c.phase='logistics';L.begin(c)
  const store=()=>(s.dumps.C4020?.ammo??0)+(s.units.a?.ammo??0)
  const before=store()
  const settle=events=>L.call(c,'land.settle',[{assault:{target:'C4020'}},events,[]],c.view)
  settle([])
  assert.equal(store(),before,'no shot, no ammunition')
  settle([{'defender-fired':{piece:'a',points:2,anti_armour:false}}])
  const two=before-store()
  assert.ok(two>0)
  settle([{'defender-fired':{piece:'a',points:4,anti_armour:false}}])
  assert.equal(before-store(),3*two)
})
test('§§8.95 and 54.2 the battalions of a formation share truck points',()=>{
  const c=mock([...['i','j','k'].map(id=>infantry(id,'C4020',{carriable:'infantry',attached_to:'div',toe:5})),
    infantry('lone','C4020',{carriable:'infantry',toe:5}),
    infantry('div','C4020',{kind:'hq',unit_type:'Division HQ',equivalent:'hq',toe:1})])
  const s=c.logistics.axis
  L.deposit(c,'C4020',{trucks:{heavy:11},water:50})
  c.phase='logistics';L.begin(c)
  const id=s.trucks[0].id
  for(const unit of ['i','j','k','lone'])choose(c,'mount-'+unit+'-'+id)
  const riding=unit=>s.trucks.find(t=>t.rider===unit).count
  assert.deepEqual(['i','j','k','lone'].map(riding),[3,2,3,3])
})
test('§49.14 a tank holds fuel for the allowance of its own model',()=>{
  const c=mock([infantry('t','C4020',{nation:'it',unit_type:'Tank Bn-Eq',cpa:'30',pace:'25',toe:9,weapons:[{weapon:'CV33',points:9}]})])
  L.deposit(c,'C4020',{fuel:500,water:50})
  c.phase='logistics';L.begin(c)
  assert.equal(c.logistics.axis.units.t.fuel,45)
})
test('§§8.92–95 and 54.2 motorisation splits actual truck points by type and releases riders after a loss',()=>{
  for(const [type,points,cpa] of [['light',8,25],['medium',4,20],['heavy',2,20]]){
    const c=mock([infantry('i','C4020',{carriable:'infantry'})])
    const s=c.logistics.axis
    const d=L.deposit(c,'C4020',{trucks:{[type]:points+1},water:50})
    c.phase='logistics';L.begin(c)
    const id=s.trucks[0].id
    choose(c,'mount-i-'+id)
    const t=s.trucks.find(x=>x.rider==='i')
    assert.equal(t.count,points)
    assert.equal(s.trucks[0].count,1)
    assert.deepEqual(c.changes[0],{piece:'i',kind:'motorise',amount:4,cpa})
    c.view.pieces.i.motorised=4
    L.finish(c)
    assert.equal(d.water,49-points)
    assert.equal(L.movementCost(c,['i'],3),0)
    const fuel=t.fuel
    L.escort(c,['i'],3,['C4021'])
    assert.equal(t.fuel,fuel-points)
    assert.equal(d.water,49-points)
    assert.equal(t.hex,'C4021')
    c.view.pieces.i.location.hex='C4021'
    L.truckLoss(c,'axis','C4021',1)
    assert.equal(t.rider,undefined)
    assert.deepEqual(c.changes.at(-1),{piece:'i',kind:'motorise',amount:0})
    assert.ok(L.validate(c.logistics))
  }
})
test('§52.42 stationary vehicle reservations are returned to the original truck, never duplicated',()=>{
  const c=mock([infantry('t','C3919',{unit_type:'Tank Bn-Eq'})])
  const d=L.deposit(c,'C3919',{water:10,trucks:{medium:1}})
  c.phase='logistics';L.begin(c)
  const t=c.logistics.axis.trucks[0]
  choose(c,'attach-'+t.id);choose(c,'load-'+t.id+'-water')
  L.finish(c);assert.equal(t.cargo.water,6)
  c.phase='convoy';end(c);end(c)
  assert.equal(t.cargo.water,10);assert.equal(d.water,0)
})
test('§53.32 engineers can recover abandoned trucks from a salt marsh for 10 CP per party',()=>{
  const c=mock([infantry('i','A0119'),infantry('e','A0119',{unit_type:'Engineer battalion'})])
  const d=L.deposit(c,'A0119',{trucks:{medium:2},water:20})
  c.phase='logistics';L.begin(c)
  const t=c.logistics.axis.trucks[0]
  choose(c,'attach-'+t.id)
  L.finish(c)
  L.escort(c,['i'],3,['A0118'])
  assert.equal(t.hex,'A0118');assert.ok(t.abandoned);assert.equal(t.attached,null)
  c.view.pieces.i.location.hex='A0118'
  c.stage++;L.begin(c)
  c.view.pieces.enemy=infantry('enemy','A0117',{side:'cw'})
  assert.throws(()=>L.act(c,'rescue-'+t.id+'-e'),/unavailable/)
  delete c.view.pieces.enemy
  choose(c,'rescue-'+t.id+'-e')
  assert.equal(t.hex,'A0119');assert.equal(t.attached,'e');assert.equal(t.abandoned,undefined)
  assert.equal(t.cp,10)
  assert.equal(c.logistics.axis.units.e.cp,10)
  assert.equal(d.water,16)
})
test('§22.23 only one die for all truck groups at a hex, preserving cargo and fuel on repair',()=>{
  const c=mock([infantry('i')],[1])
  c.phase='truck-repair'
  const s=c.logistics.axis
  s.wrecks=[
    {hex:'C3919',type:'light',count:1,fuel:3,cargo:{...empty(),fuel:17}},
    {hex:'C3919',type:'medium',count:2,fuel:6,cargo:{...empty(),water:45}},
    {hex:'C3919',type:'heavy',count:1}
  ]
  L.begin(c);choose(c,'repair-0')
  assert.deepEqual(s.wrecks.map(w=>w.count),[0,1,1])
  assert.equal(s.trucks[0].cargo.fuel,17)
  assert.equal(s.trucks[1].cargo.water+s.wrecks[1].cargo.water,45)
  assert.equal(s.trucks[1].fuel+s.wrecks[1].fuel,6)
  assert.equal(L.options(c).length,0)
  assert.ok(L.validate(c.logistics))
})
test('§§20.44 and 54.5 replacement trains pay one-fifth of a stacking point per replacement',()=>{
  const c=mock([])
  c.side='cw';c.phase='convoy';L.begin(c)
  assert.equal(L.railHop(c,'E3613','D3714',11),null)
  assert.equal(L.railHop(c,'E3613','D3714',10).stacking,2)
  assert.equal(L.railHop(c,'E3613','D3714',10,true).arrived,10)
  assert.equal(L.railAllowed(c,'E3613','D3714'),false)
  assert.equal(L.railAllowed(c,'D3714','E3613'),true)
})

test('§24.9 a field site holds at most fifty stores and only a built dump can reload a convoy',()=>{
  const c=mock([infantry('i','C4021')]),s=c.logistics.axis
  const d=L.deposit(c,'C4020',{water:15,fuel:60,stores:180,trucks:{medium:5}})
  c.phase='convoy';L.begin(c)
  const id=s.trucks[0].id
  choose(c,'plot-'+id);choose(c,'cargo-stores');choose(c,'step-C4021');choose(c,'dispatch-route')
  assert.equal(d.stores,130)
  assert.equal(s.dumps.C4021.stores,50)
  assert.ok(s.loose.C4021)
  choose(c,'plot-'+id)
  assert.throws(()=>L.act(c,'cargo-stores'),/unavailable/)
  choose(c,'cancel-route');L.finish(c)
  c.stage++;c.phase='logistics';L.begin(c)
  choose(c,'depot-C4021')
  assert.equal(s.loose.C4021,undefined)
  assert.equal(s.dumps.C4021.stores,40)
  assert.equal(s.units.i.cp,3)
  L.finish(c)
  c.phase='convoy';L.begin(c)
  choose(c,'plot-'+id);choose(c,'cargo-stores')
})
test('§§24.9 and 54.12 at a field position a water delivery waits in the truck for distribution',()=>{
  const c=mock([infantry('i','C3919')]),s=c.logistics.axis
  L.deposit(c,'C3920',{water:50,fuel:20,trucks:{medium:1}})
  c.phase='convoy';L.begin(c)
  const t=s.trucks[0]
  choose(c,'run-'+t.id+'-C3919-water')
  assert.equal(t.cargo.water,3)
  assert.equal(L.available(c,'C3919','water'),0)
  L.finish(c)
  c.stage++;c.phase='logistics';end(c)
  assert.equal(s.units.i.dry,0)
  assert.equal(t.cargo.water,2)
})
test('§§21.52 and 50.16 a march immediately captures unguarded wrecks and the usable portion of a dump',()=>{
  const c=mock([infantry('i','C4020')])
  const other=c.logistics.cw
  other.wrecks=[{hex:'C4020',type:'light',count:2,cargo:{...empty(),ammo:7},fuel:5}]
  L.deposit({...c,side:'cw'},'C4021',{stores:11,ammo:7})
  const after=structuredClone(c.view)
  after.pieces.i.location.hex='C4021'
  L.landEvents(c,[{moved:{pieces:['i'],from:'C4020',to:'C4021'}}],after)
  assert.equal(L.available(c,'C4021','ammo'),3)
  assert.equal(L.available(c,'C4021','stores'),5)
  assert.equal(c.logistics.axis.wrecks[0].cargo.ammo,3)
  assert.equal(other.wrecks[0].count,0)
})
test('A real combined position uses native motorisation and preserves the physical truck allocation on reload',t=>{
  const g=Game.combinedGame('grazianis-offensive',7n)
  t.after(()=>g.free())
  LandOrders.deploy(g)
  for(let n=0;n<45;n++){
    const v=JSON.parse(g.view())
    const m=v.support?.phase==='logistics'&&g.choices().find(x=>x.id.startsWith('mount-'))
    const order=m?{campaign:m.id}:LandOrders.candidates(g,v)[0].order
    const result=JSON.parse(g.apply(v.to_act,JSON.stringify(order)))
    assert.ok(result.ok,result.illegal?.reason)
    if(m){
      const id=m.id.slice(6,m.id.lastIndexOf('-'))
      const riding=JSON.parse(g.view()).pieces[id]
      assert.equal(riding.motorised,riding.toe)
      const t=g.state.logistics[v.to_act].trucks.find(t=>t.rider===id)
      assert.ok(t&&t.attached===id)
      const saved=g.save(),again=Game.load(saved)
      try{assert.equal(again.save()===saved,true)}
      finally{again.free()}
      return
    }
  }
  assert.fail('Expected at least one eligible truck attachment')
})

test('§§21.43 and 21.45 a breakdown preserves the freight and a working group can transfer it for 2 CP',()=>{
  const c=mock([],[6,6]),s=c.logistics.axis
  c.phase='convoy'
  L.deposit(c,'C3919',{trucks:{medium:10},stores:150,water:20})
  L.deposit(c,'C2822',{trucks:{medium:10},water:10})
  L.begin(c)
  const truck=s.trucks[0],helper=s.trucks[1]
  choose(c,'plot-'+truck.id);choose(c,'cargo-stores');choose(c,'direct-route')
  choose(c,'send-C2822')
  assert.equal(s.wrecks.length,1)
  const w=s.wrecks[0]
  assert.ok(w.cargo.stores>0)
  const delivered=s.dumps.C2822.stores
  assert.equal(delivered+w.cargo.stores,150)
  choose(c,'salvage-0-'+helper.id)
  assert.equal(w.cargo.stores,0)
  assert.equal(helper.cargo.stores+delivered,150)
  assert.equal(helper.cp,2)
  assert.ok(L.validate(c.logistics))
})
test('§24.9 a builder already committed to a continuing project cannot spend CP on another one',()=>{
  const c=mock(),s=c.logistics.axis
  c.phase='logistics';L.begin(c)
  const t=L.deposit(c,'C3919',{stores:20})
  s.loose={C3919:true}
  c.busy=['unit']
  assert.throws(()=>L.act(c,'depot-C3919'),/unavailable/)
  c.busy=[]
  choose(c,'depot-C3919')
  assert.deepEqual(L.builders(c),['unit'])
  assert.equal(t.stores,10)
  c.stage++
  assert.deepEqual(L.builders(c),[])
})
test('New ledgers are optional when loading legacy version one, inconsistent troop carriers are rejected',()=>{
  const c=mock(),s=c.logistics.axis
  for(const k of ['loose','troops','freight','builders'])delete s[k]
  const encoded=JSON.stringify(c.logistics)
  const state=JSON.parse(encoded)
  assert.ok(L.validate(state))
  assert.equal(encoded,JSON.stringify(state))
  s.units.unit.carrier='T200'
  assert.throws(()=>L.validate(c.logistics),/carrier/)
})

test('The native combat unit governs entry to an enemy zone for its own carrier, while unescorted trucks remain barred',()=>{
  const c=mock([infantry('i','C4020',{carriable:'infantry'})])
  c.phase='logistics'
  L.deposit(c,'C4020',{water:20,trucks:{medium:4}})
  L.begin(c)
  choose(c,'mount-i-'+c.logistics.axis.trucks[0].id)
  c.view.pieces.i.motorised=4
  L.finish(c)
  c.view.zoc.C4021=true
  assert.equal(L.route(c,'C4020','C4021'),null)
  assert.equal(L.escortAllowed(c,['i'],.5,['C4021']),true)
  assert.equal(L.escortAllowed(c,['i'],.5,['E3613']),false)
})

test('§49.17 emergency siphoning moves real fuel from enemy breakdowns, never from destroyed tanks',()=>{
  const c=mock([infantry('tank','C3919',{unit_type:'Tank Bn-Eq'}),
    infantry('enemy','C3919',{unit_type:'Tank Bn-Eq',side:'cw'})])
  const ours=c.logistics.axis.units.tank,enemy=c.logistics.cw.units.enemy
  ours.fuel=0
  const after=structuredClone(c.view)
  after.broken_down={C3919:[{side:'cw',nation:'cw',weapon:'Matilda',points:2}]}
  L.landEvents(c,[{'broke-down':{piece:'enemy',points:2,weapon:'Matilda'}}],after)
  assert.equal(enemy.fuel,4)
  assert.equal(c.logistics.cw.vehicleFuel[0].fuel,4)
  delete c.view.pieces.enemy;c.phase='logistics';L.begin(c)
  choose(c,'request-tank');choose(c,'recover-fuel-vehicle-cw-0')
  assert.equal(ours.fuel,4)
  assert.equal(ours.cp,3)
  assert.equal(c.logistics.cw.vehicleFuel[0].fuel,0)
  assert.equal(c.logistics.cw.vehicleFuel[0].siphonCP,3)
  L.landEvents(c,[{'tanks-destroyed':{piece:'enemy',points:2,hex:'C3919',weapon:'Matilda'}}])
  assert.throws(()=>L.act(c,'request-tank'),/unavailable/)
})
test('§49.17 captured broken trucks and abandoned enemy trucks can be drained only up to tank space',()=>{
  const c=mock([infantry('tank','C3919',{unit_type:'Tank Bn-Eq'})])
  const u=c.logistics.axis.units.tank
  c.logistics.axis.wrecks=[{hex:'C3919',origin:'cw',type:'medium',count:1,fuel:6}]
  L.deposit({...c,side:'cw'},'C3919',{trucks:{heavy:1}})
  const abandoned=c.logistics.cw.trucks[0]
  abandoned.abandoned='1.1'
  c.phase='logistics';L.begin(c)
  u.fuel=2
  choose(c,'request-tank');choose(c,'recover-fuel-wreck-axis-0')
  assert.equal(u.fuel,8)
  assert.equal(c.logistics.axis.wrecks[0].fuel,0)
  u.fuel=7
  choose(c,'request-tank');choose(c,'recover-fuel-truck-cw-0')
  assert.equal(u.fuel,8);assert.equal(abandoned.fuel,5)
  assert.equal(u.cp,6)
})
test('§§8.83–88 off-map supply trucks can pause, reverse and unload later with fuel accounted for',()=>{
  const c=mock([]),s=c.logistics.axis
  const d=L.deposit(c,'Tunisia',{stores:30,fuel:120,trucks:{medium:2}})
  c.phase='convoy';L.begin(c)
  const t=s.trucks[0]
  choose(c,'road-'+t.id+'-stores')
  assert.equal(d.stores,0);assert.equal(d.fuel,84)
  const advance=()=>{L.finish(c);if(++c.stage>3){c.turn++;c.stage=1};L.begin(c)}
  advance();assert.equal(t.transit.left,3)
  choose(c,'pause-'+t.id)
  advance();assert.equal(t.transit.left,3)
  assert.ok(L.validate(JSON.parse(JSON.stringify(c.logistics))))
  choose(c,'return-'+t.id)
  assert.equal(t.transit.left,1)
  advance();assert.equal(t.transit.unloading,true)
  assert.equal(d.stores,0)
  advance();assert.equal(t.transit,undefined)
  assert.equal(d.stores,30)
  assert.equal(t.fuel+d.fuel,108)
  assert.equal(t.hex,'Tunisia')
  assert.equal(L.available(c,'A2703','stores'),0)
})
test('§8.85 empty trucks can return west from the map gateway and reverse',()=>{
  const c=mock([])
  const d=L.deposit(c,'A2703',{fuel:20,trucks:{medium:1}})
  c.phase='convoy';L.begin(c)
  const t=c.logistics.axis.trucks[0]
  choose(c,'west-'+t.id+'-Tripoli')
  assert.equal(t.transit.left,1)
  assert.equal(d.fuel,14)
  choose(c,'return-'+t.id)
  L.finish(c);c.stage++;L.begin(c)
  assert.equal(t.transit,undefined)
  assert.equal(t.hex,'A2703')
})
test('§§21.63–67 towing moves broken trucks toward the nearest facility for no supplies, once per repair phase',()=>{
  const c=mock([infantry('u','C4020')]),s=c.logistics.axis
  c.view.repair_sites={axis:{C4021:'temporary'}}
  const d=L.deposit(c,'C4020',{stores:5,fuel:5,water:5})
  s.wrecks=[{hex:'C4020',type:'medium',count:3,fuel:8,cargo:{...empty(),stores:12}}]
  c.phase='truck-repair';L.begin(c);choose(c,'tow-0-C4021')
  assert.equal(s.wrecks[0].hex,'C4021')
  assert.deepEqual(d,{...empty(),stores:5,fuel:5,water:5})
  assert.equal(s.wrecks[0].fuel,8)
  assert.ok(!L.options(c).some(x=>x.id.startsWith('tow-')||x.id.startsWith('repair-')))
  L.finish(c);c.stage++;L.begin(c)
  const stock=L.deposit(c,'C4021',{fuel:4,stores:4})
  choose(c,'workshop-C4021-medium-axis')
  assert.equal(stock.fuel,1);assert.equal(stock.stores,1)
  assert.equal(s.trucks[0].count,1)
  assert.equal(s.trucks[0].cargo.stores+s.wrecks[0].cargo.stores,12)
  assert.equal(s.trucks[0].fuel+s.wrecks[0].fuel,8)
})
test('§22.15 native tank repairs debit attempted points even on failure and reject insufficient stocks',()=>{
  const c=mock([])
  const h='C3919',weapon='Pz IV D',d=L.deposit(c,h,{stores:5,fuel:3})
  c.view.broken_down={[h]:[{points:6,side:'axis',weapon,towed:2}]}
  const order={repair:{hex:h,weapon}}
  assert.equal(L.repairAllowed(c,order),false)
  assert.throws(()=>L.chargeRepair(c,order,[{'field-repaired':{attempted:4,repaired:0}}]),/22.15/)
  assert.equal(d.fuel,3)
  d.fuel=8
  assert.equal(L.repairAllowed(c,order),true)
  L.chargeRepair(c,order,[{'field-repaired':{attempted:4,repaired:0}}])
  assert.equal(d.fuel,4);assert.equal(d.stores,5)
  L.chargeRepair(c,{'repair-destroyed-tanks':{hex:h,weapon,points:2}},[{'destroyed-tanks-repaired':{attempted:2}}])
  assert.equal(d.fuel,0);assert.equal(d.stores,1)
})
test('§24.8 temporary sites use actual rested builders, pay up front and return salvage on dismantling',()=>{
  const c=mock([infantry('e','C4020',{unit_type:'Engineer battalion'})]),s=c.logistics.axis
  c.phase='works';c.view.repair_sites={axis:{}}
  const d=L.deposit(c,'C4020',{fuel:50,stores:250})
  L.worksAct(c,'facility.build.C4020')
  assert.equal(d.fuel+d.stores,0)
  assert.deepEqual(L.worksBuilders(c),['e'])
  c.view.workers_rested=['e'];L.completeWorks(c,null,['e'])
  assert.equal(s.siteProjects[0].left,1)
  L.completeWorks(c,null,[])
  assert.equal(s.siteProjects[0].left,0)
  L.completeWorks(c,null,[],true)
  assert.deepEqual(s.temporarySites,['C4020'])
  assert.equal(L.facilityHit(c,'axis','C4020'),true)
  assert.deepEqual(s.closedSites,['C4020'])
  c.stage++;c.phase='logistics';L.begin(c)
  assert.deepEqual(s.closedSites,[])
  c.phase='works';L.worksAct(c,'facility.dismantle.C4020')
  L.completeWorks(c,null,[]);L.completeWorks(c,null,[],true)
  assert.equal(d.stores,120);assert.equal(d.fuel,25)
  assert.deepEqual(s.temporarySites,[])
  assert.deepEqual(s.removedSites,['C4020'])
})

test('§21.55 a captured marker may relocate once within three passable hexes of the original site',()=>{
  const c=mock([infantry('i','C4021')])
  c.phase='convoy';L.begin(c)
  c.logistics.cw.wrecks=[{hex:'C4020',type:'light',count:1,fuel:3}]
  L.landEvents(c,[{moved:{pieces:['i'],from:'C4020',to:'C4021'}}])
  const w=c.logistics.axis.wrecks[0]
  assert.equal(w.capturedFrom,'C4020')
  assert.throws(()=>L.act(c,'relocate-0-E3613'),/unavailable/)
  choose(c,'relocate-0-C4020')
  assert.equal(w.hex,'C4020')
  assert.equal(w.fuel,3)
  assert.equal(L.options(c).some(x=>x.id.startsWith('relocate-')),false)
})
test('Declared enemy zones use affected hexes for trucks and rail, separately from undeclared projections',()=>{
  const c=mock([])
  c.side='cw';c.phase='convoy';L.begin(c)
  c.view.campaign_zoc={axis:[],cw:['C4021','D3133']}
  assert.equal(L.route(c,'C4020','C4021'),null)
  assert.equal(L.railAllowed(c,'E3613','D3714'),false)
  c.view.campaign_undeclared=c.view.campaign_zoc
  c.view.campaign_zoc={axis:[],cw:[]}
  assert.equal(L.route(c,'C4020','C4021').cp,.5)
  assert.equal(L.railAllowed(c,'E3613','D3714'),true)
})
test('A paid workshop project stays synchronized with the native board through three rested stages',t=>{
  const g=Game.combinedGame('grazianis-offensive',7n)
  t.after(()=>g.free())
  LandOrders.deploy(g)
  // The initial Axis allocation uses both slots. Model a prior dismantling.
  const ledger=structuredClone(g.state.logistics)
  ledger.axis.removedSites=['A4827']
  g.state.logistics=ledger
  g.sync()
  let built,remaining=3
  for(let i=0;i<420;i++){
    const v=JSON.parse(g.view()),s=v.to_act
    const options=LandOrders.candidates(g,v)
    let order=options[0]?.order
    if(!v.support&&v.clock.phase==='movement-combat'){
      const decline=options.find(x=>x.order==='pass'||x.order==='end-segment')
      if(decline)order=decline.order
    }
    if(!built&&s==='axis'&&v.support?.phase==='works'){
      const choice=g.choices().find(x=>x.id.startsWith('facility.build.'))
      if(choice){order={campaign:choice.id};built=choice.hex}
    }
    const result=JSON.parse(g.apply(s,JSON.stringify(order)))
    assert.ok(result.ok,result.illegal?.reason)
    if(!built)continue
    const ledger=g.state.logistics.axis
    if(ledger.siteProjects?.[0]?.left<remaining)remaining=ledger.siteProjects[0].left
    if(ledger.temporarySites?.includes(built)){
      assert.equal(remaining,0)
      assert.equal(JSON.parse(g.view()).clock.phase,'organisation')
      assert.equal(JSON.parse(g.view()).repair_sites.axis[built],'temporary')
      const save=g.save(),copy=Game.load(save)
      try{assert.equal(copy.save()===save,true);assert.equal(copy.view()===g.view(),true)}
      finally{copy.free()}
      return
    }
  }
  assert.fail('Workshop did not reach the native board within the allotted stages')
})
test('§§8.89 and 21.67 off-map towing reaches Tripoli after six stages and excludes a same-stage workshop roll',()=>{
  const c=mock([]),s=c.logistics.axis
  c.phase='truck-repair';c.view.repair_sites={axis:{}}
  s.wrecks=[{hex:'A2802',type:'light',count:2,fuel:3}]
  L.deposit(c,'Tripoli',{fuel:10,stores:10})
  L.begin(c);choose(c,'tow-0-Tripoli')
  const next=()=>{L.finish(c);if(++c.stage>3){c.stage=1;c.turn++};L.begin(c)}
  const invalid=structuredClone(c.logistics)
  invalid.axis.wrecks[0].towRoad.left=-1
  assert.throws(()=>L.validate(invalid),/broken truck/)
  for(let n=5;n>0;n--){
    assert.equal(s.wrecks[0].towRoad.left,n)
    assert.ok(L.validate(JSON.parse(JSON.stringify(c.logistics))))
    next()
  }
  assert.equal(s.wrecks[0].hex,'Tripoli')
  assert.equal(s.wrecks[0].fuel,3)
  assert.ok(!L.options(c).some(x=>x.id.startsWith('workshop-')))
  next()
  choose(c,'workshop-Tripoli-light-axis')
  assert.equal(s.dumps.Tripoli.stores,8)
  assert.equal(s.dumps.Tripoli.fuel,8)
})
test('An eastbound delivery waits at a denied gateway without burning fuel and resumes on reopening',()=>{
  const c=mock([]),s=c.logistics.axis
  L.deposit(c,'Tripoli',{fuel:60,stores:10,trucks:{medium:1}})
  c.phase='convoy';L.begin(c)
  const t=s.trucks[0]
  choose(c,'road-'+t.id+'-stores')
  const next=()=>{L.finish(c);if(++c.stage>3){c.stage=1;c.turn++};L.begin(c)}
  next()
  const budget=t.transit.budget
  c.view.campaign_zoc={axis:['A2703']}
  next()
  assert.equal(t.transit.left,1)
  assert.equal(t.transit.budget,budget)
  assert.equal(t.hex,'Tripoli')
  c.view.campaign_zoc.axis=[]
  next()
  assert.equal(t.hex,'A2703')
  assert.equal(t.transit,undefined)
  assert.equal(s.dumps.A2703.stores,10)
})

test('§49.13 charges only newly started five-CP blocks per vehicle per stage, including split formations and interrupted movement',()=>{
  const tank={toe:1,cpa:'25',nation:'de',unit_type:'Tank Bn-Eq',weapons:[{weapon:'PzIVD',points:1}]}
  const c=mock([infantry('x','C4021',tank),infantry('y','C4021',tank)])
  const once=L.movementCost(c,['x','y'],12)
  assert.equal(once,24)
  const move=(ids,cp)=>{
    const bill=L.movementCost(c,ids,cp)
    L.recordMovement(c,ids,cp)
    return bill
  }
  assert.equal(move(['x','x'],.5),4)
  assert.equal(move(['x'],1.5),0)
  c.view.pieces.x.cp_spent=9
  c.logistics.axis.units.x.cp=7
  assert.equal(move(['x','y'],3),4)
  assert.equal(move(['y'],2),0)
  c.logistics=JSON.parse(JSON.stringify(c.logistics))
  assert.ok(L.validate(c.logistics))
  const unchanged=JSON.stringify(c.logistics)
  assert.equal(L.movementCost(c,['x','y'],.25),8)
  assert.equal(JSON.stringify(c.logistics),unchanged)
  assert.equal(move(['x','y'],5),8)
  assert.equal(move(['x','y'],2),8)
  assert.equal(move(['x','y'],3),0)
  c.stage++
  assert.equal(move(['x','y'],.25),8)
  assert.equal(move(['x','y'],4.75),0)
  c.turn++
  assert.equal(move(['x','y'],.25),8)
  assert.throws(()=>L.recordMovement(c,['x'],-1),/Invalid movement/)
  c.logistics.axis.units.x.moveCP=-1
  assert.throws(()=>L.validate(c.logistics),/movement fuel ledger/)
})
test('§12.46 blind bombardment hits only a real target and its parent, with no terrain protection or identity leakage',()=>{
  const h='C4021',rolls=[6,4]
  const c=mock([infantry('classified',h,{parent:'hq'}),infantry('hq',h,{kind:'hq'}),infantry('other',h)],rolls)
  const s=c.logistics.axis
  L.deposit(c,h,{trucks:{light:4,medium:4,heavy:4}})
  L.deposit(c,h,{trucks:{medium:4}})
  const [own,parent,other,parked]=s.trucks
  own.attached='classified';parent.attached='hq';other.attached='other'
  own.cargo.stores=24;parent.cargo.ammo=16
  c.side='cw'
  const barrage={side:'cw',victim:'classified',target:'blind',points:9,shift:-3,losses:0}
  L.landEvents(c,[{barrage}])
  assert.deepEqual(s.trucks.map(t=>t.count),[3,3,4,4])
  assert.equal(own.cargo.stores,18);assert.equal(parent.cargo.ammo,12)
  assert.equal(own.fuel,24);assert.equal(parent.fuel,18);assert.equal(parked.fuel,24)
  assert.equal(rolls.length,0)
  assert.ok(c.events.some(x=>x.includes('d66 64')&&x.includes('2 truck')))
  assert.ok(!c.events.some(x=>x.includes('classified')))
  assert.ok(L.validate(c.logistics))
  c.view.pieces.hq.location.hex='C4020'
  own.attached=null
  rolls.push(6,6)
  L.landEvents(c,[{barrage},{'facility-barrage':barrage}])
  assert.equal(rolls.length,2)
})
test('§12.46 simultaneous rolls consume both d66 pairs even when the first hit would destroy the last truck',()=>{
  const rolls=[6,6,6,6],c=mock([infantry('i')],rolls)
  L.deposit(c,'C3919',{trucks:{medium:1}})
  c.logistics.axis.trucks[0].attached='i'
  const barrage={side:'cw',target:'i',points:18,shift:0}
  L.landEvents(c,[{barrage},{barrage}])
  assert.equal(rolls.length,0)
  assert.equal(c.logistics.axis.trucks.length,0)
  assert.equal(c.events.filter(x=>x.includes('d66')).length,2)
})
test('§12.6 rider losses also destroy trucks and only dismount survivors with insufficient lift',()=>{
  for(const [type,count,left] of [['light',8,3],['medium',4,3],['heavy',2,0]]){
    const c=mock([infantry('i','C4021',{carriable:'infantry'})],[1,1])
    L.deposit(c,'C4021',{trucks:{[type]:count}})
    c.phase='logistics';L.begin(c)
    const s=c.logistics.axis,t=s.trucks[0]
    choose(c,'mount-i-'+t.id)
    c.view.pieces.i.motorised=4
    const after=structuredClone(c.view)
    after.pieces.i.toe=3
    L.landEvents(c,[{barrage:{side:'cw',victim:'i',points:2,losses:1}}],after)
    assert.equal(t.count,count-1)
    assert.equal(t.rider,left?'i':undefined)
    assert.deepEqual(c.changes.at(-1),{kind:'motorise',piece:'i',amount:left})
    assert.ok(L.validate(c.logistics))
  }
})
test('§12.46 standing truck loss preference breaks equal allocations and §41.35 hits only loose trucks',()=>{
  const h='C4020',c=mock([infantry('i',h)],[6,6])
  L.deposit(c,h,{trucks:{light:3,medium:3,heavy:3}})
  const s=c.logistics.axis,[t1,t2]=s.trucks
  t1.attached=t2.attached='i';t1.cargo.stores=18;t2.cargo.fuel=360
  c.phase='logistics';L.begin(c)
  choose(c,'protect-stores')
  assert.ok(L.validate(JSON.parse(JSON.stringify(c.logistics))))
  L.landEvents(c,[{barrage:{side:'cw',victim:'i',points:3,losses:0}}])
  assert.deepEqual(s.trucks.map(t=>t.count),[3,2,3])
  assert.equal(L.truckLoss(c,'axis',h,5,'unattached'),3)
  assert.deepEqual(s.trucks.map(t=>t.count),[3,2])
  assert.equal(t1.cargo.stores,18);assert.equal(t2.cargo.fuel,240)
})
test('§40.61 strafing eliminates the physical trucks carrying the infantry points lost',()=>{
  const c=mock([infantry('i','C4021',{carriable:'infantry'})])
  L.deposit(c,'C4021',{trucks:{light:8}})
  c.phase='logistics';L.begin(c)
  const t=c.logistics.axis.trucks[0]
  choose(c,'mount-i-'+t.id)
  c.view.pieces.i.motorised=4
  assert.equal(L.riderLoss(c,'cw','i',1),0)
  assert.equal(L.riderLoss(c,'axis','i',1),2)
  assert.equal(t.count,6);assert.equal(t.rider,'i')
  assert.equal(L.riderLoss(c,'axis','i',1),2)
  assert.deepEqual(c.changes.at(-1),{kind:'motorise',piece:'i',amount:2})
  assert.equal(t.count,4)
  assert.equal(L.riderLoss(c,'axis','i',4),4)
  assert.equal(c.logistics.axis.trucks.length,0)
  assert.ok(L.validate(c.logistics))
})

test('§27.52 raiders passing through do not capture stores, seize the railroad or automatically destroy a pipe',()=>{
  const h='D3133',c=mock([infantry('r',h,{kind:'raider'}),infantry('i','D3132')])
  const s=c.logistics.cw
  s.pipeline[h]=true
  s.dumps[h]={...empty(),stores:80}
  const pass=pieces=>L.landEvents(c,[{moved:{pieces,from:'D3132',to:h}}])
  assert.equal(L.movementCost(c,['r'],15),0)
  pass(['r'])
  assert.equal(s.dumps[h].stores,80)
  assert.equal(s.pipeline[h],true)
  assert.equal(c.logistics.axis.rail[h],undefined)
  L.begin(c)
  assert.equal(s.dumps[h].stores,80)
  pass(['r','i'])
  assert.equal(s.dumps[h],undefined)
  assert.equal(c.logistics.axis.dumps[h].stores,40)
  assert.equal(c.logistics.axis.rail[h],true)
})
test('§27.52 addendum a raid severs water but leaves rail traffic open until a ten-store repair',()=>{
  const h='D3133',c=mock([infantry('engineer',h,{side:'cw',unit_type:'Engineer battalion'})])
  c.side='cw';c.phase='logistics'
  const d=L.deposit(c,h,{stores:10})
  L.begin(c)
  assert.equal(L.available(c,'D3714','water'),Infinity)
  assert.equal(L.breakPipe(c,'cw',h),false)
  assert.ok(L.breakPipe({...c,side:'axis'},'cw',h,true))
  assert.equal(L.breakPipe(c,'cw',h,true),false)
  L.refresh(c)
  assert.equal(L.available(c,h,'water'),0)
  assert.equal(L.available(c,'D3714','water'),0)
  assert.equal(L.railAllowed(c,'D3714','E3613'),true)
  assert.ok(L.validate(JSON.parse(JSON.stringify(c.logistics))))
  d.stores=9
  assert.throws(()=>L.act(c,'pipe-'+h),/unavailable/)
  d.stores=10
  assert.match(L.options(c).find(x=>x.id==='pipe-'+h).title,/repair/)
  choose(c,'pipe-'+h)
  assert.equal(d.stores,0)
  assert.deepEqual(L.builders(c),['engineer'])
  assert.equal(L.available(c,'D3714','water'),0)
  c.view.workers_rested=['engineer']
  SandWorks.complete(c)
  assert.equal(L.available(c,'D3714','water'),0)
  SandWorks.complete(c,null,[],true)
  assert.equal(L.available(c,'D3714','water'),Infinity)
  assert.equal(c.logistics.cw.pipeline[h],undefined)
  assert.equal(c.logistics.cw.railPipeCuts[h],undefined)
  assert.deepEqual(L.builders(c),[])
  assert.equal(L.railAllowed(c,'D3714','E3613'),true)
  assert.equal(L.breakPipe(c,'cw',h,true),true)
  assert.ok(!L.options(c).some(x=>x.id==='pipe-'+h))
})
test('§27.58 a successful raid takes one point and its load from only the chosen convoy',()=>{
  const c=mock([]),h='C4020',s=c.logistics.axis
  L.deposit(c,h,{trucks:{medium:3,light:2}})
  L.deposit(c,h,{trucks:{light:5,heavy:2}})
  L.deposit(c,'Tripoli',{trucks:{medium:1}})
  const [target,untouched,attached,transit,offmap]=s.trucks
  target.cargo.stores=12
  attached.attached='i';transit.transit={to:'Tripoli',left:1}
  const others=JSON.stringify(s.trucks.slice(1))
  c.side='cw'
  for(const id of [attached.id,transit.id,offmap.id,'T9999'])assert.equal(L.raidTruck(c,'axis',id),0)
  assert.equal(L.raidTruck(c,'axis',target.id),1)
  assert.equal(target.count,1);assert.equal(target.fuel,8);assert.equal(target.cargo.stores,6)
  assert.equal(JSON.stringify(s.trucks.slice(1)),others)
  assert.equal(L.raidTruck(c,'axis',target.id),1)
  assert.equal(L.raidTruck(c,'axis',target.id),0)
  assert.equal(s.trucks.includes(target),false)
  assert.equal(untouched.count,3)
  assert.equal(JSON.stringify(s.trucks),others)
})
test('§§62.5 and 63.73 historical water lines are active raid targets in the combined game',t=>{
  for(const [slug,owner,cut,downstream] of [
    ['operation-crusader','cw','C3330','C3029'],
    ['the-last-chance','axis','C4707','D3516']
  ]){
    const g=Game.combinedGame(slug,7n)
    t.after(()=>g.free())
    LandOrders.deploy(g)
    const c=g.ctx({side:owner})
    assert.equal(L.available(c,downstream,'water'),Infinity)
    assert.equal(L.breakPipe(c,owner,cut,true),true)
    assert.notEqual(L.available(c,downstream,'water'),Infinity)
    const copy=Game.load(g.save())
    t.after(()=>copy.free())
    const persisted=copy.ctx({side:owner})
    L.refresh(persisted)
    assert.notEqual(L.available(persisted,downstream,'water'),Infinity)
    assert.ok(L.validate(persisted.logistics))
  }
})

test('§51.23 puts only as many units on half rations as the shortage takes',()=>{
  const run=stores=>{
    const c=mock([infantry('one'),infantry('two','C3919',{toe:6})])
    c.logistics.axis.dumps.C3919={...empty(),stores}
    L.begin(c)
    const offered=L.options(c).some(x=>x.id==='half-C3919')
    if(offered)L.act(c,'half-C3919')
    L.finish(c)
    const {one,two}=c.logistics.axis.units
    return {offered,half:[one.half===true,two.half===true],short:[one.short,two.short],left:c.logistics.axis.dumps.C3919.stores}
  }
  assert.deepEqual(run(40),{offered:false,half:[false,false],short:[0,0],left:0})
  assert.deepEqual(run(39),{offered:true,half:[true,false],short:[0,0],left:7})
  assert.deepEqual(run(31),{offered:true,half:[false,true],short:[0,0],left:3})
  assert.deepEqual(run(20),{offered:true,half:[true,true],short:[0,0],left:0})
})

test('§§8.88 and 51.11 units in the Tripoli box eat from its dump and go short without it',()=>{
  const c=mock([infantry('unit','',{location:{box:'tripoli'}})])
  c.logistics.axis.dumps.Tripoli={...empty(),stores:20}
  end(c)
  assert.equal(c.logistics.axis.dumps.Tripoli.stores,4)
  assert.equal(c.logistics.axis.units.unit.short,0)
  c.turn=2;end(c)
  assert.equal(c.logistics.axis.units.unit.short,1)
  assert.deepEqual(c.changes.map(x=>[x.effect??x.kind,x.piece??x.id]),[['cohesion','unit']])
  c.logistics.axis.dumps.Tripoli.stores=8;c.turn=3
  L.begin(c);choose(c,'half-Tripoli');L.finish(c)
  assert.equal(c.logistics.axis.units.unit.short,0)
  assert.equal(c.logistics.axis.dumps.Tripoli.stores,0)
})

test('§§49.16 and 50.15 the player chooses whether carried supplies or the local stocks go first',()=>{
  const c=mock([infantry('a','C3919',{toe:3,unit_type:'Tank Bn-Eq'})]),s=c.logistics.axis
  c.phase='logistics';L.begin(c)
  Object.assign(s.units.a,{fuel:20,ammo:5})
  L.deposit(c,'C3919',{fuel:20,ammo:20})
  const bill=L.movementCost(c,['a'],5)
  const move=()=>L.call(c,'land.settle',[{move:{pieces:['a'],path:['C3920']}},[{moved:{pieces:['a'],from:'C3919',to:'C3920',cost:5}}],[]],c.view)
  move()
  assert.deepEqual([s.units.a.fuel,s.dumps.C3919.fuel],[20,20-bill])
  choose(c,'source-C3919')
  move()
  assert.equal(s.dumps.C3919.fuel,20-bill)
  assert.ok(s.units.a.fuel<20)
  L.consume(c,'C3919','ammo',7,['a'])
  assert.deepEqual([s.units.a.ammo,s.dumps.C3919.ammo],[0,18])
  choose(c,'source-C3919')
  s.units.a.ammo=5
  L.consume(c,'C3919','ammo',7,['a'])
  assert.deepEqual([s.units.a.ammo,s.dumps.C3919.ammo],[5,11])
})

test('§48.0 water may go out before the other orders of the phase, and only once',()=>{
  const c=mock(),s=c.logistics.axis
  c.phase='logistics';L.begin(c)
  L.deposit(c,'C3919',{water:3})
  choose(c,'water-now')
  assert.equal(s.dumps.C3919.water,2)
  assert.ok(!L.options(c).some(x=>x.id==='water-now'))
  L.finish(c)
  assert.equal(s.dumps.C3919.water,2)
  c.stage=2;c.phase='logistics';L.begin(c);L.finish(c)
  assert.equal(s.dumps.C3919.water,1)
})
test('§§8.83 and 8.88 Axis reinforcements leave Tripoli and take fuel from its dump for the whole way',t=>{
  const g=Game.combinedGame('rommels-arrival',7n)
  t.after(()=>g.free())
  LandOrders.deploy(g)
  let v,road
  for(let i=0;i<600&&!road;i++){
    v=JSON.parse(g.view())
    const list=LandOrders.candidates(g,v)
    road=list.find(x=>x.id.startsWith('road-'))
    if(!road)assert.ok(JSON.parse(g.apply(v.to_act,JSON.stringify(list[0].order))).ok)
  }
  assert.ok(road)
  const {pieces,to}=road.order['move-off-map']
  assert.ok(pieces.every(id=>v.pieces[id].location.box==='tripoli'))
  const dump=g=>g.state.logistics.axis.dumps.Tripoli.fuel
  const poor=Game.load(g.save())
  t.after(()=>poor.free())
  const ledger=structuredClone(poor.state.logistics)
  ledger.axis.dumps.Tripoli.fuel=0
  poor.state.logistics=ledger
  assert.equal(JSON.parse(poor.apply('axis',JSON.stringify(road.order))).illegal.case,'8.83')
  const had=dump(g)
  assert.ok(JSON.parse(g.apply('axis',JSON.stringify(road.order))).ok)
  const paid=had-dump(g)
  assert.ok(paid>0)
  const back=Game.load(g.save())
  t.after(()=>back.free())
  for(const [game,goal] of [[g,to],[back,'tripoli']]){
    let now=JSON.parse(game.view())
    const stage=now.clock.stage
    for(let i=0;i<200;i++){
      now=JSON.parse(game.view())
      if(now.clock.stage!==stage&&now.to_act==='axis'&&now.clock.phase==='movement-combat'&&now.clock.segment==='movement'&&!now.support&&!now.pending)break
      assert.ok(JSON.parse(game.apply(now.to_act,JSON.stringify(LandOrders.candidates(game,now).filter(x=>!x.id.startsWith('road-'))[0].order))).ok)
    }
    const before=dump(game)
    assert.ok(JSON.parse(game.apply('axis',JSON.stringify({'move-off-map':{pieces,to:goal}}))).ok)
    assert.equal(dump(game),before)
  }
})

test('§51.23 the player names the units that go on half rations first',()=>{
  const g=Game.combinedGame('grazianis-offensive',23n)
  try{
    LandOrders.deploy(g)
    const read=()=>JSON.parse(g.view())
    const act=campaign=>assert.ok(JSON.parse(g.apply(read().to_act,JSON.stringify({campaign}))).ok,campaign)
    while(read().support.phase!=='stores')act('end')
    const ask=read().support.commands.map(o=>o.id).find(id=>id==='half-B5925')
    act(ask)
    const named=read().support.commands.map(o=>o.id).filter(id=>id.startsWith(ask+'-'))
    assert.ok(named.length>1)
    act(named.at(-1));act('end')
    assert.equal(g.state.logistics.axis.units[named.at(-1).slice(ask.length+1)].half,true)
    assert.equal(named.filter(id=>!g.state.logistics.axis.units[id.slice(ask.length+1)].half).length>0,true)
  }finally{g.free()}
})
