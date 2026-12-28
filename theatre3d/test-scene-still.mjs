// Run with Node after installing the theatre3d dependencies. Real Three
// scenes and buffers, counting calls at the renderer boundary.
import {test} from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {stillScene} from './scene-still.js'

function rig(){
  const canvas=Object.assign(new EventTarget(),{dataset:{}})
  const gl={drawingBufferWidth:1280,drawingBufferHeight:720,preserved:true,lost:false,
    getContextAttributes(){return {preserveDrawingBuffer:this.preserved}},isContextLost(){return this.lost}}
  let calls=0
  const renderer={domElement:canvas,getContext:()=>gl,shadowMap:{enabled:true,type:T.PCFSoftShadowMap},
    render:()=>{calls++}}
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(30,1,.1,250)
  scene.fog=new T.Fog(0xefd9b2,0,70)
  const sun=new T.DirectionalLight(0xffefd0,2.52),sky=new T.HemisphereLight(0xfffaed,0xbda07e,1.59)
  const terrain=new T.Mesh(new T.PlaneGeometry(4,4),new T.MeshStandardMaterial())
  const geometry=new T.BoxGeometry()
  geometry.setAttribute('color',new T.Float32BufferAttribute(new Float32Array(geometry.attributes.position.count*3),3))
  const models=new T.InstancedMesh(geometry,new T.MeshStandardMaterial({vertexColors:true}),4)
  models.count=2
  scene.add(sun,sky,sun.target,terrain,models)
  const field={rev:1,side:'axis',stage:'1:1'},viewport=[1280,720,1,33,20,42,2,24,13,49,true,true,false]
  const cache=stillScene(renderer,scene,sun,sky)
  function draw(expected='draw',key=viewport){
    const before=calls
    cache.draw(camera,field,key)
    assert.equal(calls-before,expected==='draw'?1:0)
    assert.equal(canvas.dataset.gpu,expected)
  }
  draw()
  return {canvas,gl,renderer,scene,camera,sun,sky,terrain,models,field,viewport,cache,draw}
}

test('only identical active matrix values survive a same-side update',()=>{
  const {models,field,draw}=rig()
  for(let i=0;i<24;i++){
    models.setMatrixAt(0,new T.Matrix4())
    models.instanceMatrix.needsUpdate=true
    field.rev++
    draw('reuse')
  }
  models.setMatrixAt(3,new T.Matrix4().makeTranslation(3,0,4)) // inactive capacity
  draw('reuse')
  models.setMatrixAt(1,new T.Matrix4().makeTranslation(.00001,0,4))
  draw()
  models.count=1
  draw()
  models.visible=false
  draw()
  models.visible=true
  draw()
  models.geometry=models.geometry.clone()
  draw()
  const colors=models.geometry.attributes.color
  colors.setX(0,1)
  colors.needsUpdate=true
  draw()
  models.material.color.setHex(0x25689d)
  draw()
  models.instanceColor=new T.InstancedBufferAttribute(new Float32Array(12),3)
  draw()
  draw() // no reuse for an unsupported batch
})

test('lighting, fog, perspective, tiles, camera and viewport invalidate the preserved image',()=>{
  const {scene,camera,terrain,sun,sky,viewport,draw}=rig()
  draw('reuse')
  for(const update of [
    ()=>sun.position.x++,()=>sun.color.setHex(0xff0000),()=>sun.intensity++,()=>sun.target.position.z++,
    ()=>sun.shadow.normalBias+=.01,()=>sky.groundColor.setHex(0xffff00),()=>sky.intensity++,
    ()=>scene.fog.far++,()=>scene.fog=null,()=>camera.position.y++,()=>camera.rotateY(.01),
    ()=>{camera.zoom=2;camera.updateProjectionMatrix()},()=>terrain.visible=false,
    ()=>terrain.visible=true,()=>terrain.material.color.setHex(0x111111)
  ]){
    update()
    draw()
    draw('reuse')
  }
  for(let i=0;i<viewport.length;i++){
    viewport[i]=typeof viewport[i]==='boolean'?!viewport[i]:viewport[i]+.1
    draw()
  }
})

test('no retained buffer across sides, missed reports, manual frames, context changes or failures',()=>{
  const {canvas,gl,renderer,field,cache,draw}=rig()
  field.side='cw'
  draw()
  field.rev+=2
  draw()
  field.stage='1:2'
  draw()
  field.side=null
  draw()
  draw()
  field.side='axis'
  draw()
  draw('reuse')
  draw('draw',null)
  draw()
  gl.drawingBufferWidth++
  draw()
  cache.reset()
  draw()
  for(const kind of ['webglcontextlost','webglcontextrestored']){
    canvas.dispatchEvent(new Event(kind))
    draw()
  }
  gl.lost=true
  draw()
  gl.lost=false
  gl.preserved=false
  draw()
  draw()
  gl.preserved=true
  draw()
  const render=renderer.render
  renderer.render=()=>{throw Error('draw failed')}
  assert.throws(()=>draw('draw',null),/draw failed/)
  renderer.render=render
  draw()
  cache.dispose()
})
