import {airReader} from './air-reader.js'
import {navalReader} from './naval-reader.js'
import {unitStates} from './unit-state.js'
import {readField,armOf} from './field-state.js'
import {viewed} from './field-overlay.js'
import {readJourneys} from './journeys.js'

export const channels=['fuel','water','ammo','readiness']
const ordinal={full:1,low:.5,empty:0,unknown:null,na:false}
export function levels(kit){
  return channels.map(key=>{
    const m=kit[key]
    return Number.isFinite(m.ratio)?Math.min(1,Math.max(m.ratio,0)):ordinal[m.level]
  })
}
export function gearBand(v){
  return !Number.isFinite(v)?null:v===0?0:v<.5?1:v<1?2:3
}
let pieces=new Map()
export let revision=0
// Only the local UI's active-side presentation enters the art layer. No
// deserialization of saves or inference about an opposing supply chain.
export let services={air:[],navy:[]}
globalThis.sandfrontUnitView=(view,report,coastal,under)=>{ 
  services={air:[],navy:[]}
  const next=new Map()
  try{viewed(view)}catch(error){console.warn('Order record unavailable',error)}
  try{readJourneys(view?.to_act&&!view.over?under?.():null)}catch(error){readJourneys(null);console.warn('Journeys unavailable',error)}
  try{readField(view)}catch(error){readField(null);console.warn('Field state unavailable',error)}
  try{
    if(view.to_act&&!view.over&&view.combined&&view.field){
      const situation=report()
      try{
        services.air=airReader(view,situation)
        services.navy=navalReader(view,situation,view.to_act==='axis'?coastal?.():null)
      }catch(error){console.warn('Service status unavailable',error)}
      const rows=unitStates(view,situation)
      for(const [id,row] of rows){
        const p=view.pieces[id]
        if(!p||p.side!==view.to_act||!['combat','hq'].includes(p.kind))continue
        const arm=armOf(p,view.to_act)
        const kind=arm==='engineer'?'sapper':arm
        next.set(id,{...row,model:kind,abbr:p.abbreviation||row.name,toe:p.toe,cpa:p.cpa})
      }
    }
  }catch(error){next.clear();console.warn('Unit status unavailable',error)}
  pieces=next;revision++
  document.dispatchEvent(new Event('sf3-unit-report'))
}

// A known shortage survives a missing report. An all-clear requires every
// applicable member to be accounted for, independently for each channel.
export function stackLevels(rows){
  const values=rows.map(levels)
  return channels.map((_,i)=>{
    const readings=values.map(row=>row[i]),known=readings.filter(Number.isFinite)
    const lowest=Math.min(...known)
    if(lowest<1)return lowest
    if(readings.includes(null))return null
    return known.length?lowest:false
  })
}
function priority(row){
  // Compare alert categories, then issue coverage. This is only a display sort.
  const risk={empty:0,low:1,unknown:2,full:3,na:3}
  return risk[row.readiness.level]+Math.min(...levels(row).filter(Number.isFinite),1)/2
}
export function supplyStack(el,u,focus){
  // Never carry an old roster or focused member across a report change.
  delete u.active
  delete u.members
  delete u.stock
  delete u.partial
  const rows=Array.from(el.querySelectorAll('[data-unit]'),node=>pieces.get(node.dataset.unit))
    .filter(row=>row&&row.hex===u.hex)
  if(!rows.length)return u
  rows.sort((a,b)=>priority(a)-priority(b)||a.name.localeCompare(b.name))
  u.members=rows
  u.stock=stackLevels(rows)
  u.partial=rows.some(row=>channels.some(k=>row[k].level==='unknown'))
  if(u.selected&&focus)u.active=rows.find(t=>t.id===focus)||rows[0]
  return u
}
export function individual(u,row){
  // Only the shared location, faction and stack size describe every member.
  // Counter abbreviations and markers belong to the top piece alone.
  return {hex:u.hex,side:u.side,color:u.color,count:u.count,kit:row,
    kind:row.model,hq:row.model==='hq',name:row.name,toe:row.toe,cpa:row.cpa,
    markers:row.flags?.join(' · ')||''}
}
