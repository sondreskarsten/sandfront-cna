// Opt-in Node experiment. Never imported by the game or its default commander.
// One instance per side per game. Call once per decision with that side's
// presentation and the existing highest-ranked entry. Return a legal proposal
// in the same format, leaving the caller responsible for applying the order.
import {LandOrders} from '../../land-runtime.mjs'

const at=p=>p?.location?.hex
function coordinate(h){
  const row=Number(h.slice(1,3))
  return [33*(h.charCodeAt(0)-65)+Number(h.slice(3))-Math.ceil(row/2),row]
}
function distance(a,b){
  if(!a||!b||a[0]==='M'||b[0]==='M')return Infinity
  const [x,y]=coordinate(a),[u,v]=coordinate(b)
  return Math.max(Math.abs(x-u),Math.abs(y-v),Math.abs(x+y-u-v))
}
const pause=entry=>['pass','end-segment'].includes(entry.order)
const command=(verb,order,detail)=>({id:'contact-'+verb,description:detail,order,priority:1})
const preview=(g,side,order)=>JSON.parse(g.preview(side,JSON.stringify(order))).ok

// Use reported strength and carried ammunition only. No enemy logistics,
// simulated movement, sealed answers, dice or estimated future deliveries.
function board(v,side){
  const pcs=Object.values(v.pieces).filter(p=>at(p)&&['combat','hq'].includes(p.kind))
  const ours=pcs.filter(p=>p.side===side),stocks=v.field.units
  const opposition=new Map()
  for(const p of pcs)if(p.side!==side&&p.kind==='combat'&&p.toe>0){
    opposition.set(at(p),(opposition.get(at(p))||0)+p.toe)
  }
  const gaps=new Map()
  function gap(h){
    if(!gaps.has(h))gaps.set(h,Math.min(...Array.from(opposition.keys(),t=>distance(h,t))))
    return gaps.get(h)
  }
  const target=h=>Array.from(opposition.keys()).filter(t=>distance(h,t)===1)
  const fit=p=>p&&!v.withdrawals_due?.[p.id]&&!p.engaged&&
    p.status!=='in-training'&&!v.field.pins?.includes(p.id)
  const mobile=p=>fit(p)&&!p.garrison_of
  const ready=p=>mobile(p)&&stocks[p.id]?.dry===0&&stocks[p.id]?.fuel>0
  const volley=globalThis.SimData.tables_01.tables.find(t=>t.id==='50.2').logistics_played['close assault, armor']
  const armed=p=>ready(p)&&p.toe>0&&stocks[p.id].ammo>=volley*p.toe
  const holds=p=>fit(p)&&!p.attached_to&&p.kind==='combat'&&p.unit_type!=='Infantry guard'&&
    p.toe>0&&stocks[p.id]?.dry===0&&stocks[p.id].ammo>=volley*p.toe
  const team=p=>ours.filter(q=>q.attached_to===p.id&&at(q)===at(p))
  const formation=p=>{
    if(p?.kind!=='hq'||p.attached_to||!mobile(p)||!at(p)||stocks[p.id]?.dry!==0)return
    const units=team(p)
    if(!units.length||units.some(q=>q.kind!=='combat'||!/^Tank /.test(q.unit_type)||!q.toe||!ready(q)))return
    const strength=units.reduce((n,q)=>n+q.toe,0)
    const fire=units.filter(armed).reduce((n,q)=>n+q.toe,0)
    if(!fire||fire*2<strength)return
    const fuel=units.reduce((n,q)=>n+stocks[q.id].fuel,0)
    return {p,units,strength,fire,fuel}
  }
  const detachments=()=>ours.filter(p=>p.kind==='hq'&&!v.moved.includes(p.id)&&gap(at(p))>2)
    .map(formation).filter(Boolean)
    .filter(f=>f.units.every(q=>!v.moved.includes(q.id)))
    .sort((a,b)=>gap(at(a.p))-gap(at(b.p))||b.fire-a.fire||a.p.id.localeCompare(b.p.id))
  return {ours,stocks,opposition,gap,target,armed,holds,formation,detachments}
}

function cover(v,b,plan){
  if(!plan.guard)return true
  const guard=v.pieces[plan.guard]
  return guard?.side===v.to_act&&at(guard)===plan.from&&b.holds(guard)
}

