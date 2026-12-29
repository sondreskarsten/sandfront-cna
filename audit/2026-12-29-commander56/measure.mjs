import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {pathToFileURL} from 'node:url'
import {Game,LandOrders} from '../../land-runtime.mjs'
import {rank,at,distance,fuelBill,free} from '../2026-12-28-contact55/approach.mjs'

const digest=x=>createHash('sha256').update(x).digest('hex')
const stamp=v=>v.clock.game_turn+'.'+v.clock.stage
const row=(v,id)=>{
  const p=v.pieces[id],u=v.field?.units?.[id],h=at(p)
  if(!p||!u||!h)return null
  const nearest=Math.min(...Object.values(v.pieces).filter(q=>q.kind==='combat'&&q.toe&&
    q.side!==v.to_act&&at(q)).map(q=>distance(h,at(q))))
  return {id,hex:h,nearest,toe:p.toe,dry:u.dry,short:u.short,ammo:u.ammo,fuel:u.fuel,
    water:v.field.markers.find(m=>m.hex===h)?.water||0}
}

export function measure(source,stages=1){
  const fresh=typeof source==='number'
  const g=fresh?Game.combinedWithOpening('campaign-game',BigInt(source),true,{}):Game.load(source)
  const orders=createHash('sha256')
  try{
    if(fresh)LandOrders.deploy(g)
    const result={source:fresh?source:digest(source),initial:digest(g.save()),stages:[],probes:[],moves:[],contacts:[]}
    let v=g.presentation(),n=0,stage
    const seen=new Set()
    while(!v.over&&result.stages.length<stages){
      if(++n>stages*500)throw Error('Decision limit')
      const side=v.to_act
      stage??={stamp:stamp(v),axis:{fuel:0,cp:0,assaults:0,breakdown:0,lost:0},
        cw:{fuel:0,cp:0,assaults:0,breakdown:0,lost:0}}
      const before=free(v)?g.save():null
      const {first,queries}=rank(g,v)
      const order=first.order
      if(free(v)){
        const entry={n,stage:stamp(v),side,chosen:first.id,
          checks:queries.map(q=>[q.ids[0],q.ok?.length||0])}
        if(!seen.has(side+stamp(v))){
          seen.add(side+stamp(v))
          const tracked=Object.values(v.pieces).filter(p=>p.side===side&&at(p)&&
            ['II/5','532','4/1AR'].includes(p.abbreviation))
          if(tracked.length)entry.watch=tracked.map(p=>{
            const r=JSON.parse(g.reachable(side,JSON.stringify([p.id]),'move'))
            return {...row(v,p.id),routes:r.ok?.length||0}
          })
        }
        result.probes.push(entry)
        assert.ok(g.save()===before,'decision or survey changed game')
      }
      orders.update(JSON.stringify([side,order]))
      const answer=JSON.parse(g.apply(side,JSON.stringify(order)))
      assert.ok(answer.ok,JSON.stringify([side,order,answer.illegal]))
      const events=answer.ok
      for(const e of events){
        if(e.surrendered||e.losses?.piece==='unit:cw:a'||e['combat-cp']?.piece==='unit:it:4th-bn-1-arty-rgppmnto')
          result.contacts.push({n,stage:stamp(v),order:first.id,event:e})
        if(e.assault)stage[v.pieces[e.assault.attackers[0]].side].assaults++
        if(e['broke-down'])stage[v.pieces[e['broke-down'].piece].side].breakdown+=e['broke-down'].points
        if(e.losses)stage[v.pieces[e.losses.piece].side].lost+=e.losses.points
      }
      const next=g.presentation()
      if(order.move){
        const steps=events.flatMap(e=>e.moved?[e.moved]:[])
        const cp=steps.reduce((a,m)=>a+m.cost,0),fuel=fuelBill(events)
        stage[side].cp+=cp
        stage[side].fuel+=fuel
        result.moves.push({n,stage:stamp(v),side,cp,fuel,before:row(v,order.move.pieces[0]),
          to:steps.at(-1)?.to,after:next.to_act===side?row(next,order.move.pieces[0]):undefined})
      }
      if(stamp(next)!==stamp(v)||next.over){
        result.stages.push(stage)
        stage=null
      }
      v=next
    }
    return {...result,n,orders:orders.digest('hex'),end:digest(g.save())}
  }finally{g.free()}
}

export function report(d){
  const groups=d.stages.map(stage=>{
    const sideStats=side=>{
      const queries=d.probes.filter(p=>p.side===side&&p.stage===stage.stamp).flatMap(p=>p.checks)
      return {...stage[side],queries:queries.length,empty:queries.filter(([,n])=>!n).length,
        destinations:queries.reduce((sum,[,n])=>sum+n,0)}
    }
    return {stage:stage.stamp,axis:sideStats('axis'),cw:sideStats('cw')}
  })
  const early=groups[0].stage==='20.3'
  return {source:d.source,initial:d.initial,orders:d.orders,end:d.end,n:d.n,groups,
    ...(early?{moves:d.moves.filter(m=>m.side==='axis'),events:d.contacts,
      window:d.probes.filter(x=>x.side==='axis'&&x.watch).map(x=>[x.stage,x.watch])}:{})}
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const [file='97',count='1']=process.argv.slice(2)
  const source=/^\d+$/.test(file)?Number(file):readFileSync(file,'utf8')
  assert.ok(Number.isSafeInteger(Number(count))&&Number(count)>0&&Number(count)<=3)
  const raw=measure(source,Number(count))
  console.log(JSON.stringify(process.argv[4]==='--full'?raw:report(raw)))
}
