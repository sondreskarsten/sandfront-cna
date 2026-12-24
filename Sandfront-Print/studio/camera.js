import * as T from '../../theatre3d/node_modules/three/build/three.module.js'
import {army,town,deposit,scatter} from '../../theatre3d/miniatures.js'
import {gear} from '../../theatre3d/unit-gear.js'
import {serviceModel} from '../../theatre3d/service-models.js'
import {landscape} from '../../theatre3d/landscape.js'
import {interior} from '../../theatre3d/interiors.js'
import {siteProp} from '../../theatre3d/site-props.js'
import {biome} from '../../theatre3d/biomes.js'
import locations from '../../vendor/cna/data/map/places.json'
const svg=document.querySelector('main.board svg.map')
const cells=new Map()
for(const el of svg.querySelectorAll('.base .hexes polygon[data-hex]')){
 const {points}=el,hex=el.dataset.hex
 const x=(points[0].x+points[3].x)/40,z=(points[0].y+points[3].y)/40
 cells.set(hex,{hex,x,z,terrain:[...el.classList].find(s=>s.startsWith('terrain-')).slice(8),seed:cells.size})
}
for(const p of svg.querySelectorAll('.base .settlement')){
 const a=cells.get(p.dataset.hex)
 if(a)a.place=[...p.classList].find(x=>x!=='settlement')
}
const W=1748,H=1181,B=0x216199,A=0xb7492d,pi=Math.PI
const renderer=new T.WebGLRenderer({preserveDrawingBuffer:true,antialias:true})
renderer.setSize(W,H)
renderer.shadowMap.enabled=true
renderer.shadowMap.type=T.PCFSoftShadowMap
const stage=document.createElement('div')
stage.style.cssText='position:fixed;inset:0;z-index:2147483647;background:#32536a;isolation:isolate'
document.body.appendChild(stage)
const canvas=renderer.domElement
const ink=document.createElement('div')
stage.append(canvas,ink)
const scene=new T.Scene()
const ground=landscape(scene,cells,svg),height=ground.height
const propGroup=new T.Group()
scene.add(propGroup)
let seed=52
const rnd=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296)
const vector=(...args)=>new T.Vector3(...args)
const world=(x,y,z)=>vector(cx+sign*x,y,cz+sign*z)
let cx,cz,sign,cam,angle,d,chapter
const hexPos=hex=>{const t=cells.get(hex);return [(t.x-cx)*sign,(t.z-cz)*sign]}
const h=(x,z)=>height(cx+sign*x,cz+sign*z)
function add(obj,x,z,k=1,yaw=0,up=0){
 obj.position.copy(world(x,h(x,z)+up,z))
 obj.rotation.y+=yaw+(sign<0?pi:0)
 obj.scale.multiplyScalar(k)
 obj.traverse(q=>{if(q.isMesh){
   q.material.side=T.DoubleSide;q.castShadow=q.receiveShadow=true
 }})
 propGroup.add(obj)
 return obj
}
function setup(i){
 seed=28;chapter=i
 propGroup.clear();ink.replaceChildren()
 const [base,dx,dz,distance,pitch,lens,look,width,depth,fog1,fog2]=[
  null,['C4321',.6,.45,23,44,33,0,37,29,19,44],
  ['C2816',1.3,1,6.1,19,29,.59,47,44,6.18,14],
  ['A2703',0,-3.50,10.6,32,34,.61,26,22,10.8,25]
 ][i]
 sign=i===3?-1:1
 const ref=cells.get(base);cx=ref.x+dx;cz=ref.z+dz;d=distance;angle=pitch*pi/180
 const shift=i===2?-15*sign:i===3?-3*sign:0
 ground.draw(cx,cz+shift,width,depth, i===1?82:118)
 cam=new T.PerspectiveCamera(lens,W/H,.05,110)
 cam.position.copy(world(0,look+d*Math.sin(angle),d*Math.cos(angle)))
 cam.lookAt(world(0,look,0));cam.updateMatrixWorld()
 const haze=i===2?0xffdfb0:0xd1e4df
 scene.background=new T.Color(haze)
 scene.fog=new T.Fog(haze,fog1,fog2)
 const light=new T.HemisphereLight(i===2?0xfff4db:0xfffaf2,0xcca174,i===2?1.96:1.80)
 const sun=new T.DirectionalLight(i===2?0xffdaa1:0xffefd6,i===2?3.1:2.58)
 sun.position.copy(world(-8,i===2?5.4:10,i===2?1:-3));sun.target.position.copy(world(0,0,0))
 sun.castShadow=true;sun.shadow.mapSize.set(3072,3072)
 const extent=[0,15,4.9,8][i]
 sun.shadow.normalBias=.004;sun.shadow.bias=-.00012
 Object.assign(sun.shadow.camera,{left:-extent,right:extent,top:extent,bottom:-extent,near:.1,far:38})
 sun.shadow.camera.updateProjectionMatrix()
 propGroup.add(sun,sun.target,light)
}
function terrain(){
 for(const t of cells.values()){
  const [x,z]=hexPos(t.hex)
  if(Math.abs(x)>(chapter===1?14:10)||z>9||z< -15)continue
  if(chapter===2&&(Math.abs(x)<3&&z>-2.6||z< -5))continue
  for(const {kind,x:dx,z:dz,n,size,angle,anchor} of interior(t.hex).items){
   if(kind==='swell')continue
   const xx=x+sign*dx,zz=z+sign*dz
   if(h(xx,zz)<-.03)continue
   let obj
   if(['market','minaret','jetty','spring','cistern','beacon','villa'].includes(kind))obj=siteProp(kind,n)
   else if(['dune','mesa','shale','salt','reeds','fields'].includes(kind))obj=biome(kind,n)
   else if(['port','outpost','capital'].includes(kind))obj=town(kind,0xb77348)
   else obj=scatter(kind,n)
   add(obj,xx,zz,size,angle,anchor?-.013:0)
  }
 }
}
function convoy(kind,x,z,size,yaw,variant,side='cw'){
 const row={kind,variant,side,atSea:true,metrics:[{ratio:1},{ratio:1},{level:'low'},{level:'full'}]}
 add(serviceModel(row),x,z,size,yaw+.32,0)
 wake(x,z,size,yaw)
}
function map(){
 for(const el of svg.querySelectorAll('.overlays .stack')){
   const [x,z]=hexPos(el.dataset.stack)
   if(Math.abs(x)>6.7||Math.abs(z)>10||h(x,z)<-.018)continue
   const ally=el.querySelector('.counter')?.classList.contains('side-cw')
   const color=ally?B:A
   const icon=el.querySelector('.counter')
   const letter=icon.querySelector('.glyph-text')?.textContent
   const art=icon.querySelector('.silhouette path')?.getAttribute('d')
   const match=['guns','armor','motor','engineer','infantry'].find(key=>{
      const item=document.createElement('div');item.innerHTML=window.FieldArt.icon(key)
      return art&&art===item.querySelector('path')?.getAttribute('d')})
   const kind=match==='motor'?'engineer':match||(letter==='HQ'?'hq':icon.querySelector('ellipse.glyph')?'armor':'infantry')
   add(army(kind,color),x+.18,z+.24,.87,ally?pi:0)
 }
}
function camp(){
 const tank=army('armor',B)
 tank.children[1].scale.multiplyScalar(.87)
 add(tank,-.08,.65,1.43,-.13)
 const back=new T.Mesh(new T.PlaneGeometry(46,15),new T.MeshBasicMaterial({color:0xffdfb0}))
 back.position.copy(world(0,1,-10.75));propGroup.add(back)
 add(army('engineer',B,false),-1.57,-.57,1.18,-.05)
 add(army('scout',B,false),1.20,-2.16,1.08,-.33,-.027)
 
 const squad=add(army('infantry',B,false),1.32,.85,.77,.09)
 for(const man of squad.children[0].children){
   const at=man.getWorldPosition(vector(0,0,0))
   man.position.y+=(height(at.x,at.z)-at.y)/.77
 }
 for(const [k,x,z,s,r] of [['water',-.97,.83,1.83,.11],['fuel',-.51,1.01,1.8,-.1],['ammo',.42,.92,1.9,-.24],['ammo',-.08,1.17,1.44,.03],['fuel',-1.39,.72,1.73,-.3]])add(gear(k,k==='water'?2:3),x,z+.50,s,r)
 add(scatter('palms',3),-3.45,-1.71,2.42,-.4)
 add(scatter('palms',1),2.37,-2.82,3.8,.21)
 add(scatter('palms',2),2.8,-2.08,3.0)
 add(scatter('homes',2),-.52,-6,1.75,.4)
 add(scatter('homes',3),3.27,-4.65,1.91,.31)
 add(scatter('palms',1),.11,-4.34,2.29,-.58)
 add(scatter('rocks',4),1.66,1.98,.54,-.22)
 contact(-.08,.65,.99,.47,-.51)
 contact(1.20,-2.16,.74,.39,-.71)
 contact(-1.57,-.57,.84,.42,-.43)
 contact(1.32,.85,.53,.38,-.2)
 add(scatter('rocks',1),1.40,1.82,.32,.14)
 add(scatter('homes',1),1.34,-3.93,2.1)
 for(let i=0;i<44;i++){
   const x=rnd()*6-3,z=rnd()*5-2.4
   if(Math.abs(x)<1.85&&z<2.02)continue
   add(scatter('rocks',i),x,z,.23+rnd()*.48,rnd()*6)
 }
}
function plane(x,y,z,s,yaw,bank){
 const row={kind:'air',side:'cw',variant:'single',metrics:[{},{},{},{}]}
 const obj=serviceModel(row).children[0]
 const group=new T.Group();group.add(obj)
 for(const part of obj.children)if(part.isMesh&&part.position.y<.16)part.visible=false
 obj.position.set(0,-.31,0);obj.rotation.y=0
 group.rotation.x=bank
 add(group,x,z,s,yaw,y-h(x,z))
 group.rotation.order='YXZ'
}
function airSea(){
 convoy('ship',2.05,-.98,1.95,-.25,'battleship')
 convoy('merchant',-2.74,-2.15,1.41,-.22,'ammo','axis')
 convoy('ship',2.69,1.92,1.13,-.22,'destroyer')
 plane(-.68,1.35,2.41,1.62,-.57,.38)
 plane(-2.70,1.15,1.58,.78,-.57,.35)
}
function titles(){
 if(chapter===1)compass()
 const top=document.createElement('div')
 top.style.cssText='position:absolute;inset:0;background:linear-gradient(160deg,#091927cc,transparent 41%),radial-gradient(ellipse closest-corner at center,transparent 61%,#0e1d2a17 100%);color:#fff6df;text-shadow:0 3px 9px #11202bc9'
 const [no,name]=[null,['I','The Coast Road'],['II','The Desert Column'],['III','Over the Mediterranean']][chapter]
 top.innerHTML='<div style="position:absolute;top:83px;left:102px"><div style="font:600 30px Georgia;letter-spacing:9px;display:flex;align-items:center;gap:23px;color:#ffdd91">SANDFRONT <i style="width:90px;height:2px;background:#ffdc8a"></i><b>'+no+'</b></div><div style="font:italic 74px Georgia;letter-spacing:-2.2px;margin-top:9px">'+name+'</div></div>'
 ink.append(top)
 if(chapter===1)for(const id of ['bardia','sollum','fort-capuzzo','sidi-omar','bir-el-menastir']){
   const place=locations.places.find(p=>p.id===id)
   if(!place)continue
   const {x,z}=cells.get(place.hex)
   const pt=vector(x,height(x,z)+.94,z).project(cam)
   const label=document.createElement('div')
   label.style.cssText='position:absolute;transform:translate(-50%,-100%);color:#fff6d9;font:600 34px Georgia;white-space:nowrap;text-shadow:0 3px 5px #281906;-webkit-text-stroke:6px #2a221a;paint-order:stroke fill'
   const [mx,my]=({'fort-capuzzo':[-193,23],'sollum':[75,-4],'bardia':[48,-6]})[id]||[0,0];label.style.left=W*(pt.x+1)/2+mx+'px';label.style.top=H*(1-pt.y)/2+my+'px';label.textContent=place.name;ink.append(label)
 }
}
function contact(x,z,w,l,ang){
 const p=[],rgba=[],indices=[]
 for(let i=0;i<=18;i++)for(let j=0;j<=18;j++){
   const u=i/9-1,v=j/9-1,dx=x+u*w*Math.cos(ang)+v*l*Math.sin(ang),dz=z-u*w*Math.sin(ang)+v*l*Math.cos(ang)
   p.push(cx+dx,h(dx,dz)+.003,cz+dz)
   const a=.64*Math.max(0,1-u**4-v**4)**1.65
   rgba.push(.043,.021,.016,a)
   const k=i*19+j
   if(i*j>0)indices.push(k,k-1,k-19,k-1,k-20,k-19)
 }
 const geom=new T.BufferGeometry()
 geom.setAttribute('position',new T.Float32BufferAttribute(p,3))
 geom.setAttribute('color',new T.Float32BufferAttribute(rgba,4));geom.setIndex(indices)
 propGroup.add(new T.Mesh(geom,new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide,transparent:true,depthWrite:false})))
}
window.postcard=async i=>{
 setup(i);terrain()
 if(i===1)map()
 if(i===2)camp()
 if(i===3)airSea()
 renderer.render(scene,cam)
 titles();await document.fonts.ready
}

