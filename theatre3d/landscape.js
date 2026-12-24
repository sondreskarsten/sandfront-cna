import * as T from 'three'
import relief from './elevation.js'
import hexData from '../vendor/cna/data/map/hexes.json' with {type:'json'}
import {paintRoutes,paintModifiers} from './ground-modifiers.js'
// Optional cell-local decoration. A pool is drawn only if explicitly
// recorded. The existing route network retains its original Path2D geometry.
const modifiers=new Map(hexData.hexes.filter(h=>h.modifiers||h.lake===true)
  .map(h=>[h.id,{lake:h.lake===true,...h.modifiers}]))
// Regional relief fitted to mainland landmarks. The simulator owns the
// board. Only the display sampler sees the elevation values.
const dem=atob(relief)
function metres(x,z){
  const sx=Math.min(1166,Math.max(0,x*4)),sz=Math.min(382,Math.max(0,z*4))
  const i=Math.floor(sx),j=Math.floor(sz),p=i+1168*j
  const u=smooth(sx-i),v=smooth(sz-j)
  return 5*blend(blend(dem.charCodeAt(p),dem.charCodeAt(p+1),u),blend(dem.charCodeAt(p+1168),dem.charCodeAt(p+1169),u),v)-160
}

// All positions are in the map's original coordinate frame, in units of one
// hex radius. A continuous surface is reconstructed for display only.
const clamp=t=>Math.max(0,Math.min(1,t))
const smooth=t=>t*t*(3-2*t)
const blend=(a,b,t)=>a+(b-a)*t
const field=new Float32Array(256*256)
let seed=74
for(let i=0;i<field.length;i++)field[i]=(seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296
export function noise(x,z){
  const a=Math.floor(x),b=Math.floor(z),u=smooth(x-a),v=smooth(z-b)
  const p=a&255,q=(a+1)&255,j=(b&255)*256,k=((b+1)&255)*256
  return blend(blend(field[p+j],field[q+j],u),blend(field[p+k],field[q+k],u),v)
}
const W=1580,H=510,S=5,off=5
const channels=()=>new Float32Array(W*H)
// A rim path ends on the board's boundary. Reflect its midpoint to obtain
// the direction only. This supplies no new cell or traversable connection.
function endpoints(cells,p){
  const a=cells.get(p.dataset.a),b=cells.get(p.dataset.b)
  if(b||!a)return [a,b]
  const [x1,y1,x2,y2]=p.getAttribute('d').match(/-?[\d.]+/g).map(Number)
  return [a,{x:(x1+x2)/20-a.x,z:(y1+y2)/20-a.z}]
}
export function layers(cells,svg){
  const total=channels(),land=channels(),rock=channels(),sand=channels(),green=channels(),salt=channels(),rise=channels(),built=channels(),depth=channels()
  const crops=channels(),marshes=channels()
  const layers=[rock,sand,green,salt,crops,marshes]
  // Radial blending through neighboring cells removes the hexagonal outlines
  // from the ground. Coast cells receive the same weight as inland ones.
  for(const a of cells.values()){
    const {x,z,terrain:t,place}=a
    const wet=t==='sea',town=place==='major-city'||place==='village'
    const r=t==='mountain'?1:t==='rough'?.54:t==='gravel'?.16:0
    const g=t==='heavy-vegetation'?1:t==='delta'?.92:t==='swamp'?.76:place==='oasis'?.81:place==='bir'?.32:0
    const d=t==='desert'?1:t==='clear'?.14:0
    const cx=(x+off)*S,cz=(z+off)*S
    for(let j=Math.floor(cz-9);j<=cz+9;j++)for(let i=Math.floor(cx-9);i<=cx+9;i++){
      const dd=((i-cx)**2+(j-cz)**2)/(S*S),n=j*W+i
      if(dd>=3.24)continue
      const k=(1-dd/3.24)**3
      total[n]+=k
      if(wet)continue
      land[n]+=k;rock[n]+=r*k;sand[n]+=d*k;green[n]+=g*k
      if(t==='delta')crops[n]+=k
      if(t==='swamp')marshes[n]+=k
      if(t==='salt-marsh')salt[n]+=k
      if(town)built[n]=Math.max(built[n],clamp((1.4-dd)*.96))
    }
  }
  for(let n=0;n<land.length;n++){
    if(land[n])for(const a of layers)a[n]/=land[n]
    land[n]/=Math.max(.77,total[n])
  }
  for(const e of svg.querySelectorAll('.base path:is(.escarpment,.slope,.ridge)')){
    const [a,b]=endpoints(cells,e)
    if(!a||!b)continue
    let dx=(b.x-a.x)/Math.sqrt(3),dz=(b.z-a.z)/Math.sqrt(3)
    if(e.dataset.up===a.hex){dx=-dx;dz=-dz}
    const x=(a.x+b.x)/2,z=(a.z+b.z)/2,cliff=e.classList.contains('escarpment')
    const weight=cliff?1:e.classList.contains('ridge')?.58:.34
    for(let j=Math.floor((z+off-1.6)*S);j<=(z+off+1.6)*S;j++)for(let i=Math.floor((x+off-1.6)*S);i<=(x+off+1.6)*S;i++){
      const n=j*W+i,u=i/S-off-x,v=j/S-off-z
      const axial=u*dx+v*dz,radial=Math.max(0,Math.abs(u*dz-v*dx)-.44)
      const d=axial-(e.dataset.up?.19:0)
      const k=weight*Math.exp(-radial*radial*6-d*d*(d<0?14:3))
      rise[n]=Math.max(rise[n],k)
    }
  }
  // A distance field grades sandbars and shallow water into open sea.
  for(let i=0;i<depth.length;i++)depth[i]=land[i]>=.5?0:64
  for(const step of [1,-1]){
    let i=step===1?W+1:depth.length-W-2
    for(;i>=W+1&&i<depth.length-W-1;i+=step)
      depth[i]=Math.min(depth[i],depth[i-step]+1,depth[i-step*W]+1,depth[i-step*(W+1)]+1.414,depth[i-step*(W-1)]+1.414)
  }
  return {land,rock,sand,green,salt,rise,built,depth,crops,marshes,
    south:cells.get('C0101').z,west:cells.get('A2801').x,east:cells.get('E4033').x,
    westCoast:cells.get('A2801').z,eastCoast:cells.get('E4033').z}
}
export function surface(atlas){
  const {land,rock,sand,green,salt,rise,built,depth,crops,marshes}=atlas
  function sample(x,z,out,n=0){
    const broad=noise(x*.47,z*.47),detail=noise(x*2.3,z*2.3),small=noise(x*8,z*8)
    const wx=x+(broad-.5)*.68+(detail-.5)*.31+(small-.5)*.114
    const wz=z+(noise(z*.55,x*.55)-.5)*.68+(noise(z*2,x*2)-.5)*.34+(noise(z*7,x*7)-.5)*.13
    // Extend inland at the south, west and east limits, never over
    // the Malta inset. No gameplay cells exist in the continuation.
    const edgeX=wz>atlas.westCoast-.6?Math.max(atlas.west,wx):wx
    const sampleX=wz>atlas.eastCoast-.7?Math.min(atlas.east,edgeX):edgeX
    const outside=clamp(Math.max(0,wz-atlas.south,Math.abs(wx-sampleX))*.65)
    const ax=(sampleX+off)*S,az=(Math.min(wz,atlas.south)+off)*S,i=Math.floor(ax),j=Math.floor(az),u=ax-i,v=az-j
    const p=i+j*W
    if(i<0||j<0||i>=W-1||j>=H-1){
      if(out){out[n]=-4;out[n+1]=out[n+2]=out[n+3]=out[n+4]=out[n+5]=0}
      return -.098
    }
    function read(arr){
      return blend(blend(arr[p],arr[p+1],u),blend(arr[p+W],arr[p+W+1],u),v)
    }
    const coast=blend(read(land),1,outside)-.5
    if(coast<0){
      if(out){
        out[n]=coast*1.1-read(depth)*.08
        out[n+1]=out[n+2]=out[n+3]=out[n+4]=out[n+5]=0
      }
      return -.098
    }
    const esc=read(rise)*(1-outside),dry=blend(read(sand),.79,outside),plant=read(green)*(1-outside),marsh=read(salt)*(1-outside)
    const ridge=read(rock)*(1-outside),peak=clamp(ridge+.77*esc)
    const hill=noise(wx*.92,wz*.92)
    const cliff=Math.abs(detail-.52)*1.6+Math.abs(small-.53)*.51
    const sandX=(x*.49+z*.91)*5+hill*3.8+broad*9+detail*.3
    const wind=Math.pow(.5+.5*Math.sin(sandX),2.4)
    const desert=clamp(dry+(.9-broad)*.28+.36*hill-.19)
    const plain=.042+broad*.128+hill*.05+detail*.019+small*.006
    const mountains=ridge*(.18+.56*hill+.141*detail+.065*small-.185*cliff)+esc*(.245+.19*hill+.13*detail+.062*small)
    const m=metres(x,z)
    const regional=clamp(m/800)
    const upland=clamp((m-120)/400)*clamp((24-z)/12)*clamp((x-42)/12)*clamp((109-x)/12)
    const shape=plain+.28*regional+.00033*Math.min(m,0)+mountains+wind*(.019+.146*desert)*(1-peak)
    const waterline=smooth(clamp(coast*2.4))
    let y=-.098+waterline*(.058+shape*(1-.48*plant-.59*marsh))
    y=blend(y,.055,read(built)*(1-outside)*.91*waterline)
    if(out){
      out[n]=coast;out[n+1]=peak;out[n+2]=desert;out[n+3]=Math.max(plant,upland*.67)
      out[n+4]=marsh;out[n+5]=wind;out[n+6]=read(crops);out[n+7]=read(marshes)
    }
    return y
  }
  return sample
}

// Geometry uses a regular world-space lattice independent of hex boundaries.
// Extra border vertices make normals agree at the edges of cached patches.
function patch(f,x,z,res,mat){
  const count=res*4,cols=count+3,size=cols*cols
  const xyz=new Float32Array(size*3),env=new Float32Array(size*8),indices=[]
  for(let j=-1;j<=count+1;j++)for(let i=-1;i<=count+1;i++){
    const id=(j+1)*cols+i+1,wx=x+i/res,wz=z+j/res
    xyz[id*3]=wx;xyz[id*3+1]=f(wx,wz,env,id*8);xyz[id*3+2]=wz
    if(i<=count&&j<=count)indices.push(id,id+cols,id+1,id+1,id+cols,id+cols+1)
  }
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.BufferAttribute(xyz,3))
  const fields=new T.InterleavedBuffer(env,8)
  geo.setAttribute('habitat',new T.InterleavedBufferAttribute(fields,4,0))
  geo.setAttribute('wind',new T.InterleavedBufferAttribute(fields,4,4))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  const inner=[]
  for(let j=0;j<count;j++)for(let i=0;i<count;i++){
    const id=(j+1)*cols+i+1
    inner.push(id,id+cols,id+1,id+1,id+cols,id+cols+1)
  }
  geo.setIndex(inner)
  const mesh=new T.Mesh(geo,mat)
  mesh.receiveShadow=true;mesh.castShadow=true
  return mesh
}


