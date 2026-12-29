// Two histories beginning at the same saved campaign. The only optional
// substitution is a single offered water order in the first Axis convoy.
import {readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {pathToFileURL} from 'node:url'
import assert from 'node:assert/strict'
import {Game,LandOrders} from '../../land-runtime.mjs'
import {wholeColumn} from './whole-column.mjs'
import {stopForWater} from './water-stop.mjs'
import {project} from './view.mjs'
import {at,free,distance,fuelBill} from '../2026-12-28-contact55/approach.mjs'

const hash=x=>createHash('sha256').update(x).digest('hex')
const stamp=v=>v.clock.game_turn+'.'+v.clock.stage
const names=['Maletti','Aresca']
const own=v=>Object.values(v.pieces).filter(p=>at(p)&&p.side===v.to_act&&['combat','hq'].includes(p.kind)&&p.toe)
const column=(v,name)=>{
  const pieces=own(v)
  const hq=pieces.find(p=>p.kind==='hq'&&p.abbreviation===name)
  if(!hq)return []
  const ids=new Set([hq.id])
  for(let prior=0;prior!==ids.size;){
    prior=ids.size
    for(const p of pieces)if(at(p)===at(hq)&&ids.has(p.attached_to))ids.add(p.id)
  }
  return [hq,...pieces.filter(p=>p!==hq&&ids.has(p.id))]
}

function meter(g,v,routes=false){
  const enemies=Object.values(v.pieces).filter(p=>at(p)&&p.side!==v.to_act&&p.kind==='combat'&&p.toe)
  const gap=hex=>Math.min(...enemies.map(p=>distance(hex,at(p))))
  const field=p=>v.field.units[p.id]
  const pieces=own(v)
  const dry=pieces.filter(p=>field(p)?.dry)
  const data={troops:pieces.length,dry:dry.length,dryCombat:dry.filter(p=>p.kind==='combat').length}
  const before=routes?g.save():null
  for(const name of names){
    const group=column(v,name),head=group[0]
    if(!head)continue
    const tally=k=>group.reduce((a,p)=>a+(field(p)?.[k]||0),0)
    const where=at(head)
    const row={where,gap:gap(where),members:group.length,dryHead:field(head)?.dry,
      dry:group.filter(p=>field(p)?.dry).length,short:group.filter(p=>field(p)?.short).length,
      combat:group.filter(p=>p.kind==='combat').length,
      combatDry:group.filter(p=>p.kind==='combat'&&field(p)?.dry).length,fuel:tally('fuel'),ammo:tally('ammo')}
    if(routes){
      const offer=JSON.parse(g.reachable(v.to_act,JSON.stringify([head.id]),'move'))
      row.routes=offer.ok?.length||0
      row.direct=offer.ok?.filter(r=>!r.dp&&!r.may_be_interrupted&&gap(r.hex)===1).length||0
    }
    data[name]=row
  }
  if(routes)assert.ok(before===g.save())
  return data
}

function apply(g,v,order){
  const answer=JSON.parse(g.apply(v.to_act,JSON.stringify(order)))
  assert.ok(answer.ok,JSON.stringify([stamp(v),order,answer.illegal]))
  return answer.ok
}

// Exposed for the public-view veto checks. A hidden preview is never
// used to calculate the ranking. Only an accepted action advances time.
export function start(g){
  const prefix=[]
  while(prefix.length<120){
    const v=g.presentation(),first=LandOrders.candidates(g,v)[0].order
    if(v.to_act==='axis'&&v.support?.phase==='convoy'){
      const before=g.save()
      const offer=wholeColumn(v,first)
      assert.ok(before===g.save())
      return {v,first,offer,n:prefix.length+1,prefix:hash(JSON.stringify(prefix)),atFork:hash(before)}
    }
    apply(g,v,first)
    prefix.push([v.to_act,first])
  }
  assert.fail('No Axis convoy within the bound')
}

function run(g,override,stages,relief){
  const fork=hash(g.save())
  const log=[],orders=[],transports=[]
  let receipt,journey,stage
  for(let i=0;i<300*stages;i++){
    const v=g.presentation(),side=v.to_act,now=stamp(v),axis=side==='axis'
    const phase=v.support?.phase
    const ordinary=LandOrders.candidates(g,v)[0].order
    let order=i===0&&override?override:ordinary
    const atConvoy=axis&&phase==='convoy'
    if(atConvoy&&stage?.entered){
      stage.after=meter(g,v)
      if(log.length===stages){
        return {fork,orders:hash(JSON.stringify(orders)),count:i,transports,log,end:hash(g.save())}
      }
      stage=null
    }
    if(atConvoy){
      const job=v.support.commands.find(x=>x.id===order.campaign)
      if(i===0)assert.ok(job,'A quoted dispatch must still be offered')
      if(job?.id.startsWith('run-')){
        const from=job.title.split(' ')[0]
        journey={stage:now,id:job.id,title:job.title,detail:job.detail,
          source:v.field.markers.find(m=>m.hex===from)?.water||0}
        transports.push(journey)
      }
    }
    if(axis&&free(v)&&!stage){
      stage={stage:now,entered:meter(g,v,true),moves:[],roadFuel:0,combatCP:0,assaults:[],receipt}
      log.push(stage)
      receipt=undefined
    }
    let stop
    if(axis&&relief&&log.length===1&&order.move?.pieces.includes(relief.head)){
      const before=g.save()
      stop=stopForWater(g,v,order,relief)
      assert.ok(g.save()===before)
      if(stop){
        stage.waterStop=stop
        order=stop.order
      }
      relief=null
    }
    orders.push([side,order])
    const events=apply(g,v,order)
    if(journey){
      journey.receipt=events.find(e=>e.campaign)?.campaign
      assert.ok(journey.receipt)
      journey=undefined
    }
    if(axis){
      for(const {campaign} of events){
        if(campaign?.startsWith('Water ·'))receipt=campaign
        const off=campaign?.match(/^(\d+) fuel for the way off the map/)
        if(stage&&off)stage.roadFuel+=Number(off[1])
      }
      if(stage&&order.move){
        const steps=events.flatMap(e=>e.moved?[e.moved]:[])
        if(stop){
          assert.equal(steps.length,1)
          assert.equal(steps[0].to,stop.order.move.path[0])
          assert.equal(steps[0].cost,stop.cost)
          assert.equal(fuelBill(events),stop.fuel)
        }
        stage.moves.push({pieces:order.move.pieces,from:steps[0]?.from,to:steps.at(-1)?.to,
          cp:steps.reduce((n,m)=>n+m.cost,0),fuel:fuelBill(events),steps:steps.length})
      }
    }
    if(stage)for(const e of events){
      const cp=e['combat-cp']
      if(cp&&v.pieces[cp.piece]?.side==='axis')stage.combatCP+=cp.cost
      if(e.assault)stage.assaults.push(e.assault.target)
    }
  }
  assert.fail('No next Axis convoy within the bound')
}

export function waterStop(snapshot,stages=2){
  const g=Game.load(snapshot)
  try{
    const {offer}=start(g)
    if(offer)return run(g,offer.order,stages,offer.whole)
  }finally{g.free()}
}

export function compare(snapshot,stages=1){
  const g=Game.load(snapshot)
  let copy
  try{
    const {v,first,offer,n,prefix,atFork}=start(g)
    const ordinary=v.support.commands.find(x=>x.id===first.campaign)
    const before=meter(g,v)
    copy=g.fork()
    const control=run(g,null,stages)
    const trial=run(copy,offer?.order,stages)
    assert.equal(atFork,control.fork)
    assert.equal(control.fork,trial.fork)
    if(!offer)assert.deepEqual(trial,control)
    const staged=offer&&stages===2?waterStop(snapshot,stages):undefined
    if(staged)assert.equal(staged.fork,control.fork)
    return {snapshot:hash(snapshot),first:ordinary?.title,stage:stamp(v),n,prefix,before,offer,control,trial,
      input:project(v,first),staged}
  }finally{copy?.free();g.free()}
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const [file,n='1']=process.argv.slice(2)
  assert.ok(file&&['1','2'].includes(n),'Supply a checkpoint path and either 1 or 2 stages')
  console.log(JSON.stringify(compare(readFileSync(file,'utf8'),Number(n))))
}
