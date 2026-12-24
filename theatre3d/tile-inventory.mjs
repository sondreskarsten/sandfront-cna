// Offline inventory of observed static campaign tile designs.
// Run with: node theatre3d/tile-inventory.mjs
import {build} from 'esbuild'
import {readFile,writeFile} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'

const root=new URL('../',import.meta.url)
const map='vendor/cna/data/map/'
const sources=['hexes','hexsides','places','seams','sheets'].map(k=>map+k+'.json')
sources.push('land/src/geom.ts','theatre3d/hex-facts.js','theatre3d/tile-inventory.mjs')
const hashes={},data={}
for(const source of sources){
  const buffer=await readFile(new URL(source,root))
  hashes[source]=createHash('sha256').update(buffer).digest('hex')
  if(source.endsWith('.json'))Object.assign(data,JSON.parse(buffer))
}
const bundle=await build({entryPoints:[fileURLToPath(new URL('hex-facts.js',import.meta.url))],
  write:false,bundle:true,format:'esm',target:'es2022'})
const {facts,directions}=await import('data:text/javascript;base64,'+Buffer.from(bundle.outputFiles[0].contents).toString('base64'))
const ids=data.hexes.map(h=>h.id).sort()
const order=['E','SE','SW','W','NW','NE']
const seams=new Map()
for(const {pairs} of data.seams)for(const pair of pairs){
  seams.set(pair.west+pair.west_side,pair)
  seams.set(pair.east+pair.east_side,pair)
}
const cells={}
const totals={cells:ids.length,directions:0,marked:0,boundary:0,markedBoundary:0,
  joined:0,oneSheet:0,unknownSlope:0,multiFeature:0}
for(const id of ids){
  const {terrain,coastal,settlement,kind,port}=facts(id)
  const sides=directions(id).map((s,i)=>{
    const join=seams.get(id+s.dir)
    assert.equal(s.dir,order[i])
    assert.equal(s.seam,!!join)
    if(s.id){
      const back=directions(s.id)[(i+3)%6]
      assert.equal(back.id,id)
      assert.equal(back.up,s.up)
      assert.deepEqual(back.features,s.features)
    }
    if(s.up)assert.ok(s.up===s.id||s.up===id)
    const grade=s.up?s.up===id?'down':'up':s.features.some(isSlope)?'unknown':null
    totals.directions++
    if(s.features.length)totals.marked++
    if(s.features.length>1)totals.multiFeature++
    if(!s.id){totals.boundary++;if(s.features.length)totals.markedBoundary++}
    if(s.seam)totals.joined++
    if(join?.one_side_only)totals.oneSheet++
    if(grade==='unknown')totals.unknownSlope++
    return {...s,features:[...s.features].sort(),grade,oneSheet:join?.one_side_only??[]}
  })
  cells[id]={terrain,coastal,settlement,kind,port,sides}
}
assert.equal(totals.cells,7073)
assert.equal(totals.directions,42438)
assert.equal(totals.marked,8597)
assert.equal(totals.boundary,990)
assert.equal(totals.joined,718)
assert.equal(totals.oneSheet,16)
assert.equal(totals.unknownSlope,4)

function isSlope(t){return t==='slope'||t==='escarpment'}
function site(h){return [h.settlement,h.kind,h.port]}
function center(h){return [h.terrain,h.coastal,...site(h)]}
function edge(s){return [s.features,s.grade]}
function neighbor(s){return s.id?cells[s.id].terrain:null}
const countOrder=(a,b)=>b.count-a.count||(a.representative<b.representative?-1:a.representative>b.representative?1:0)
const motifs={}
const pools={}
function tally(pool,value,representative){
  const lookup=pools[pool]??=new Map()
  const key=JSON.stringify(value)
  if(!lookup.has(key))lookup.set(key,{value,representative,count:0})
  lookup.get(key).count++
}
for(const id of ids){
  const h=cells[id]
  tally('terrain',h.terrain,id)
  tally('surface',[h.terrain,h.coastal],id)
  tally('site',site(h),id)
  tally('center',center(h),id)
  for(const s of h.sides){
    const ref=id+' '+s.dir
    for(const f of s.features){
      tally('feature',f,ref)
      tally('orientedFeature',[f,isSlope(f)?s.grade:null],ref)
    }
    if(s.features.length)tally('markedSide',edge(s),ref)
    tally('sideWithBoundary',[!!s.id,...edge(s)],ref)
    tally('transitionWithSide',[h.terrain,neighbor(s),...edge(s)],ref)
    if(s.id){
      const pair=[h.terrain,neighbor(s)]
      tally('directedPair',pair,ref)
      if(id<s.id)tally('undirectedPair',pair.sort(),ref)
    }
  }
}
for(const [pool,lookup] of Object.entries(pools))motifs[pool]=[...lookup.values()].sort(countOrder)

