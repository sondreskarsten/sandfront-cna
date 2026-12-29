// Reproduce the 3D field flag through the actual overlay, including its
// one-use banner handoff. No viewport, fixtures or private save edits.
import assert from 'node:assert/strict'
import {test} from 'node:test'
import {Game,LandOrders} from '../land-runtime.mjs'
import {issue,view} from '../tests/video-tools.mjs'
import {readField} from './field-state.js'
import {fieldOverlay,takeFieldFlags} from './field-overlay.js'

const tobruk='C4807'
function labels(v,{watching=false,r=32}={}){
  readField(v)
  const c={save(){},restore(){},canvas:{closest:q=>watching&&q==='[data-watching]'}}
  fieldOverlay(c,[],hex=>hex===tobruk?{x:100,y:75,r}:null,null,{showFront:false,showTransit:false})
  const flags=takeFieldFlags(c)
  assert.deepEqual(takeFieldFlags(c),[])
  return flags.map(f=>f.label)
}

test('§55.25 | Tobruk starts partly blocked and can still take a legal supply booking',t=>{
  const g=Game.combinedWithOpening('grazianis-offensive',19n,true,{})
  t.after(()=>g.free())
  LandOrders.deploy(g)
  const v=view(g)
  assert.equal(v.to_act,'axis')
  assert.equal(v.support.phase,'convoys')
  assert.deepEqual(v.harbours.find(p=>p.hex===tobruk),
    {name:'Tobruk',hex:tobruk,level:2,max:5,mined:false,blocked:true})
  assert.deepEqual(labels(v),['Port 2/5 · partly blocked'])
  assert.deepEqual(labels(v,{watching:true}),[])
  assert.deepEqual(labels(v,{r:28}),[])
  const order=id=>issue(g,'axis',{campaign:id})
  const room=()=>view(g).support.commands.find(c=>c.id==='lane-1-6'&&c.hex===tobruk).detail
  order('custom-1')
  assert.equal(room(),'680 t / 680 t / 680 t remaining per stage')
  for(const id of ['lane-1-6','stage-1-6-2','load-1-6-2-fuel-100','back','custom-1'])order(id)
  assert.equal(room(),'680 t / 667.5 t / 680 t remaining per stage')
  assert.deepEqual(labels(view(g)),labels(v))
  order('end')
  order('end')
  assert.equal(view(g).to_act,'cw')
  assert.deepEqual(labels(view(g)),[])
})

test('§55.2 | Blockage, damage and mines remain distinct without assuming spare tonnage',()=>{
  const port=(level,blocked,mined)=>labels({pieces:{},harbours:[{hex:tobruk,max:5,level,blocked,mined}]})
  assert.deepEqual(port(0,true,false),['Port 0/5 · blocked'])
  assert.deepEqual(port(1,true,true),['Port 1/5 · mined · partly blocked'])
  assert.deepEqual(port(2,false,true),['Port 2/5 · mined'])
  assert.deepEqual(port(2,false,false),['Port 2/5'])
  assert.deepEqual(labels(null),[])
})
