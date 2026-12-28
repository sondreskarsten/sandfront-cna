// Experimental decision override used only by the audit scripts. Pass back
// remember after the engine accepts the order. No state is kept on the game.
const site='A2703'
const stageOf=v=>3*v.clock.game_turn+v.clock.stage
const locate=p=>p.location?.hex
const countdown=v=>3*111+3-stageOf(v)
const stock=v=>v.field.markers.find(x=>x.hex===site)
const quote=v=>({view:v,side:v.to_act,phase:'convoy',scenario:v.scenario,turn:v.clock.game_turn,stage:v.clock.stage})
const recommend=(id,reason,remember={})=>({id,reason,remember})

// Estimate a full issue conservatively. An attached crew, guard or carried
// unit can cost less. Actual charges always come from the native engine.
function ration(pieces){
 return pieces.filter(p=>locate(p)===site).reduce((n,p)=>n+(p.kind==='hq'?1:4*p.toe),0)
}

function drafts(v,ordinary,mem,depot,reserve){
 const commands=v.support.commands
 const incoming=x=>x.priority===2 && /^move-\d+-A2703$/.test(x.id)
 const proposed=commands.find(x=>x.id===ordinary.campaign)
 if(!proposed||!incoming(proposed))return
 // Never let an impractical Tripoli order hide an available onward leg.
 const local=commands.find(x=>x.priority>0 && !incoming(x))
 if(local)return recommend(local.id,'existing draft before new intake')
 const hold=recommend('end','preserve garrison supply')
 if(countdown(v)<3 || mem.intake+3>stageOf(v) || !(depot?.stores>reserve) ||
    !(depot.fuel>reserve) || !(depot.water>reserve))return hold
 // Legacy draft offers give the intended receiver's hex only in detail.
 // Require a direct, short route. Do not commit another park for infantry.
 const feasible=[]
 for(const x of commands.filter(incoming)){
   const h=/onward to ([A-E]\d{4})$/.exec(x.detail)?.[1]
   const n=Number(/^(\d+) .+ · Tripoli → A2703$/.exec(x.title)?.[1])
   if(!h || !n || x.detail.includes(' trucks') || 4*n>depot.stores-reserve)continue
   const leg=globalThis.SandLogistics.route(quote(v),site,h,'medium')
   if(leg && leg.cp<=10 && !leg.storm && depot.fuel>=reserve+2*n*Math.ceil(leg.cp/5))
     feasible.push({id:x.id,cost:leg.cp})
 }
 feasible.sort((a,b)=>a.cost-b.cost)
 return feasible.length?recommend(feasible[0].id,'one short onward draft',{intake:stageOf(v)}):hold
}

// A local shortage must be reachable today. A route is a feasibility
// screen only. The live dispatcher re-quotes the truck after it arrives.
function shortage(v,units){
 const checked=new Set()
 for(const p of units){
   const h=locate(p)
   if(h===site || !h?.startsWith('A') || checked.has(h) || !v.field.units[p.id]?.dry)continue
   checked.add(h)
   const leg=globalThis.SandLogistics.route(quote(v),site,h,'heavy')
   if(leg&&leg.cp<=12&&!leg.storm)return true
 }
 return false
}

function freight(offers,kind,need){
 return offers.filter(x=>x.haul.kind===kind && x.haul.amount>=need && x.haul.amount<=need*2)
   .sort((a,b)=>a.haul.fuel-b.haul.fuel || a.haul.amount-b.haul.amount)[0]
}

