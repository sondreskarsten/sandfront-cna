import assert from 'node:assert/strict'
import test from 'node:test'
import {Game,LandOrders} from './land-runtime.mjs'
import './raids-game.js'

const raid=globalThis.SandRaids
const h='C4414'
const patrol='unit:cw:lrdg-1'
const sas='unit:cw:sas'
const stock=()=>({ammo:11,fuel:50,water:0,stores:100})
const army=()=>({dumps:{},dummies:[],pipe:{},pipeline:{},trucks:[],wrecks:[],units:{},rail:{}})
function position(dice=[1],cp=50){
  const p={id:patrol,kind:'raider',side:'cw',location:{hex:h},toe:0}
  const c={side:'cw',phase:'movement-combat',turn:1,stage:1,group:1,scenario:'grazianis-offensive',
    raids:{},view:{to_act:'cw',clock:{phase:'movement-combat',segment:'movement'},pieces:{[p.id]:p}},
    map:{hexes:[{id:h,terrain:'clear'}],edges:[]},logistics:{cw:army(),axis:army()},events:[],effects:[],
    emit:t=>c.events.push(t),effect:e=>c.effects.push(e),roll:()=>dice.shift()??1,
    raidAllowed:(id,n)=>n<=cp,raidGuard:()=>-1}
  c.air=SandAir.create(c)
  return c
}
const raids=c=>raid.options(c).filter(o=>!/\.(draw|wait|stop)(\.\w+)?$/.test(o.id))
const offers=(c,kind)=>raid.options(c).filter(o=>o.id.includes('.'+kind+'.'))
function take(c,kind){
  const options=offers(c,kind)
  assert.ok(options.length,'Expected raid on '+kind)
  raid.act(c,options[0].id)
  assert.ok(raid.validate(c.raids))
}
function field(c){
  const a=c.air.axis
  a.bases[h]={hex:h,capacity:6,maximum:6,water:false,offmap:false}
  const first=a.squadrons.find(q=>q.model===45),second=a.squadrons.find(q=>q.model===46)
  first.base=second.base=h
  a.squadrons=[first,second]
  return [first,second]
}

test('Both raider sides pay 5 CP, can reveal adjacent dummies and cannot repeat a dump raid this stage',()=>{
  for(const side of ['axis','cw']){
    const c=position([2,3])
    const p=c.view.pieces[patrol]
    c.side=c.view.to_act=p.side=side
    const enemy=c.logistics[side==='axis'?'cw':'axis']
    enemy.dumps.C4415=stock()
    enemy.dumps.C4416=stock()
    enemy.dummies.push('C4413')
    const [real,fake]=offers(c,'dump')
    assert.equal(offers(c,'dump').length,2)
    assert.equal(real.title,fake.title)
    assert.equal(real.priority,fake.priority)
    const before=structuredClone(c.raids)
    c.view.to_act=side==='cw'?'axis':'cw'
    assert.throws(()=>raid.act(c,real.id))
    c.view.to_act=side
    assert.deepEqual(c.raids,before)
    raid.act(c,real.id)
    assert.deepEqual(enemy.dumps.C4415,{ammo:9,fuel:45,water:0,stores:90})
    assert.deepEqual(c.effects,[{kind:'raider-enter',piece:patrol,amount:1,hex:'C4415'},{kind:'raid',piece:patrol,amount:5}])
    assert.throws(()=>raid.act(c,real.id))
    raid.act(c,fake.id)
    assert.equal(enemy.dummies.length,0)
    assert.equal(offers(c,'dump').length,0)
    c.stage++
    assert.equal(offers(c,'dump').length,1)
    assert.ok(raid.validate(c.raids))
  }
})

test('§§27.41, 27.42 a patrol that enters a watched hex to raid may be spotted before the raid',()=>{
  const c=position([6])
  c.logistics.axis.dumps.C4415=stock()
  c.raiderWay=()=>1.5
  c.raiderWatched=()=>true
  assert.ok(offers(c,'dump')[0].detail.includes('6.5 CP'))
  take(c,'dump')
  assert.deepEqual(c.effects.map(e=>e.kind),['raider-enter','lose-raider'])
  assert.equal(c.logistics.axis.dumps.C4415.fuel,50)
})

