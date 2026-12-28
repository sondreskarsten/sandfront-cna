// Only the preserved WebGL colour buffer can be reused. All SVG, supply,
// history, label and picking work still runs on every draw. This is specific
// to openScene's static terrain, two lights and untextured model batches.
function snapshot(renderer,scene,camera,sun,sky,field,viewport){
  const gl=renderer.getContext()
  if(gl.isContextLost()||!gl.getContextAttributes()?.preserveDrawingBuffer)return null
  if(!['axis','cw'].includes(field.side)||!Number.isSafeInteger(field.rev))return null
  const {shadow}=sun,fog=scene.fog
  const key=[field.side,field.stage,...viewport,gl,gl.drawingBufferWidth,gl.drawingBufferHeight,
    renderer.shadowMap.enabled,renderer.shadowMap.type,renderer.toneMapping,renderer.toneMappingExposure,
    camera,...camera.position,...camera.quaternion,...camera.projectionMatrix.elements,
    fog,fog?.near,fog?.far,fog?.color.r,fog?.color.g,fog?.color.b,
    sky.visible,sky.intensity,...sky.color,...sky.groundColor,...sky.position,
    sun.visible,sun.intensity,...sun.color,...sun.position,...sun.target.position,sun.castShadow,
    shadow.bias,shadow.normalBias,shadow.radius,shadow.intensity,...shadow.mapSize,...shadow.camera.projectionMatrix.elements]
  const matrices=[]
  for(const mesh of scene.children){
    if(!mesh.visible||mesh===sky||mesh===sun||mesh===sun.target)continue
    const g=mesh.geometry,m=mesh.material
    if(!mesh.isMesh||!m?.isMeshStandardMaterial||mesh.instanceColor||mesh.children.length)return null
    // Miniatures bake their colours into the geometry. Both their attributes
    // and the terrain tiles are immutable after creation. Also catch Three's
    // versioned buffer updates, including interleaved terrain attributes.
    key.push(mesh,g,m,m.version,...m.color,...m.emissive,m.roughness,m.metalness,m.opacity,
      mesh.castShadow,mesh.receiveShadow,...mesh.position,...mesh.quaternion,...mesh.scale,
      g.drawRange.start,g.drawRange.count,g.index,g.index?.version)
    for(const name in g.attributes){
      const attr=g.attributes[name]
      key.push(name,attr,attr.isInterleavedBufferAttribute?attr.data.version:attr.version)
    }
    if(mesh.isInstancedMesh){
      key.push(mesh.count)
      // The instance buffer is rewritten even on stationary views. Compare
      // exactly the live prefix, never its allocation size or update counter.
      matrices.push(mesh.instanceMatrix.array.subarray(0,16*mesh.count))
    }
  }
  return {rev:field.rev,key,matrices}
}

function equal(a,b){
  if(a.length!==b.length)return false
  for(let i=0;i<a.length;i++)if(!Object.is(a[i],b[i]))return false
  return true
}

export function stillScene(renderer,scene,sun,sky){
  let previous=null
  const canvas=renderer.domElement
  const reset=()=>{previous=null}
  canvas.addEventListener('webglcontextlost',reset)
  canvas.addEventListener('webglcontextrestored',reset)
  function draw(camera,field,viewport){
    const next=viewport?snapshot(renderer,scene,camera,sun,sky,field,viewport):null
    // A skipped report might have handed control away and back in one frame.
    if(next&&previous&&(next.rev===previous.rev||next.rev===previous.rev+1)
      &&equal(previous.key,next.key)&&previous.matrices.length===next.matrices.length
      &&next.matrices.every((m,i)=>equal(previous.matrices[i],m))){
      previous.rev=next.rev
      canvas.dataset.gpu='reuse'
      return
    }
    reset()
    renderer.render(scene,camera)
    canvas.dataset.gpu='draw'
    if(next){
      next.matrices=next.matrices.map(m=>m.slice())
      previous=next
    }
  }
  return {draw,reset,dispose(){
    reset()
    canvas.removeEventListener('webglcontextlost',reset)
    canvas.removeEventListener('webglcontextrestored',reset)
  }}
}
