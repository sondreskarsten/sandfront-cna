import {Game,LandOrders} from './land-runtime.mjs'
import {view,issue,reopen,roundTrip} from './tests/video-tools.mjs'
import {test} from 'node:test'
import assert from 'node:assert/strict'
const tank='unit:it:xxil-tank-bn',enemy='unit:cw:1-rtr',front='C3426',base='C3424'
const start=Game.combinedGame('campaign-game',41n)
LandOrders.deploy(start)
const baseline=JSON.parse(start.save())
start.free()

// Controlled deployment keeps the actual battalion strengths. The fixture
// sets the support queue and dice offset, with no rolling or outcome override.
function position({side='axis',dryEnemy=false,n=2,held=false,far=false,ammo=0,water=0,stock=0}={}){
 const s=structuredClone(baseline),other=side==='axis'?'cw':'axis'
 const target=side==='axis'?tank:enemy,opponent=side==='axis'?enemy:tank
 s.clock={game_turn:1,stage:1,phase:'truck-convoy',half:'A',segment:null}
 s.initiative=s.player_a=side
 s.pending=null
 delete s.fleet
 s.sandfront.queue=['convoy','drafts','coastal'].map(phase=>({phase,side,turn:1,stage:1,lastSide:true,started:phase==='convoy'}))
 s.rng.draws=55
 const a=s.sandfront.logistics[side],b=s.sandfront.logistics[other]
 const positions={[target]:front,[opponent]:far?'C3428':'C3427'}
 s.pieces=Object.fromEntries(Object.entries(s.pieces).filter(([id])=>positions[id]))
 for(const p of Object.values(s.pieces)){
   p.location={hex:positions[p.id]}
   delete p.attached_to
   p.parent=null
   p.cp_spent=0
   p.engaged=held
 }
 a.loose={}
 a.dumps={[base]:{ammo:100,fuel:100,stores:100,water:100}}
 if(water||stock)a.dumps[front]={water,ammo:stock,fuel:0,stores:0}
 a.trucks=[a.trucks.find(t=>!t.attached)]
 Object.assign(a.trucks[0],{type:'medium',count:n,moved:false,hex:base,fuel:n*6,cargo:{water:0,ammo:0,fuel:0,stores:0}})
 Object.assign(a.units[target],{ammo,dry:1,short:1,issue:0,issueHex:front})
 delete a.units[target].waterReceipt
 b.dumps={[positions[opponent]]:{ammo:100,fuel:100,stores:100,water:100}}
 b.trucks=[]
 b.units[opponent].dry=dryEnemy?1:0
 for(const l of [a,b]){
   l.stage='1.1'
   l.turn=1
   l.loose={}
 }
 a.applied['convoy/1.1']='opened'
 return s
}

// Controlled GT1 truck window with two detached battalions. The distribution
// and subsequent combat use real orders. Only unrelated support is declined.
const runs=g=>view(g).support.commands.filter(c=>c.id.startsWith('run-'))
const job=(g,kind)=>runs(g).find(c=>c.id.endsWith('-'+kind))
const pick=g=>LandOrders.candidates(g,view(g))[0].order
function send(g,kind){
 const selected=job(g,kind)
 assert.ok(selected,'No delivery for '+kind)
 return issue(g,view(g).to_act,{campaign:selected.id})
}

for(const side of ['axis','cw'])test(side+' | water then a first ammunition load at contact',t=>{
 for(const held of [false,true]){
   const s=position({side,held}),g=reopen(t,JSON.stringify(s))
   assert.equal(view(g).pieces[side==='axis'?tank:enemy].engaged,held)
   const before=g.save()
   assert.equal(pick(g).campaign,'auto-convoy')
   assert.ok(job(g,'ammo').priority<5)
   assert.ok(g.save()===before)
   const out=issue(g,side,pick(g)),a=g.state.logistics[side]
   const deliveries=out.flatMap(e=>e.campaign?.includes(' → ')?[e.campaign]:[])
   assert.equal(deliveries.length,2)
   assert.match(deliveries[0],/water, 4 CP/)
   assert.match(deliveries[1],/4 ammo, 6 CP/)
   assert.deepEqual([a.dumps[front].ammo,a.dumps[front].stores,a.dumps[base].ammo],[4,0,96])
   assert.equal(a.trucks.filter(t=>t.hex===front&&t.moved).length,2)
   assert.equal(a.trucks.reduce((n,t)=>n+t.fuel,0),10)
   assert.equal(a.trucks.reduce((n,t)=>n+t.cargo.water,0),side==='axis'?28:21)
   assert.equal(pick(g).campaign,'end')
   roundTrip(g)
 }
})