// On the earlier browser package only the exact native quote identifies
// load size. Fuel or water unloads (-1) only at an established dump.
function roads(commands){
 const liquids=commands.filter(x=>/^road-T\d+-(fuel|water)$/.test(x.id))
 return commands.flatMap(x=>{
   if(!x.id.startsWith('road-')||x.priority!==-1)return []
   if(x.haul!==undefined){
     const h=x.haul
     return h?.from==='Tripoli'&&h.to===site&&h.stages===2&&h.keep===false?[x]:[]
   }
   const m=/^Tripoli → Nofilia · (\d+) (stores|fuel|water)$/.exec(x.title)
   const leg=/^\d+ (?:light|medium|heavy) trucks · load now, travel 2 stages · (\d+) fuel$/.exec(x.detail)
   if(!m||!leg||!x.id.endsWith('-'+m[2])||!liquids.length)return []
   return [{id:x.id,haul:{amount:Number(m[1]),kind:m[2],fuel:Number(leg[1]),
     dump:liquids.every(c=>c.priority===-1)}}]
 })
}

export function relay(game,v,ordinary,mem,mode='metered'){
 if(v.scenario!=='campaign-game'||v.to_act!=='axis'||!v.field||!v.support)return
 const {phase,commands}=v.support
 if(!['logistics','convoy','drafts'].includes(phase))return
 const depot=stock(v),now=stageOf(v)
 const own=Object.values(v.pieces).filter(p=>p.side==='axis' && locate(p) && ['combat','hq'].includes(p.kind))
 const reserve=ration(own)
 if(phase==='drafts')return drafts(v,ordinary,mem,depot,reserve)
 if(ordinary.campaign!=='end'||!depot?.water||!reserve||countdown(v)<4)return
 if(phase==='logistics'){
   if(mem.prepare+3===now && depot.stores>=10 && commands.some(x=>x.id==='depot-'+site))
     return recommend('depot-'+site,'build after stores land',{built:now})
   return
 }
 const jobs=roads(commands)
 if(!jobs.length)return
 const trips=game.journeys()
 if(trips?.side!=='axis'||!Array.isArray(trips.list))return
 if(trips.list.some(x=>x.kind==='trucks'&&x.to===site) && mem.batch!==now)return
 if(!jobs.some(x=>x.haul.dump)){
   // Loading in stage one risks losing the entire loose load to the
   // weekly issue immediately before the builder can act.
   if(v.clock.stage===1 || countdown(v)<7 || depot.stores || depot.truck ||
     mem.prepare!==undefined || !shortage(v,own))return
   const initial=freight(jobs,'stores',50)
   if(initial)return recommend(initial.id,'bring construction stores',{prepare:now})
   return
 }
 if(mem.built===undefined || !shortage(v,own))return
 // One load per commodity per three stages. In the reserve arm, when a
 // second water trip is warranted, cover a second issue and park fuel
 // before the two-stage trip. Waiting for an empty tank loses a window.
 const targets={stores:Math.max(150,reserve+24),fuel:750,water:1000}
 const cover=mode==='reserve' && mem.water+3<=now && depot.water<targets.water/2
 for(const [kind,target] of Object.entries(targets)){
   const held=depot[kind]||0
   const buffer=cover&&kind!=='water'
   const threshold=buffer?(kind==='stores'?2*reserve:target):target/2
   if(held>=threshold || mem[kind]+3>now)continue
   const need=buffer?(kind==='stores'?150:target):target-held
   const candidate=freight(jobs,kind,need)
   if(candidate)return recommend(candidate.id,'replenish '+kind,{batch:now,[kind]:now})
 }
}

// Used only by a fresh, explicitly opted-in campaign diagnostic. Count
// accepted recommendations, including a draft that staff also favoured.
export function reserveTrial(){
 const history={}
 const counts={mode:'reserve',depots:0,stores:0,fuel:0,water:0,drafts:0,held:0}
 return {
   propose(game,v,ordinary){
     if(v.to_act==='axis' && v.support)return relay(game,v,ordinary,history,'reserve')
   },
   accept({id,remember}){
     Object.assign(history,remember)
     if(id==='depot-'+site)counts.depots++
     else if(id.startsWith('road-'))counts[id.split('-').at(-1)]++
     else if(id==='end')counts.held++
     else if(remember.intake!==undefined)counts.drafts++
   },
   report:()=>({...counts})
 }
}
