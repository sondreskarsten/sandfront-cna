// Optional, in-memory only. Remember a paid interrupted march, then use
// just the public declaration and the returning side's own movement view.
import {LandOrders} from '../../land-runtime.mjs'

export const at=p=>p?.location?.hex
export const free=v=>v.combined && !v.over && !v.pending && !v.support &&
  v.clock.phase==='movement-combat' && v.clock.segment==='movement' && v.cycle===0
const stamp=v=>[v.clock.game_turn,v.clock.stage,v.clock.half,v.cycle].join('/')
const same=(a,b)=>a?.length===b.length && b.every((x,i)=>x===a[i])
const company=(a,b)=>a?.length===b.length && b.every(id=>a.includes(id))
const points=pieces=>pieces.reduce((n,p)=>n+p.toe,0)
export function distance(a,b){
  const y=+a.slice(1,3),v=+b.slice(1,3)
  const x=33*(a.charCodeAt(0)-b.charCodeAt(0))+(+a.slice(3))-(+b.slice(3))-Math.ceil(y/2)+Math.ceil(v/2)
  return Math.max(Math.abs(x),Math.abs(y-v),Math.abs(x+y-v))
}

// Observe ordinary calls without widening the commander's search or
// conflating suggestions with executed orders.
export function rank(g,v){
  const queries=[]
  const proxy=free(v)?new Proxy(g,{get(game,key){
    if(key==='reachable')return (side,raw,kind)=>{
      const text=game.reachable(side,raw,kind)
      if(side===v.to_act && kind==='move')queries.push({ids:JSON.parse(raw),...JSON.parse(text)})
      return text
    }
    return typeof game[key]==='function'?game[key].bind(game):game[key]
  }}):g
  const first=LandOrders.candidates(proxy,v)[0]
  return {first,queries}
}

// The native receipt distinguishes the movement debit from cargo on
// trucks that followed a formation. Unknown charges invalidate a proposal.
export function fuelBill(events){
  let fuel=0
  for(const e of events){
    const bill=e.campaign?.match(/· ([\d.]+) fuel for [\d.]+ movement CP/)
    if(bill)fuel+=Number(bill[1])
  }
  return fuel
}
function remember(v,order,events,queries){
  const stop=events.find(e=>e['move-interrupted'])?.['move-interrupted']
  if(!stop || !free(v) || !order.move || v.paused || stop.declare.length!==1)return
  const {pieces,path}=order.move,paid=events.flatMap(e=>e.moved?[e.moved]:[])
  // A genuine approach stopping before an intermediate step. The
  // campaign's earlier last-step diagnostic covers a different case.
  if(!paid.length || paid.length+1>=path.length || stop.before!==path[paid.length] ||
     !same(paid.map(m=>m.to),path.slice(0,paid.length)) || paid.at(-1).to!==stop.at ||
     !pieces.every(id=>stop.pieces.includes(id)) || !paid.every(m=>company(m.pieces,stop.pieces)))return
  const quotes=queries.find(q=>same(q.ids,pieces))?.ok
  const full=quotes?.find(r=>same(r.path,path))
  const prefix=quotes?.find(r=>same(r.path,path.slice(0,paid.length)))
  const cp=paid.reduce((n,m)=>n+m.cost,0),fuel=fuelBill(events)
  if(!full || !prefix || full.carrier_fuel || prefix.carrier_fuel || !full.may_be_interrupted ||
     !Number.isFinite(full.cp) || !Number.isFinite(full.fuel) ||
     prefix.cp!==cp || prefix.fuel!==fuel || !(cp>0))return
  return {side:v.to_act,stamp:stamp(v),start:paid[0].from,at:stop.at,goal:path.at(-1),
    step:stop.before,target:stop.declare[0],stack:stop.pieces,leads:pieces,
    cp,fuel,cpLimit:full.cp,fuelLimit:full.fuel}
}

