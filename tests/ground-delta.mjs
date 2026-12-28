import {Game,LandOrders} from '../land-runtime.mjs'
import assert from 'node:assert/strict'
import {test} from 'node:test'
import {roundTrip,issue,view} from './video-tools.mjs'
const tank='unit:cw:1-rtr',foot='unit:cw:1-6-rajrf',from='C3824',to='C3825'
const move={move:{pieces:[tank],path:[to]}}
const baseline=(()=>{
 const g=Game.combinedGame('campaign-game',1n)
 try{LandOrders.deploy(g);return JSON.parse(g.save())}finally{g.free()}
})()
function position(){
 const s=structuredClone(baseline)
 for(const p of Object.values(s.pieces))if(p.location.hex)p.location.hex=p.side==='cw'?'D3615':'B1705'
 for(const id of [tank,foot]){
   s.pieces[id].location={hex:from}
   delete s.pieces[id].attached_to
 }
 s.clock={game_turn:1,stage:1,phase:'movement-combat',half:'A',segment:'movement'}
 s.pending=null
 s.player_a='cw'
 s.cycle=0
 s.minefields={}
 s.sandfront.queue=[]
 const {cw}=s.sandfront.logistics
 cw.trucks=[cw.trucks.find(t=>!t.attached&&t.type==='medium')]
 Object.assign(cw.trucks[0],{hex:from,count:3,fuel:18,attached:foot,cargo:{fuel:100,water:0,ammo:0,stores:0}})
 delete cw.dumps[from]
 cw.units[tank].fuel=0
 cw.units[foot].fuel=0
 return s
}
import {execFileSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'
const denied={refused:'49.16'}
const reference={first:{to,left:86},convoy:denied,alternative:{to,left:86},dry:denied,elsewhere:denied,split:{to,left:0},short:denied}
const rules=process.env.SANDFRONT_RULES
if(rules)test('R 3a7317f | regenerate first-line fuel withdrawals',()=>{
 const git=(...args)=>execFileSync('git',['-C',rules,...args],{encoding:'utf8'}).trim()
 assert.equal(git('rev-parse','HEAD'),'3a7317f801a2e5466500f9679fcfa5083a1d14fc')
 assert.equal(git('status','--porcelain','--','R','NAMESPACE','data','inst/variants'),'')
 const probe=fileURLToPath(new URL('../audit/2026-12-28-ground/probe.R',import.meta.url))
 const out=execFileSync(process.env.RSCRIPT||'Rscript',['--vanilla',probe,rules],{encoding:'utf8'})
 assert.deepEqual(JSON.parse(out),reference)
})
function drive(t,s,expected,pieces=[tank]){
 const g=Game.load(JSON.stringify(s))
 t.after(()=>g.free())
 const cmd={move:{...move.move,pieces}},raw=JSON.stringify(cmd)
 const before=g.save()
 const route=JSON.parse(g.reachable('cw',JSON.stringify(pieces),'move')).ok.find(r=>r.hex===to)
 const preview=JSON.parse(g.preview('cw',raw))
 assert.ok(before===g.save())
 if(expected.refused){
   assert.equal(route,undefined)
   assert.equal(preview.illegal?.case,expected.refused)
   assert.deepEqual(JSON.parse(g.apply('cw',raw)),preview)
   assert.ok(before===g.save())
 }else{
   assert.deepEqual([route?.cp,route?.fuel],[1,expected.bill??14])
   assert.ok(preview.ok)
   const events=issue(g,'cw',cmd)
   assert.deepEqual(events.filter(e=>e.moved),preview.ok)
   for(const id of pieces)assert.equal(view(g).pieces[id].location.hex,expected.to)
   assert.equal(g.state.logistics.cw.trucks[0].cargo.fuel,expected.left)
 }
 roundTrip(g)
 return g
}
test('§49.16 | a dry tank draws once from another unit’s parked first-line cargo',t=>{
 const s=position(),truck=s.sandfront.logistics.cw.trucks[0]
 const g=drive(t,s,reference.first)
 const army=g.state.logistics.cw
 assert.deepEqual(army.trucks[0],{...truck,cargo:{...truck.cargo,fuel:86}})
 assert.equal(army.units[tank].fuel,0)
 assert.equal(view(g).pieces[foot].location.hex,from)
 const copy=Game.load(g.save())
 t.after(()=>copy.free())
 issue(copy,'cw',{move:{pieces:[tank],path:['C3826']}})
 assert.equal(copy.state.logistics.cw.trucks[0].cargo.fuel,86)
 roundTrip(copy)
})
test('§49.16 | private fuel tops up a short shared load but is never lent',t=>{
 for(const [fuel,key] of [[4,'short'],[5,'split']]){
   const s=position(),army=s.sandfront.logistics.cw
   army.trucks[0].cargo.fuel=9
   army.units[tank].fuel=fuel
   army.units[foot].fuel=20
   const g=drive(t,s,reference[key])
   assert.equal(g.state.logistics.cw.units[tank].fuel,key==='split'?0:4)
   assert.equal(g.state.logistics.cw.units[foot].fuel,20)
 }
})
test('§49.16 | tank-first choice and local stocks retain their debit order',t=>{
 for(const ownFirst of [true,false]){
   const s=position(),army=s.sandfront.logistics.cw
   Object.assign(army.units[tank],{fuel:14,ownFirst})
   army.dumps[from]={fuel:3,water:0,stores:0,ammo:0}
   const g=drive(t,s,{to,left:ownFirst?100:89})
   assert.equal(g.state.logistics.cw.units[tank].fuel,ownFirst?0:14)
   assert.equal(g.state.logistics.cw.dumps[from].fuel,ownFirst?3:0)
 }
})
test('§49.16 | two moving battalions cannot both spend the last fuel point',t=>{
 for(const fuel of [23,24]){
   const s=position(),army=s.sandfront.logistics.cw,second='unit:cw:6-rtr'
   delete s.pieces[second].attached_to
   s.pieces[second].location={hex:from}
   army.units[second].fuel=0
   army.trucks[0].cargo.fuel=fuel
   drive(t,s,fuel===23?denied:{to,left:0,bill:24},[tank,second])
 }
})
for(const [label,change,control] of [
 ['dry cargo',(_,truck)=>truck.cargo.fuel=0,reference.dry],
 ['parked convoy',(_,truck)=>truck.attached=null,reference.convoy],
 ['convoy in transit',(_,truck)=>Object.assign(truck,{attached:null,transit:{to:'E1829',left:1}})],
 ['abandoned convoy',(_,truck)=>Object.assign(truck,{attached:null,abandoned:'cw'})],
 ['stale truck site',(_,truck)=>truck.hex='C3823'],
 ['absent owner',s=>s.pieces[foot].location.hex='C3823'],
 ['another hex',(s,truck)=>s.pieces[foot].location.hex=truck.hex='C3823',reference.elsewhere],
 ['enemy fuel',(s,truck)=>{
    s.sandfront.logistics.cw.trucks=[]
    s.sandfront.logistics.axis.trucks=[{...truck,attached:null}]
 }],
])test('§49.16 | no draw from '+label,t=>{
 const s=position()
 change(s,s.sandfront.logistics.cw.trucks[0])
 drive(t,s,control??denied)
})

test('§49.16 | the controller offers a funded tank route without exposing hidden previews',t=>{
 for(const available of [true,false]){
   const s=position()
   if(!available)s.sandfront.logistics.cw.trucks[0].attached=null
   const g=Game.load(JSON.stringify(s))
   t.after(()=>g.free())
   const before=g.save()
   const pick=LandOrders.candidates(g,view(g)).find(x=>x.order.move?.pieces.includes(tank))
   assert.equal(Boolean(pick),available)
   assert.ok(g.save()===before)
   if(pick){
     const result=JSON.parse(g.apply('cw',JSON.stringify(pick.order)))
     assert.ok(result.ok,JSON.stringify(result.illegal))
     assert.ok(g.state.logistics.cw.trucks[0].cargo.fuel<100)
   }
 }
 for(const hidden of ['dice','sealed']){
   const s=position()
   if(hidden==='dice')s.pieces[tank].breakdown_halves=6
   else{
     s.clock.segment='force-assignment'
     s.pending={sealed:{step:'assign-forces',waiting:['cw','axis']}}
   }
   const g=Game.load(JSON.stringify(s))
   t.after(()=>g.free())
   const before=g.save()
   assert.deepEqual(JSON.parse(g.preview('cw',JSON.stringify(move))),{hidden})
   assert.ok(g.save()===before)
 }
})