// Project transport ink in world coordinates so it bends with the land.
export function paintRoads(svg,cells){
  const paths=[],nodes=new Map(),flows=[]
  const point=(x,z,kind)=>{
    const k=(kind==='wadi'?'g':'r')+Math.round(x*100)+'/'+Math.round(z*100)
    if(!nodes.has(k))nodes.set(k,{x,z,arms:[]})
    return nodes.get(k)
  }
  const segments=[...svg.querySelectorAll('.base .hexside')]
  const routeTypes=['road','track','railroad','unfinished-railroad','unfinished-road']
  // Lateral separation only inside the stroke. Keep both ends of each
  // original route at their exact source positions.
  const corridors=new Map(),keys=new Map()
  for(const p of segments){
    const kind=p.classList[1]
    if(!routeTypes.includes(kind))continue
    const [a,b]=endpoints(cells,p)
    if(!a||!b)continue
    const k=Math.round((a.x+b.x)*100)+'/'+Math.round((a.z+b.z)*100)
    if(!corridors.has(k))corridors.set(k,[])
    const route=corridors.get(k)
    if(!route.includes(kind))route.push(kind)
    keys.set(p,route)
  }
  for(const p of segments){
    const [a,b]=endpoints(cells,p)
    if(!a||!b)continue
    const kind=p.classList[1],river=kind.includes('river')||kind==='wadi'
    if(!river&&!routeTypes.includes(kind))continue
    const x=(a.x+b.x)/2,z=(a.z+b.z)/2,dx=(b.x-a.x)/2,dz=(b.z-a.z)/2
    const d=new Path2D()
    if(river){
      const u=dz/Math.sqrt(3),v=-dx/Math.sqrt(3)
      const start=point(x-u,z-v,kind),end=point(x+u,z+v,kind)
      start.arms.push(end);end.arms.push(start)
      flows.push({start,end,x,z,kind})
      continue
    }else{
      const corridor=keys.get(p)
      const offset=corridor.indexOf(kind)-(corridor.length-1)/2
      const curve=corridor.length>1?offset*.30*Math.sign(dx||dz):(noise(x*4,z*4)-.5)*(kind==='track'?.56:kind.includes('railroad')?.08:.22)
      d.moveTo(a.x,a.z)
      if(!p.dataset.b)d.lineTo(x,z)
      else d.bezierCurveTo(x-dx*.43+dz*curve,z-dz*.43-dx*curve,x+dx*.4-dz*curve*.5,z+dz*.4+dx*curve*.5,b.x,b.z)
    }
    paths.push({x,z,kind,d})
  }
  // Smooth the visual river across shared bends without changing the
  // sequence of crossings. A confluence remains a common endpoint.
  function offset(n,other){
    const pair=n.arms.length===2
    const next=pair?n.arms.find(w=>w!==other):null
    const x=n.x+(noise(n.x,n.z)-.5)*.2+(next?(other.x+next.x-2*n.x)*.255:0)
    const z=n.z+(noise(n.z,n.x)-.5)*.2+(next?(other.z+next.z-2*n.z)*.255:0)
    const prev=next||n
    return {x,z,a:x+(other.x-prev.x)*(next?.175:.33),b:z+(other.z-prev.z)*(next?.175:.33)}
  }
  for(const {start,end,x,z,kind} of flows){
    const a=offset(start,end),b=offset(end,start),d=new Path2D()
    d.moveTo(a.x,a.z);d.bezierCurveTo(a.a,a.b,b.a,b.b,b.x,b.z)
    paths.push({x,z,kind,d})
  }
  const image=document.createElement('canvas'),ctx=image.getContext('2d')
  const texture=new T.CanvasTexture(image)
  texture.minFilter=T.LinearFilter;texture.generateMipmaps=false
  const region=new T.Vector4()
  let key=''
  function draw(cx,cz,w,h,quality,atlas=false){
    const scale=atlas?quality:Math.max(16,Math.min(quality,128,3900/(w+4),3900/(h+4)))
    const id=[cx,cz,w,h,scale].join('/')
    if(key===id)return
    key=id
    const W=w+4,H=h+4
    region.set(cx-W/2,cz-H/2,W,H)
    const iw=Math.round(W*scale),ih=Math.round(H*scale)
    if(image.width!==iw||image.height!==ih){texture.dispose();image.width=iw;image.height=ih}
    ctx.resetTransform();ctx.clearRect(0,0,iw,ih)
    ctx.scale(iw/W,ih/H);ctx.translate(-region.x,-region.y)
    ctx.lineCap='round';ctx.lineJoin='round'
    paintModifiers(ctx,modifiers,cells,cx,cz,w,h)
    const ls=paths.filter(p=>Math.abs(p.x-cx)<W/2+1&&Math.abs(p.z-cz)<H/2+1)
    for(const [type,width,color,dash=[]] of [
      ['wadi',.05,'#785d3a77'],['wadi',.024,'#c2aa80ba'],
      ['major-river',.22,'#799069'],['minor-river',.12,'#799069'],
      ['major-river',.145,'#327989'],['minor-river',.076,'#448587'],
    ]){
      ctx.lineWidth=width*(atlas?1.4:1)
      ctx.strokeStyle=color;ctx.setLineDash(dash)
      for(const p of ls)if(type===p.kind)ctx.stroke(p.d)
    }
    paintRoutes(ctx,ls,scale)
    texture.needsUpdate=true
  }
  return {draw,texture,region}
}
const header=`
varying vec4 sfHabitat;
varying vec4 sfWind;
varying vec3 sfWorld;
varying vec3 sfSlope;
`
const fragment=`
uniform sampler2D sfNoise;
uniform sampler2D sfRoads;
uniform vec4 sfBounds;
float sfN(vec2 p){return texture2D(sfNoise,(p+.5)/256.).r;}
float sfF(vec2 p){
  mat2 R=mat2(1.62,-1.21,1.21,1.62);
  float a=sfN(p)*.51;p=R*p;
  a+=sfN(p)*.26;p=R*p;
  a+=sfN(p)*.15;p=R*p;
  return a+sfN(p)*.08;
}
vec3 sfAlbedo(){
  vec2 p=sfWorld.xz;
  float shore=sfHabitat.x;
  float clouds=sfF(p*.78), grain=sfF(p*24.), pebbles=sfN(p*79.);
  float landMask=shore+(grain-.5)*.12+(pebbles-.5)*.037;
  vec3 result=vec3(0.);
  if(landMask<0.){
    // Submerged shelves vary in extent independently of the actual waterline.
    vec2 wave=vec2(p.x-p.y*.26,p.y+p.x*.26)+vec2(clouds*.33,clouds*.43);
    float chop=sfF(wave*vec2(5.,27.));
    float swell=sfF(wave*vec2(1.9,7.));
    float shelf=sfN(p*1.56+vec2(swell,clouds));
    float depth=-landMask*(.67+.70*clouds)+(shelf-.5)*.49+(swell-.5)*.27;
    vec3 sea=mix(vec3(.44,.86,.79),vec3(.025,.69,.73),smoothstep(.01,.55,depth));
    sea=mix(sea,vec3(.026,.43,.645),smoothstep(.39,1.02,depth));
    sea=mix(sea,vec3(.025,.216,.465),smoothstep(.82,2.18,depth));
    sea+=vec3(.044,.159,.162)*(swell-.5)+vec3(.066,.116,.144)*(chop-.5);
    float crest=1.-smoothstep(.014,.103,abs(landMask+.082+(chop-.5)*.128));
    float wake=1.-smoothstep(.007,.058,abs(landMask+.28+(swell-.5)*.39));
    float foam=crest*(.24+.76*smoothstep(.24,.63,swell))+wake*smoothstep(.39,.68,chop);
    float glitter=smoothstep(.674,.83,chop)*smoothstep(.35,.74,swell);
    result=mix(sea,vec3(.95,1.,.98),clamp(foam+.7*glitter,0.,1.));
  }else{
  float rock=sfHabitat.y, dune=sfHabitat.z, plant=sfHabitat.w;
  float salt=sfWind.x;
  float patches=sfF(p*3.1);
  // Relief and instances share the unmodified height sampler. Sunlit caps
  // and cool recesses follow its normals, independent of camera rotation.
  vec3 slope=normalize(sfSlope);
  float face=dot(slope,normalize(vec3(-11.,12.,-5.)));
  float wall=smoothstep(.023,.26,1.-slope.y);
  float stone=smoothstep(.23,.70,rock+.22*wall+(patches-.47)*.74+(grain-.5)*.28);
  float drift=sin((p.x*.48+p.y)*69.+sfN(p*1.42)*12.+clouds*7.);
  float veg=smoothstep(.39,.76,plant*.91+(patches-.32)*.60+(pebbles-.5)*.19);
  float basin=sfF(p*.23);
  vec3 sand=mix(vec3(.748,.443,.231),vec3(.993,.875,.665),smoothstep(.19,.79,clouds*.57+basin*.43));
  sand=mix(sand,vec3(.971,.643,.314),dune*.81);
  sand+=vec3(.10,.095,.064)*(sfWind.y-.35)*(dune+.15);
  sand+=vec3(.032,.028,.018)*drift*(.04+dune*.53);
  float fissure=1.-smoothstep(.006,.077,abs(sfN(p*5.+patches)-.49));
  float ledge=fract(sfWorld.y*6.3+clouds*2.4+patches*.56+grain*.19);
  float lip=smoothstep(.56,.91,ledge)*(1.-smoothstep(.91,1.,ledge));
  vec3 crag=mix(vec3(.452,.326,.292),vec3(.823,.486,.267),smoothstep(.15,.82,face));
  float cap=smoothstep(.33,.76,patches*.62+face*.53-wall*.21+lip*.31);
  crag=mix(crag,vec3(.984,.846,.622),cap);
  crag-=.092*fissure+.093*wall*(1.-smoothstep(.04,.34,ledge));
  // Dry scrub forms broken clumps between the outcrops. Cultivated
  // plots stay on the irrigated ground represented by the green field.
  float brush=patches*.56+clouds*.26+grain*.18+.075*rock-.14*dune;
  float scrub=smoothstep(.527,.663,brush)*(1.-wall)*(1.-salt);
  vec3 sage=mix(vec3(.309,.343,.155),vec3(.698,.657,.333),smoothstep(.38,.71,grain));
  vec3 ground=mix(mix(sand,sage,scrub*.81),crag,stone);
  ground=mix(ground,vec3(.865,.818,.682)+.19*(grain-.51),salt);
  vec2 plots=mat2(.84,.52,-.52,.84)*p*vec2(1.8,2.75)+vec2(clouds*.8,clouds*.52);
  vec2 borders=abs(fract(plots)-.5);
  float hedges=smoothstep(.44,.494,max(borders.x,borders.y));
  float farm=sfN(floor(plots)+vec2(.0));
  vec3 crops=mix(vec3(.16,.347,.166),vec3(.727,.769,.332),farm);
  crops+=.025*sin(plots.y*39.)-hedges*.063;
  vec3 wild=mix(vec3(.247,.327,.115),vec3(.59,.66,.256),smoothstep(.25,.71,patches));
  vec3 wetland=mix(vec3(.18,.44,.376),vec3(.55,.58,.242),smoothstep(.35,.59,patches+grain*.12));
  vec3 pasture=mix(wild,mix(vec3(.25,.342,.11),crops,.79),smoothstep(.17,.78,sfWind.z));
  ground=mix(ground,mix(pasture,wetland,sfWind.w),veg*.91);
  ground+=.113*(patches-.49)+.137*(grain-.5)+.049*(pebbles-.5);
  ground=mix(vec3(.992,.882,.655)+.15*(grain-.5),ground,smoothstep(.0,.25,landMask));
  vec2 uv=(p-sfBounds.xy)/sfBounds.zw;
  vec4 path=texture2D(sfRoads,vec2(uv.x,1.-uv.y));
  result=clamp(mix(ground,path.rgb,path.a*.97),0.,1.);
  }
  return result;
}
`
function material(roads){
  const noiseTexture=new T.DataTexture(Uint8Array.from(field,x=>x*255),256,256,T.RedFormat,T.UnsignedByteType)
  noiseTexture.wrapS=noiseTexture.wrapT=T.RepeatWrapping
  noiseTexture.magFilter=T.LinearFilter;noiseTexture.minFilter=T.LinearMipMapLinearFilter
  noiseTexture.generateMipmaps=true;noiseTexture.needsUpdate=true
  const mat=new T.MeshStandardMaterial({roughness:1})
  mat.onBeforeCompile=s=>{
    s.uniforms.sfRoads={value:roads.texture}
    s.uniforms.sfBounds={value:roads.region}
    s.uniforms.sfNoise={value:noiseTexture}
    s.vertexShader=header+'attribute vec4 habitat; attribute vec4 wind;\n'+s.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\n sfHabitat=habitat;sfWind=wind;sfWorld=position;sfSlope=normal;')
    s.fragmentShader=header+fragment+s.fragmentShader.replace('#include <color_fragment>',
      '#include <color_fragment>\n diffuseColor.rgb=pow(sfAlbedo(),vec3(2.2));')
      // Retain the warm atmospheric falloff inland. Over open water the
      // reflected sky is blue, with much less of the desert dust veil.
      .replace('#include <fog_fragment>',`
        vec3 beforeHaze=gl_FragColor.rgb;
        #include <fog_fragment>
        gl_FragColor.rgb=mix(gl_FragColor.rgb,beforeHaze,.79*smoothstep(0.,.64,-sfHabitat.x));
      `)
  }
  mat.addEventListener('dispose',()=>noiseTexture.dispose())
  return mat
}
export function landscape(scene,cells,svg){
  const atlas=layers(cells,svg),height=surface(atlas)
  const roads=paintRoads(svg,cells),mat=material(roads),cache=new Map()
  let screen=''
  function draw(cx,cz,w,h,scale){
    const serial=[cx,cz,w,h,scale].join('/')
    if(serial===screen)return
    screen=serial
    roads.draw(cx,cz,w,h,scale)
    const res=scale>88?24:scale>43&&w*h<940?16:8
    for(const obj of cache.values())obj.visible=false
    for(let x=Math.floor((cx-w/2-1)/4)*4;x<=cx+w/2+1;x+=4)
      for(let z=Math.floor((cz-h/2-1.5)/4)*4;z<=cz+h/2+1.5;z+=4){
        const k=x+'/'+z+'/'+res
        let obj=cache.get(k)
        if(!obj){obj=patch(height,x,z,res,mat);scene.add(obj)}
        obj.visible=true
        cache.delete(k);cache.set(k,obj)
      }
    for(const [key,obj] of cache){
      if(cache.size<150)break
      if(!obj.visible){scene.remove(obj);obj.geometry.dispose();cache.delete(key)}
    }
  }
  function dispose(){
    for(const obj of cache.values())obj.geometry.dispose()
    roads.texture.dispose();mat.dispose()
  }
  return {draw,height,dispose}
}