test('§27.35 a patrol draws once a game-turn, waits when it could not, and is lost without water',()=>{
  const c=position()
  const close=turn=>{c.turn=turn;c.stage=3;SandConvoys.closeStage(c)}
  c.convoys=SandConvoys.create(c)
  c.logistics.cw.dumps[h]={ammo:3,fuel:5,water:2,stores:0}
  raid.act(c,patrol+'.draw')
  assert.deepEqual([c.logistics.cw.dumps[h].ammo,c.logistics.cw.dumps[h].fuel],[2,3])
  assert.ok(!raid.options(c).some(o=>o.id===patrol+'.draw'))
  close(1)
  assert.deepEqual([c.raids.waits||[],c.effects],[[],[]])
  c.logistics.cw.dumps[h].fuel=1
  close(2)
  assert.deepEqual(c.raids.waits,[patrol])
  assert.deepEqual(c.effects,[])
  c.turn=3
  c.logistics.cw.dumps[h].fuel=4
  raid.act(c,patrol+'.draw')
  assert.deepEqual(c.raids.waits,[])
  c.logistics.cw.dumps={}
  c.view.pieces[patrol].location.hex='C4415'
  close(4)
  assert.deepEqual(c.effects,[{kind:'lose-raider',piece:patrol,amount:2}])
  assert.ok(raid.validate(c.raids))
})

test('§27.35 a hidden patrol is counted at the end of the game-turn, whoever acted last',()=>{
  const c=position()
  c.view.pieces={}
  c.patrols=side=>JSON.stringify(side==='cw'?[[patrol,'C4415']]:[])
  c.convoys=SandConvoys.create(c)
  Object.assign(c,{turn:4,stage:3})
  SandConvoys.closeStage(c)
  assert.deepEqual(c.effects,[{kind:'lose-raider',piece:patrol,amount:2}])
  assert.ok(!c.events.join().includes('C4415'),'its hex stays secret')
})

test('A chart 24.18 airfield is reduced by raiders to its last level and never destroyed',()=>{
  const c=position([1,1])
  field(c)
  c.air.axis.bases[h].capacity=2
  take(c,'field')
  assert.equal(c.air.axis.bases[h].capacity,1)
  c.turn++
  assert.equal(offers(c,'field').length,0)
  assert.equal(offers(c,'both').length,0)
})

test('A guard roll must reach raw defence. A surviving patrol still risks elimination on a six',()=>{
  for(const [dice,dead,damaged] of [[[3,3],true,false],[[3,4,1],false,true],[[4,4,6],true,false],[[5,4,1],false,true]]){
    const c=position(dice)
    field(c)
    c.raidGuard=()=>7
    c.logistics.axis.dumps[h]=stock()
    assert.equal(raids(c).length,1)
    take(c,'dump')
    assert.equal(c.effects[0].kind,'raid')
    assert.equal(c.effects.some(e=>e.kind==='lose-raider'),dead)
    assert.equal(c.logistics.axis.dumps[h].fuel,damaged?45:50)
  }
})

test('Airfield and plane attacks are ordered, spend 10 CP and restrict further raids independently',()=>{
  const c=position([1,2,6]),a=c.air.axis
  const [first,second]=field(c)
  const combined=offers(c,'both').find(o=>o.id.endsWith('.46'))
  const before=second.qty
  assert.equal(offers(c,'both').length,2)
  raid.act(c,combined.id)
  assert.equal(c.effects[0].amount,10)
  assert.equal(a.bases[h].capacity,5)
  assert.equal(first.qty,12)
  assert.equal(second.qty,before-3)
  assert.equal(a.losses,3)
  assert.equal(raids(c).length,0)
  c.stage++
  assert.equal(offers(c,'field').length,0)
  assert.equal(offers(c,'planes').length,2)
  take(c,'planes')
  assert.deepEqual(c.effects.at(-1),{kind:'lose-raider',piece:patrol,amount:1})
  assert.ok(SandAir.validate(c.air))
  c.turn++
  assert.equal(offers(c,'field').length,1)
})