function wake(x,z,k,yaw){
 const p=[]
 function vert(u,v){
   p.push(cx+sign*(x+k*(u*Math.cos(yaw)+v*Math.sin(yaw))),-.090,cz+sign*(z+k*(v*Math.cos(yaw)-u*Math.sin(yaw))))
 }
 for(const side of [-1,1])for(let n=0;n<1150;n++){
   const t=rnd()**1.47,u=.78-2.93*t
   let v=side*(.032+.19*(1-Math.exp(-t*21))+.33*t+(rnd()-.48)*(.049+.16*t))
   if(u<-.44&&rnd()<.51)v*=rnd()*.74
   const scale=(.005+.031*rnd())*(1.05-t*.62)
   vert(u-scale,v);vert(u,v+scale*.42);vert(u+scale*2,v);vert(u-scale,v);vert(u,v-scale*.49);vert(u+scale*2,v)
 }
 const geo=new T.BufferGeometry()
 geo.setAttribute('position',new T.Float32BufferAttribute(p,3))
 propGroup.add(new T.Mesh(geo,new T.MeshBasicMaterial({color:0xd5fffa,side:T.DoubleSide,transparent:true,opacity:.62,depthWrite:false})))
}
function compass(){
 const overlay=document.createElement('canvas');overlay.width=W;overlay.height=H
 overlay.style.cssText='position:absolute;inset:0;'
 const c=overlay.getContext('2d')
 const project=(x,z)=>{
   const v=vector(x,height(x,z)+.006,z).project(cam)
   return [(1+v.x)*W/2,(1-v.y)*H/2]
 }
 c.lineWidth=1.1;c.strokeStyle='#763d133b'
 for(const t of cells.values()){
   const [dx,dz]=hexPos(t.hex)
   if(Math.abs(dx)>13||Math.abs(dz)>12||t.terrain==='sea')continue
   c.beginPath()
   for(let i=0;i<=6;i++){
     const a=pi*(i/3-1/6)
     c.lineTo(...project(t.x+Math.cos(a),t.z+Math.sin(a)))
   }
   c.stroke()
 }
 c.translate(W-201,195);c.strokeStyle='#ffdf97';c.fillStyle='#ffe8ae';c.lineWidth=2
 for(const r of [58,72,76]){c.beginPath();c.arc(0,0,r,0,2*pi);c.stroke()}
 for(let i=0;i<48;i++){
  c.beginPath();c.moveTo(0,-70);c.lineTo(0,-(i%3===0?60:65));c.stroke();c.rotate(pi/24)
 }
 for(let i=0;i<8;i++){
  const len=i%2===0?90:52
  c.beginPath();c.moveTo(0,-len);c.lineTo(12,0);c.lineTo(-12,0);c.closePath();c.fillStyle='#183551';c.fill();c.stroke()
  c.beginPath();c.moveTo(0,-len);c.lineTo(12,0);c.lineTo(0,0);c.fillStyle='#ffde93';c.fill();c.rotate(pi/4)
 }
 c.beginPath();c.arc(0,0,7,0,2*pi);c.fill()
 c.font='bold 27px Georgia';c.textAlign='center';c.fillText('N',0,-99)
 ink.append(overlay)
}
