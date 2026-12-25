// What the acting side has under way between two places over more than one
// stage, as the game reports it: origin, destination and progress. A journey
// is never given a position between its ends, because no rule gives one.
export let journeys={rev:0,side:null,list:[],pipe:[]}
const kinds=new Set(['ship','convoy','trucks','arrival'])
const text=v=>typeof v==='string'&&v?v:null
const count=v=>Number.isFinite(v)?v:null
export function readJourneys(raw){
  const list=[]
  for(const j of Array.isArray(raw?.list)?raw.list:[]){
    if(!kinds.has(j?.kind)||!text(j.to))continue
    list.push({kind:j.kind,id:text(j.id)||'',from:text(j.from),to:j.to,origin:text(j.origin),port:text(j.port),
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
// One line of plain words for a journey, the same on the map and in the list.
export function describe(j){
  if(j.kind==='ship')return 'Ship '+j.id+(j.cargo?' with '+j.cargo:'')+' · '+(j.origin||j.from)+' to '+(j.port||j.to)+progress(j)
  if(j.kind==='convoy')return 'Convoy '+j.id+' · '+(j.origin||'off map')+' to '+(j.port||j.to)+due(j)
  if(j.kind==='trucks')return 'Trucks '+j.id+(j.count?' ('+j.count+')':'')+' · '+(j.origin||j.from)+' to '+j.to+progress(j)+
    (j.left!==null?' · '+j.left+' left':'')+(j.held?' · held':'')+(j.returning?' · returning':'')
  return (j.count?j.count+' ':'')+j.id+' arriving at '+(j.port||j.to)+(j.origin?' from '+j.origin:'')+due(j)
}
// A short form for the plate over the destination.
export function plate(j){
  if(j.kind==='ship')return 'Ship '+j.id+(j.total?' '+j.done+'/'+j.total+' '+j.unit:'')
  if(j.kind==='convoy')return 'Convoy'+(j.turn!==null?' GT '+j.turn:'')+(j.stage!==null?' st '+j.stage:'')
  if(j.kind==='trucks')return 'Trucks '+j.id+(j.total?' '+j.done+'/'+j.total:'')+(j.held?' held':'')
  return (j.count?j.count+' ':'')+j.id+(j.turn!==null?' GT '+j.turn:'')+(j.stage!==null?' st '+j.stage:'')
}
