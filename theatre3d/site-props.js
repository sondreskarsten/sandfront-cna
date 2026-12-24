import * as T from 'three'

// Inset scenery, in hex radii. The scene batches the opaque, flat-colored
// meshes. Keep the roots below y=0 and vary the structures in local space.
const ivory=0xfff2ce,limestone=0xe8c28a,clay=0xb75433,ochre=0xf3ab35
const timber=0x633823,cedar=0xac6234,ink=0x223a43,brass=0xe7a632
const jade=0x12817e,red=0xcc3b27,leaf=0x478734,olive=0x8ea93e
const cloth=[red,jade,ochre,0x345786]
const geometry=new Map(),materials=new Map()
function shape(key,create){
  if(!geometry.has(key))geometry.set(key,create())
  return geometry.get(key)
}
function part(g,geo,c,x,y,z,w,h,d){
  if(!materials.has(c))materials.set(c,new T.MeshStandardMaterial({color:c,flatShading:true,roughness:.94,side:T.DoubleSide}))
  const m=new T.Mesh(geo,materials.get(c))
  m.position.set(x,y,z)
  m.scale.set(w,h,d)
  m.castShadow=m.receiveShadow=true
  g.add(m)
  return m
}
function block(g,c,x,y,z,w,h,d){
  return part(g,shape('block',()=>new T.BoxGeometry()),c,x,y,z,w,h,d)
}
function drum(g,c,x,y,z,r,h,top=1,sides=8){
  return part(g,shape('d'+sides+'/'+top,()=>new T.CylinderGeometry(top,1,1,sides)),c,x,y,z,r,h,r)
}
function cap(g,c,x,y,z,r,h){
  return part(g,shape('cap',()=>new T.SphereGeometry(1,8,3,0,2*Math.PI,0,Math.PI/2)),c,x,y,z,r,h,r)
}
function facets(xyz,indices){
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.Float32BufferAttribute(xyz,3))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  return geo
}
function palm(g,x,z,h,n){
  const lean=n%2?.019:-.019
  block(g,timber,x-lean/2,h/2-.013,z,.022,h+.026,.022).rotation.z=-lean/h
  const blade=shape('blade',()=>facets(
    [0,0,0,.38,.29,-.18,.4,.4,0,.38,.29,.18,1,-.17,0],
    [0,1,2,0,2,3,2,1,4,3,2,4]))
  for(let i=0;i<8;i++){
    const r=h*(i%2?.43:.58)
    const frond=part(g,blade,[leaf,olive,0x327144,0xa2bb42][i%4],x,h,z,r,r,r)
    frond.rotation.order='YXZ'
    frond.rotation.y=i*2.4+n*.63
    frond.rotation.z=i%2?.39:-.12
  }
}
function canopy(g,x,z,w,h,c){
  // Each fabric strip has a central ridge, angled fall and hanging valance.
  const fold=shape('fold',()=>facets(
    [-.5,-.17,-.38,.5,-.17,-.38,-.5,0,0,.5,0,0,-.5,-.18,.62,.5,-.18,.62,
      -.5,-.37,.62,.5,-.37,.62,0,-.44,.62],
    [0,2,1,1,2,3,2,4,3,3,4,5,4,6,8,4,8,5,5,8,7]))
  for(let i=-2;i<=2;i++)part(g,fold,i%2?ivory:c,x+i*w/5,h,z,w/5,w*.54,w*.67)
  for(const sign of [-1,1])block(g,timber,x+sign*w*.41,h/2-.016,z,.014,h+.024,.014)
  block(g,cedar,x,.034,z+w*.25,w*.86,.086,w*.19)
  block(g,limestone,x,.081,z+w*.25,w*.95,.012,w*.23)
  for(let i=-1;i<=1;i++)block(g,[red,olive,ochre][i+1],x+i*w*.26,.097,z+w*.25,w*.22,.025,w*.14)
}
function market(g,n){
  block(g,0xc78147,0,-.012,0,.496,.05,.39)
  canopy(g,-.117,-.082,.266,.213,cloth[n])
  canopy(g,.129,-.05,.207,.161+.012*(n%2),cloth[(n+1)%4])
  canopy(g,n%2?.082:-.068,.115,.238,.144,cloth[(n+3)%4])
}
function minaret(g,n){
  const c=[jade,0x176581,clay,0x37987b][n],h=.313+.012*n
  block(g,limestone,0,.021,0,.446,.102,.422)
  block(g,ivory,.045,.114,-.04,.31,.147,.299)
  block(g,c,.045,.19,-.04,.323,.018,.311)
  cap(g,ivory,.058,.197,-.04,.139,.102)
  for(const i of [-1,0,1])block(g,ink,.068+i*.084,.108,.111,.041,.072,.012)
  const x=-.122,z=.093
  drum(g,ivory,x,h*.5,z,.082,h,.75)
  drum(g,clay,x,h-.028,z,.069,.021)
  drum(g,limestone,x,h,z,.069,.038,1.46)
  drum(g,c,x,h+.027,z,.102,.018)
  drum(g,ivory,x,h+.092,z,.052,.118,.85)
  for(let i=0;i<4;i++){
    const a=i*Math.PI/2
    block(g,ink,x+.044*Math.sin(a),h+.097,z+.044*Math.cos(a),.026,.056,.012).rotation.y=a
  }
  drum(g,brass,x,h+.151,z,.064,.014)
  cap(g,c,x,h+.157,z,.061,.073)
  drum(g,brass,x,h+.24,z,.016,.066,.12,5)
}
function jetty(g,n){
  block(g,timber,0,.005,0,.484,.07,.264)
  for(let i=-4;i<=4;i++)block(g,i%2?0xd19255:0xc17b43,i*.054,.049,0,.051,.027,.301)
  for(const x of [-.235,.235])for(const z of [-.14,.14]){
    drum(g,timber,x,.032,z,.027,.158,1,6)
    drum(g,limestone,x,.094,z,.029,.018,1,6)
  }
  // Strapped freight, twin mooring bitts and a coil of hawser.
  const sign=n%2?1:-1
  for(let j=0;j<3;j++){
    const x=sign*(j===2?.049:.141),z=j===1?.056:-.056,h=.076+.018*((n+j)%3)
    block(g,[ochre,clay,0x267f80][j],x,.062+h/2,z,.086,h,.098)
    block(g,timber,x,.063+h/2,z,.013,h+.005,.102)
  }
  block(g,ink,-sign*.145,.073,-.066,.107,.027,.069)
  for(const x of [-.029,.029])drum(g,ink,-sign*.145+x,.11,-.066,.014,.059,1.55,6)
  part(g,shape('coil',()=>new T.TorusGeometry(1,.24,4,9)),limestone,-sign*.12,.076,.068,.045,.045,.045).rotation.x=Math.PI/2
}
function spring(g,n){
  // Uneven concentric banks frame a turquoise pool with a deep blue center.
  const stages=[[0x789737,.309,-.013,.065],[0xb8bf55,.271,.021,.029],
    [0x4cd3c0,.233,.034,.021],[0x1389b2,.163,.044,.009]]
  for(const [i,[c,r,y,h]] of stages.entries()){
    const ring=drum(g,c,.009*i,y,.008*i,r,h,.95,11)
    ring.scale.z*=.70+.025*(n%2)
    ring.rotation.y=(n-1.5)*.07+i*.105
  }
  palm(g,-.156,-.08,.25+.014*n,n)
  palm(g,.007,-.153,.168,n+1)
  block(g,0xc8fce0,.078,.051,.064,.096,.005,.011).rotation.y=.19
  for(let i=0;i<3;i++)cap(g,i%2?olive:leaf,.15+i*.036,.02,-.111+i*.038,.045,.043+i*.012)
}
function cistern(g,n){
  drum(g,0xc28f58,0,-.008,0,.305,.062,.93,10)
  drum(g,limestone,0,.057,0,.138,.112,.98,10)
  drum(g,ivory,0,.118,0,.15,.032,1,10)
  drum(g,ink,0,.135,0,.104,.006,1,10)
  drum(g,0x218e9d,0,.139,0,.076,.004,1,9)
  for(const x of [-.175,.175])block(g,timber,x,.137,0,.033,.305,.04)
  block(g,cedar,0,.293,0,.434,.039,.042)
  const x=(n-1.5)*.032
  drum(g,brass,x,.275,0,.036,.052,1,7).rotation.x=Math.PI/2
  block(g,timber,x,.235,.037,.009,.092,.009)
  drum(g,clay,x,.184,.037,.034,.059,1.26,7)
  drum(g,limestone,x,.212,.037,.045,.012,1,7)
  cap(g,olive,-.183,.016,-.102,.068,.07)
  cap(g,leaf,-.129,.016,-.161,.046,.052)
}
function beacon(g,n){
  const signal=0xec402d
  // Broken, opposing white ripples mark the waterline.
  const arc=shape('wake',()=>new T.TorusGeometry(1,.038,3,8,1.91))
  for(let i=0;i<2;i++){
    const m=part(g,arc,0xb3f5ed,0,.009,0,.294,.228,.094)
    m.rotation.set(Math.PI/2,0,Math.PI*i+.18*n)
  }
  drum(g,ink,0,-.002,0,.122,.084,1.36,10)
  drum(g,signal,0,.069,0,.167,.082,.59,10)
  drum(g,ivory,0,.131,0,.098,.045,.78)
  drum(g,signal,0,.174,0,.077,.048,.7)
  const h=.26+.018*n
  for(const x of [-.038,.038])block(g,ink,x,(h+.19)/2,0,.015,h-.18,.019)
  drum(g,signal,0,h,0,.073,.022)
  drum(g,0xffdf62,0,h+.038,0,.042,.059)
  drum(g,signal,0,h+.086,0,.067,.043,.23)
}
function villa(g,n){
  const door=[jade,0x295586,clay,0x227660][n]
  block(g,0xc9894b,0,-.004,0,.459,.075,.427)
  for(const [x,z,w,d,h] of [[-.127,-.016,.171,.342,.18],[.075,-.12,.246,.135,.139],[.161,.038,.109,.204,.09]]){
    const top=h+(n%2?.033:0)
    block(g,ivory,x,top/2,z,w,top,d)
    block(g,limestone,x,top+.011,z,w+.008,.023,d+.008)
    block(g,0xc5814a,x,top+.023,z,w-.037,.005,d-.037)
    block(g,door,x,.069,z+d/2,.05,.083,.012)
  }
  block(g,ivory,0,.051,.17,.419,.091,.043)
  block(g,door,-.087,.059,.194,.067,.087,.012)
  block(g,clay,-.087,.107,.184,.1,.018,.058)
  palm(g,.039,.012,.19+n*.013,n)
}
const models={market,minaret,jetty,spring,cistern,beacon,villa}
export function siteProp(kind,n=0){
  const group=new T.Group()
  models[kind](group,n)
  return group
}
