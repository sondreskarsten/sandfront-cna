// Counterfactual probe only. No game client imports this file.
import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import {Game,LandOrders} from '../../land-runtime.mjs'

const [path,...arms]=process.argv.slice(2)
assert.ok(path,'Expected the GT30.2 Axis movement save')
const save=readFileSync(path,'utf8')
const loc=p=>p?.location?.hex
const coordinate=h=>[33*(h.charCodeAt(0)-65)+Number(h.slice(3))-Math.ceil(Number(h.slice(1,3))/2),Number(h.slice(1,3))]
function distance(a,b){
 if(!a||!b||a[0]==='M'||b[0]==='M')return Infinity
 const [x,y]=coordinate(a),[u,v]=coordinate(b)
 return Math.max(Math.abs(x-u),Math.abs(y-v),Math.abs(x+y-u-v))
}
const tick=v=>3*v.clock.game_turn+v.clock.stage
const combat=v=>Object.values(v.pieces).filter(p=>p.kind==='combat'&&p.toe>0&&loc(p)&&p.unit_type!=='Infantry guard')
const hostiles=v=>combat(v).filter(p=>p.side==='cw')
const close=(v,h)=>hostiles(v).some(p=>distance(h,loc(p))===1)
const routes=(g,piece)=>JSON.parse(g.reachable('axis',JSON.stringify([piece]),'move')).ok??[]
const step=(piece,r)=>({move:{pieces:[piece],path:r.path}})
function options(game,v){
 const requests=[]
 const proxy=new Proxy(game,{get(target,key){
   if(key==='reachable')return (side,ids,why)=>{
     if(why==='move')requests.push(...JSON.parse(ids))
     return target.reachable(side,ids,why)
   }
   const x=target[key]
   return typeof x==='function'?x.bind(target):x
 }})
 return {choices:LandOrders.candidates(proxy,v),requests}
}

// Look at formations omitted from the ordinary search. Restrict
// the audit to non-garrison HQs with two armed combat units. No hidden
// defender state, predicted die rolls or alternate movement rules.
function screen(g,v,asked){
 const all=combat(v),enemy=hostiles(v).map(loc)
 const lead=p=>{
   const parent=v.pieces[p.attached_to]
   return parent&&loc(parent)===loc(p)?lead(parent):p
 }
 const gap=h=>Math.min(...enemy.map(to=>distance(h,to)))
 const leaders=Object.values(v.pieces).filter(p=>p.side==='axis'&&p.kind==='hq'&&loc(p)&&
   !p.garrison_of&&!p.attached_to&&!v.moved.includes(p.id)&&!asked.includes(p.id)&&gap(loc(p))>1)
   .sort((a,b)=>gap(loc(a))-gap(loc(b)))
 for(const p of leaders){
   const troops=all.filter(q=>q.side==='axis'&&lead(q).id===p.id)
   const armed=troops.filter(q=>{
     const u=v.field.units[q.id]
     return u&&!u.dry&&u.fuel>0&&u.ammo>0
   })
   if(armed.length<2)continue
   // Bound this diagnostic to one extra query at Finish.
   const choices=routes(g,p.id).filter(r=>!r.dp&&r.path.length&&gap(r.hex)===1)
     .sort((a,b)=>a.cp-b.cp||a.hex.localeCompare(b.hex))
   if(!choices.length)return
   return {piece:p.id,ids:troops.map(q=>q.id),choices}
 }
}

function readiness(g,v){
 const axis=combat(v).filter(p=>p.side==='axis')
 const opposition=hostiles(v).map(loc)
 const status=group=>({count:group.length,closest:Math.min(...group.flatMap(p=>opposition.map(h=>distance(h,loc(p)))))})
 const supplied=axis.filter(p=>{
   const u=v.field.units[p.id]
   return u&&!u.dry&&!u.short&&u.fuel>0&&u.ammo>0
 })
 const L=globalThis.SandLogistics,c=g.ctx({side:'axis'})
 const affordable=axis.filter(p=>{
   const ids=[p.id],r=L.restrictions(c,ids)
   if(r.noMove||r.noAssault)return false
   const ammo=L.fireCost(c,ids,{close_assault:{points:1}})
   return ammo>0 && L.available(c,loc(p),'ammo',ids)>=ammo &&
     L.available(c,loc(p),'fuel',ids)>=L.movementCost(c,ids,1)
 })
 return {supplied:status(supplied),affordable:status(affordable)}
}

