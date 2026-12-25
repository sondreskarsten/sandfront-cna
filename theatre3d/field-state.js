// What the acting commander's own view says about each hex, by piece.
// Only the fields named here leave the view. A value the view withholds
// stays withheld: an absent strength is never estimated, and nothing
// here distinguishes a real minefield, dump or tank from a dummy one.
const arms=[
  [/heavy anti-air/i,'flak-heavy'],[/anti-air/i,'flak-light'],[/anti-tank/i,'antitank'],
  [/artillery/i,'guns'],[/tank|armou?r/i,'armor'],[/recce|reconnaissance/i,'scout'],[/engineer/i,'engineer']
]
export function armOf(p){
  if(p.kind==='hq')return 'hq'
  if(p.kind==='commander')return 'commander'
  if(p.kind==='raider')return 'raider'
  const type=p.unit_type||''
  return arms.find(([test])=>test.test(type))?.[1]||'infantry'
}
// Three coarse bands: never a figure count that could be read as men.
export function strengthBand(toe,max){
  if(!Number.isFinite(toe)||!Number.isFinite(max)||max<=0)return null
  const share=toe/max
  return share>=.999?3:share>=.6?2:share>=.3?1:0
}
const order=['armor','infantry','guns','antitank','flak-heavy','flak-light','scout','engineer','raider','hq','commander']
const empty=()=>({pieces:[],fort:0,mine:null,wrecks:0,broken:0,repair:null,project:false,dump:null,trucks:0,air:0,cut:null})
export let field={rev:0,hexes:new Map(),zoc:new Set(),weather:null,side:null,pending:[]}
export function readField(view){
  const hexes=new Map(),at=hex=>{
    if(!hexes.has(hex))hexes.set(hex,empty())
    return hexes.get(hex)
  }
  const next={rev:field.rev+1,hexes,zoc:new Set(),weather:view?.weather??null,side:view?.to_act??null,pending:[]}
  if(!view?.pieces){field=next;return field}
  const pinned=new Set(view.combat?.pinned||[])
  for(const p of Object.values(view.pieces)){
    const hex=p.location?.hex
    if(!hex||p.kind==='ship'||p.kind==='blockship')continue
    at(hex).pieces.push({id:p.id,side:p.side,nation:p.nation,arm:armOf(p),
      toe:typeof p.toe==='number'?p.toe:null,toeMax:typeof p.toe_max==='number'?p.toe_max:null,
      cohesion:p.cohesion?p.cohesion.level:null,morale:typeof p.morale==='number'?p.morale:null,
      contact:!!p.contact,engaged:!!p.engaged,reserve:p.reserve||null,pinned:pinned.has(p.id)})
  }
  for(const [hex,level] of Object.entries(view.fortifications||{}))if(level>0)at(hex).fort=Math.min(3,level)
  for(const [hex,m] of Object.entries(view.minefields||{}))at(hex).mine={side:m.side}
  for(const [hex,list] of Object.entries(view.destroyed_tanks||{}))at(hex).wrecks=list.length
  for(const [hex,list] of Object.entries(view.broken_down||{}))at(hex).broken=list.length
  for(const hex of Object.keys(view.projects||{}))at(hex).project=true
  const sites=view.repair_sites?.[view.to_act]||{}
  for(const [hex,grade] of Object.entries(sites))at(hex).repair=grade==='major'?'major':'temporary'
  for(const m of view.field?.markers||[]){
    const cell=at(m.hex)
    if(m.dump)cell.dump={fuel:m.fuel||0,ammo:m.ammo||0,stores:m.stores||0,water:m.water||0}
    cell.trucks=m.truck||0
    cell.air=m.air||0
  }
  for(const d of view.field?.damage||[])at(d.hex).cut=d.work?'work':'cut'
  for(const [hex,on] of Object.entries(view.zoc||{}))if(on)next.zoc.add(hex)
  for(const hex of view.campaign_zoc?.[view.to_act]||[])next.zoc.add(hex)
  next.pending=[...(view.assaults_to_resolve||[])]
  for(const cell of hexes.values())summarise(cell)
  field=next
  return field
}
function summarise(cell){
  const list=cell.pieces
  if(!list.length)return
  const tally=new Map()
  for(const p of list)tally.set(p.arm,(tally.get(p.arm)||0)+1)
  // The predominant fighting arm leads. A lone HQ or commander still shows.
  const fighting=[...tally].filter(([arm])=>arm!=='hq'&&arm!=='commander')
  const pick=(fighting.length?fighting:[...tally]).sort((a,b)=>b[1]-a[1]||order.indexOf(a[0])-order.indexOf(b[0]))[0][0]
  const known=list.filter(p=>p.toe!==null&&p.toeMax)
  const nations=new Map()
  for(const p of list)if(p.nation)nations.set(p.nation,(nations.get(p.nation)||0)+1)
  const levels=list.map(p=>p.cohesion).filter(n=>n!==null)
  const morale=list.map(p=>p.morale).filter(n=>n!==null)
  Object.assign(cell,{
    arm:pick,side:list[0].side,count:list.length,
    tally:[...tally].sort((a,b)=>order.indexOf(a[0])-order.indexOf(b[0])),
    band:known.length===list.length?strengthBand(known.reduce((n,p)=>n+p.toe,0),known.reduce((n,p)=>n+p.toeMax,0)):null,
    nation:[...nations].sort((a,b)=>b[1]-a[1])[0]?.[0]||null,
    cohesion:levels.length?Math.min(...levels):null,morale:morale.length?Math.min(...morale):null,
    engaged:list.some(p=>p.engaged),contact:list.some(p=>p.contact),
    pinned:list.some(p=>p.pinned),reserve:list.find(p=>p.reserve)?.reserve||null
  })
}
// Quantity bands for a dump: enough to tell an empty shed from a full one.
export function stockBand(n){return !n?0:n<50?1:n<500?2:3}
