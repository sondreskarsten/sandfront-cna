import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'
import {build,transform} from 'esbuild'

// Read the source independently. A port is an attribute of the named anchor,
// including Malta's sea ports. A settlement can exist without a named site.
async function source(key){
  const path=new URL('../vendor/cna/data/map/'+key+'.json',import.meta.url)
  return JSON.parse(await readFile(path,'utf8'))[key]
}
const hexes=await source('hexes')
const places=new Map((await source('places')).map(p=>[p.hex,p]))
assert.equal(hexes.length,7073)
assert.equal(places.size,152)

const entry=fileURLToPath(new URL('./interiors.js',import.meta.url))
const {code}=await transform(await readFile(entry,'utf8'),{legalComments:'none',minifyWhitespace:true})
assert.doesNotMatch(code,/\b(?:directions|sideLabel|hexsides|seams|sides)\b/,'Interiors must not inspect sides')

// A shared facts module may index sides internally. Rebuild without those
// records and visit the cells in reverse order to expose hidden dependencies
// on topology, cache population or a random sequence shared across cells.
async function load(stripEdges){
  const plugins=stripEdges?[{name:'no-edges',setup(b){
    b.onLoad({filter:/[\\/](hexsides|seams)\.json$/},()=>({
      contents:'{"hexsides":[],"seams":[]}',loader:'json'
    }))
  }}]:[]
  const bundle=await build({entryPoints:[entry],plugins,bundle:true,write:false,format:'esm',target:'es2022'})
  const uri='data:text/javascript;base64,'+Buffer.from(bundle.outputFiles[0].contents).toString('base64')
  return (await import(uri+(stripEdges?'#isolated':'#original'))).interior
}
const interior=await load(false),isolated=await load(true)
for(const id of ['E0000','M0100','A9999','unknown',''])assert.equal(interior(id),null,id)

const terrainItems={
  sea:'swell',gravel:'shale',desert:'dune',mountain:'mesa',rough:'rocks',delta:'fields',
  swamp:'reeds','salt-marsh':'salt','heavy-vegetation':'grove'
}
const settlementItems={
  'major-city':['capital','port','homes'],village:['outpost','port','villa'],oasis:['spring'],bir:['cistern']
}
const signatures=new Set(),layouts=new Map(),snapshots=new Map()
let itemCount=0
for(const {id,terrain,coastal,settlement} of hexes){
  const place=places.get(id),kind=place?.kind??null,port=place?.port??false
  const h=interior(id)
  assert.ok(h,id)
  const attrs=[h.terrain,h.coastal,h.settlement,h.kind,h.port]
  assert.equal(h.id,id)
  assert.deepEqual(attrs,[terrain,coastal,settlement,kind,port],id)
  signatures.add(JSON.stringify(attrs))
  assert.ok(Array.isArray(h.items)&&h.items.length,id+' must contain scenery')
  const kinds=new Set(h.items.map(t=>t.kind))
  const needs=choices=>assert.ok(choices.some(k=>kinds.has(k)),id+' missing '+choices.join(' or '))
  if(terrainItems[terrain])needs([terrainItems[terrain]])
  if(settlement)needs(settlementItems[settlement])
  if(port)needs(['jetty'])
  // The item anchor, in units of one hex radius, must lie inside the
  // pointy-top hex. A model's full mesh extent is a separate render check.
  const items=h.items.map(({kind,x,z,size,angle,n})=>{
    assert.ok(typeof kind==='string'&&kind.length,id+' invalid model')
    assert.ok([x,z,size,angle,n].every(Number.isFinite),id+' non-finite '+kind)
    assert.ok(size>0&&Number.isInteger(n)&&n>=0,id+' invalid scale or variant '+kind)
    const extent=Math.max(2*Math.abs(x)/Math.sqrt(3),Math.abs(z)+Math.abs(x)/Math.sqrt(3))
    assert.ok(extent<=1+1e-9,id+' '+kind+' outside hex at '+x+','+z)
    return JSON.stringify([kind,x,z,size,angle,n])
  })
  itemCount+=items.length
  // Neither a different ID nor a different drawing order makes new scenery.
  const key=JSON.stringify(items.sort())
  assert.ok(!layouts.has(key),id+' repeats the layout of '+layouts.get(key))
  layouts.set(key,id)
  snapshots.set(id,JSON.stringify(h))
}
assert.equal(signatures.size,45)
assert.equal(layouts.size,7073)
for(const {id} of [...hexes].reverse()){
  const expected=JSON.parse(snapshots.get(id))
  assert.deepEqual(interior(id),expected,id+' repeated lookup changed')
  assert.deepEqual(isolated(id),expected,id+' depends on sides or lookup order')
}
console.log('PASS',layouts.size,'unique interiors,',signatures.size,'center signatures,',
  itemCount,'bounded item anchors, deterministic without side data')
