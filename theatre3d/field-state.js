import {landTransport} from './transport.js'

// What the acting commander's own view says about each hex, by piece.
// Only the fields named here leave the view. A value the view withholds
// stays withheld: an absent strength is never estimated, and nothing
// here distinguishes a real minefield, dump or tank from a dummy one.
const arms=[
  [/heavy anti-air/i,'flak-heavy'],[/anti-air/i,'flak-light'],[/anti-tank/i,'antitank'],
  [/artillery/i,'guns'],[/tank|armou?r/i,'armor'],[/recce|reconnaissance/i,'scout'],[/engineer/i,'engineer']
]
export function armOf(p,viewer){
  if(p.kind==='supply-unit'||p.kind==='dummy-supply-unit')return 'supply'
  if(p.kind==='hq')return 'hq'
  if(p.kind==='commander')return 'commander'
  if(p.kind==='raider')return 'raider'
  // A tank delivery or recovery squadron stands as its trucks (22.6, 22.7).
  if(p.kind==='workshop')return 'engineer'
  // The active flail marker is private. Even in open hot-seat mode the
  // other side sees ordinary armour. Six Scorpion points lead a column
  // through mines (26.24 and addendum 23.15, construction.rs::flails).
  if(viewer&&viewer===p.side&&p.kind==='combat'&&p.weapons?.reduce(
    (n,w)=>w.weapon==='Scorpion'&&Number.isFinite(w.points)?n+w.points:n,0)>=6)return 'scorpion'
  if(p.kind==='combat'&&['camel','motorcycle-infantry','motorcycle-recce'].includes(p.mount))return p.mount
  const type=p.unit_type||p.name||''
  return arms.find(([test])=>test.test(type))?.[1]||'infantry'
}
// Three coarse bands: never a figure count that could be read as men.
export function strengthBand(toe,max){
  if(!Number.isFinite(toe)||!Number.isFinite(max)||max<=0)return null
  const share=toe/max
  return share>=.999?3:share>=.6?2:share>=.3?1:0
}
const order=['scorpion','armor','infantry','motorcycle-infantry','guns','antitank','flak-heavy','flak-light','scout','motorcycle-recce','camel','engineer','raider','hq','commander','supply']
const empty=()=>({pieces:[],fort:0,mine:null,wrecks:0,broken:0,repair:null,project:false,dump:null,trucks:0,air:0,cut:null,prisoners:0,harbour:null})
const other=side=>side==='axis'?'cw':'axis'
// Aircraft on a field in three sizes, never a count.
export function airBand(n){return !n?0:n<10?1:n<40?2:3}
export let field={rev:0,hexes:new Map(),zoc:new Map(),weather:null,side:null,stage:null,pending:[],ids:new Set(),decision:null}
export function readField(view){
  const hexes=new Map(),at=hex=>{
    if(!hexes.has(hex))hexes.set(hex,empty())
    return hexes.get(hex)
  }
  const next={rev:field.rev+1,hexes,zoc:new Map(),weather:view?.weather??null,side:view?.to_act??null,stage:view?.clock?view.clock.game_turn+':'+view.clock.stage:null,pending:[],ids:new Set(Object.keys(view?.pieces||{}))}
  next.decision=null
  next.transport=landTransport(view)
  if(!view?.pieces){field=next;return field}
  const pinned=new Set(view.combat?.pinned||[])
  for(const p of Object.values(view.pieces)){
    const hex=p.location?.hex
    if(p.kind==='commander' && view.rommel_recalled){next.ids.delete(p.id);continue}
    if(!hex||p.kind==='ship'||p.kind==='blockship')continue
    at(hex).pieces.push({id:p.id,side:p.side,nation:p.nation,arm:armOf(p,view.over?null:view.to_act),
      toe:typeof p.toe==='number'?p.toe:null,toeMax:typeof p.toe_max==='number'?p.toe_max:null,
      cohesion:p.cohesion?p.cohesion.level:null,morale:typeof p.morale==='number'?p.morale:null,
      contact:!!p.contact,engaged:!!p.engaged,reserve:p.reserve||null,pinned:pinned.has(p.id)})
  }
  for(const [hex,level] of Object.entries(view.fortifications||{}))if(level>0)at(hex).fort=Math.min(3,level)
  for(const [hex,m] of Object.entries(view.minefields||{}))at(hex).mine={side:m.side}
  // The 2D board offers only the acting side its own wrecks to repair.
  for(const [hex,list] of Object.entries(view.destroyed_tanks||{})){
    const own=list.filter(w=>w.side===view.to_act).length
    if(own)at(hex).wrecks=own
  }
  // Even a local hot-seat view can contain both captors' totals. Only
  // put the acting commander's pens and escorts on the ground.
  if(next.side&&!view.over){
    for(const [hex,n] of Object.entries(view.prisoners?.[next.side]||{}))if(n>0)at(hex).prisoners=n
    for(const [hex,n] of Object.entries(view.guards?.[next.side]||{}))if(n>0)at(hex).guards=n
  }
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
  for(const p of view.harbours||[])at(p.hex).harbour=p
  for(const d of view.field?.damage||[])at(d.hex).cut=d.work?'work':d.rail?'rail':'road'
  // Each key of campaign_zoc names the army a zone bears on, so the other
  // army exerts it. A hex both reach is marked for both.
  for(const [affected,list] of Object.entries(view.campaign_zoc||{}))for(const hex of list||[]){
    const by=other(affected)
    next.zoc.set(hex,next.zoc.has(hex)&&next.zoc.get(hex)!==by?'both':by)
  }
  if(next.side&&!view.over&&!view.support)next.decision=orders(view,next.pending)
  for(const cell of hexes.values())summarise(cell)
  field=next
  return field
}
// Each interrupt takes precedence over queued assaults. Keep one mark
// per visible hex. A box, ship's port or sealed response is not a hex.
function orders(view,marks){
  const [kind,q]=Object.entries(view.pending||{})[0]||[]
  const mark=(hexes,label,type=kind)=>{for(const hex of new Set(hexes))if(hex)marks.push({hex,kind:type,label})}
  const positions=ids=>(ids||[]).map(id=>view.pieces[id]?.location?.hex)
  if(!kind){
    mark(view.assaults_to_resolve,'Resolve assault','assault')
    if(marks.length)return {kind:'assault',label:'Resolve assault'}
    if(view.patrol_options?.length){
      mark(view.patrol_options.map(o=>o.hex),'Patrol source','patrol')
      return {kind:'patrol',label:'Choose patrol units'}
    }
    return null
  }
  if((q.ask?.side??q.side??q.waiting?.[0])!==view.to_act)return null
  const action=label=>({kind,label})
  switch(kind){
    case 'set-up':return action('Deploy units')
    case 'sealed':return action('Review sealed orders')
    case 'retreat-before-assault':return action('Choose a stack or pass')
    case 'forced-retreat':{
      // "from" lists the hexes that forced the retreat, often repeated
      // for every attacker. The stack itself stands with its pieces.
      mark(positions(q.pieces),'Retreat '+q.hexes)
      const cost={'assault-result':'10% of raw points per hex short',withheld:'10% of raw points per hex short',
        'must-attack':'Full retreat required','rommel-alone':'Reach safety or face capture'}[q.reason]
      return {...action('Check retreat costs'),cost}
    }
    case 'declare-zoc':mark(q.hexes,'Declare zone');return action('Choose control zones')
    case 'reaction':mark(positions(q.eligible),'React');return action(q.eligible.length===1?'Move or stay':'Choose responders')
    case 'losses':
      mark(positions(q.ask.options?.map(o=>o.piece)),'Assign losses')
      return action('Choose losses · absorb '+q.ask.needed)
    case 'patrol-report':mark([q.report?.target],'Answer patrol');return action('Choose what to report')
    case 'patrol-loss':mark([q.report?.target],'Patrol loss');return action('Assign patrol loss')
    case 'fleet-strike':return action('Strike the fleet or wait')
    case 'harbour-damage':
      mark(positions(Object.keys(view.harbour?.guns||{})),'Assign hits')
      return action('Alexandria · assign '+q.points+' damage')
    default:return null
  }
}
function summarise(cell){
  const list=cell.pieces
  if(!list.length)return
  const tally=new Map()
  for(const p of list)tally.set(p.arm,(tally.get(p.arm)||0)+1)
  // The predominant fighting arm leads. A lone HQ or commander still shows.
  const fighting=[...tally].filter(([arm])=>arm!=='hq'&&arm!=='commander'&&arm!=='supply')
  const pick=(fighting.length?fighting:[...tally]).sort((a,b)=>b[1]-a[1]||order.indexOf(a[0])-order.indexOf(b[0]))[0][0]
  // A headquarters has no strength of its own and does not void its stack.
  const rated=list.filter(p=>p.arm!=='supply'&&p.toeMax!==0)
  const known=rated.filter(p=>p.toe!==null&&p.toeMax)
  const nations=new Map()
  for(const p of list)if(p.nation)nations.set(p.nation,(nations.get(p.nation)||0)+1)
  const levels=list.map(p=>p.cohesion).filter(n=>n!==null)
  const morale=list.map(p=>p.morale).filter(n=>n!==null)
  Object.assign(cell,{
    arm:pick,side:list[0].side,count:list.length,
    tally:[...tally].sort((a,b)=>order.indexOf(a[0])-order.indexOf(b[0])),
    band:rated.length&&known.length===rated.length?strengthBand(known.reduce((n,p)=>n+p.toe,0),known.reduce((n,p)=>n+p.toeMax,0)):null,
    nation:[...nations].sort((a,b)=>b[1]-a[1])[0]?.[0]||null,
    cohesion:levels.length?Math.min(...levels):null,morale:morale.length?Math.min(...morale):null,
    engaged:list.some(p=>p.engaged),contact:list.some(p=>p.contact),
    pinned:list.some(p=>p.pinned),reserve:list.find(p=>p.reserve)?.reserve||null
  })
}
// Quantity bands for a dump: enough to tell an empty shed from a full one.
export function stockBand(n){return !n?0:n<50?1:n<500?2:3}
