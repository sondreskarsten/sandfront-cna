// Public printed map only. A place describes its anchor, not every cell
// of a multi-hex city. A marked side can carry several different features.
import cells from '../vendor/cna/data/map/hexes.json'
import sites from '../vendor/cna/data/map/places.json'
import edges from '../vendor/cna/data/map/hexsides.json'
import joins from '../vendor/cna/data/map/seams.json'
import {centre,SIZE} from '../land/src/geom.ts'

const places=new Map(sites.places.map(p=>[p.hex,p]))
const records=new Map()
for(const {id,terrain,settlement,coastal} of cells.hexes){
  const site=places.get(id)
  records.set(id,{id,terrain,kind:site?.kind??null,settlement,port:site?.port??false,
    coastal,features:[],sides:[]})
}
for(const side of edges.hexsides){
  for(const id of [side.a,side.b]){
    if(id===null)continue
    const cell=records.get(id)
    cell.sides.push(side)
    for(const tag of side.features)if(!cell.features.includes(tag))cell.features.push(tag)
  }
}

export function facts(id){return records.get(id)??null}

// Half a hex width horizontally, one row vertically. Only index actual
// centres, so holes in the outline and the Malta inset stay separate.
const half=Math.sqrt(3)/2,pitch=1.5
const bearings=['E','SE','SW','W','NW','NE']
const steps=[[2,0],[1,1],[-1,1],[-2,0],[-1,-1],[1,-1]]
const key=(x,y)=>y*1024+x
const positions=new Map(),lattice=new Map()
for(const id of records.keys()){
  const [x,y]=centre(id)
  const col=Math.round(x/SIZE/half),row=Math.round((y/SIZE-2)/pitch)
  positions.set(id,[col,row])
  lattice.set(key(col,row),id)
}

// Full campaign canvas fractions, independent of pixel ratio and scroll.
// Require polygon containment even at the rim. On a shared edge use the
// first real hex in row/column order, consistently from either viewport.
export function pickHex(u,v){
  if(!Number.isFinite(u)||!Number.isFinite(v)||u<0||v<0||u>1||v>1)return null
  const x=u*302-6,y=v*120-15-2
  const col=Math.round(x/half),row=Math.round(y/pitch)
  for(let j=row-1;j<=row+1;j++)for(let i=col-1;i<=col+1;i++){
    const id=lattice.get(key(i,j))
    if(!id)continue
    const dx=Math.abs(x-i*half),dy=Math.abs(y-j*pitch)
    if(dx<=half+1e-9&&dy+dx/Math.sqrt(3)<=1+1e-9)return id
  }
  return null
}

// A null endpoint can be a sheet cut. The paired record carries the
// reconciled tags, including any track or road printed on only one sheet.
const seams=new Map(),resolved=new Map()
for(const {pairs} of joins.seams)for(const pair of pairs){
  seams.set(pair.west+pair.west_side,pair)
  seams.set(pair.east+pair.east_side,pair)
}
export function directions(id){
  if(!positions.has(id))return []
  if(resolved.has(id))return resolved.get(id)
  const [x,y]=positions.get(id)
  const result=steps.map(([dx,dy],i)=>{
    const dir=bearings[i],join=seams.get(id+dir)
    const neighbor=lattice.get(key(x+dx,y+dy))??null
    const edge=join??facts(id).sides.find(s=>s.b===null?s.side===dir:s.a===neighbor||s.b===neighbor)
    return {dir,id:neighbor,features:edge?.features??[],up:edge?.up??null,seam:!!join}
  })
  resolved.set(id,result)
  return result
}

const label=tag=>tag[0].toUpperCase()+tag.slice(1).replaceAll('-',' ')
export function sideLabel({dir,id,features,up,seam}){
  if(!features.length)return 'No marked features'
  const opposite=bearings[(bearings.indexOf(dir)+3)%6]
  const single=seam?seams.get(id+opposite)?.one_side_only:null
  return features.map(tag=>{
    if(tag==='slope'||tag==='escarpment')return label(tag)+(up?' ('+up+' higher)':' (higher side unknown)')
    return label(tag)+(single?.includes(tag)?' (one sheet only)':'')
  }).join(', ')
}

export function describe(id,zoom){
  const cell=facts(id)
  if(!cell||zoom<1.5)return ''
  const {kind,port,terrain,coastal,settlement}=cell
  const parts=new Set()
  if(kind==='feature'){
    if(!port)parts.add('Site')
  }else if(kind)parts.add(label(kind))
  if(port)parts.add('Port')
  if(zoom>=2){
    parts.add(label(terrain))
    if(coastal)parts.add('Coastal')
  }
  if(zoom>=3){
    if(settlement)parts.add(label(settlement))
    const marked=directions(id).filter(s=>s.features.length)
    // Keep the printed ordering of the earlier readout, appending seam additions.
    const tags=new Set([...cell.features,...marked.flatMap(s=>s.features)])
    if(tags.size)parts.add([...tags].map(label).join(', '))
    if(zoom>=4)parts.add(marked.length+' marked '+(marked.length===1?'side':'sides'))
  }
  return [...parts].join(' · ')
}
