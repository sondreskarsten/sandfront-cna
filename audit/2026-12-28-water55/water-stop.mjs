import {at,distance,free} from '../2026-12-28-contact55/approach.mjs'

// A separate counterexample. Allow just one conservative water stop
// after the rescued column is actually chosen by normal movement ranking.
export function stopForWater(g,v,ordinary,relief){
  const move=ordinary.move
  if(!relief||!free(v)||v.paused||move?.pieces.length!==1||move.pieces[0]!==relief.head)return
  const col=Object.values(v.pieces).filter(p=>p.side===v.to_act&&at(p)===relief.to)
  if(col.length!==relief.combat+1||col.some(p=>!p.toe||p.motorised||p.garrison_of||
    p.reserve||p.engaged||p.guard||v.field.pins?.includes(p.id)||v.withdrawals_due?.[p.id]||
    v.field.units[p.id]?.dry!==0||p.id!==relief.head&&p.attached_to!==relief.head))return
  const foes=Object.values(v.pieces).filter(p=>p.side!==v.to_act&&p.kind==='combat'&&p.toe&&at(p))
  const gap=h=>Math.min(...foes.map(p=>distance(at(p),h)))
  const water=h=>v.field.markers.find(m=>m.hex===h)?.water||0
  const routes=JSON.parse(g.reachable(v.to_act,JSON.stringify(move.pieces),'move')).ok
  const planned=routes?.find(r=>JSON.stringify(r.path)===JSON.stringify(move.path))
  if(!planned||planned.may_be_interrupted||planned.dp||planned.carrier_fuel||water(planned.hex)||
    gap(planned.hex)<=1||gap(planned.hex)>=gap(relief.to))return
  // Budget one hot-weather issue, avoid displacing a resident formation.
  // First-line stock and deliveries elsewhere can still change later.
  const need=h=>2*(col.reduce((n,p)=>n+p.toe,0)+Object.values(v.pieces)
    .filter(p=>at(p)===h).reduce((n,p)=>n+1+2*Math.max(p.toe||0,p.toe_max||0,p.motorised||0),0))
  const r=routes.filter(r=>r.path.length===1&&!r.dp&&!r.short&&!r.may_be_interrupted&&!r.ends_in_zoc&&
    !r.carrier_fuel&&r.cp>0&&r.cp<planned.cp&&r.fuel<=planned.fuel&&water(r.hex)>=need(r.hex)&&
    gap(r.hex)>1&&gap(r.hex)<gap(relief.to))
    .sort((a,b)=>gap(a.hex)-gap(b.hex)||a.fuel-b.fuel||a.cp-b.cp)[0]
  if(!r)return
  const order={move:{pieces:move.pieces,path:r.path}}
  const preview=JSON.parse(g.preview(v.to_act,JSON.stringify(order))).ok
  const moved=preview?.flatMap(e=>e.moved?[e.moved]:[])
  if(moved?.length!==1||moved[0].to!==r.hex||moved[0].from!==relief.to||moved[0].cost!==r.cp||
     moved[0].pieces.length!==col.length||!col.every(p=>moved[0].pieces.includes(p.id)))return
  return {order,original:planned.hex,water:water(r.hex),cost:r.cp,fuel:r.fuel}
}