function play(arm){
 const g=Game.load(save)
 const log={arm,prefix:[],events:[],stages:[]}
 let cohort,goal,guard,depart=false,interrupted=false,answered=false,done=false
 function state(v){
   const troops=cohort.ids.map(id=>v.pieces[id])
   return {hex:loc(v.pieces[cohort.piece]),strength:troops.map(p=>p?.toe||0),adjacent:troops.some(p=>p?.toe&&close(v,loc(p))),
     guard:guard&&{piece:guard.id,hex:loc(v.pieces[guard.id]),toe:v.pieces[guard.id]?.toe||0},
     ammo:cohort.ids.map(id=>v.field.units[id]?.ammo),fuel:cohort.ids.map(id=>v.field.units[id]?.fuel),
     dry:cohort.ids.map(id=>v.field.units[id]?.dry),short:cohort.ids.map(id=>v.field.units[id]?.short)}
 }
 try{
   const first=g.presentation(),start=tick(first)
   assert.deepEqual([first.clock.game_turn,first.clock.stage,first.to_act,first.clock.segment],[30,2,'axis','movement'])
   for(let i=0;i<600;i++){
     const v=g.presentation(),side=v.to_act,index=tick(v)-start,phase=v.support?.phase||v.pending?.sealed?.step||v.clock.segment||v.clock.phase
     if(index>=2||v.over){log.decisions=i;break}
     const {choices,requests}=!cohort?options(g,v):{choices:LandOrders.candidates(g,v)}
     const selected=choices[0].order
     let order=selected
     if(!cohort&&side==='axis'&&phase==='movement'&&!v.pending&&['pass','end-segment'].includes(selected)){
       const before=g.save()
       cohort=screen(g,v,requests)
       if(!cohort){log.missing='No omitted formation with a quoted approach';return log}
       const r=cohort.choices[0]
       log.screen={before:state(v),readiness:readiness(g,v),requests:requests.length,examined:1,leader:cohort.piece,
         friendly:r.path.filter(h=>Object.values(v.pieces).some(q=>q.side==='axis'&&loc(q)===h)),
         pieces:cohort.ids,options:cohort.choices.map(r=>[r.hex,r.cp,r.may_be_interrupted]),path:r.path}
       assert.ok(g.save()===before)
       goal=r.hex
       if(arm==='cover'){
         guard=cohort.ids.map(id=>v.pieces[id]).filter(p=>{
           const u=v.field.units[p.id]
           return p.attached_to===cohort.piece&&u&&!u.dry&&u.fuel>0&&u.ammo>0
         }).sort((a,b)=>a.toe-b.toe||a.id.localeCompare(b.id))[0]
         assert.ok(guard)
         order={detach:{piece:guard.id}}
         depart=true
       }else if(arm!=='control')order=step(cohort.piece,r)
     }else if(depart){
       assert.ok(side==='axis'&&!v.pending&&phase==='movement'&&!index)
       assert.ok(!v.pieces[guard.id].attached_to)
       const r=routes(g,cohort.piece).find(r=>r.hex===goal&&!r.dp&&close(v,r.hex))
       assert.ok(r,'The smaller group lost the route')
       order=step(cohort.piece,r)
       log.events.push({index,side,detached:guard.id,quote:r})
       depart=false
     }else if(cohort&&interrupted&&answered&&side==='axis'&&!done&&!v.pending&&phase==='movement'&&!index){
       done=true
       const r=routes(g,cohort.piece).find(r=>r.hex===goal&&!r.dp&&!r.may_be_interrupted)
       log.resume={moved:v.moved.includes(cohort.piece),ordinary:selected,after:state(v),quote:r}
       if(['resume','cover'].includes(arm)&&r&&r.path.length===1&&r.ends_in_zoc&&close(v,r.hex))order=step(cohort.piece,r)
     }
     if(cohort&&side==='axis'&&phase==='convoy'&&order.campaign==='end')
       log.stages.push({index,point:'after Axis combat and convoys',...state(v)})
     if(cohort&&side==='axis'&&phase==='movement'&&index===1&&!log.next){
       log.next=state(v)
     }
     const {ok,illegal}=JSON.parse(g.apply(side,JSON.stringify(order)))
     assert.ok(ok,JSON.stringify({phase,order,illegal}))
     if(!cohort){log.prefix.push(choices[0].description);continue}
     if(order.move?.pieces.includes(cohort.piece)){
       const route=ok.filter(e=>e.moved).map(e=>e.moved)
       log.events.push({index,side,advance:route.at(-1)?.to,cp:route.reduce((n,e)=>n+e.cost,0),
         bill:ok.flatMap(e=>e.campaign?.includes('fuel')?[e.campaign]:[])})
       if(ok.some(e=>e['move-interrupted']))interrupted=true
     }
     if(interrupted&&!answered&&v.pending?.['declare-zoc']){
       answered=true
       log.events.push({index,side,answer:order})
     }
     for(const e of ok){
       const a=e.assault
       if(a)log.events.push({index,attacking:v.pieces[a.attackers[0]]?.side,attackers:a.attackers,target:a.target,raw:[a.attacker_raw,a.defender_raw],loss:[a.attacker.toe_lost,a.defender.toe_lost]})
       if(e.surrendered||e['retreat-ordered']||cohort.ids.includes(e['broke-down']?.piece)||e.losses&&cohort.ids.includes(e.losses.piece)||
          e.campaign?.includes(' → '+goal+' · ')||
          e.campaign?.match(/ammunition for combat|captures .*aircraft/i))log.events.push({index,side,phase,...e})
     }
   }
   assert.ok(log.decisions,'The two stages did not complete')
   return log
 }finally{g.free()}
}
const cases=['control','stop','resume','cover']
for(const arm of arms.length?arms:cases){
 assert.ok(cases.includes(arm))
 console.log(JSON.stringify(play(arm)))
}
