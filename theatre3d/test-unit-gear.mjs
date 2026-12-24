import assert from 'node:assert/strict'
import * as T from 'three'
import {gear,loadout} from './unit-gear.js'

for(const kind of ['fuel','water','ammo']){
  let previous=0
  const designs=new Set()
  for(const band of [0,1,2,3]){
    const object=gear(kind,band)
    assert(object.isGroup)
    const bounds=new T.Box3().setFromObject(object,true)
    assert(Math.abs(bounds.min.y)<1e-6&&bounds.max.y<=.21)
    for(const [axis,radius] of [['x',.11],['z',.08]]){
      assert(bounds.max[axis]<=radius+1e-6&&bounds.min[axis]>=-radius-1e-6)
      assert(Math.abs(bounds.max[axis]+bounds.min[axis])<1e-6)
    }
    let faces=0
    object.traverse(m=>{
      if(!m.isMesh)return
      // The campaign renderer flattens each part into a single colored mesh.
      assert(m.material.color.isColor&&m.material.opacity===1)
      const pos=m.geometry.getAttribute('position')
      assert(pos.itemSize===3&&pos.array.every(Number.isFinite))
      faces+=(m.geometry.index?.count??pos.count)/3
    })
    // The empty crate now has a raised lid. The overturned drum also
    // has its own geometry. Only stocked bands add successive items.
    assert(faces>0)
    if(band>1)assert(faces>previous)
    previous=faces
    const signature=[]
    object.traverse(m=>{if(m.isMesh)signature.push(m.matrixWorld.elements)})
    designs.add(JSON.stringify(signature))
  }
  assert.equal(designs.size,4)
  for(const invalid of [null,false,undefined,-1,4])assert.throws(()=>gear(kind,invalid),RangeError)
}
for(const branch of ['guns','infantry','armor','engineer','hq','scout']){
  const all=loadout([3,3,3],branch)
  assert.deepEqual(all.map(m=>m.band),[3,1,3])
  assert.deepEqual(loadout([null,null,null],branch),[])
  const boxes=[]
  for(const {kind,band,dx,dz,scale,yaw} of all){
    const obj=gear(kind,band)
    obj.scale.setScalar(scale);obj.rotation.y=yaw;obj.position.set(dx,0,dz)
    const bounds=new T.Box3().setFromObject(obj,true)
    assert(boxes.every(other=>!other.intersectsBox(bounds)))
    boxes.push(bounds)
    for(const x of [bounds.min.x,bounds.max.x])for(const z of [bounds.min.z,bounds.max.z]){
      assert(Math.abs(z)+Math.abs(x)/Math.sqrt(3)<1)
      assert(Math.hypot(x,z)*1.06<.9, 'Outside display base '+branch)
    }
  }
}
console.log('PASS twelve stock models, bounds, ground contact, flattening inputs and missing-value rejection')
