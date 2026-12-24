// Render an orthographic campaign plate with the actual play material.
// The atlas prints roads and rivers separately, at the requested CSS scale.
import * as T from 'three'
import {landscape} from './landscape.js'

window.campaignPlate=()=>{
  const svg=document.querySelector('svg.map'),cells=new Map()
  for(const cell of svg.querySelectorAll('.base .hexes polygon[data-hex]')){
    const p=cell.points,hex=cell.dataset.hex
    cells.set(hex,{hex,x:(p[0].x+p[3].x)/40,z:(p[0].y+p[3].y)/40,
      terrain:[...cell.classList].find(s=>s.startsWith('terrain-')).slice(8)})
  }
  for(const node of svg.querySelectorAll('.base .settlement')){
    const t=cells.get(node.dataset.hex)
    if(t)t.place=[...node.classList].find(a=>a!=='settlement')
  }
  if(cells.size!==7073)throw new Error('Incomplete base geometry')
  const out=document.createElement('canvas'),ctx=out.getContext('2d')
  out.width=4228;out.height=1680
  const renderer=new T.WebGLRenderer({antialias:true,preserveDrawingBuffer:true})
  const scene=new T.Scene(),camera=new T.OrthographicCamera(-75.5,75.5,30,-30,.1,140)
  const sun=new T.DirectionalLight(0xffefd0,2.52)
  sun.position.set(-11,12,-5)
  scene.add(sun,new T.HemisphereLight(0xfffaed,0xbda07e,1.59))
  const plate=landscape(scene,cells,{querySelectorAll:q=>q==='.base .hexside'?[]:svg.querySelectorAll(q)})
  camera.up.set(0,0,-1)
  renderer.setSize(2114,840)
  for(let i=0;i<2;i++)for(let j=0;j<2;j++){
    const x=69.5+151*i,z=15+60*j
    camera.position.set(x,80,z);camera.lookAt(x,0,z)
    plate.draw(x,z,151,60,14)
    renderer.render(scene,camera)
    ctx.drawImage(renderer.domElement,i*2114,j*840)
  }
  plate.dispose();renderer.dispose()
  const url=out.toDataURL('image/webp',.94)
  out.style.width='1400px';document.body.replaceChildren(out)
  return url
}
