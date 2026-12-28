// Diagnostic only. The two arms observe the same public events, reprice the
// same steps and differ only when a declared zone interrupted the last step.
import assert from 'node:assert/strict'

const stage=v=>[v.clock.game_turn,v.clock.stage,v.clock.half,v.cycle].join('/')
const segment=v=>!v.pending&&!v.support&&!v.over&&v.combined&&
  v.clock.phase==='movement-combat'&&v.clock.segment==='movement'
const same=(a,b)=>a?.length===b.length&&b.every(x=>a.includes(x))
const counts=()=>({interruptions:0,finalSteps:0,replies:0,offered:0,ordinary:0,
  arrivals:0,breakdownPoints:0,lossPoints:0,surrenders:0,
  movementEnds:0,combatObservations:0,zeroSpent:0,zeroSpentWithAmmo:0,
  attackWindows:0,enemyZones:0,stepCP:0,stepFuelQuote:0})

export function marchTrial(mode){
  assert.ok(['control','resume'].includes(mode),'SANDFRONT_MARCH must be control or resume')
  const stats={axis:counts(),cw:counts()}
  const unattributed={lossPoints:0,breakdownPoints:0,surrenders:0}
  let pending,selected,first
  function choose(game,v,ordinary){
    const p=pending
    if(!p||!p.answered)return ordinary
    pending=undefined // A missed opportunity expires on this decision, even if the quote fails.
    const {side,pieces,at,goal,leads,stamp}=p
    if(v.to_act!==side||!segment(v)||stage(v)!==stamp||!same(v.paused?.pieces,pieces)||
       !pieces.every(id=>v.pieces[id]?.side===side&&v.pieces[id].location?.hex===at)||
       !p.declare.every(hex=>typeof v.zoc?.[hex]==='boolean'))return ordinary
    const t=stats[side]
    t.replies++
    if(ordinary.move?.pieces.some(id=>pieces.includes(id))){
      t.ordinary++
      return ordinary
    }
    // No detaching, diversion, extra disorganisation, second interrupt or borrowed transport.
    const options=JSON.parse(game.reachable(side,JSON.stringify(leads),'move')).ok
    const r=options?.find(x=>x.hex===goal&&x.path.length===1&&x.path[0]===goal)
    if(!r||r.short||r.dp||r.may_be_interrupted||r.carrier_fuel||
       !Number.isFinite(r.cp)||!Number.isFinite(r.fuel))return ordinary
    const next={move:{pieces:leads,path:[goal]}}
    const check=JSON.parse(game.preview(side,JSON.stringify(next))).ok
    if(!check||check.some(e=>e['move-interrupted'])||!check.some(e=>
      e.moved?.from===at&&e.moved.to===goal&&same(e.moved.pieces,pieces)))return ordinary
    t.offered++
    if(r.ends_in_zoc)t.enemyZones++
    first??={side,stamp,at,goal,leads,cp:r.cp,fuel:r.fuel,inZone:r.ends_in_zoc}
    if(mode==='control')return ordinary
    selected={side,goal,at,pieces,quote:r.fuel}
    return next
  }
  function accept(v,order,events){
    const side=v.to_act,t=stats[side]
    if(selected){
      const move=events.find(e=>e.moved?.from===selected.at&&e.moved.to===selected.goal)?.moved
      assert.ok(side===selected.side&&move&&same(move.pieces,selected.pieces),'Unexpected continuation')
      t.arrivals++
      t.stepCP+=move.cost
      t.stepFuelQuote+=selected.quote
      selected=undefined
    }
    if(pending){
      const reply=v.pending?.['declare-zoc']
      if(side!==pending.side&&reply&&!reply.at_start&&same(reply.hexes,pending.declare)&&
         pending.declare.every(hex=>events.some(e=>e['zoc-declared']?.hex===hex))){
        pending.answered=true
      }else pending=undefined
    }
    // Count the first movement segment of each half only. CP spent can
    // include other costs. A zero does not establish legal mobility.
    if(segment(v)&&!v.cycle&&(order==='pass'||order==='end-segment')){
      t.movementEnds++
      for(const piece of Object.values(v.pieces)){
        if(piece.side!==side||piece.kind!=='combat'||!piece.location?.hex||!piece.toe)continue
        t.combatObservations++
        if(!piece.cp_spent){
          t.zeroSpent++
          if(v.field?.units?.[piece.id]?.ammo>0)t.zeroSpentWithAmmo++
        }
      }
    }
    const owner=id=>stats[v.pieces[id]?.side]??unattributed
    for(const event of events){
      // Attribution uses the pre-order roster. One order may affect both sides.
      for(const [key,name] of [['losses','lossPoints'],['broke-down','breakdownPoints']]){
        const e=event[key]
        if(e&&e.points)owner(e.piece)[name]+=e.points
      }
      for(const id of event.surrendered?.pieces||[])owner(id).surrenders++
      const stop=event['move-interrupted']
      if(!stop||!order.move||!segment(v))continue
      t.interruptions++
      const {pieces,path}=order.move,goal=path.at(-1)
      // Require a real departure. An interruption at the starting hex could
      // call for a new decision over whether to leave the post unprotected.
      if(stop.before!==goal||path.at(-2)!==stop.at||!events.some(e=>e.moved?.to===stop.at)||
         !pieces.every(id=>stop.pieces.includes(id)))continue
      t.finalSteps++
      pending={...stop,side,goal,leads:pieces,stamp:stage(v)}
    }
  }
  function attack(side,menu){
    if(menu.phasing&&menu.units.some(u=>u.close_assault_targets?.length||u.anti_armour_targets?.length))
      stats[side].attackWindows++
  }
  return {choose,accept,attack,report:()=>({mode,first,unattributed,...stats})}
}
