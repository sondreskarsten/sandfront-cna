// Optional checkpoint comparison. No policy here is imported by the game.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {Game,LandOrders} from '../../land-runtime.mjs'

const [path,mode='control',seedText='7',horizon='9']=process.argv.slice(2)
const seed=Number(seedText),stages=Number(horizon)
assert.ok(path && ['control','metered','reserve'].includes(mode) && Number.isSafeInteger(seed) && seed>0)
assert.ok(Number.isSafeInteger(stages)&&stages>0)
const raw=JSON.parse(readFileSync(path,'utf8'))
assert.equal(raw.scenario,'campaign-game')
const original=raw.rng.seed
// Keep the original seed's checkpoint intact. Other seeds start a new
// continuation of that same position with the existing land draw count.
if(seed!==original){
 const fresh=Game.combinedGame(raw.scenario,BigInt(seed))
 try{
   const start=JSON.parse(fresh.save())
   raw.rng.seed=start.rng.seed
   raw.sandfront.rng=start.sandfront.rng
 }finally{fresh.free()}
}
const relay=mode==='control'?null:(await import('./relay.mjs')).relay
const at='A2703',game=Game.load(JSON.stringify(raw)),memory={}
const tick=c=>3*c.game_turn+c.stage
const start=tick(raw.clock)
const log={mode,seed,original,interventions:[],shipments:[],drafts:[],moves:0,cp:0,assaults:[],surrenders:[],windows:[]}
function measure(v,i){
 const a=game.state.logistics.axis,b=game.state.production.axis,d=a.dumps[at]||{}
 const units=Object.values(v.pieces).filter(p=>p.side==='axis'&&p.kind==='combat'&&p.toe>0&&p.location.hex)
 const near=units.filter(p=>p.location.hex.startsWith('A'))
 const count=(pcs,f)=>pcs.filter(p=>f(a.units[p.id],p)).length
 const ready=u=>u&&!u.dry&&!u.short&&u.ammo>0&&u.fuel>0
 const row={stage:i,units:units.length,dry:count(units,u=>u?.dry>0),short:count(units,u=>u?.short>0),
   carried:count(units,ready),westCarried:count(near,ready),localShort:count(near,(u,p)=>u?.short>0&&p.location.hex===at),
   stores:d.stores,water:d.water,fuel:d.fuel,tagged:b.stocks.filter(x=>x.hex===at).reduce((n,x)=>n+x.n,0)}
 log.windows.push(row)
 console.log(JSON.stringify(row))
}
try{
 for(let index=0;index<10000;index++){
   const v=game.presentation(),side=v.to_act,phase=v.support?.phase,i=tick(v.clock)-start
   if(v.over||i>=stages){log.orders=index;break}
   const ordinary=LandOrders.candidates(game,v)[0].order
   const change=side==='axis'&&phase&&relay?.(game,v,ordinary,memory,mode)
   const next=change?{campaign:change.id}:ordinary
   if(side==='axis'&&phase==='convoy'&&next.campaign==='end')measure(v,i)
   if(side==='axis'&&phase==='drafts'&&next.campaign?.startsWith('move-')){
     const cmd=v.support.commands.find(c=>c.id===next.campaign)
     if(cmd.title.includes(at))log.drafts.push([i,cmd.title,cmd.detail])
   }
   const {ok,illegal}=JSON.parse(game.apply(side,JSON.stringify(next)))
   assert.ok(ok,JSON.stringify({side,i,phase,next,illegal}))
   if(change){
     Object.assign(memory,change.remember)
     log.interventions.push([i,change.id,change.reason])
     console.log(JSON.stringify(log.interventions.at(-1)))
   }
   for(const e of ok){
     if(e.assault)log.assaults.push([i,side,e.assault.target])
     if(e.surrendered)log.surrenders.push([i,side,e.surrendered.pieces])
     if(side!=='axis')continue
     if(e.moved){log.moves++;log.cp+=e.moved.cost}
     if(e.campaign?.includes(at+' →'))log.shipments.push([i,e.campaign])
   }
 }
 assert.ok(log.orders>0)
 console.log(JSON.stringify(log))
}finally{game.free()}
