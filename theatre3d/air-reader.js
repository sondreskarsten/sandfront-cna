// The campaign's public air report describes aircraft, not litres of fuel,
// bomb weights or stores at the field. Read it afresh for the active side.
function silhouette(name){
  const variant=/B-17|B-24|Halifax|Sunderland|Fw\. 200/.test(name)?'quad':
    /S\.M\. |Cant Z\. (506|1007)|Ju\. 52/.test(name)?'triple':
    /Beaufighter|Blenheim|Anson|B-25|B-26|Baltimore|Beaufort|Bombay|Boston|Hudson|Maryland|Potez|Valentia|Wellington|Ba 88|B\.R\. 20|Ca 3|Bf\. 110|Ju\. 88|He\. 111/.test(name)?'twin':'single'
  return {variant,
    biplane:/Gladiator|Albacore|Swordfish|Tiger Moth|Valentia|C\.R\. |Ro 37/.test(name),
    floats:/Sunderland|Ar\. 196|Cant Z\. 50/.test(name)}
}

function reading(icon,title,value,total,labels,description){
  if(!Number.isSafeInteger(total)||total<=0||!Number.isSafeInteger(value)||value<0||value>total)
    return {icon,title,label:'Unknown',level:'unknown',detail:'No reliable count reported.'}
  const band=value===0?0:value<total?1:2
  return {icon,title,label:labels[band],level:icon==='flight'?'info':['empty','low','full'][band],
    ratio:value/total,detail:value+' of '+total+' aircraft '+description}
}

function squadron(row,side){
  // campaign.situation() currently provides these counts only as text.
  // Read independently so losing one count never creates a false zero.
  const parts=String(row.detail).split(' · ').map(word=>/^(\d+) (fuelled|armed|flying)$/.exec(word))
  const count=key=>Number(parts.find(p=>p?.[2]===key)?.[1])
  const pair=/^(\d+) \/ (\d+) ready$/.exec(row.label)
  const ready=Number(pair?.[1]),total=Number(pair?.[2])
  const fuel=count('fuelled'),armed=count('armed'),flying=count('flying')
  const metrics=[
    reading('fuel','Fuelled',fuel,total,['None','Partial','All'],'fuelled.'),
    reading('ammo','Armed',armed,total,['None','Partial','All'],'armed.'),
    reading('flight','Assigned',flying,total,['Idle','Some','All'],'committed to flights.'),
    reading('readiness','Ready',ready,total,['None','Some','All'],'available for assignment now.')
  ]
  const hex=/^[A-EM]\d{4}$/.test(row.hex)?row.hex:null
  const place=row.place||(hex?.startsWith('M')?'Malta':'')
  const location=hex&&place?place+' · '+hex:row.hex||'Base unknown'
  const note=metrics.some(m=>m.level==='unknown')?'Incomplete squadron report':
    flying>0?ready?'Some aircraft still ready':'No further aircraft ready':
    !ready?'No aircraft ready for assignment':
    fuel<total&&armed<total?'Refuelling and rearming needed':
    fuel<total?'Refuelling needed':armed<total?'Rearming needed':
    ready<total?'Part of the squadron is ready':'All aircraft ready'
  return {id:row.id,side,hex,location,name:row.title,kind:'air',...silhouette(row.title),metrics,note}
}

export function airReader(view,situation){
  const side=view?.to_act,rows=situation?.pages?.air
  // Maintenance resolves the last turn while the board clock is already ahead.
  const turn=view?.support?.turn??view?.clock?.game_turn,stage=view?.support?.stage??view?.clock?.stage
  if(!view?.combined||view.over||!['axis','cw'].includes(side)||side!==situation?.side||
     !Number.isInteger(turn)||!Number.isInteger(stage)||situation.turn!==turn||situation.stage!==stage||
     !Array.isArray(rows))return []
  const own=side==='axis'?/^A\d+$/:/^C\d+$/
  return rows.filter(r=>own.test(r?.id)&&typeof r.title==='string').map(r=>squadron(r,side))
}