test('First load only, no extra jobs or opponent stock information',t=>{
 const menus=[]
 for(const dryEnemy of [true,false]){
   const s=position({n:3,dryEnemy})
   if(dryEnemy){
     s.sandfront.logistics.cw.units[enemy].ammo=0
     s.sandfront.logistics.cw.dumps={}
   }
   const g=reopen(t,JSON.stringify(s))
   send(g,'water')
   const menu=runs(g)
   assert.equal(new Set(menu.map(c=>c.id)).size,menu.length)
   assert.deepEqual(menu.map(c=>c.id.split('-').at(-1)),['ammo','stores'])
   assert.ok(menu[0].priority>7&&menu[0].priority<=7.5)
   menus.push(menu)
   assert.equal(view(g).field.units[enemy],undefined)
 }
 assert.deepEqual(...menus)
 // Two separate groups allow a second legal delivery. Once ammo reaches
 // the stack it has ordinary priority and the spare truck can carry stores.
 const s=position({water:100,n:1}),a=s.sandfront.logistics.axis
 a.trucks.push({...structuredClone(a.trucks[0]),id:'T'+(++a.serial)})
 const g=reopen(t,JSON.stringify(s))
 assert.equal(runs(g).filter(x=>x.id.endsWith('-ammo')).length,2)
 send(g,'ammo')
 assert.ok(job(g,'ammo').priority<5)
 assert.ok(job(g,'stores').priority>job(g,'ammo').priority)
 roundTrip(g)
})

test('A hidden opposing counter cannot change the offer or dispatch',t=>{
 for(const side of ['axis','cw']){
   const inspect=far=>{
     const s=position({side,far,water:100})
     const rival=side==='axis'?enemy:tank
     if(!far)s.pieces[rival].hidden=true
     const g=reopen(t,JSON.stringify(s))
     if(!far)assert.equal(view(g).pieces[rival],undefined)
     const menu=runs(g)
     assert.ok(job(g,'ammo').priority<5)
     const order=pick(g)
     const out=issue(g,side,order)
     return {menu,order,out}
   }
   assert.deepEqual(inspect(false),inspect(true))
 }
})

test('Routine deliveries keep their priorities outside an empty, water-covered line',t=>{
 for(const opts of [{far:true},{ammo:1},{stock:1},{water:8},{partial:true},{firstLine:true}]){
   const s=position({water:100,...opts}),a=s.sandfront.logistics.axis
   if(opts.partial)a.dumps[base].ammo=1
   if(opts.firstLine)a.trucks.push({...structuredClone(a.trucks[0]),id:'T'+(++a.serial),
     attached:tank,hex:front,cargo:{ammo:4,fuel:0,water:0,stores:0}})
   const g=reopen(t,JSON.stringify(s))
   assert.ok(job(g,'ammo').priority<5,JSON.stringify(opts))
   assert.ok(job(g,'stores').priority>job(g,'ammo').priority)
 }
})

test('No dispatch through hostile control, unavailable vehicles or missing driving supplies',t=>{
 for(const mode of ['zone','transit','moved','fuel','water']){
   const s=position({water:100}),a=s.sandfront.logistics.axis,truck=a.trucks[0]
   if(mode==='zone'){
     const p=structuredClone(baseline.pieces['unit:cw:3-cldgds'])
     p.location={hex:'C3427'}
     delete p.attached_to
     p.parent=null
     s.pieces[p.id]=p
     s.zoc={C3427:true}
   }
   if(mode==='transit')truck.transit={left:2,to:'A2703',loaded:'1.1',length:2,elapsed:0,budget:24}
   if(mode==='moved')truck.moved=true
   if(mode==='fuel'){truck.fuel=0;a.dumps[base].fuel=0}
   if(mode==='water')a.dumps[base].water=0
   const g=reopen(t,JSON.stringify(s))
   if(mode==='zone')assert.ok(view(g).campaign_zoc.axis.includes(front))
   assert.deepEqual(runs(g),[],mode)
   assert.equal(pick(g).campaign,'end')
   const before=g.save()
   assert.ok(JSON.parse(g.apply('axis',JSON.stringify({campaign:'run-'+truck.id+'-'+front+'-ammo'}))).illegal)
   assert.ok(g.save()===before)
 }
})

