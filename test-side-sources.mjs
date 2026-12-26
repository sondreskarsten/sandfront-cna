import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {Game,LandOrders} from './land-runtime.mjs'
import './sim-data.js'
import './logistics-game.js'
import './production-game.js'

const L=globalThis.SandLogistics,P=globalThis.SandProduction
const mapPart=k=>JSON.parse(readFileSync(new URL('vendor/cna/data/map/'+k+'.json',import.meta.url),'utf8'))[k]
const map={hexes:mapPart('hexes'),edges:mapPart('hexsides'),places:mapPart('places')}
const read=g=>JSON.parse(g.view())
const apply=(g,side,order)=>JSON.parse(g.apply(side,JSON.stringify(order)))
function start(t,slug='grazianis-offensive'){
  const g=Game.combinedGame(slug,7n)
  t.after(()=>g.free())
  LandOrders.deploy(g)
  return g
}
function until(g,found,skip=()=>false){
  for(let i=0;i<600;i++){
    const v=read(g)
    if(found(v))return v
    const order=v.support?{campaign:'end'}:LandOrders.candidates(g,v).filter(x=>!skip(x))[0].order
    assert.ok(apply(g,v.to_act,order).ok,JSON.stringify([v.clock,order]))
  }
  assert.fail('not reached')
}
function mock(extra={}){
  const events=[],changes=[]
  const c={scenario:'campaign-game',group:1,turn:1,stage:1,phase:'production',side:'axis',map,events,changes,
    view:{pieces:{},weather:'normal',zoc:{},replacement_room:{}},emit:s=>events.push(s),effect:e=>changes.push(e),roll:()=>2,...extra}
  c.logistics=L.create(c)
  for(const side of ['axis','cw'])Object.assign(c.logistics[side],{trucks:[],dumps:{}})
  c.production=P.create(c)
  return c
}

test('60.31 two Autoblinda 40 points wait trained at Tobruk and nowhere else',()=>{
  const lots=s=>mock({scenario:s}).production.axis.stocks.map(x=>[x.id,x.n,x.hex,x.ready])
  assert.deepEqual(lots('campaign-game'),[['it1',2,'C4807',0]])
  assert.deepEqual(lots('grazianis-offensive'),[['it1',2,'C4807',0]])
  assert.deepEqual(lots('short-campaign-game'),[])
  const c=mock({phase:'replacement'})
  c.view.pieces.R={id:'R',side:'axis',nation:'it',kind:'combat',unit_type:'Reconnaissance Battalion-Eq',id_code:'ww',vehicle:'armoured-car',
    name:'Recce',location:{hex:'C4807'},toe:3,weapons:[]}
  c.view.replacement_room.R=3
  P.begin(c)
  const id=P.options(c).map(x=>x.id).find(x=>x.startsWith('attach-it1-R-'))
  assert.ok(id,JSON.stringify(P.options(c).map(x=>x.id)))
  P.act(c,id)
  assert.equal(c.changes[0].kind,'replacement')
})

test('8.84 a column of replacements waits on the road, or turns back while it is not past the middle',()=>{
  const c=mock({phase:'replacement',turn:20})
  L.deposit(c,'Tripoli',{fuel:900,stores:100,water:100,trucks:{medium:6}})
  L.deposit(c,'A2703',{fuel:30,stores:10,water:10})
  c.view.pieces.I={id:'I',side:'axis',nation:'it',kind:'combat',unit_type:'Infantry Bn-Eq',name:'Bersaglieri',location:{hex:'A2703'},toe:3,cpa:'10'}
  c.view.replacement_room.I=3
  c.production.axis.stocks=[]
  c.production.axis.orders.it0={18:4}
  P.land(c,'Tripoli',{it0:4})
  c.turn=22
  P.begin(c);P.finish(c)
  c.phase='drafts';P.begin(c)
  const act=id=>{assert.ok(P.options(c).some(x=>x.id===id),id+' '+P.options(c).map(x=>x.id));P.act(c,id)}
  const next=()=>{P.finish(c);c.phase='convoy';L.begin(c);L.finish(c);c.stage=c.stage%3+1;if(c.stage===1)c.turn++;c.phase='drafts';P.begin(c)}
  const route=P.options(c).find(x=>x.id.startsWith('route-'));if(route)P.act(c,route.id)
  act('move-2-A2703')
  const lot=()=>c.production.axis.stocks[0]
  const uid=lot().uid,due=lot().ready
  assert.ok(P.validate(structuredClone(c.production)))
  act('pause-lot-'+uid)
  assert.equal(lot().ready,due+1)
  assert.equal(c.logistics.axis.trucks.find(x=>x.transit).transit.left,3)
  assert.ok(!P.options(c).some(x=>x.id==='return-lot-'+uid),'it has not gone anywhere yet')
  next()
  const back=P.options(c).some(x=>x.id==='return-lot-'+uid)
  if(!back)next()
  act('return-lot-'+uid)
  assert.equal(lot().hex,'Tripoli')
  assert.ok(P.validate(structuredClone(c.production)))
  assert.ok(L.validate(c.logistics))
  for(let i=0;i<4;i++)next()
  assert.equal(c.logistics.axis.trucks.filter(x=>x.transit).length,0)
  assert.equal(c.logistics.axis.trucks.reduce((n,x)=>n+(x.hex==='Tripoli'?x.count:0),0),6)
})

