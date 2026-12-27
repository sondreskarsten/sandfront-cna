import assert from 'node:assert/strict'
import {test} from 'node:test'
import {readFileSync} from 'node:fs'
import {campaign,issue,reopen,roundTrip,view} from './video-tools.mjs'
import {LandOrders} from '../land-runtime.mjs'

const {SandLogistics:L,SandProduction:P}=globalThis
const part=id=>JSON.parse(readFileSync(new URL('../vendor/cna/data/map/'+id+'.json',import.meta.url)))[id]
const map={hexes:part('hexes'),edges:part('hexsides'),places:part('places')}

// Controlled native support calls isolate §20.43 from arrival dice.
// The campaign uses one Commonwealth close receipt for both armies.
function school(pieces={}){
  const c={turn:1,stage:1,side:'cw',group:1,scenario:'campaign-game',phase:'arrivals',map,
    view:{pieces,weather:'normal',zoc:{},replacement_room:{}},training:{},roll:()=>2,
    emit:()=>{},effect:()=>assert.fail('Replacement training changed a combat unit')}
  c.logistics=L.create(c)
  c.production=P.create(c)
  for(const side of ['axis','cw'])c.production[side].stocks=[]
  return c
}
function teacher(id,hex,unit_type='Infantry Bn-Eq',side='cw'){
  return {id,name:id,unit_type,kind:'combat',side,nation:side==='cw'?'cw':'it',equivalent:'battalion',
    location:hex==='Tripoli'?{box:'tripoli'}:{hex},toe:2,toe_max:6,morale:1,max_morale:1,cp_spent:0}
}
function stock(c,side){
  return Object.fromEntries(c.production[side].stocks.map(x=>[x.id,x.ready]))
}
function close(c,step){
  c.side='cw'
  c.phase='training'
  c.turn=1+Math.floor((step-1)/3)
  c.stage=1+(step-1)%3
  P.closeStage(c)
  assert.equal(c.training.closed,step)
  const after=structuredClone(c.production)
  P.closeStage(c)
  assert.deepEqual(c.production,after,'Second close changed the deadline')
}

test('3:14:45–3:15:47 | infantry and tank instructors arrive and leave independently at Helwan',()=>{
  const c=school()
  P.land(c,'E1430',{cw3:1,cwInf:2,cw18:3,cw0:4})
  assert.deepEqual(stock(c,'cw'),{cw3:2,cwInf:4,cw18:7,cw0:7})
  assert.match(P.summary(c).join(' '),/E1430.*infantry battalion/)
  assert.match(P.summary(c).join(' '),/E1430.*tank battalion/)
  close(c,1) // Only the gun may be unpacked.
  assert.deepEqual(stock(c,'cw'),{cw3:2,cwInf:5,cw18:8,cw0:8})
  const i=c.view.pieces.i=teacher('i','E1430')
  close(c,2) // Two of six at full morale suffices for infantry and armoured recce.
  assert.deepEqual(stock(c,'cw'),{cw3:2,cwInf:5,cw18:9,cw0:8})
  i.location.hex='E1730'
  c.view.pieces.a=teacher('a','E1430','Tank Bn-Eq')
  close(c,3)
  assert.deepEqual(stock(c,'cw'),{cw3:2,cwInf:6,cw18:9,cw0:9})
  i.location.hex='E1430'
  function trained(n){assert.ok(P.summary(c).some(s=>s.endsWith(' · '+n+' trained')))}
  for(let n=4;n<=5;n++){close(c,n);trained(1)}
  for(let n=6;n<=8;n++){close(c,n);trained(3)}
  close(c,9)
  trained(10)
  assert.deepEqual(stock(c,'cw'),{cw3:2,cwInf:6,cw18:9,cw0:9})
})

test('3:15:00 | an enemy, a company, a green unit or a weak instructor earns no stage',()=>{
  for(const change of [{side:'axis'},{equivalent:'company'},{morale:0},{status:'in-training'},{toe:1}]){
    const c=school({i:{...teacher('i','E1730'),...change}})
    P.land(c,'E1730',{cwInf:5})
    close(c,1)
    assert.equal(stock(c,'cw').cwInf,5,JSON.stringify(change))
  }
})