function duel(t,dryEnemy,bulk){
 const g=reopen(t,JSON.stringify(position({dryEnemy})))
 if(!bulk){
   send(g,'water')
   send(g,'stores')
 }
 const outcomes=[]
 let issueStock
 for(let i=0;i<70;i++){
   const v=view(g),p=v.support?.phase||v.clock.segment||v.clock.phase
   if(v.clock.stage===2&&p==='convoy'){
     roundTrip(g)
     return {outcomes,issueStock,toe:v.pieces[tank].toe}
   }
   if(p==='reserve-designation'&&v.clock.stage===2){
     const u=g.state.logistics.axis.units[tank]
     issueStock=[u.dry,u.ammo]
   }
   const order=v.support&&!['convoy','logistics'].includes(p)?{campaign:'end'}:LandOrders.candidates(g,v)[0].order
   const out=issue(g,v.to_act,order)
   for(const e of out){
     if(e.surrendered)outcomes.push(['surrender',...e.surrendered.pieces])
     if(e.assault)outcomes.push(['assault',e.assault.target,e.assault.attacker_raw,e.assault.defender_raw])
   }
 }
 assert.fail('Stage 2 convoy did not open')
}

test('Armed defence before the next water issue, offensive recovery after it',t=>{
 assert.deepEqual(duel(t,false,false),{outcomes:[['surrender',tank]],issueStock:[1,0],toe:0})
 assert.deepEqual(duel(t,false,true),{outcomes:[['assault',front,21,2]],issueStock:[0,0],toe:7})
 assert.deepEqual(duel(t,true,false),{outcomes:[],issueStock:[0,0],toe:9})
 assert.deepEqual(duel(t,true,true),{outcomes:[['assault','C3427',2,21]],issueStock:[0,4],toe:8})
})

const park='C3425'
function stranded(opts={}){
 const s=position({n:1,dryEnemy:true,water:100,...opts}),a=s.sandfront.logistics.axis
 a.trucks[0].hex=park
 a.dumps[park]={water:1,fuel:2,ammo:0,stores:0}
 return s
}

test('A truck parked on spare fuel returns for ammunition before the next assault',t=>{
 for(const decline of [true,false]){
   const s=stranded(),truck=s.sandfront.logistics.axis.trucks[0].id
   const g=reopen(t,JSON.stringify(s)),convoys=[],combat=[]
   assert.equal(pick(g).campaign,'empty-'+truck+'-'+base)
   // Only the initial return differs. Play both continuations through the
   // next combat using the same commander and support policy as duel().
   for(let i=0;i<70;i++){
     const v=view(g),phase=v.support?.phase
     if(v.clock.stage===3&&phase==='convoy')break
     const order=(!i&&decline)||(phase&&!['convoy','logistics'].includes(phase))
       ?{campaign:'end'}:LandOrders.candidates(g,v)[0].order
     const out=issue(g,v.to_act,order)
     if(v.to_act==='axis'&&phase==='convoy'&&order.campaign!=='end'){
       convoys.push(order.campaign)
       const a=g.state.logistics.axis
       if(!i){
         assert.equal(a.trucks[0].hex,base)
         assert.equal(a.trucks[0].fuel,5)
         assert.equal(a.dumps[park].water,0)
         assert.equal(a.dumps[park].fuel,2)
         assert.equal(pick(g).campaign,'end')
       }else{
         assert.equal(v.clock.stage,2)
         assert.deepEqual([a.dumps[base].ammo,a.dumps[front].ammo],[96,4])
       }
       roundTrip(g)
     }
     for(const e of out){
       if(e.surrendered)combat.push(e.surrendered.pieces)
       if(e.assault)combat.push([e.assault.target,e.assault.defender_raw])
     }
   }
   assert.equal(view(g).clock.stage,3)
   assert.deepEqual(convoys,decline?[]:['empty-'+truck+'-'+base,'auto-convoy'])
   assert.deepEqual(combat,decline?[[tank]]:[[front,4]])
   assert.equal(view(g).pieces[tank].toe,decline?0:7)
 }
})

test('Spare fuel permits only local returns to an unserved ammo dump at visible contact',t=>{
 for(const opts of [{far:true},{hidden:true},{water:0},{stock:4},{ammo:4},{storesOnly:true},
                     {lessFuel:true},{served:true},{fuelRun:true},{ammoRun:true}]){
   const s=stranded(opts),a=s.sandfront.logistics.axis,truck=a.trucks[0]
   if(opts.hidden)s.pieces[enemy].hidden=true
   if(opts.storesOnly)a.dumps[base].ammo=0
   if(opts.lessFuel)a.dumps[base].fuel=1
   if(opts.served)a.trucks.push({...structuredClone(truck),id:'T'+(++a.serial),hex:base,moved:true})
   if(opts.fuelRun)a.units[tank].fuel=0
   if(opts.ammoRun)a.dumps[park].ammo=4
   const g=reopen(t,JSON.stringify(s)),v=view(g)
   if(opts.hidden)assert.equal(v.pieces[enemy],undefined)
   assert.ok(v.support.commands.some(x=>x.id==='empty-'+truck.id+'-'+base))
   const kind=opts.fuelRun?'fuel':opts.ammoRun?'ammo':null
   assert.equal(pick(g).campaign,kind?'run-'+truck.id+'-'+front+'-'+kind:'end',JSON.stringify(opts))
 }
})

