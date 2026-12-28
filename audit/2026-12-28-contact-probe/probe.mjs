// Stage-local counters only. Use the acting commander's view and its own
// same-step eligibility. Never pass diagnostic results back to the staff.
const hex=p=>p.location?.hex
const guard=p=>p.guard||p.unit_type==='Infantry guard'
const target=u=>u.close_assault_targets.length||u.anti_armour_targets.length
const count=(o,k,n=1)=>{if(n)o[k]=(o[k]||0)+n}

// Same sheet seam and axial coordinates as land-orders.js. Build the six
// neighbour keys once per visible hex instead of comparing every pair.
const around=new Map()
function neighbours(h){
  if(!around.has(h)){
    const y=+h.slice(1,3),x=(h.charCodeAt(0)-65)*33+(+h.slice(3))-Math.ceil(y/2)
    around.set(h,[[0,1],[0,-1],[1,0],[-1,0],[-1,1],[1,-1]].map(([dx,dy])=>{
      const row=y+dy,col=x+dx+Math.ceil(row/2)-1
      return String.fromCharCode(65+Math.floor(col/33))+String(row).padStart(2,'0')+String(col%33+1).padStart(2,'0')
    }))
  }
  return around.get(h)
}

function front(v){
  const own=[],enemy=new Map()
  for(const p of Object.values(v.pieces)){
    const h=hex(p)
    if(!h||!(/^[A-E]\d{4}$/.test(h))||['ship','blockship','raider'].includes(p.kind))continue
    if(p.side===v.to_act)own.push(p)
    else{
      const rank=p.kind==='combat'&&!guard(p)?4:guard(p)?3:p.kind==='hq'?2:1
      for(const n of neighbours(h))enemy.set(n,Math.max(rank,enemy.get(n)||0))
    }
  }
  return {own,enemy}
}

// Sample the close of movement even when the clock skips force assignment.
function movementEnd(v,o){
  const {own,enemy}=front(v)
  const near=new Set()
  for(const [h,rank] of enemy)if(rank===4)for(const n of neighbours(h))near.add(n)
  for(const p of own){
    if(p.kind!=='combat'||guard(p)||!p.toe)continue
    const h=hex(p),grade=enemy.get(h),u=v.field?.units[p.id]
    if(grade===4){
      count(o,'atCombat')
      if(u?.dry)count(o,'dry')
      if(u?.short)count(o,'short')
      if(u?.ammo===0)count(o,'emptyAmmo')
      if(u?.fuel===0)count(o,'emptyFuel')
    }else if(near.has(h))count(o,'twoFromCombat')
    if(grade&&grade<4)count(o,'atSupportOrGuard')
  }
}

function assignment(game,v,opt,order,o){
  const {own,enemy}=front(v),side=v.to_act
  const ctx=game.ctx({side}),log=globalThis.SandLogistics
  const raw=JSON.parse(game.raw.sealedOptions(side)).ok['assign-forces'].units
  const kept=new Set(opt.units.map(u=>u.piece)),eligible=new Set(raw.map(u=>u.piece))
  count(o,'windows')
  for(const p of own){
    const grade=enemy.get(hex(p))
    if(!grade)continue
    if(guard(p)){count(o,'guards');continue}
    if(p.kind!=='combat'||!p.toe){
      count(o,p.kind==='hq'?'hq':p.kind==='dummy-supply-unit'?'dummySupply':'other')
      continue
    }
    count(o,['','otherOpposite','hqOpposite','guardOpposite','combatOpposite'][grade])
    count(o,'adjacent')
    if(!eligible.has(p.id))count(o,'notEligible')
    if(v.combat?.pinned?.includes(p.id)||v.field?.pins?.includes(p.id))count(o,'pinned')
    if(p.reserve)count(o,'reserve')
    count(o,'cpSpent',p.cp_spent)
  }
  count(o,'nativeRows',raw.length)
  for(const u of raw){
    if(!target(u))continue
    count(o,'nativeTargets')
    if(u.close_assault_targets.length)count(o,'nativeClose')
    if(!u.points)count(o,'zeroPoints')
    if(u.points<v.pieces[u.piece].toe)count(o,'cpReduced')
    if(kept.has(u.piece))continue
    count(o,'filtered')
    const p=v.pieces[u.piece],load=v.field?.units[u.piece],ids=[u.piece]
    if(load?.dry)count(o,'dry')
    if(load?.short)count(o,'short')
    if(load?.ammo===0)count(o,'emptyAmmo')
    if(load?.fuel===0)count(o,'emptyFuel')
    const flags=log.restrictions(ctx,ids)
    for(const k of ['noAssault','noMove','noAmmo','noEnemyZoc','fuelShift'])if(flags[k])count(o,k)
    if(!log.available(ctx,hex(p),'fuel',ids))count(o,'noLocalFuel')
  }
  for(const u of opt.units){
    if(!target(u))continue
    count(o,'targets')
    const close=u.close_assault_targets.length&&!u.ammo_short&&(u.close_max??u.points)>0
    const at=u.anti_armour_targets.length&&(u.anti_max??u.points)>0
    count(o,close?'close':at?'atOnly':'unusable')
  }
  for(const a of order.assignments)count(o,a.close_assault?.length?'closeChosen':'atChosen')
}

function barrage(opt,o){
  count(o,'windows')
  for(const f of opt.firers){
    if(!f.targets.length)continue
    if(f.targets.every(t=>t.startsWith('site:')))count(o,'siteOnly')
    else if(f.targets.some(t=>t.startsWith('blind:')))count(o,'blind')
    else count(o,'other')
  }
}

// Observe the routes already queried by the commander. Do not run a
// second search or change the order, result, or identity of the view.
export function stageProbe(game){
  const rows={axis:{},cw:{}}
  let move
  const observed=new Proxy(game,{get(g,key){
    if(key==='reachable')return (side,ids,why)=>{
      const answer=g.reachable(side,ids,why)
      if(move&&why==='move'){
        const result=JSON.parse(answer)
        count(move,'queries')
        if(result.illegal)count(move,'refused')
        else{
          const paths=result.ok.filter(r=>r.path.length)
          if(!paths.length)count(move,'empty')
          if(paths.some(r=>r.ends_in_zoc))count(move,'zoc')
          if(paths.some(r=>r.fuel||r.carrier_fuel))count(move,'fuelRoutes')
        }
      }
      return answer
    }
    const x=g[key]
    return typeof x==='function'?x.bind(g):x
  }})
  return {
    candidates(staff,v){
      const o=rows[v.to_act]
      const march=!v.support&&!v.pending&&v.clock.segment==='movement'
      move=march?(o.move??={}):null
      const choices=staff.candidates(march?observed:game,v),order=choices[0]?.order
      if(move){
        count(move,'decisions')
        if(order?.move)count(move,'chosen')
        if(order==='pass'||order==='end-segment'){
          count(move,'ended')
          movementEnd(v,move)
        }
      }
      if(order?.['assign-forces']){
        const opt=JSON.parse(game.sealedOptions(v.to_act)).ok['assign-forces']
        if(opt.phasing)assignment(game,v,opt,order['assign-forces'],o.attack??={})
      }
      if(order?.barrage)barrage(JSON.parse(game.sealedOptions(v.to_act)).ok.barrage,o.barrage??={})
      return choices
    },
    rows
  }
}
