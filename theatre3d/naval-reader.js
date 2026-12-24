// Ship equipment and deck loads are different ledgers. Read only the
// active commander’s projection, never the campaign save or a convoy plan.
const metric=(icon,title,label,level,detail,ratio)=>({icon,title,label,level,detail,ratio})
const missing=(icon,title)=>metric(icon,title,'Unknown','unknown','No reliable '+title.toLowerCase()+' report.')
const hex=h=>/^[A-EM]\d{4}$/.test(h)?h:null
const valid=n=>Number.isFinite(n)&&n>=0
const titleCase=name=>name.split('-').map(s=>s.charAt(0).toUpperCase()+s.slice(1)).join(' ')

// Capacity in tons and movement budget mirror convoy-game.js. Use its
// twenty-fourths of a ton so even one water point is represented exactly.
const capacity={A:1000,B:1000,C:1000,D:2000}
function cargoReport(ship){
  const {id,amount,kind}=ship
  const unknown=()=>[missing('hold','Hold'),missing('stores','Cargo')]
  if(!Number.isSafeInteger(amount)||amount<0)return unknown()
  if(amount===0&&kind==null)return [
    metric('hold','Hold','Empty','info','No load aboard. Capacity '+capacity[id]+' tons.',0),
    metric('stores','Cargo','None','na','The ship can carry one type of cargo at a time.')]
  if(!amount||!['ammo','stores','fuel','water'].includes(kind))return unknown()
  const table=globalThis.SimData?.tables_01?.tables?.find(t=>t.id==='54.5')?.tons
  const key=kind==='ammo'?'ammunition':kind
  const cargo=metric(kind,'Cargo',titleCase(kind),'info',amount+' '+key+' point'+(amount===1?'':'s')+' carried as freight.')
  const load=amount*(kind==='water'?4:24*table?.[key+' point']),max=24*capacity[id]
  if(!Number.isFinite(load)||load<=0||load>max)return [missing('hold','Hold'),cargo]
  const tons=Number((load/24).toFixed(3))
  return [metric('hold','Hold',load===max?'Full':'Partial','info',tons+' of '+capacity[id]+' tons loaded.',load/max),cargo]
}

function movement(cp){
  if(!valid(cp)||cp>50)return missing('speed','Movement')
  return metric('speed','Movement',!cp?'Spent':cp<5?'Limited':cp===50?'Full':'Part used',
    !cp?'empty':cp===50?'full':'low',
    cp+' of 50 CP left. Loading or unloading costs 5 CP. Sailing consumes no fuel.',cp/50)
}
function access(p){
  if(!p)return missing('anchor','Port')
  if(p.owner==='cw')return metric('anchor','Port','Lost','empty',p.name+' is under Commonwealth control.')
  if(p.owner!=='axis'||!p.max||![p.max,p.damage,p.mines,p.blocked,p.tons,p.used].every(valid))return missing('anchor','Port')
  const eff=Math.max(0,p.max-p.damage-p.blocked-p.mines)
  const available=Math.max(0,24*Math.ceil(p.tons*eff/p.max)-p.used)
  if(!eff)return metric('anchor','Port','Closed','empty',p.name+' has no operating capacity.',0)
  if(!available)return metric('anchor','Port','At limit','empty','No more cargo space this stage.',0)
  return metric('anchor','Port',eff<p.max?'Reduced':'Open',eff<p.max?'low':'full',
    p.name+' has '+Number((available/24).toFixed(3))+' tons of handling capacity left this stage.',available/(24*p.tons))
}
function merchant(ship,ports){
  const port=h=>ports.find(p=>p.hex===h||p.hexes?.includes(h))
  const origin=port(ship.hex),destination=port(ship.to)
  const metrics=[...cargoReport(ship),movement(ship.cp)]
  const voyage=ship.to&&valid(ship.travelled)&&ship.remaining>0
  metrics.push(!ship.to?access(origin):!voyage?missing('anchor','Voyage'):
    metric('anchor','Voyage','At sea','info',ship.remaining+' CP to destination.',
      ship.travelled/(ship.travelled+ship.remaining)))
  const location=ship.to?'At sea → '+(destination?.name||ship.to):origin?.name||ship.hex
  const note=ship.to?'From '+(origin?.name||ship.hex):metrics[3].level==='empty'?metrics[3].detail:
    metrics[2].level==='empty'?'Movement spent this stage':
    metrics[0].level==='unknown'?'Hold report incomplete':
    ship.amount?titleCase(ship.kind)+' aboard':'No cargo aboard'
  return {id:'ship:axis:'+ship.id.toLowerCase(),side:'axis',name:'Coastal ship '+ship.id,
    hex:ship.to?null:hex(ship.hex),location,kind:'merchant',variant:metrics[1].level==='info'?ship.kind:'none',metrics,note}
}