function price(g,v,ordinary,m){
  if(!free(v) || !m.answered || v.to_act!==m.side || stamp(v)!==m.stamp ||
     v.paused?.start!==m.start || !company(v.paused.pieces,m.stack) || v.zoc?.[m.target]!==true ||
     !v.field?.units || !(ordinary.move || ordinary==='pass'||ordinary==='end-segment') ||
     ordinary.move?.pieces.some(id=>m.stack.includes(id)))return
  const group=m.stack.map(id=>v.pieces[id])
  if(group.some(p=>!p || p.side!==m.side || at(p)!==m.at || p.garrison_of || p.guard ||
    p.engaged || p.status==='in-training' || v.field.pins?.includes(p.id) ||
    v.withdrawals_due?.[p.id] || !v.moved.includes(p.id)))return
  const troops=group.filter(p=>p.kind==='combat'&&p.toe>0)
  if(!troops.length || troops.some(p=>{
    const u=v.field.units[p.id]
    return !u || u.dry!==0 || u.short!==0 || !(u.ammo>0) || p.unit_type==='Infantry guard'
  }))return
  const enemies=Object.values(v.pieces).filter(p=>p.side!==m.side && at(p) &&
    (p.kind==='combat'||p.kind==='hq') && p.toe!==0)
  if(enemies.some(p=>distance(at(p),m.at)<=1))return
  const facing=enemies.filter(p=>distance(at(p),m.step)===1)
  if(!facing.some(p=>p.kind==='combat') || facing.some(p=>at(p)!==m.target || !(p.toe>0)))return
  // Count only infantry, recce and tanks that can cover even the
  // armoured §50.2 rate. This is a screen, not a forecast of combat odds.
  const rate=globalThis.SimData.tables_01.tables.find(t=>t.id==='50.2').logistics_played['close assault, armor']
  const ready=points(troops.filter(p=>/^(Infantry|Tank|Recce) /.test(p.unit_type) &&
    v.field.units[p.id].ammo>=rate*p.toe))
  if(ready<2*points(facing))return
  const r=JSON.parse(g.reachable(m.side,JSON.stringify(m.leads),'move')).ok?.find(r=>r.hex===m.step)
  if(!r || !same(r.path,[m.step]) || r.dp!==0 || r.short || r.may_be_interrupted ||
     !r.ends_in_zoc || r.carrier_fuel || !(r.cp>0) || !Number.isFinite(r.fuel) || r.fuel<0 ||
     m.cp+r.cp>m.cpLimit || m.fuel+r.fuel>m.fuelLimit)return
  const order={move:{pieces:m.leads,path:[m.step]}}
  const quote=JSON.parse(g.preview(m.side,JSON.stringify(order))).ok
  const arrivals=quote?.flatMap(e=>e.moved?[e.moved]:[])
  if(arrivals?.length!==1 || arrivals[0].from!==m.at || arrivals[0].to!==m.step ||
     arrivals[0].cost!==r.cp || !company(arrivals[0].pieces,m.stack) ||
     quote.some(e=>e['move-interrupted']))return
  return {order,detail:{...m,ready,opposition:points(facing),stepCP:r.cp,stepFuel:r.fuel}}
}

export function approach(){
  let pending
  return {
    // Expire on the very next decision after the reply. No persistence
    // across saves and no second search for a different target.
    propose(g,v,ordinary){
      const m=pending
      if(!m?.answered)return
      pending=undefined
      return price(g,v,ordinary,m)
    },
    accepted(v,order,events,queries){
      const m=pending
      pending=undefined
      if(!m){
        pending=remember(v,order,events,queries)
        return
      }
      const request=v.pending?.['declare-zoc']
      if(!m.answered && v.to_act===(m.side==='axis'?'cw':'axis') &&
         !request?.at_start && same(request?.hexes,[m.target]) &&
         events.some(e=>e['zoc-declared']?.hex===m.target && e['zoc-declared'].exerts===true))
        pending={...m,answered:true}
    }
  }
}