test('Avoid long speculative returns and let an idle empty park serve the depot first',t=>{
 const other='C3423'
 for(const ordinary of [false,true]){
   const s=stranded(),a=s.sandfront.logistics.axis,truck=a.trucks[0]
   if(ordinary){
     a.dumps[other]={water:1,fuel:0,ammo:0,stores:0}
     a.trucks.push({...structuredClone(truck),id:'T'+(++a.serial),hex:other})
   }else{
     a.dumps[other]=a.dumps[base]
     delete a.dumps[base]
   }
   const g=reopen(t,JSON.stringify(s)),to=ordinary?base:other
   assert.ok(view(g).support.commands.some(x=>x.id==='empty-'+truck.id+'-'+to))
   if(ordinary){
     assert.equal(pick(g).campaign,'empty-'+a.trucks[1].id+'-'+base)
     issue(g,'axis',pick(g))
   }
   assert.equal(pick(g).campaign,'end')
 }
})

test('One local return covers the park even when a second ammo depot is in reach',t=>{
 const other='C3325'
 for(const mode of ['pair','noAmmo','lessFuel','ordinary','water','fuel','ammo']){
   const s=stranded({water:mode==='water'?1:100}),a=s.sandfront.logistics.axis
   const first=a.trucks[0],second={...structuredClone(first),id:'T'+(++a.serial)}
   a.trucks.push(second)
   Object.assign(a.dumps[park],{water:2,fuel:4})
   a.dumps[other]={...a.dumps[base]}
   if(mode!=='pair')Object.assign(second,{hex:base,moved:true})
   if(mode==='noAmmo')a.dumps[base].ammo=0
   if(mode==='lessFuel')a.dumps[base].fuel=1
   if(mode==='ordinary')a.dumps[park].fuel=1
   if(mode==='water')a.dumps[park].water=100
   if(mode==='fuel')a.units[tank].fuel=0
   if(mode==='ammo')a.dumps[park].ammo=4
   const g=reopen(t,JSON.stringify(s))
   if(mode==='pair'){
     assert.equal(pick(g).campaign,'empty-'+first.id+'-'+base)
     issue(g,'axis',pick(g))
     const saved=reopen(t,g.save())
     for(const game of [g,saved]){
       assert.ok(view(game).support.commands.some(x=>x.id==='empty-'+second.id+'-'+other))
       assert.equal(pick(game).campaign,'end')
       const idle=game.state.logistics.axis.trucks.find(x=>x.id===second.id)
       assert.deepEqual([idle.hex,idle.moved,idle.fuel],[park,false,6])
     }
   }else if(['water','fuel','ammo'].includes(mode)){
     assert.equal(pick(g).campaign,'run-'+first.id+'-'+front+'-'+mode)
   }else{
     assert.equal(pick(g).campaign,'empty-'+first.id+'-'+other,mode)
   }
 }
})

test('Sufficient transport issues fuel, water and ammo at the next distribution',t=>{
 const s=position({n:3,dryEnemy:true}),axis=s.sandfront.logistics.axis
 axis.units[tank].fuel=0
 Object.assign(axis.dumps[base],{stores:0,ammo:4})
 const g=reopen(t,JSON.stringify(s))
 assert.equal(pick(g).campaign,'auto-convoy')
 const delivered=issue(g,'axis',pick(g)).flatMap(e=>e.campaign?.includes(' → ')?[e.campaign]:[])
 assert.equal(delivered.length,3)
 for(const [i,bill] of ['28 water','4 ammo','45 fuel'].entries())assert.ok(delivered[i].includes(bill))
 const report=()=>{
   const u=g.state.logistics.axis.units[tank]
   return [u.dry,u.ammo,u.fuel]
 }
 assert.deepEqual(report(),[1,0,0])
 const orders=[]
 for(let i=0;i<40;i++){
   const v=view(g)
   if(v.clock.stage===2&&v.to_act==='cw'&&v.support?.phase==='logistics')break
   const order=v.support&&!['convoy','logistics'].includes(v.support.phase)?{campaign:'end'}:pick(g)
   if(v.support?.phase==='logistics')orders.push(order.campaign)
   issue(g,v.to_act,order)
 }
 assert.deepEqual(orders,['auto-logistics','end'])
 assert.deepEqual(report(),[0,4,43])
 assert.deepEqual(g.state.logistics.axis.units[tank].waterReceipt.map(r=>r.amount),[18])
 roundTrip(g)
})
