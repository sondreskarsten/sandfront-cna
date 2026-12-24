import {build} from 'esbuild'
import {fileURLToPath} from 'node:url'
import {readFile} from 'node:fs/promises'
import assert from 'node:assert/strict'
import {layers,surface} from './landscape.js'
const root=fileURLToPath(new URL('../',import.meta.url))
const geo=await build({absWorkingDir:root,entryPoints:['land/src/geom.ts'],bundle:true,format:'esm',write:false})
const {centre}=await import('data:text/javascript;base64,'+Buffer.from(geo.outputFiles[0].contents).toString('base64'))
const {hexes}=JSON.parse(await readFile(root+'vendor/cna/data/map/hexes.json','utf8'))
const cells=new Map()
for(const {id,terrain,settlement} of hexes){
  const [x,z]=centre(id).map(n=>Number(n.toFixed(2))/20)
  cells.set(id,{hex:id,x,z,terrain,place:settlement})
}
assert.equal(cells.size,7073)
// The shore channel is independent of the relief-only edges.
const height=surface(layers(cells,{querySelectorAll:()=>[]}))
const errors=[],out=[]
for(const {hex,x,z,terrain} of cells.values()){
  const y=height(x,z,out)
  assert.ok(Number.isFinite(y))
  if((out[0]<0)!==(terrain==='sea'))errors.push(hex)
}
assert.deepEqual(errors,[])
console.log('PASS shore classification at all',cells.size,'centres')