// Intern side tuples before rotation. Each physical turn shifts the entire
// six-side sequence, including terrain, multiple tags and relative grade.
const variants={
  center:null,
  marks:edge,
  boundary:s=>[!!s.id,...edge(s)],
  neighbors:s=>[neighbor(s),...edge(s)],
  full:s=>[s.id?center(cells[s.id]):null,...edge(s)],
  provenance:s=>[neighbor(s),...edge(s),s.seam,s.oneSheet],
  complete:s=>[s.id?center(cells[s.id]):null,...edge(s),s.seam,s.oneSheet]
}
const groups={},summary={}
for(const [name,buildSide] of Object.entries(variants)){
  const fixed=new Map(),rotated=new Map(),tokens=new Map()
  function add(lookup,key,id){
    if(!lookup.has(key))lookup.set(key,{representative:id,ids:[],count:0})
    const group=lookup.get(key)
    group.ids.push(id)
    group.count++
  }
  for(const id of ids){
    const cell=cells[id],base=JSON.stringify(center(cell))
    const ring=buildSide?cell.sides.map(s=>{
      const key=JSON.stringify(buildSide(s))
      if(!tokens.has(key))tokens.set(key,tokens.size)
      return tokens.get(key)
    }):[]
    const turns=ring.map((_,i)=>ring.slice(i).concat(ring.slice(0,i)).join(','))
    add(fixed,base+(turns[0]??''),id)
    add(rotated,base+(turns.sort()[0]??''),id)
  }
  groups[name]={fixed:[...fixed.values()].sort(countOrder),rotated:[...rotated.values()].sort(countOrder)}
  summary[name]={fixed:fixed.size,rotated:rotated.size}
  assert.ok(rotated.size<=fixed.size)
  for(const bucket of Object.values(groups[name])){
    assert.deepEqual(bucket.flatMap(g=>g.ids).sort(),ids)
    assert.ok(bucket.every(g=>g.count===g.ids.length&&g.representative===g.ids[0]))
  }
}
const metadata={
  scope:'Observed static campaign attributes. No hypothetical products, unit state, artwork noise, continuous elevation, text labels or geographic coordinates.',
  center:'[terrain, coastal, settlement, place kind, port]. Places apply at anchors only. No named place means null kind and false port.',
  directions:order,
  grade:'Relative to travel from center to neighbor. Low to high = up, high to low = down. Unknown is a recorded slope without a higher endpoint. Null means no grade.',
  side:'[sorted simultaneous feature tags, grade]. Empty tags mean unmarked. Null neighbor is a true map boundary, including any recorded markings.',
  rotation:'fixed keeps north up. rotated permits any whole-tile multiple of 60 degrees, no reflections. Lighting, lettering and overlays must be independent to reuse rotations.',
  variants:{
    center:'Center attributes only.',
    marks:'Center and six sides, ignoring whether each has a neighbor.',
    boundary:'Center and six sides, distinguishing absent neighbors from present neighbors.',
    neighbors:'Center and six sides including neighboring terrain or null.',
    full:'Center and six sides including each neighbor’s center attributes or null. No second ring.',
    provenance:'Like neighbors, also distinguishing sheet joins and tags printed on one sheet only. Diagnostic, not required for terrain artwork.',
    complete:'Like full, also distinguishing sheet joins and tags printed on one sheet only. Includes boundaries. For source audit.'
  },
  motifs:'Counts are occurrences. Side motifs use directed incidences. Undirected terrain pairs count shared borders once. No external boundary in terrain pairs.',
  sourceSha256:hashes
}
const motifCounts=Object.fromEntries(Object.entries(motifs).map(([k,v])=>[k,v.length]))
const output={metadata,totals,summary,motifCounts,motifs,groups,cells}
await writeFile(new URL('tile-inventory.json',import.meta.url),JSON.stringify(output)+'\n')
console.log(JSON.stringify({totals,summary,motifCounts},null,2))