test('54.5 loose truck points ride the railway, ten to a stacking point, once in each direction',()=>{
  const c=mock({side:'cw',phase:'convoy'})
  L.deposit(c,'E3613',{fuel:50,trucks:{medium:25}});L.deposit(c,'D3714',{fuel:1})
  L.begin(c)
  const [t]=c.logistics.cw.trucks,id='rail-trucks-'+t.id+'-D3714'
  assert.ok(L.options(c).some(x=>x.id===id),L.options(c).map(x=>x.id).join())
  L.act(c,id)
  const at=h=>c.logistics.cw.trucks.filter(x=>x.hex===h).reduce((n,x)=>n+x.count,0)
  assert.deepEqual([at('E3613'),at('D3714')],[5,20])
  assert.ok(!L.options(c).some(x=>x.id.startsWith('rail-trucks-')&&x.id.endsWith('D3714')))
  assert.ok(L.validate(c.logistics))
})

test('24.16 work stops in any window of its owner, field work too',t=>{
  const g=start(t)
  const v=until(g,v=>v.support?.phase==='works')
  const side=v.to_act
  const pick=v.support.commands.find(o=>o.id.startsWith('road-build.'))
  assert.ok(apply(g,side,{campaign:pick.id}).ok)
  assert.equal(g.state.works.length,1)
  const later=until(g,v=>v.support&&v.support.phase!=='works'&&v.to_act===side)
  const stop=later.support.commands.find(o=>o.id.startsWith('stop.'))
  assert.ok(stop,later.support.phase)
  assert.ok(apply(g,side,{campaign:stop.id}).ok)
  assert.equal(g.state.works.length,0)
})

test('63.31 and 63.48 the free changes of guns are orders of the set-up and the computer gives them',t=>{
  const g=Game.newGame('the-last-chance',7n)
  t.after(()=>g.free())
  const v=read(g)
  assert.ok(v.start_upgrades.length>10)
  const piece='unit:de:605-sp-pzjg-bn'
  assert.ok(v.start_upgrades.some(u=>u.piece===piece))
  assert.ok(apply(g,v.to_act,{'upgrade-at-start':{piece}}).ok)
  assert.equal(read(g).pieces[piece].toe,6)
  assert.ok(apply(g,v.to_act,{'upgrade-at-start':{piece}}).illegal)
  LandOrders.deploy(g)
  assert.equal(read(g).pieces['unit:de:33-pzjg-bn'].weapons.some(w=>w.weapon.startsWith('3.7cm')),false)
})

test('8.83 the trucks of a unit go off the map with it and burn their own fuel',t=>{
  const g=start(t,'rommels-arrival')
  let road
  const v=until(g,v=>{road=!v.support&&LandOrders.candidates(g,v).find(x=>x.id.startsWith('road-'));return road})
  assert.equal(v.to_act,'axis')
  const {pieces}=road.order['move-off-map'],ledger=structuredClone(g.state.logistics)
  const spare=structuredClone(ledger.axis.trucks[0])
  ledger.axis.trucks.push({...spare,id:'T990',hex:'Tripoli',type:'medium',count:3,cp:0,fuel:18,cargo:{ammo:0,fuel:0,stores:0,water:0},attached:pieces[0]})
  g.state.logistics=ledger
  assert.ok(apply(g,'axis',road.order).ok)
  until(g,v=>v.support&&v.to_act==='axis')
  const truck=g.state.logistics.axis.trucks.find(x=>x.id==='T990')
  assert.equal(truck.hex,'Off map')
  assert.equal(truck.attached,pieces[0])
  const back=Game.load(g.save())
  t.after(()=>back.free())
  assert.equal(back.view(),g.view())
})