// All 19 ships in cw-fleet-schedule.json have 1 gun point for destroyers,
// 2–4 for cruisers or 6 for battleships. Bars compare fixed ratings with
// the fleet maximum. Neither bar is a count of shells remaining.
function rating(icon,title,value,max){
  if(!valid(value)||value>max)return missing(icon,title)
  const label=!value?'None':value===max?'Heavy':value<=max/4?'Light':'Medium'
  return metric(icon,title,label,'info',title+' rating '+value+' against a fleet maximum of '+max+'.',value/max)
}
function orders(record,offered,atSea){
  const report=(label,level,detail)=>metric('shield','Station',label,level,detail)
  if(record?.fired)return report('Return','empty','Guns fired. Return to Alexandria.')
  if(record?.owed>0)return report('Resting','empty',record.owed+' more stages required in port.')
  if(record?.at_sea>=3)return report('Recall','empty','Three stages at sea reached.')
  if(record?.stationed)return report('Posted','info','Placed on station this phase.')
  if(offered===true)return report('Available','full','A station order is available now.')
  if(offered===false)return report('Held','low','No station order offered for this ship.')
  return atSea?report('Posted','info','On station at sea.'):report('In port','info','Awaiting fleet orders.')
}
function warship(view,p){
  const r=view.fleet?.[p.id],atSea=hex(p.location.hex)
  const port=titleCase(p.location.port||'')
  const berth=globalThis.SimData?.locations?.rows?.find(row=>row[0]===port&&row[3])?.[1]?.[0]
  const location=atSea?'At sea · '+atSea:port
  const station=orders(r,!view.support?view.station_options?.ships?.includes(p.id):undefined,atSea)
  const variant=r?.guns===6?'battleship':r?.guns>=2?'cruiser':'destroyer'
  const metrics=[rating('guns','Guns',r?.guns,6),rating('aa','AA',r?.aa,12),
    metric('anchor','Duty',atSea?'At sea':'Berthed','info',location),station]
  const note=station.level==='info'?titleCase(variant)+' · '+(atSea?'On station':'In harbour'):station.detail
  return {id:p.id,side:'cw',name:'HMS '+titleCase(p.id.split(':').at(-1)),kind:'ship',variant,
    atSea:!!atSea,hex:atSea||hex(berth),location,metrics,note}
}

export function navalReader(view,situation,coastal){
  const side=view?.to_act
  const turn=view?.support?.turn??view?.clock?.game_turn,stage=view?.support?.stage??view?.clock?.stage
  if(!view?.combined||view.over||!Number.isInteger(turn)||!Number.isInteger(stage)||
    situation?.side!==side||situation?.turn!==turn||situation?.stage!==stage)return []
  if(side==='axis'&&Array.isArray(coastal?.ships)){
    const ports=Array.isArray(coastal.ports)?coastal.ports:[]
    return coastal.ships.filter(s=>Object.hasOwn(capacity,s?.id)&&s.hex).map(s=>merchant(s,ports))
  }
  if(side!=='cw')return []
  return Object.values(view.pieces||{}).filter(p=>p?.kind==='ship'&&p.side===side&&p.id?.startsWith('ship:cw:')&&
    (hex(p.location?.hex)||p.location?.port)).map(p=>warship(view,p))
}
