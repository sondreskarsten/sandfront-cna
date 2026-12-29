// What the acting side has under way between two places over more than one
// stage, as the game reports it: origin, destination and progress. A journey
// is never given a position between its ends, because no rule gives one, and
// no line joins its ends: nothing else in the game can act on it along one.
// A coastal ship cannot be attacked (56.33, 58.1), a convoy is attacked on a
// lane that is not on the map (56.11, 56.13), and prisoners gone off the map
// are out of reach. What can be met on the map is drawn where it stands.
export let journeys={rev:0,side:null,list:[],pipe:[]}
// Without a destination hex a journey is a line in the list and no plate.
const kinds=new Set(['ship','convoy','trucks','arrival','prisoners','tow','unit'])
const listed=new Set(['convoy','arrival','prisoners','tow','unit'])
const text=v=>typeof v==='string'&&v?v:null
const count=v=>Number.isFinite(v)?v:null
export function readJourneys(raw){
  const list=[]
  for(const j of Array.isArray(raw?.list)?raw.list:[]){
    if(!kinds.has(j?.kind)||!text(j.to)&&!listed.has(j.kind))continue
    const product=j.kind==='arrival'&&text(j.product)
    list.push({kind:j.kind,id:text(j.id)||'',...(product?{product}:{}),...(j.kind==='convoy'&&j.planned===true?{planned:true}:{}),from:text(j.from),to:text(j.to),origin:text(j.origin),port:text(j.port),
      done:count(j.done),total:count(j.total),unit:text(j.unit),stage:count(j.stage),turn:count(j.turn),
      left:count(j.left),count:count(j.count),cargo:text(j.cargo),held:j.held===true,returning:j.returning===true})
  }
  // Arrivals of one kind due at one place and time are one entry.
  const merged=[]
  for(const j of list){
    const same=j.kind==='arrival'&&merged.find(x=>x.kind==='arrival'&&x.id===j.id&&x.to===j.to&&x.turn===j.turn&&x.stage===j.stage)
    if(same)same.count=(same.count||0)+(j.count||0)
    else merged.push(j)
  }
  list.length=0;list.push(...merged)
  journeys={rev:journeys.rev+1,side:text(raw?.side),list,pipe:(Array.isArray(raw?.pipe)?raw.pipe:[]).filter(text)}
  return journeys
}
const due=j=>j.turn!==null?' · game-turn '+j.turn+(j.stage!==null?' stage '+j.stage:''):j.stage!==null?' · stage '+j.stage:''
const progress=j=>j.total?' · '+j.done+' of '+j.total+' '+j.unit:''
const loadName=j=>j.product?(j.count?j.count+' × ':'')+j.product:(j.count?j.count+' ':'')+j.id
// One line of plain words for a journey, the same on the map and in the list.
export function describe(j){
  if(j.kind==='ship')return 'Ship '+j.id+(j.cargo?' with '+j.cargo:'')+' · '+(j.origin||j.from)+' to '+(j.port||j.to)+progress(j)
  if(j.kind==='convoy')return (j.planned?'Booked convoy ':'Convoy ')+j.id+' · '+(j.origin||'off map')+' to '+(j.port||j.to)+due(j)
  if(j.kind==='trucks')return 'Trucks '+j.id+(j.count?' ('+j.count+')':'')+' · '+(j.origin||j.from)+' to '+j.to+progress(j)+
    (j.left!==null?' · '+j.left+' left':'')+(j.held?' · held':'')+(j.returning?' · returning':'')
  if(j.kind==='tow')return (j.count?j.count+' ':'')+'broken '+j.id+' trucks towed to '+j.port+(j.left!==null?' · '+j.left+' stages left':'')
  if(j.kind==='unit')return j.id+' · '+j.origin+' to '+j.port+(j.done!==null?' · '+j.done+(j.done===1?' stage covered':' stages covered'):'')
  if(j.kind==='arrival'&&!j.to&&!j.port)return loadName(j)+' due back'+due(j)
  if(j.kind==='prisoners')return (j.count?j.count+' ':'')+'prisoner points off the map'+(j.left!==null?' · leave play in '+j.left+' of your convoy phases':'')
  return loadName(j)+' arriving at '+(j.port||j.to)+(j.origin?' from '+j.origin:'')+due(j)
}
// A short form for the plate over the destination.
export function plate(j){
  if(j.kind==='ship')return 'Ship '+j.id+(j.total?' '+j.done+'/'+j.total+' '+j.unit:'')
  if(j.kind==='convoy')return (j.planned?'Booked':'Convoy')+(j.turn!==null?' GT '+j.turn:'')+(j.stage!==null?' st '+j.stage:'')
  if(j.kind==='trucks')return 'Trucks '+j.id+(j.total?' '+j.done+'/'+j.total:'')+(j.held?' held':'')
  return loadName(j)+(j.turn!==null?' GT '+j.turn:'')+(j.stage!==null?' st '+j.stage:'')
}