test('19.62 and 23.12 trained points raise a lost unit again in their city',()=>{
  const c=mock({phase:'replacement',turn:20})
  c.view.pieces.I={id:'I',side:'axis',nation:'it',kind:'combat',unit_type:'Infantry Company',name:'Bersaglieri',location:'eliminated',toe:0,cpa:'10'}
  c.view.rebuilds={I:{most:2,full:[]}}
  c.production.axis.stocks=[]
  c.production.axis.orders.it0={18:4}
  L.deposit(c,'A2703',{stores:10,water:10})
  P.land(c,'A2703',{it0:4})
  c.turn=22
  P.begin(c)
  const id=P.options(c).map(x=>x.id).find(x=>x.startsWith('rebuild-'))
  assert.ok(id,JSON.stringify(P.options(c).map(x=>x.id)))
  P.act(c,id)
  const raised=c.changes.find(x=>x.kind==='rebuild')
  assert.equal(raised.piece,'I')
  assert.equal(raised.hex,'A2703')
  assert.equal(raised.amount,2)
  c.view.rebuilds.I.full=['A2703']
  assert.equal(P.options(c).some(x=>x.id.startsWith('rebuild-')),false)
})

test('17.55, 17.56, 28.3 and 50.16 trucks and loads go to the captor with a unit that surrenders',()=>{
  for(const [die,left] of [[null,10],[1,10],[4,4],[6,0]]){
    const c=mock({phase:'land'})
    c.view.pieces.I={id:'I',side:'axis',nation:'it',kind:'combat',unit_type:'Infantry Bn-Eq',name:'Fanti',location:{hex:'C4020'},toe:3,cpa:'10'}
    c.logistics.axis.trucks=[{id:'T1',hex:'C4020',type:'medium',count:10,cp:0,bp:0,storm:0,column:0,fuel:10,cargo:{ammo:7,fuel:0,stores:5,water:0},attached:'I'}]
    c.logistics.axis.units.I={...c.logistics.axis.units.I,fuel:0,ammo:0,water:0,stores:0,dry:0,short:0,half:false,pasta:false,cp:0,issue:0}
    const after=structuredClone(c.view)
    delete after.pieces.I
    const accepted=die===null?[]:[{'surrender-accepted':{side:'axis',hex:'C4020',to:'C4021',by:'x',guns:1,trucks:die,destroyed:0}}]
    L.landEvents(c,[...accepted,{surrendered:{pieces:['I']}}],after)
    assert.equal(c.logistics.axis.trucks.length,0)
    const wrecks=c.logistics.cw.wrecks
    assert.equal(wrecks.reduce((n,w)=>n+w.count,0),left)
    if(left===10)assert.deepEqual([wrecks[0].cargo.ammo,wrecks[0].cargo.stores,wrecks[0].fuel,wrecks[0].origin],[3,2,10,'axis'])
  }
})

test('28.18 a truck convoy carries prisoners with a guard for every five points',()=>{
  const c=mock({phase:'convoy'})
  c.view.prisoners={axis:{A2604:12}}
  for(const n of [1,2,3])c.view.pieces['g'+n]={id:'g'+n,side:'axis',nation:'it',kind:'combat',unit_type:'Infantry Bn-Eq',name:'Guards',guard:'I',location:{hex:'A2604'},toe:1,cpa:'10'}
  L.deposit(c,'A2604',{fuel:500,water:500,trucks:{medium:20}})
  L.begin(c)
  const o=L.options(c).find(x=>x.id.startsWith('prisoners-'))
  assert.ok(o,JSON.stringify(L.options(c).map(x=>x.id)))
  assert.match(o.detail,/12 prisoner points and 3 guards · 15 medium/)
  L.act(c,o.id)
  const e=c.changes.find(x=>x.kind==='haul-prisoners')
  assert.equal(e.piece,'g1')
  assert.equal(e.amount,12)
  assert.equal(c.logistics.axis.trucks.find(t=>t.hex===e.hex).count,15)
  c.view.marched=['A2604']
  assert.equal(L.options(c).some(x=>x.id.startsWith('prisoners-')),false)
})