export function createContactPolicy({side='axis',maxOpposition=1,observe=()=>{}}={}){
  if(!['axis','cw'].includes(side)||!(maxOpposition>=1&&maxOpposition<=6))
    throw Error('Invalid contact trial settings')
  let tried,pending
  function route(g,v,b,plan,final=false){
    const lead=v.pieces[plan.leader],f=b.formation(lead)
    if(!f||!cover(v,b,plan)||at(lead)!==(final?plan.stop:plan.from))return
    if(!final){
      const reserve=v.field.markers.find(m=>m.hex===plan.from)?.water||0
      const daily=v.weather==='hot'?2:1
      if(reserve<daily*f.strength&&!f.units.every(p=>b.stocks[p.id].water>=daily*p.toe))return
    }
    const options=JSON.parse(g.reachable(side,JSON.stringify([lead.id]),'move')).ok||[]
    const ranked=[]
    for(const r of options){
      if(r.dp||r.short||!r.path.length||r.path.at(-1)!==r.hex||r.carrier_fuel||
        !Number.isFinite(r.fuel)||r.fuel>Math.floor(f.fuel*0.75))continue
      if(final&&(r.hex!==plan.goal||r.path.length!==1||r.may_be_interrupted))continue
      const adjacent=b.target(r.hex)
      if(adjacent.length!==1)continue
      if(r.path.slice(0,-1).some(h=>b.gap(h)<=1)||b.ours.some(p=>at(p)===r.hex))continue
      const target=adjacent[0],foes=b.opposition.get(target)
      if(foes>f.fire*maxOpposition||final&&target!==plan.target)continue
      ranked.push({r,target,foes})
    }
    ranked.sort((a,b)=>a.foes-b.foes||a.r.fuel-b.r.fuel||a.r.cp-b.r.cp||a.r.hex.localeCompare(b.r.hex))
    // Do not start a march if it can pause before the final approach.
    for(const {r,target,foes} of ranked.slice(0,2)){
      const order={move:{pieces:[lead.id],path:r.path}}
      const events=preview(g,side,order)
      if(!events)continue
      const interruption=events.find(e=>e['move-interrupted'])?.['move-interrupted']
      if(interruption&&(final||interruption.before!==r.hex||!interruption.pieces.includes(lead.id)))continue
      if(r.may_be_interrupted&&!interruption)continue
      return {...plan,order,stop:interruption?.at,goal:r.hex,target,fire:f.fire,foes,fuel:r.fuel,cp:r.cp}
    }
  }
  function depart(plan,final=false){
    const action=final?'finish':'advance'
    pending=!final&&plan.stop?{...plan,action:'finish'}:undefined
    observe({...plan,action})
    return command(action,plan.order,(final?'Continue to ':'Approach ')+plan.goal+' · '+plan.cp+' CP · '+plan.fuel+' fuel')
  }
  return function pick(game,v,ordinary){
    if(v.to_act!==side)return ordinary
    if(v.over||v.pending||v.support||!v.combined||!v.field?.units||v.cycle||
       v.clock.phase!=='movement-combat'||v.clock.segment!=='movement'){
      pending=undefined
      return ordinary
    }
    const key=[v.clock.game_turn,v.clock.stage,v.clock.half].join('.')
    if(key!==tried)pending=undefined
    if(pending){
      const plan=pending
      pending=undefined
      const final=plan.action==='finish'
      const moved=v.moved.includes(plan.leader)
      if(final!==moved||final&&typeof v.zoc?.[plan.target]!=='boolean')return ordinary
      const fresh=route(game,v,board(v,side),plan,final)
      if(fresh)return depart(fresh,final)
      observe({action:'cancel',from:plan.from,goal:plan.goal})
      return ordinary
    }
    if(key===tried||!pause(ordinary))return ordinary
    tried=key
    const b=board(v,side)
    const objectives=LandOrders.brief(game,v).occupied
    const groups=b.detachments().slice(0,2)
    // At most two formations, one deterministic detachment trial. After
    // any actual split, obtain a new quote before spending movement CP.
    let split=false
    for(const f of groups){
      const from=at(f.p),plan={from,leader:f.p.id}
      const dump=v.field.markers.find(m=>m.hex===from&&m.dump)
      if(objectives[from]||dump){
        const defender=b.ours.find(p=>at(p)===from&&b.holds(p))
        if(defender)plan.guard=defender.id
        else{
          const armed=f.units.filter(b.armed).sort((a,b)=>a.toe-b.toe||a.id.localeCompare(b.id))
          if(split||armed.length<2)continue
          const guard=armed[0]
          const order={detach:{piece:guard.id}}
          if(!preview(game,side,order))continue
          split=true
          const trial=game.fork()
          try{
            if(!JSON.parse(trial.apply(side,JSON.stringify(order))).ok)continue
            const after=trial.presentation()
            if(after.to_act!==side||after.pending||after.support||after.moved.includes(plan.leader))continue
            const post=route(trial,after,board(after,side),{...plan,guard:guard.id})
            if(!post)continue
            pending={...post,action:'depart'}
            observe({action:'cover',guard:guard.id,from,goal:post.goal})
            return command('cover',order,'Keep '+guard.abbreviation+' covering '+from)
          }finally{trial.free()}
        }
      }
      const next=route(game,v,b,plan)
      if(next)return depart(next)
    }
    observe({action:'hold',examined:groups.length})
    return ordinary
  }
}