test('Landing strips allow aircraft sabotage only, flying boats are immune and major cities bar desert patrol raids',()=>{
  const c=position([1],5)
  const [first,second]=field(c)
  const a=c.air.axis
  assert.equal(offers(c,'both').length,0)
  a.bases[h].capacity=a.bases[h].maximum=1
  assert.equal(offers(c,'field').length,0)
  first.model=39
  second.model=39
  assert.equal(offers(c,'planes').length,0)
  second.model=46
  assert.equal(offers(c,'planes').length,1)
  const tobruk='C4807'
  c.view.pieces[patrol].location.hex=second.base=tobruk
  a.bases[tobruk]={...a.bases[h],hex:tobruk}
  c.logistics.axis.dumps[tobruk]=stock()
  assert.equal(raids(c).length,0)
  c.view.pending={choice:'test'}
  assert.throws(()=>raid.act(c,'anything'))
  assert.deepEqual(c.effects,[])
})

test('SAS may raid on arrival and rolls once per raid, grouping by model across squadrons',()=>{
  const c=position([4])
  const [first,second]=field(c),a=c.air.axis
  const third=structuredClone(first)
  third.id='A120';third.qty=third.armed=third.fuelled=third.ready=1
  third.pilots=[]
  a.squadrons.push(third)
  const p={id:sas,side:'cw',kind:'combat',toe:1,name:'Special Air Service Bde',location:{hex:h}}
  c.view.pieces={[sas]:p}
  SandAir.emergency(c,{pieces:{[sas]:{...p,location:{hex:'C4415'}}}})
  assert.equal(a.bases[h].capacity,6)
  c.raidGuard=()=>0
  assert.equal(offers(c,'sas').length,0)
  c.raidGuard=()=>-1
  take(c,'sas')
  assert.deepEqual(c.effects,[{kind:'raid',piece:sas,amount:3}])
  assert.equal(first.qty+third.qty,9)
  assert.equal(second.qty,9)
  assert.equal(a.losses,7)
  c.turn=2;c.stage=3
  assert.equal(offers(c,'sas').length,0)
  c.turn=3;c.stage=2
  assert.equal(offers(c,'sas').length,1)
  take(c,'sas')
  c.turn=5
  assert.equal(offers(c,'sas').length,0,'same month despite six stages')
  c.turn=7
  assert.equal(offers(c,'sas').length,1)
  assert.ok(SandAir.validate(c.air))
})

test('Water sabotage breaks only the pipe and has one attempt per patrol per stage',()=>{
  const c=position([1])
  const s=c.logistics.axis
  s.pipeline[h]=true
  s.pipeline.C4415=true
  take(c,'pipe')
  assert.ok(!s.pipeline[h])
  assert.ok(s.pipeline.C4415)
  c.view.pieces[patrol].location.hex='C4415'
  assert.equal(offers(c,'pipe').length,0)
  c.stage++
  assert.equal(offers(c,'pipe').length,1)
  assert.deepEqual(c.effects,[{kind:'raid',piece:patrol,amount:5}])
})

test('Defender protects a truck class, raider selects the load and loses one attempt per convoy',()=>{
  const c=position([1])
  const s=c.logistics.axis
  const truck=(id,type)=>({id,type,count:2,hex:h,fuel:10,cargo:stock()})
  s.protectTrucks='heavy'
  s.trucks=[truck('T1','heavy'),truck('T2','light'),truck('T3','light'),{...truck('T4','light'),attached:'u'}]
  s.trucks[1].count=3
  const list=offers(c,'convoy').map(o=>o.id.split('.convoy.')[1].replace(/^C\d+\./,''))
  assert.deepEqual(list,['T2.ammo','T2.fuel','T2.stores','T3.ammo','T3.fuel','T3.stores'])
  const first=offers(c,'convoy')[0]
  raid.act(c,offers(c,'convoy')[4].id)
  assert.equal(offers(c,'convoy').length,0)
  const hit=s.trucks[2]
  assert.deepEqual([hit.count,hit.fuel],[1,5])
  assert.ok(hit.cargo.fuel<50&&hit.cargo.ammo>=0)
  assert.ok(s.trucks.every(t=>t.id==='T3'||t.count===(t.id==='T2'?3:2)))
  assert.throws(()=>raid.act(c,first.id))
})