test('3:14:45 | a major city outside the Delta, Tripoli and the Tunisia issue point are distinct',()=>{
  const h='A4827'
  const c=school({i:teacher('i',h),ax:teacher('ax',h,'Infantry Bn-Eq','axis')})
  P.land(c,h,{cwInf:1,cw3:1}) // Benghazi is outside the Commonwealth schools.
  c.side='axis'
  P.land(c,h,{de0:1,de12:1})
  P.land(c,'Tripoli',{it0:1,it16:1})
  P.land(c,'Tunisia',{it14:1,it15:1})
  close(c,1)
  assert.deepEqual(stock(c,'cw'),{cwInf:5,cw3:3})
  assert.deepEqual(stock(c,'axis'),{de0:4,de12:2,it0:5,it16:8,it14:2,it15:2})
  c.view.pieces.ax.location={box:'tripoli'}
  close(c,2)
  assert.deepEqual(stock(c,'axis'),{de0:5,de12:2,it0:5,it16:9,it14:2,it15:2})
  c.view.pieces.ax.location={box:'tripolitania'}
  c.view.pieces.t=teacher('t','Tripoli','Tank Bn-Eq','axis')
  close(c,3)
  assert.deepEqual(stock(c,'axis'),{de0:6,de12:2,it0:6,it16:9,it14:2,it15:2})
})

test('§20.43 | travel deadlines and already trained points never need a new teacher',()=>{
  const c=school()
  P.land(c,'E1430',{cw18:1,cwInf:5})
  const held=c.production.cw.stocks
  Object.assign(held.find(x=>x.id==='cw18'),{ready:5,transit:true,origin:'E1730',way:4})
  held.find(x=>x.id==='cwInf').ready=1
  for(let n=1;n<=5;n++)close(c,n)
  assert.deepEqual(stock(c,'cw'),{cw18:5,cwInf:1})
})

// Two unedited Combined games order new infantry in preplay. Both sides
// decline optional support, using legal candidates during mandatory combat.
function advance(g,finished){
  let events=[]
  for(let i=0;i<148;i++){
    const v=view(g)
    if(finished(v))return events
    let order='pass'
    if(v.support)order={campaign:'end'}
    else if(v.clock.phase==='initiative-declaration')order={'declare-initiative':{player_a:'axis'}}
    else if(v.pending?.['declare-zoc'])order={'declare-zoc':{exerting:[]}}
    else if(v.clock.phase==='movement-combat'&&!mayPass(g,v.to_act)){
      const options=LandOrders.candidates(g,v)
      order=(options.find(o=>o.order==='end-segment')||options[0]).order
    }
    events=issue(g,v.to_act,order)
  }
  assert.fail('The target operating stage never opened')
}
function mayPass(g,side){
  const trial=g.fork()
  try{return Boolean(JSON.parse(trial.apply(side,'"pass"')).ok)}
  finally{trial.free()}
}
function instructors(g){
  return Object.values(g.board.pieces).filter(p=>p.side==='axis'&&p.location?.box==='tripoli'&&
    p.equivalent==='battalion'&&p.unit_type.startsWith('Infantry')&&p.toe>0)
}

test('3:15:47 | Rommel’s Arrival keeps a real Tripoli instructor for all three stages',t=>{
  const g=campaign(t,'rommels-arrival')
  issue(g,'axis',{campaign:'buy-it0-1'})
  const lot=game=>game.state.production.axis.stocks.find(a=>a.id==='it0')
  advance(g,()=>lot(g))
  assert.deepEqual([view(g).clock.game_turn,view(g).clock.stage],[27,1])
  assert.deepEqual([lot(g).n,lot(g).hex,lot(g).ready],[1,'Tripoli',82])
  const i=instructors(g).find(p=>p.id==='unit:it:10th-bersaglieri-mtr-bn')
  assert.ok(i)
  assert.ok(!('max_morale' in i)&&!('toe_max' in i),'Internal ratings leaked to the map')
  const resumed=reopen(t,g.save())
  for(const step of [79,80,81]){
    advance(resumed,()=>resumed.state.training.closed===step)
    assert.ok(instructors(resumed).some(p=>p.id===i.id))
    assert.equal(lot(resumed).ready,82)
  }
  assert.equal(view(resumed).clock.game_turn,28)
  roundTrip(resumed)
})

test('3:15:00 | Operation Crusader’s five German points miss their first class in empty Tripoli',t=>{
  const g=campaign(t,'operation-crusader')
  issue(g,'axis',{campaign:'buy-de0-5'})
  advance(g,v=>v.support?.phase==='arrivals')
  const lot=game=>game.state.production.axis.stocks.find(a=>a.id==='de0')
  assert.deepEqual([lot(g).n,lot(g).hex,lot(g).ready],[5,'Tripoli',174])
  assert.deepEqual(instructors(g),[])
  advance(g,v=>v.clock.game_turn===58)
  assert.equal(g.state.training.closed,171)
  assert.deepEqual(instructors(g),[])
  assert.deepEqual([lot(g).n,lot(g).ready],[5,175])
  roundTrip(g)
})

