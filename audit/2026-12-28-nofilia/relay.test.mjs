import test from 'node:test'
import assert from 'node:assert/strict'
import {Game,LandOrders} from '../../land-runtime.mjs'
import {issue,view} from '../../tests/video-tools.mjs'
import {position,baseline} from '../../tests/convoy-fixture.mjs'
import {relay,reserveTrial} from './relay.mjs'
const site='A2703',front='A2405',id='unit:it:1st-libyan-artillery-regt'
function make(){
 const s=position({source:'Tripoli',targetHex:front,rivalHex:'A2406',n:40})
 s.pieces[id]={...baseline.pieces[id],location:{hex:site},parent:null}
 delete s.pieces[id].attached_to
 const a=s.sandfront.logistics.axis
 a.dumps[site]={ammo:0,fuel:0,water:289,stores:0}
 a.loose[site]=true
 a.dumps.Tripoli={ammo:500,fuel:10000,water:0,stores:600}
 a.trucks[0].type='heavy'
 s.clock.stage=2
 for(const x of s.sandfront.queue)x.stage=2
 for (const side of ['axis','cw'])s.sandfront.logistics[side].stage='1.2'
 a.applied['convoy/1.2']='opened'
 return Game.load(JSON.stringify(s))
}

test('One legal construction load, no duplicate on reload',t=>{
 const g=make()
 t.after(()=>g.free())
 const before=g.save(),v=view(g),memory={}
 const ordinary=LandOrders.candidates(g,v)[0].order
 assert.equal(ordinary.campaign,'end')
 const next=relay(g,v,ordinary,memory)
 assert.equal(next.id,'road-T26-stores')
 assert.ok(before===g.save())
 assert.deepEqual(memory,{})
 issue(g,'axis',{campaign:next.id})
 Object.assign(memory,next.remember)
 const after=Game.load(g.save())
 t.after(()=>after.free())
 const [trip]=after.journeys().list.filter(x=>x.kind==='trucks'&&x.to===site)
 assert.deepEqual([trip.count,trip.left],[2,2])
 assert.equal(after.state.logistics.axis.dumps.Tripoli.stores,550)
 assert.equal(relay(after,view(after),ordinary,JSON.parse(JSON.stringify(memory))),undefined)
})

test('The campaign diagnostic counts only accepted orders and isolates each trial',t=>{
 const g=make()
 t.after(()=>g.free())
 const trial=reserveTrial(),v=view(g),before=g.save()
 const ordinary=LandOrders.candidates(g,v)[0].order
 const choice=trial.propose(g,v,ordinary)
 assert.equal(choice.id,'road-T26-stores')
 assert.equal(trial.propose(g,{...v,to_act:'cw'},ordinary),undefined)
 assert.equal(trial.propose(g,{...v,support:null},ordinary),undefined)
 assert.equal(trial.report().stores,0)
 assert.ok(before===g.save())
 issue(g,'axis',{campaign:choice.id})
 trial.accept(choice)
 assert.deepEqual(trial.report(),{mode:'reserve',depots:0,stores:1,fuel:0,water:0,drafts:0,held:0})
 assert.equal(trial.propose(g,view(g),ordinary),undefined)
 assert.equal(reserveTrial().report().stores,0)
})

test('Ordinary jobs, insufficient time and blocked corridors defer the road',t=>{
 const g=make()
 t.after(()=>g.free())
 const ordinary={campaign:'end'}
 assert.equal(relay(g,view(g),{campaign:'auto-convoy'},{}),undefined)
 for(const mode of ['late','issue','zone','no haul','stale']){
   const v=view(g)
   if(mode==='late')v.clock.game_turn=111
   if(mode==='issue')v.clock.stage=1
   if(mode==='zone')v.campaign_zoc.axis=[front]
   if(mode==='no haul')v.support.commands=[]
   const memory=mode==='stale'?{prepare:4}:{}
   assert.equal(relay(g,v,ordinary,memory),undefined,mode)
 }
})

test('Garrison ration and onward route screen before incoming drafts',t=>{
 const g=make()
 t.after(()=>g.free())
 const v=view(g),m=v.field.markers.find(x=>x.hex===site)
 const stores=4*v.pieces[id].toe
 const incoming={id:'move-53-A2703',title:'6 75/27 gun · Tripoli → A2703',
    detail:'2 stages · 60 fuel · 24 stores · onward to A2405',priority:2}
 v.support={phase:'drafts',commands:[incoming]}
 Object.assign(m,{water:200,fuel:200,stores:stores+23})
 const pick=(memory={})=>relay(g,v,{campaign:incoming.id},memory)
 assert.equal(pick().id,'end')
 m.stores++
 const choice=pick()
 assert.equal(choice.id,incoming.id)
 assert.equal(pick(choice.remember).id,'end')
 const detail=incoming.detail
 incoming.detail='2 stages · 24 light trucks · onward to A2405'
 assert.equal(pick().id,'end')
 incoming.detail=detail.replace('A2405','C4321')
 assert.equal(pick().id,'end')
 incoming.detail=detail
 v.support.commands.push({id:'move-63-A2405',priority:4})
 assert.equal(pick().id,'move-63-A2405')
})

test('A single stock batch respects in-flight deliveries and cooldown',t=>{
 const g=make()
 t.after(()=>g.free())
 const v=view(g),m=v.field.markers.find(x=>x.hex===site),memory={built:5}
 Object.assign(m,{water:282,fuel:0,stores:40})
 const job=(kind,amount)=>({id:'road-T10-'+kind,priority:-1,haul:{
   from:'Tripoli',to:site,kind,amount,stages:2,fuel:30,keep:false,dump:true}})
 v.support.commands=[job('stores',150),job('fuel',750),job('water',718)]
 const pick=(target=g)=>relay(target,v,{campaign:'end'},memory)
 const inbound={journeys:()=>({side:'axis',list:[{kind:'trucks',to:site}]})}
 assert.equal(pick(inbound),undefined)
 for(const kind of ['stores','fuel','water']){
   const next=pick()
   assert.equal(next.id,'road-T10-'+kind)
   Object.assign(memory,next.remember)
 }
 assert.equal(pick(),undefined)
 v.clock.stage=3
 assert.equal(pick(),undefined)
})

test('The reserve trial anticipates fuel use before a second water load',t=>{
 const g=make()
 t.after(()=>g.free())
 const v=view(g),m=v.field.markers.find(x=>x.hex===site)
 const memory={built:5,batch:5,stores:5,water:5,fuel:5}
 Object.assign(m,{water:132,fuel:608,stores:164})
 v.clock.game_turn=2
 const job=(kind,amount)=>({id:'road-T10-'+kind,priority:-1,haul:{
   from:'Tripoli',to:site,kind,amount,stages:2,fuel:30,keep:false,dump:true}})
 v.support.commands=[job('fuel',1250),job('water',868)]
 const pick=mode=>relay(g,v,{campaign:'end'},memory,mode)
 assert.equal(pick('metered').id,'road-T10-water')
 const first=pick('reserve')
 assert.equal(first.id,'road-T10-fuel')
 Object.assign(memory,first.remember)
 assert.equal(pick('reserve').id,'road-T10-water')
})