test('Invalid ledgers fail validation and empty legacy state loads',()=>{
  assert.ok(raid.validate({}))
  for(const invalid of [{turn:0,fields:[]},{stage:2,used:['x']},{sas:-1},{unknown:true},
    {turn:2,fields:[h,h]},{stage:2,used:[{piece:patrol,kind:'dump',hex:h},{piece:patrol,kind:'dump',hex:h}]}]){
    assert.throws(()=>raid.validate(invalid))
  }
})

test('Real LRDG in Rommel’s Arrival reveals itself, spends native CP and damages a controlled dump through a save',()=>{
  let g=Game.combinedGame('rommels-arrival',7n)
  const view=()=>JSON.parse(g.view())
  try{
    LandOrders.deploy(g)
    for(let i=0;i<100;i++){
      const v=view()
      if(!v.support&&v.clock.phase==='movement-combat'&&v.clock.segment==='movement'&&v.to_act==='cw'&&!v.pending)break
      const order=v.support?{campaign:'end'}:LandOrders.candidates(g,v)[0].order
      const r=JSON.parse(g.apply(v.to_act,JSON.stringify(order)))
      assert.ok(r.ok,JSON.stringify(r))
    }
    const p=view().pieces[patrol],site=p.location.hex
    assert.equal(site,'B0513')
    assert.ok(p.hidden)
    const ledger=structuredClone(g.state.logistics)
    ledger.axis.dumps[site]=stock()
    g.state.logistics=ledger
    const fixture=JSON.parse(g.save())
    fixture.sandfront.rng=1
    g.free()
    g=Game.load(JSON.stringify(fixture))
    const order={raid:view().raids.find(o=>o.hex===site&&o.id.includes('.dump.')).id}
    const before=g.save()
    assert.ok(!JSON.parse(g.apply('axis',JSON.stringify(order))).ok)
    assert.equal(g.save(),before)
    assert.ok(JSON.parse(g.apply('cw',JSON.stringify(order))).ok)
    assert.equal(view().pieces[patrol].cp_spent,5)
    assert.ok(!view().pieces[patrol].hidden)
    assert.equal(g.state.logistics.axis.dumps[site].fuel,45)
    assert.ok(!view().raids.some(o=>o.id===order.raid))
    const save=g.save(),loaded=Game.load(save)
    try{
      assert.equal(loaded.save(),save)
      assert.ok(!JSON.parse(loaded.apply('cw',JSON.stringify(order))).ok)
      assert.equal(loaded.save(),save)
    }finally{loaded.free()}
  }finally{g.free()}
})

test('§49.17 a unit without fuel can take some from another in its hex during a movement segment',()=>{
  const c=position()
  const tank=id=>({id,kind:'combat',side:'cw',name:id,nation:'cw',unit_type:'Tank Bn-Eq',equivalent:'battalion',
    location:{hex:h},toe:3,cp_spent:0,cpa:'10'})
  Object.assign(c.view.pieces,{giver:tank('giver'),receiver:tank('receiver')})
  Object.assign(c.logistics.cw.units,{giver:{fuel:6,cp:0},receiver:{fuel:0,cp:0}})
  assert.deepEqual([...new Set(offers(c,'fuel').map(o=>o.id.split('.')[0]))],['receiver'])
  const all=offers(c,'fuel').find(o=>o.id.endsWith('.giver.6'))
  assert.ok(all)
  raid.act(c,all.id)
  assert.equal(c.logistics.cw.units.receiver.fuel,6)
  assert.equal(c.logistics.cw.units.giver.fuel,0)
  assert.deepEqual(c.effects.map(x=>[x.piece,x.kind,x.amount]),[['giver','cp',3],['receiver','cp',3]])
})
