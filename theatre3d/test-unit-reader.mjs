import assert from 'node:assert/strict'
import {fileURLToPath} from 'node:url'
import {build} from 'esbuild'

// Exercise the UI observer with only its public inputs and a small stack DOM.
const entry=fileURLToPath(new URL('./unit-reader.js',import.meta.url))
const bundle=await build({entryPoints:[entry],bundle:true,write:false,format:'esm'})
const reader=await import('data:text/javascript;base64,'+Buffer.from(bundle.outputFiles[0].contents).toString('base64'))
const {stackLevels,supplyStack,individual,gearBand,levels}=reader
const make=level=>Object.fromEntries(reader.channels.map(k=>[k,{level}]))
const full=make('full'),missing=make('unknown'),empty=make('empty'),na=make('na')
assert.deepEqual(stackLevels([full,missing]),[null,null,null,null])
assert.deepEqual(stackLevels([empty,missing]),[0,0,0,0])
assert.deepEqual(stackLevels([full,na]),[1,1,1,1])
assert.deepEqual(stackLevels([na]),[false,false,false,false])
assert.deepEqual(stackLevels([missing,na]),[null,null,null,null])
assert.deepEqual(stackLevels([missing,{...full,fuel:{level:'low',ratio:.84}}]),[.84,null,null,null])
assert.deepEqual([null,false,NaN,0,.49,.5,.99,1].map(gearBand),[null,null,null,0,1,2,2,3])

globalThis.document=new EventTarget()
let events=0
document.addEventListener('sf3-unit-report',()=>assert.equal(reader.revision,++events))
const hex='C3919'
const piece=(id,side='axis')=>({id,side,kind:'combat',name:id,location:{hex},toe:3,cpa:8})
const view={combined:true,to_act:'axis',clock:{game_turn:1,stage:1},
  pieces:{one:piece('one'),two:piece('two'),enemy:piece('enemy','cw')},
  field:{units:{one:{fuel:7,dry:0,ammo:0},two:{fuel:2,dry:1,ammo:4},
    enemy:{fuel:500,dry:0,ammo:500}}}}
const situation={side:'axis',turn:1,stage:1,pages:{ground:[
  {id:'one',hex,alert:false,label:'In position'},
  {id:'two',hex,alert:true,label:'Half rations'}
]}}
const badge={hex,selected:true,name:'Top counter',hq:true,kind:'hq',markers:'Top only',code:'Top code'}
const u={...badge}
const el={querySelectorAll:()=>['one','two','enemy'].map(unit=>({dataset:{unit}}))}
function refresh(){
  const snapshot=JSON.stringify([view,situation])
  globalThis.sandfrontUnitView(view,()=>situation)
  assert.equal(JSON.stringify([view,situation]),snapshot)
  supplyStack(el,u,'one')
}
// A positive quantity without a reference cannot establish a coverage band.
refresh()
assert.equal(u.active.fuel.value,7)
assert.equal(u.active.fuel.level,'unknown')
assert.equal(gearBand(levels(u.active)[0]),null)
assert.equal(u.partial,true)
assert.deepEqual(u.stock,[null,0,0,.5])
assert.equal(u.members.length,2)

// Stub only the standard issue initializer. Real engine behavior is exercised
// by test-unit-state.mjs, including a 48-order playthrough.
globalThis.SandLogistics={recordMovement(ctx,ids){
  for(const id of ids)ctx.logistics[ctx.side].units[id]={fuel:8,ammo:4}
}}
refresh()
assert.deepEqual(u.stock,[.25,0,0,.5])
assert.equal(u.partial,false)
assert.deepEqual(levels(u.active),[.875,1,0,1])
for(const key in badge)assert.equal(u[key],badge[key])
const single=individual(u,u.active)
assert.equal(single.markers,'')
assert.equal(single.code,undefined)
assert.equal(single.hq,false)
assert.equal(single.stock,undefined)
assert.equal(single.kit.id,'one')
supplyStack(el,u,'two')
assert.equal(u.active.id,'two')
assert.deepEqual(u.stock,[.25,0,0,.5])
assert.match(individual(u,u.active).markers,/Half rations/)
delete view.field.units.one.ammo
refresh()
assert.equal(u.partial,true)
assert.deepEqual(u.stock,[.25,0,null,.5])
view.to_act='cw'
refresh()
assert.deepEqual(u.members.map(r=>r.id),['enemy'])
assert.equal(u.active.readiness.level,'unknown') // old side's report
view.over=true
refresh()
assert.deepEqual(u,badge)
assert.equal(events,5)
console.log('PASS mixed stack reports, focused identity, missing reference, side switch and game end')
