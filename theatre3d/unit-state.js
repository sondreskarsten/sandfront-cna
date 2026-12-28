// Consume only the current player's presentation and optional public field
// report. Never inspect the save or the other commander's logistics records.
const valid=n=>Number.isFinite(n)&&n>=0
function metric(level,label,detail,value=null,target=null){
  return {level,label,detail,value,target,ratio:target>0&&value!=null?Math.min(1,value/target):null}
}
const unknown=(detail='No unit report available.')=>metric('unknown','Unknown',detail)
const na=detail=>metric('na','Not applicable',detail)

// The engine initializes a missing ledger entry with book(piece) before
// recording movement. Give it only an isolated, empty ledger. One CP triggers
// that initializer without spending a point of fuel or moving any piece.
// The reference is the standard issue for current strength, not a tank size.
function standardIssues(view,side){
  const units=Object.create(null)
  if(!view.field?.units||!globalThis.SandLogistics?.recordMovement)return units
  const ids=Object.keys(view.field.units).filter(id=>view.pieces[id]?.side===side)
  const ctx={side,view,turn:view.clock?.game_turn,stage:view.clock?.stage,logistics:{[side]:{units}}}
  globalThis.SandLogistics.recordMovement(ctx,ids,1)
  return units
}

function carried(value,target,kind){
  if(!valid(value))return unknown('Carried '+kind+' is not reported.')
  if(target===0&&value===0)return na('The current unit has no standard '+kind+' issue.')
  if(!valid(target)||target===0){
    // A carried amount can be known even when coverage cannot be measured.
    // A positive quantity alone must never produce a full gauge or rack.
    return metric(value?'unknown':'empty',value?'Coverage unknown':'None carried',
      'Carried '+kind+' reported without a standard issue for comparison.',value)
  }
  const level=value===0?'empty':value<target?'low':'full'
  const label={empty:'None carried',low:'Below issue',full:'Standard issue covered'}[level]
  return metric(level,label,'Carried '+kind+' against standard issue at current strength. Shared stocks excluded.',value,target)
}

function waterReport(u,marker){
  if(!valid(u?.dry))return unknown('No water issue report.')
  // The public dry flag covers personnel and engines. Cargo alone cannot
  // establish whether an issue succeeded, or whether another one is due.
  const carried=valid(u.water)?u.water+' carried. ':''
  const reserve=marker?.water>0?' A shared water dump is present here.':''
  return u.dry>0
    ?metric('empty','Water shortage',carried+'Personnel or vehicles lack water. Delivery and issue are separate.'+reserve)
    :metric('full','No shortage',carried+'Units can draw water from shared supplies.'+reserve)
}

function readinessReport(p,u,row,pinned,flags){
  if(row?.alert)for(const reason of row.label.split(' / '))flags.add(reason)
  if(pinned)flags.add('Pinned')
  if(p.status==='in-training')flags.add('In training')
  if(p.status==='broken-down')flags.add('Broken down')
  if(p.toe===0&&p.kind==='combat')flags.add('No strength')
  if(p.shell)flags.add('Understrength')
  if(p.cohesion?.level<0)flags.add('Reduced cohesion')
  if(u?.dry>0)flags.add('Water shortage')
  if(u?.short>0)flags.add('Food shortage')
  // These are reported conditions, never a computed fighting-power score.
  if(flags.size){
    const blocked=['No ammo','Broken down','No strength'].some(f=>flags.has(f))
    return metric(blocked?'empty':'low',blocked?'Impaired':'Restricted',[...flags].join(' · '))
  }
  if(!row)return unknown('No combat condition report.')
  return metric('full','Clear','No current field report alerts. Order eligibility still depends on the action.')
}

export function unitStates(view,situation){
  const result=new Map()
  if(!view?.pieces)return result
  const side=view.to_act
  const standard=side?standardIssues(view,side):{}
  const matched=side&&situation?.side===side&&situation.turn===view.clock?.game_turn&&situation.stage===view.clock?.stage
  const ground=new Map((matched?situation.pages?.ground||[]:[]).map(r=>[r.id,r]))
  const markers=new Map((view.field?.markers||[]).map(r=>[r.hex,r]))
  const pinned=new Set([...(view.field?.pins||[]),...(view.combat?.pinned||[])])
  for(const p of Object.values(view.pieces)){
    const hex=p.location?.hex
    if(!hex||(p.kind==='commander' && view.rommel_recalled))continue
    const id=p.id,supply=['supply-unit','dummy-supply-unit'].includes(p.kind)
    const kind=supply?'supply-unit':p.kind
    const name=supply?'Supply unit':p.name||p.abbreviation||p.unit_type||'Unit'
    const own=!!side&&p.side===side
    const unit={id,hex,side:p.side,name,kind,flags:[]}
    result.set(id,unit)
    if(!own){
      for(const k of ['fuel','water','ammo','readiness'])unit[k]=unknown('No friendly field report for this unit.')
      continue
    }
    if(kind!=='combat'&&kind!=='hq'){
      for(const k of ['fuel','water','ammo','readiness'])unit[k]=na('No individual ground combat ledger.')
      if(supply){
        unit.fuel=carried(p.load?.fuel,null,'fuel')
        unit.ammo=carried(p.load?.ammo,null,'ammunition')
      }
      continue
    }
    const u=view.field?.units?.[id],ref=standard[id],row=ground.get(id),flags=new Set()
    unit.fuel=carried(u?.fuel,ref?.fuel,'fuel')
    unit.ammo=carried(u?.ammo,ref?.ammo,'ammunition')
    unit.water=waterReport(u,markers.get(hex))
    unit.readiness=readinessReport(p,u,row?.hex===hex?row:null,pinned.has(id),flags)
    unit.flags=[...flags]
  }
  return result
}