test('3:07:50, 3:15:56 | 2/3 Australian completes a morale point before its next lesson',t=>{
  const g=campaign(t,'campaign-game',7n)
  const id='unit:cw:2-3-aus',lesson='study-'+id
  const training=v=>v.support?.phase==='training'
  const index=v=>3*(v.clock.game_turn-1)+v.clock.stage
  const record=()=>g.state.training.roster?.[id]
  for(let stage=1;stage<=6;stage++){
    advance(g,training)
    const v=view(g)
    assert.equal(v.clock.phase,'organisation')
    assert.equal(index(v),stage)
    assert.equal(v.pieces[id].morale,-3)
    assert.equal(record()?.completed??0,stage-1)
    assert.ok(v.support.commands.some(o=>o.id===lesson))
    issue(g,'cw',{campaign:lesson})
    assert.equal(record().stage,stage)
    assert.equal(record().completed,stage-1)
    assert.ok(!view(g).support?.commands.some(o=>o.id===lesson))
    const events=advance(g,next=>index(next)>stage)
    assert.equal(g.state.training.closed,stage)
    assert.equal(record().completed,stage%6)
    assert.equal(view(g).pieces[id].morale,stage===6?-2:-3)
    assert.equal(events.filter(e=>e.campaign?.includes('2/3 Aus completed six stages')).length,stage===6?1:0)
  }
  // GT3 has begun, but its organisation orders have not been taken.
  assert.equal(view(g).clock.phase,'initiative-declaration')
  roundTrip(g)
  advance(g,training)
  assert.equal(view(g).pieces[id].morale,-2)
  assert.equal(record().completed,0)
  issue(g,'cw',{campaign:lesson})
  assert.equal(record().stage,7)
  assert.equal(record().completed,0)
  roundTrip(g)
})

test('3:07:50 | releasing 2/3 Australian cancels the lesson and studying again holds its column',t=>{
  const g=campaign(t)
  const id='unit:cw:2-3-aus'
  advance(g,v=>v.support?.phase==='training')
  const order=campaign=>issue(g,'cw',{campaign})
  order('study-'+id)
  assert.equal(g.state.training.roster[id].stage,1)
  order('release-all')
  assert.equal(g.state.training.roster[id].stage,undefined)
  assert.notEqual(g.board.pieces[id].status,'in-training')
  order('study-'+id)
  assert.equal(g.state.training.roster[id].stage,1)
  assert.notEqual(g.board.pieces[id].status,'in-training')
  const resumed=reopen(t,g.save())
  advance(resumed,v=>!v.support&&!v.pending&&v.clock.segment==='movement'&&v.to_act==='cw')
  const p=resumed.board.pieces
  let leader=id
  while(p[leader].attached_to&&p[p[leader].attached_to]?.location?.hex===p[id].location.hex)
    leader=p[leader].attached_to
  const stack=[leader]
  const before=resumed.save()
  const query=JSON.parse(resumed.reachable('cw',JSON.stringify(stack),'move'))
  assert.equal(query.illegal?.case,'48.0')
  assert.ok(query.illegal.reason.includes(id))
  const travel=JSON.stringify({move:{pieces:stack,path:['E1729']}})
  assert.deepEqual(JSON.parse(resumed.apply('cw',travel)).illegal,query.illegal)
  assert.ok(before===resumed.save(),'A refused move changed the game')
  advance(resumed,()=>resumed.state.training.closed===1)
  assert.equal(resumed.state.training.roster[id].completed,1)
  assert.equal(resumed.state.training.roster[id].stage,undefined)
  roundTrip(resumed)
})

test('3:15:31 | one CP from a pupil or instructor interrupts a morale lesson',t=>{
  const g=campaign(t),id='unit:cw:2-3-aus'
  advance(g,v=>v.support?.phase==='training')
  issue(g,'cw',{campaign:'study-'+id})
  const teacher=g.state.training.roster[id].teacher
  for(const change of ['quiet','reaction','instructor CP','instructor leaves']){
    const pieces=structuredClone({[id]:g.board.pieces[id],[teacher]:g.board.pieces[teacher]})
    const c={turn:1,stage:1,group:1,side:'cw',scenario:'campaign-game',phase:'training',
      training:structuredClone({roster:{[id]:g.state.training.roster[id]}}),view:{pieces},
      emit:()=>{},effect:()=>assert.fail('Interrupted or early morale gain')}
    c.training.roster[id].completed=3
    if(change==='reaction')pieces[id].cp_spent=1
    if(change==='instructor CP')pieces[teacher].cp_spent=1
    if(change==='instructor leaves')pieces[teacher].location={hex:'E1430'}
    P.closeStage(c)
    P.closeStage(c)
    assert.equal(c.training.roster[id].completed,change==='quiet'?4:3,change)
    assert.equal(c.training.roster[id].stage,undefined)
    assert.equal(c.training.closed,1)
  }
})
