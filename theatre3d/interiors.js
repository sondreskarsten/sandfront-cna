// Visual composition at one hex centre. No side, movement, unit or neighbor lookup.
import map from '../vendor/cna/data/map/hexes.json'
import sites from '../vendor/cna/data/map/places.json'
const locations=new Map(sites.places.map(p=>[p.hex,p]))
const records=new Map(map.hexes.map(h=>[h.id,h]))
const layouts=new Map()
function seedOf(id){
  let s=23497
  for(const ch of id)s=Math.imul(s^ch.charCodeAt(0),16777619)
  return ()=>((s=Math.imul(1664525,s)+1013904223>>>0)/4294967296)
}

// Neighborhoods within a single settlement. Positions are in units of the
// drawn cell radius. Different cities have distinct skylines and street axes.
const districts={
  A4827:[-.29,'minaret','market','homes','palms','villa'],
  C4807:[.24,'homes','market','palms','homes'],
  C4321:[-.06,'market','homes','rocks','palms'],
  E3714:[.34,'minaret','homes','villa','palms','market'],
  E3613:[-.23,'market','villa','minaret','homes','homes'],
  E1430:[.16,'homes','villa','market','palms'],
  E1730:[-.41,'minaret','market','homes','homes','villa','minaret']
}
const forts=new Set(['C4020','C3019'])
function compose(h){
  const {id,terrain,settlement,coastal}=h
  const site=locations.get(id),kind=site?.kind??null,port=!!site?.port
  const rnd=seedOf(id),items=[],built=!!(settlement||kind)
  const wind=-.48+(rnd()-.5)*.38
  const axis=districts[id]?.[0]??(rnd()-.5)*1.08
  const add=(kind,x,z,size,angle=axis,anchor=false)=>{
    items.push({kind,x,z,size,angle,n:Math.floor(4*rnd()),anchor})
  }
  // Loose clusters instead of an evenly spaced ring around every landmark.
  const scatter=(kind,count,size,aligned=false)=>{
    let a=rnd()*Math.PI*2
    for(let i=0;i<count;i++){
      const dist=(built?.49:.12)+rnd()*(built?.19:.56)
      a+=1.42+rnd()*2.63
      add(kind,Math.cos(a)*dist,Math.sin(a)*dist,size*(.79+.39*rnd()),
          aligned?wind+(kind==='dune'?.44:.16)*rnd():rnd()*Math.PI*2)
    }
  }
  switch(terrain){
    case 'clear':
      scatter('scrub',built?1:2,.22+rnd()*.17)
      if(!built&&rnd()<.34)scatter('rocks',1,.30)
      break
    case 'desert':
      scatter('dune',built?1:1+Math.floor(rnd()*2),.71+rnd()*.46,true)
      if(rnd()<.41)scatter('scrub',1,.23)
      break
    case 'rough':
      scatter('rocks',built?3:5,.68,true)
      scatter('shale',2,.53)
      break
    case 'gravel':
      scatter('shale',built?3:5,.75,true)
      scatter('rocks',2,.33)
      break
    case 'sea':
      scatter('swell',1+Math.floor(rnd()*2),.77,true)
      break
    case 'mountain':
      scatter('mesa',built?1:2,.78+rnd()*.35,true)
      scatter('rocks',3,.66,true)
      break
    case 'delta': {
      const a=axis*.88
      for(const [i,j] of [[-1,-1],[1,-1],[-1,1],[1,1]]){
        if(i===j&&(built||rnd()<.7))continue
        const x=i*(built?.42:.282)+rnd()*.046,z=j*(built?.37:.244)
        add('fields',Math.cos(a)*x+Math.sin(a)*z,Math.cos(a)*z-Math.sin(a)*x,built?.65:.91,a)
      }
      scatter('grove',2,.57);scatter('palms',1,.62)
      break
    }
    case 'salt-marsh':
      scatter('salt',built?2:3,.63+rnd()*.22)
      scatter('scrub',1,.28)
      break
    case 'swamp':
      scatter('reeds',built?2:4,.77)
      scatter('grove',2,.56)
      break
    case 'heavy-vegetation':
      scatter('grove',built?6:10,.89)
      scatter('palms',built?1:3,.78)
      break
    case 'major-city':
      scatter('homes',kind?3:5,.72,true)
      break
    default:throw Error('Missing terrain design for '+id)
  }
  if(coastal){
    if(terrain==='swamp'||terrain==='delta')scatter('reeds',2,.64)
    else if(terrain==='salt-marsh')scatter('salt',2,.52)
    else if(terrain==='rough'||terrain==='mountain')scatter('rocks',2,.54)
    else scatter('palms',built?2:1,built?.51:.43)
  }
  if(settlement==='oasis'){
    add('spring',0,0,1.3,axis,true)
    scatter('palms',6,.72);scatter('grove',3,.47)
    if(id==='C0127'||id==='B0513')add('villa',-.43,-.33,.62)
  }else if(settlement==='bir'){
    add('cistern',0,0,1.04,axis,true)
    add('palms',.31,-.40,.71)
    scatter('scrub',2,.51)
  }else if(settlement==='major-city'){
    add(port?'port':kind?'capital':'villa',0,0,kind?.75:1.03,axis,true)
    const parts=districts[id]?.slice(1)??['homes','market','palms']
    parts.forEach((k,i)=>{
      const a=axis+i*Math.PI*2/parts.length
      add(k,.55*Math.cos(a),.54*Math.sin(a),k==='minaret'?.94:.56,axis+.2*rnd())
    })
  }else if(settlement==='village'){
    add(port?'port':kind?'outpost':'villa',0,0,port?.68:kind?.61:1,axis,true)
    if(kind){
      add(forts.has(id)?'homes':'market',.4,.31,.55,axis)
      add('palms',-.47,.18,.57)
    }
    if(!forts.has(id))add('homes',-.37,-.31,.58,axis+.2)
    if(!kind&&terrain==='clear')scatter('scrub',2,.35)
  }else if(kind==='feature'&&!port){
    // Only a location marker in the source. Do not invent a garrison.
    if(terrain==='sea')add('swell',0,0,1.1,wind)
    else add('shale',.2,-.07,.76,axis)
  }
  if(port){
    const sea=terrain==='sea'
    add('jetty',sea?0:.35,sea?0:-.35,sea?1.15:.73,axis,sea)
    if(sea)add('beacon',-.4,.28,.65)
  }
  return {id,terrain,settlement,coastal,kind,port,items}
}
export function interior(id){
  if(!records.has(id))return null
  if(!layouts.has(id))layouts.set(id,compose(records.get(id)))
  return layouts.get(id)
}
