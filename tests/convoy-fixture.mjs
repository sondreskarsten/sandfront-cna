import {Game,LandOrders} from '../land-runtime.mjs'

export const tank='unit:it:xxil-tank-bn',enemy='unit:cw:1-rtr',front='C3426',base='C3424'
const start=Game.combinedGame('campaign-game',41n)
LandOrders.deploy(start)
export const baseline=JSON.parse(start.save())
start.free()

// Controlled deployment keeps the actual battalion strengths. The fixture
// sets the support queue and dice offset, with no rolling or outcome override.
export function position({side='axis',dryEnemy=false,n=2,held=false,far=false,ammo=0,water=0,stock=0,
  source=base,targetHex=front,rivalHex=far?'C3428':'C3427'}={}){
 const s=structuredClone(baseline),other=side==='axis'?'cw':'axis'
 const target=side==='axis'?tank:enemy,opponent=side==='axis'?enemy:tank
 s.clock={game_turn:1,stage:1,phase:'truck-convoy',half:'A',segment:null}
 s.initiative=s.player_a=side
 s.pending=null
 delete s.fleet
 s.sandfront.queue=['convoy','drafts','coastal'].map(phase=>({phase,side,turn:1,stage:1,lastSide:true,started:phase==='convoy'}))
 s.rng.draws=55
 const a=s.sandfront.logistics[side],b=s.sandfront.logistics[other]
 const positions={[target]:targetHex,[opponent]:rivalHex}
 s.pieces=Object.fromEntries(Object.entries(s.pieces).filter(([id])=>positions[id]))
 for(const p of Object.values(s.pieces)){
   p.location={hex:positions[p.id]}
   delete p.attached_to
   p.parent=null
   p.cp_spent=0
   p.engaged=held
 }
 a.loose={}
 a.dumps={[source]:{ammo:100,fuel:100,stores:100,water:100}}
 if(water||stock)a.dumps[targetHex]={water,ammo:stock,fuel:0,stores:0}
 a.trucks=[a.trucks.find(t=>!t.attached)]
 Object.assign(a.trucks[0],{type:'medium',count:n,moved:false,hex:source,fuel:n*6,cargo:{water:0,ammo:0,fuel:0,stores:0}})
 Object.assign(a.units[target],{ammo,dry:1,short:1,issue:0,issueHex:targetHex})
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
