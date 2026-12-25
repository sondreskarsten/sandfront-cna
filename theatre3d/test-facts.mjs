import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'
import {build} from 'esbuild'

// Test the offline bundle against separate reads of the original map files.
const entry=fileURLToPath(new URL('./hex-facts.js',import.meta.url))
const bundle=await build({entryPoints:[entry],bundle:true,write:false,format:'esm',target:'es2022'})
const {facts,describe,directions,sideLabel,pickHex}=await import('data:text/javascript;base64,'+Buffer.from(bundle.outputFiles[0].contents).toString('base64'))
async function source(key){
  const url=new URL('../vendor/cna/data/map/'+key+'.json',import.meta.url)
  return JSON.parse(await readFile(url,'utf8'))[key]
}
const [hexes,sides,places]=await Promise.all(['hexes','hexsides','places'].map(source))
assert.deepEqual([hexes.length,sides.length,places.length],[7073,4365,152])
let incidence=0
for(const {id,terrain,settlement,coastal} of hexes){
  const site=places.find(p=>p.hex===id)
  const incident=sides.filter(s=>s.a===id||s.b===id)
  incidence+=incident.length
  const features=[...new Set(incident.flatMap(s=>s.features))]
  assert.deepEqual(facts(id),{id,terrain,settlement,coastal,kind:site?.kind??null,port:site?.port??false,
    sides:incident,features},id)
}
assert.equal(incidence,8591)
assert.equal(facts('E0000'),null)
assert.equal(describe('E0000',4),'')
assert.equal(describe('C0127',1),'')
assert.equal(describe('C0127',1.5),'Oasis')
assert.equal(describe('C0127',2),'Oasis · Clear')
assert.equal(describe('C0127',3),'Oasis · Clear · Track, Unfinished road')
assert.equal(describe('C0127',4),'Oasis · Clear · Track, Unfinished road · 2 marked sides')
assert.equal(describe('M0506',4),'Port · Sea · 0 marked sides')
assert.equal(describe('E1730',4),'Major city · Major river · 3 marked sides')
assert.equal(describe('C4807',2),'Major city · Port · Coastal')
assert.equal(facts('E1829').kind,null)
assert.equal(facts('E1829').settlement,'major-city')
assert.ok(facts('A1233').sides.some(s=>s.b===null&&s.side==='E'&&s.features.includes('slope')))
assert.equal(facts('C4020').features.length,5)
assert.equal(facts('C4020').sides.length,6)
const single=hexes.find(h=>facts(h.id).sides.length===1)
assert.match(describe(single.id,4),/1 marked side$/)
console.log('PASS',hexes.length,'cells,',incidence,'incident sides,',places.length,'place anchors and all five zoom levels')

// Cross-check against sheet-local offset rows and explicit seam pairs,
// independently of geom.ts and the runtime's half-width lattice.
const joins=(await source('seams')).flatMap(s=>s.pairs)
const ids=new Set(hexes.map(h=>h.id))
const byKey=new Map(sides.map(s=>[s.key,s]))
const dirs=['E','SE','SW','W','NW','NE']
const pad=n=>String(n).padStart(2,'0')
const pick=(x,y)=>pickHex((x+6)/302,(y+15)/120)
let marked=0,rim=0,joined=0,oneSided=0,unknown=0,malta=0
for(const {id,sheet} of hexes){
  const row=Number(id.slice(1,3)),col=Number(id.slice(3))
  const east=row%2===0?1:0
  const offsets=[[0,1],[-1,east],[-1,east-1],[0,-1],[1,east-1],[1,east]]
  const x=((sheet==='M'?1:33*'ABCDE'.indexOf(sheet))+col+east/2)*Math.sqrt(3)
  // Malta row 13 sits at theatre row 56, five rows below the top.
  const y=((sheet==='M'?13+5:61)-row)*1.5+2
  assert.equal(pick(x,y),id)
  const slots=directions(id)
  assert.deepEqual(slots.map(s=>s.dir),dirs)
  let count=0
  for(const [i,s] of slots.entries()){
    const {dir}=s,[dr,dc]=offsets[i]
    const candidate=sheet+pad(row+dr)+pad(col+dc)
    const seam=joins.find(j=>(j.west===id&&j.west_side===dir)||(j.east===id&&j.east_side===dir))
    const other=seam?(seam.west===id?seam.east:seam.west):ids.has(candidate)?candidate:null
    const edge=seam??byKey.get(other?[id,other].sort().join('|'):id+'|'+dir)
    assert.deepEqual(s,{dir,id:other,features:edge?.features??[],up:edge?.up??null,seam:!!seam},id+' '+dir)
    if(other){
      const back=directions(other)[(i+3)%6]
      assert.equal(back.id,id)
      assert.equal(sideLabel(back),sideLabel(s))
      if(sheet==='M'){assert.equal(other[0],'M');malta++}
    }else rim++
    if(seam)joined++
    if(seam?.one_side_only){assert.match(sideLabel(s),/one sheet only/);oneSided++}
    if(s.features.length)count++
    else assert.equal(sideLabel(s),'No marked features')
    if(s.up)assert.ok(sideLabel(s).includes(s.up))
    else if(s.features.some(f=>f==='slope'||f==='escarpment')){
      assert.match(sideLabel(s),/unknown/)
      unknown++
    }
    const dx=Math.cos(i*Math.PI/3)*Math.sqrt(3)/2,dy=Math.sin(i*Math.PI/3)*Math.sqrt(3)/2
    assert.equal(pick(x+dx*.999,y+dy*.999),id)
    assert.equal(pick(x+dx*1.001,y+dy*1.001),other)
    const tie=pick(x+dx,y+dy)
    assert.ok(tie===id||other!==null&&tie===other)
  }
  assert.ok(describe(id,4).endsWith(count+' marked '+(count===1?'side':'sides')))
  marked+=count
}
assert.deepEqual({marked,rim,joined,oneSided,unknown,malta},
  {marked:8597,rim:990,joined:718,oneSided:16,unknown:0,malta:316})
assert.deepEqual(directions('E0000'),[])
for(const [u,v] of [[0,0],[1,1],[NaN,.5],[.25,Infinity],[-1,0],[.05,.155]])assert.equal(pickHex(u,v),null)
assert.match(describe('A3233',4),/Track/)
assert.equal(directions('A1233')[0].id,'B1201')
assert.deepEqual(directions('A4826')[3],{dir:'W',id:null,features:['track'],up:null,seam:false})
console.log('PASS',hexes.length*6,'directions and side picks,',joined/2,'sheet joins,',marked,'marked directions,',rim,'outer sides')
