import {landscape} from './landscape.js'
import {stillScene} from './scene-still.js'
import * as T from 'three'
import {army, town, deposit, scatter, fieldwork} from './miniatures.js'
import * as FS from './field-state.js'
import {visibleTransport} from './transport.js'
import {fieldOverlay} from './field-overlay.js'
import {interior} from './interiors.js'
import {siteProp} from './site-props.js'
import {biome} from './biomes.js'
import {supplyStack,levels,gearBand} from './unit-supplies.js'
import {gear,loadout} from './unit-gear.js'
import {serviceModel,serviceModelKey} from './service-models.js'
import {asUnit} from './services.js'
import {fieldBanners} from './field-banners.js'
import {stackBadges} from './stack-badges.js'

// Local coordinates use one map hex radius as the world unit. An orthographic
// projection compensates for pitch so the board plane always lands on the SVG.
const V=T.Vector3
const mat=new T.MeshStandardMaterial({vertexColors:true,roughness:.97,flatShading:true,side:T.DoubleSide})
const mixed=new Map()
function flatten(group){
  if(group.isBufferGeometry)return group
  const pts=[],colors=[],v=new V()
  group.updateMatrixWorld()
  group.traverse(m=>{
    if(!m.isMesh)return
    const geo=m.geometry,p=geo.getAttribute('position'),indices=geo.getIndex(),rgb=m.material.color
    for(let k=0;k<(indices?indices.count:p.count);k++){
      v.fromBufferAttribute(p,indices?indices.getX(k):k).applyMatrix4(m.matrixWorld)
      pts.push(v.x,v.y,v.z);colors.push(rgb.r,rgb.g,rgb.b)
    }
  })
  return mesh(pts,colors)
}
function mesh(p,c){
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(p,3))
  g.setAttribute('color',new T.Float32BufferAttribute(c,3))
  g.computeVertexNormals()
  return g
}
function model(key,fn){
  if(!mixed.has(key))mixed.set(key,flatten(fn()))
  return mixed.get(key)
}
const siteShapes=new Set(['market','minaret','jetty','spring','cistern','beacon','villa'])
const landShapes=new Set(['dune','mesa','shale','salt','reeds','fields','swell'])
const cities=new Set(['port','outpost','capital'])
function asset(kind,n){
  if(siteShapes.has(kind))return siteProp(kind,n)
  if(landShapes.has(kind))return biome(kind,n)
  if(cities.has(kind))return town(kind,[0xb18752,0x9c663e,0xbf9b6b,0xd69d51][n])
  return scatter(kind,n)
}
function readCells(svg){
  const cells=new Map()
  for(const el of svg.querySelectorAll('.base .hexes polygon[data-hex]')){
    const {points}=el,hex=el.dataset.hex
    const x=(points[0].x+points[3].x)/40,z=(points[0].y+points[3].y)/40
    cells.set(hex,{hex,x,z,terrain:[...el.classList].find(s=>s.startsWith('terrain-')).slice(8),seed:cells.size})
    if(!cells.shape)cells.shape=Array.from(points,p=>[p.x/20-x,p.y/20-z])
  }
  for(const p of svg.querySelectorAll('.base .settlement')){
    const a=cells.get(p.dataset.hex);if(a)a.place=[...p.classList].find(x=>x!=='settlement')
  }
  return cells
}
const num=t=>Number(t||0)
const arms=new Map()
function branch(icon){
  if(!arms.size)for(const [graphic,model] of [['guns','guns'],['armor','armor'],['motor','engineer'],['infantry','infantry']]){
    const d=document.createElement('div');d.innerHTML=globalThis.FieldArt.icon(graphic)
    arms.set(d.querySelector('path')?.getAttribute('d'),model)
  }
  return arms.get(icon.querySelector('.silhouette path')?.getAttribute('d'))
}
function projected(t){return t?.textContent?.trim()||''}
function readStack(el){
  const icon=el.querySelector('.counter'),text=s=>projected(icon.querySelector(s))
  if(!icon)return null
  const letter=text('.glyph-text')
  const path=icon.querySelector('.glyph')?.getAttribute('d')||''
  const isAxis=icon.classList.contains('side-axis')
  let kind='infantry'
  if(letter==='HQ'||letter==='C')kind=branch(icon)||'hq'
  else if(letter==='AT'||letter==='AA'||icon.querySelector('circle.glyph'))kind='guns'
  else if(icon.querySelector('ellipse.glyph'))kind='armor'
  else if((path.match(/H/g)||[]).length>1)kind='engineer'
  else if(path&&(path.match(/M/g)||[]).length===1)kind='scout'
  return {kind,hex:el.dataset.hex,color:isAxis?0xb54c2b:0x25689d,side:isAxis?'Axis':'Commonwealth',
    count:num(el.dataset.count),hq:letter==='HQ',name:(text('.abbr')||text('.code')||letter||'Formation')+(letter==='HQ'?' HQ':''),toe:text('.toe'),cpa:text('.cpa'),
    code:text('.code'),markers:[...icon.querySelectorAll('.marker text')].map(projected).join(' '),selected:el.classList.contains('selected')}
}
export function openScene(board,svg,canvas,labels){
  const cells=readCells(svg)
  // Match only the existing support markers at their displayed hex centers.
  // A missing or unfamiliar symbol stays 2D. Never look up hidden cargo.
  const at=(x,y)=>Math.round(x*10)+','+Math.round(y*10)
  const centers=new Map([...cells.values()].map(t=>[at(t.x*20,t.z*20),t.hex]))
  const renderer=new T.WebGLRenderer({canvas,alpha:true,antialias:true,preserveDrawingBuffer:true})
  renderer.setPixelRatio(Math.min(window.devicePixelRatio,1.8))
  renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFSoftShadowMap
  const lens=new T.PerspectiveCamera(30,1,.1,250)
  const overhead=new T.OrthographicCamera(-1,1,1,-1,.01,250)
  const scene=new T.Scene()
  const haze=new T.Fog(0xefd9b2,0,70)
  const daylight=new T.HemisphereLight(0xfffaed,0xbda07e,1.59)
  const sun=new T.DirectionalLight(0xffefd0,2.52)
  sun.castShadow=true;sun.shadow.mapSize.set(2048,2048)
  sun.shadow.bias=-.00023;sun.shadow.normalBias=.009
  scene.add(daylight,sun,sun.target)
  const still=stillScene(renderer,scene,sun,daylight)
  const batches=new Map()
  function put(geo,x,z,scale=1,rotation=0,y=0,cast=true){
    let b=batches.get(geo)
    if(!b){
      b=new T.InstancedMesh(geo,mat,64);b.count=0;b.frustumCulled=false
      b.castShadow=cast;b.receiveShadow=true;scene.add(b);batches.set(geo,b)
    }
    if(b.count===b.instanceMatrix.count){
      const next=new T.InstancedMesh(geo,mat,b.count*2)
      next.castShadow=b.castShadow;next.receiveShadow=true;next.frustumCulled=false
      next.instanceMatrix.array.set(b.instanceMatrix.array);next.count=b.count
      scene.remove(b);b.dispose();b=next;batches.set(geo,b);scene.add(b)
    }
    b.setMatrixAt(b.count++,new T.Matrix4().makeRotationY(rotation).scale(new V(scale,scale,scale)).setPosition(x,y+elevation(x,z),z))
    b.instanceMatrix.needsUpdate=true
  }
  const ground=landscape(scene,cells,svg)
  const elevation=ground.height
  // Coastal hex centres often sit on a road. Position the hull on water
  // near that centre, with its long axis parallel to the local shoreline.
  // This offset belongs only to the miniature. Picking stays at the hex.
  const berths=new Map()
  function berth(t){
    if(berths.has(t.hex))return berths.get(t.hex)
    let best=null
    for(let step=0;step<=28&&!best;step++){
      for(let i=0;i<32;i++){
        const a=(i-8)*Math.PI/16,dx=Math.cos(a),dz=Math.sin(a)
        const x=t.x+dx*step*.09,z=t.z+dz*step*.09
        if(elevation(x,z)!==-.098)continue
        const yaw=step?Math.PI/2-a:.18
        let clear=true
        for(const l of [-.76,-.45,0,.45,.76]){
          for(const b of [-.21,0,.21]){
            const sx=x+l*Math.cos(yaw)+b*Math.sin(yaw),sz=z-l*Math.sin(yaw)+b*Math.cos(yaw)
            if(elevation(sx,sz)!==-.098){clear=false;break}
          }
          if(!clear)break
        }
        if(clear){best={x,z,yaw:yaw+.32};break}
      }
    }
    berths.set(t.hex,best)
    return best
  }
  const ink=labels.getContext('2d')
  let all=[]
  function draw(angle,figures,perspective,dock,service,showFront,showTransit){
    delete svg.stackBadgeAt
    // Camera and the original interactive SVG share the same ground-plane
    // projection. Only the presentation changes. Never derive the next
    // camera from a CSS-transformed bounding box.
    const {width,height,left,top}=board.getBoundingClientRect()
    if(width<2||height<2)return
    const vb=svg.viewBox.baseVal,px=Math.min(width/vb.width,height/vb.height),r=20*px
    const w=width/r,h=height/r,k=renderer.getPixelRatio()
    const cx=(vb.x+vb.width/2)/20,cz=(vb.y+vb.height/2)/20
    const letterScale=Math.max(1.6,k)
    const pitch=angle*Math.PI/180,s=Math.sin(pitch),c=Math.cos(pitch)
    const camera=perspective?lens:overhead
    const distance=perspective?h/(2*Math.tan(Math.PI/12)):70
    const nearHalf=perspective?h/(2*s+c*h/distance):h/2
    const farHalf=perspective?h/(2*s-c*h/distance):h/2
    const depthZ=(nearHalf-farHalf)*.5,span=nearHalf+farHalf
    const breadth=perspective?w*(1+farHalf*c/distance):w
    if(perspective){
      camera.aspect=width/height;camera.far=distance+span+50
      svg.style.transform='matrix3d(1,0,0,0,0,'+s+',0,'+(-c/(distance*r))+',0,0,1,0,0,0,0,1)'
      haze.near=distance*.865;haze.far=distance+.92*span;scene.fog=haze
    }else{
      svg.style.removeProperty('transform')
      camera.left=-w/2;camera.right=w/2;camera.bottom=-h*s/2;camera.top=h*s/2
      scene.fog=null
    }
    camera.position.set(cx,distance*s,cz+distance*c);camera.lookAt(cx,0,cz);camera.updateProjectionMatrix()
    const extent=Math.hypot(span,breadth)/2+1
    const reach=Math.max(1,extent/12)
    sun.position.set(cx-11*reach,12*reach,cz+depthZ-5*reach);sun.target.position.set(cx,0,cz+depthZ)
    Object.assign(sun.shadow.camera,{left:-extent,right:extent,top:extent,bottom:-extent,near:.05,far:95*reach})
    sun.shadow.camera.updateProjectionMatrix()
    if(canvas.width!==Math.floor(width*k)||canvas.height!==Math.floor(height*k)){
      still.reset()
      renderer.setSize(width,height,false)
      labels.width=Math.ceil(width*letterScale);labels.height=Math.ceil(height*letterScale)
    }
    ground.draw(cx,cz+depthZ,breadth,span,perspective?Math.min(78,r*k):r*k)
    ink.setTransform(letterScale,0,0,letterScale,0,0);ink.clearRect(0,0,width,height)
    for(const b of batches.values())b.count=0
    all=[...svg.querySelectorAll('.overlays .stack')].map(el=>{
      const u=readStack(el)
      return u&&supplyStack(el,u,dock.focus)
    }).filter(Boolean)
    // The view names every piece in the hex. Let it choose the model
    // and carry the stack's state, where the counter showed one face.
    const state=FS.field.hexes
    const transport=service.active?null:visibleTransport(board,FS.field.transport)
    for(const u of all){
      const cell=state.get(u.hex)
      if(!cell?.arm||(cell.side==='axis')!==(u.side==='Axis'))continue
      u.cell=cell
      u.kind=cell.arm==='engineer'?'sapper':cell.arm
      if(u.kind==='supply')u.name='Supply'
    }
    dock.show(service.stack||all.find(u=>u.selected))
    const assets=service.mapRows(),hulls=[]
    const field=new Map(all.map(f=>[f.hex,f]))
    for(const ship of svg.querySelectorAll('.overlays .ships .at')){
      const hex=ship.dataset.hex
      if(!field.has(hex))field.set(hex,{kind:'ship',color:0x25689d,hex})
    }
    // A round badge of the board is hidden where a model stands for the
    // same fact. The badge stays in the page and keeps its place.
    const support=new Map(),badges=[],shown=new Set()
    if(figures)for(const mark of svg.querySelectorAll('.overlays g[transform] > circle[r="5.1"]')){
      const matrix=mark.parentElement.transform.baseVal.getItem(0).matrix
      const hex=centers.get(at(matrix.e-8,matrix.f+10))
      const symbol=mark.nextElementSibling?.getAttribute('d')||''
      const kind=symbol.startsWith('M-3-2.6h6')?'depot':symbol.startsWith('M-3.5-2h4')?'engineer':symbol.startsWith('M0-4L.9')?'air':null
      if(hex&&kind)badges.push([hex,mark.parentElement])
      if(hex&&kind&&!field.has(hex))support.set(hex,kind)
    }
    let supportCount=0,works=0,stocks=0
    function visible(t){return t&&Math.abs(t.x-cx)<breadth/2+1.5&&Math.abs(t.z-cz-depthZ)<span/2+1.5}
    for(const t of cells.values()){
      if(!visible(t))continue
      const {x,z,place}=t,u=field.get(t.hex)
      const design=interior(t.hex)
      const busy=service.active?assets.has(t.hex):!!(u||support.has(t.hex))
      const water=design.terrain==='sea'
      for(const {kind,x:dx,z:dz,n,size,angle,anchor} of design.items){
        // Give tall structures a permanent silhouette. Shrink and offset
        // the occupied focal point to leave space for the actual formation.
        const shared=anchor&&busy
        let a=shared?-.29:dx,b=shared?-.26:dz
        if(!anchor&&busy&&Math.hypot(a-.15,b-.15)<.39)continue
        const base=elevation(x+a,z+b)
        if(!anchor&&(water?base>-.05:base<-.024))continue
        const lift=cities.has(kind)?-.039:kind==='swell'?.006:kind==='rocks'?-.017:0
        const scale=size*(shared?.71:busy&&!anchor?.84:1)
        put(model('cell-'+kind+n,()=>asset(kind,n)),x+a,z+b,scale,angle,lift,kind!=='swell')
      }
      if(service.active){
        const row=assets.get(t.hex)
        if(row){
          const key='service-'+serviceModelKey(row)
          const air=row.kind==='air'
          const spot=air?{x:x+(place?.08:0),z:z+(place?.1:0),yaw:-.08}:berth(t)
          if(spot&&!air)hulls.push({row,spot})
          if(spot)put(model(key,()=>serviceModel(row)),spot.x,spot.z,row===service.active?.96:.79,spot.yaw,air?.055:.008)
        }
        continue
      }
      const visual=support.get(t.hex),cell=state.get(t.hex)
      const columns=cell?.trucks?cell.trucks<10?0:cell.trucks<60?1:2:1
      if(visual&&(!place||place==='bir'||place==='oasis')){
        const prop=visual==='depot'?model('support-depot',()=>deposit('depot'))
          :visual==='engineer'?model('lorry'+columns,()=>fieldwork('lorry',columns))
          :model('support-'+visual,()=>army(visual,0x476354,false))
        put(prop,x+(place?.28:0),z+(place?.31:.09),place?.51:.8,.15,.015)
        supportCount++;shown.add(t.hex)
      }
      if(figures&&cell){
        // Fieldworks and stock stand around the formation, never under it.
        // Each is one fixed design; a dummy and a real one look the same.
        // Each kind has its own place on a ring inside the hex, so two
        // works never stand in each other or in the next hex.
        const ox=x+(place?.24:0),oz=z+(place?.26:.09)
        if(cell.fort){put(model('fort'+cell.fort,()=>fieldwork('fort',cell.fort)),ox,oz,place?.8:.95,0,.004);works++}
        if(cell.mine){const owner=cell.mine.side==='axis'?0xc9582f:0x2f7fc2;put(model('mines'+owner,()=>fieldwork('mines',owner)),x-.26,z+.44,.6,.2,.004);works++}
        if(cell.wrecks){put(model('hulk',()=>fieldwork('hulk')),x+.37,z-.4,.46,.6,.004);works++}
        if(cell.broken){put(model('stalled',()=>army('armor',0x6f675c,false)),x+.56,z-.04,.34,1.9,.004);works++}
        if(cell.repair){const major=cell.repair==='major'?1:0;put(model('workshop'+major,()=>fieldwork('workshop',major)),x-.38,z-.4,.56,.1,.004);works++}
        if(cell.cut==='rail'){put(model('railcut',()=>fieldwork('railcut')),x+.26,z+.48,.6,-.3,.004);works++}
        else if(cell.project||cell.cut){put(model('site',()=>fieldwork('site')),x+.26,z+.48,.5,-.3,.004);works++}
        if(cell.prisoners){put(model('pen',()=>fieldwork('pen')),x+.02,z+.56,.5,.3,.004);works++}
        if(r>=26){
          if(cell.dump){
            let i=0
            for(const kind of ['fuel','ammo','stores','water']){
              const band=FS.stockBand(cell.dump[kind])
              put(model('stock-'+kind+band,()=>fieldwork(kind,band)),x-.6+i*.03,z+.28-i*.15,.56,1.3,.004,false)
              i++
            }
            stocks++;shown.add(t.hex)
          }
          if(cell.trucks&&(u||place)&&visual!=='engineer'){put(model('lorry'+columns,()=>fieldwork('lorry',columns)),x+.5,z+.28,.4,2.4,.006);stocks++;shown.add(t.hex)}
          if(cell.air&&visual!=='air'){
            // One, two or three aircraft for a few, some or many on the field.
            const planes=FS.airBand(cell.air)
            for(let i=0;i<planes;i++)put(model('parked',()=>army('air',0x5d6f78,false)),x-.22+i*.22,z-.58+i*.04,.34,.9,.02)
            stocks++;shown.add(t.hex)
          }
        }
      }
      const site=transport?.get(t.hex)
      const loaded=site?.loads.some(q=>q.held>=q.need)
      if(figures&&r>=26&&site){
        // The bearing truck goes with its escort. The parked row stays
        // behind, even on an otherwise unoccupied hex.
        if(site.parked.length){
          const cls=site.heavy?2:site.medium?1:site.light?0:-1
          const lot=cls<0?model('return-post',()=>fieldwork('return-post'))
            :model('lorry'+cls,()=>fieldwork('lorry',cls))
          put(lot,x+.49,z-.39,cls<0?.57:.46,.2,.006)
          stocks++
        }
        if(loaded&&u?.kind!=='supply'){
          put(model('lorry1',()=>fieldwork('lorry',1)),x-.47,z+.32,.47,2.8,.006)
          stocks++
        }
      }
      if(!u||!figures&&u.kind!=='ship')continue
      // Keep the stack's shortages on its seal. Never combine supplies
      // from different people into an invented load beside the model.
      const member=u.active||(u.members?.length===1&&u.count===1?u.members[0]:null)
      const kind=member?.model||(u.kind==='supply'&&loaded?'loaded-supply':u.kind)
      const outfit=member&&r>=82?loadout(levels(member).map(gearBand),kind):[]
      u.outfitted=!!outfit.length
      const size=(kind==='ship'?.88:place?.69:.8)*(perspective?.91:1)
      const side=u.side==='Commonwealth'?Math.PI:0
      put(model(kind+u.color,()=>army(kind,u.color)),x+(place?.24:0),z+(place?.26:.09)-(u.outfitted?.18:0),size,side,.01)
      for(const item of outfit){
        const {kind,band,dx,dz,scale,yaw}=item
        put(model('supplies-'+kind+band,()=>gear(kind,band)),x+dx,z+dz,scale,yaw,.003)
      }
    }
    for(const [hex,el] of badges){
      const hide=shown.has(hex)
      if(el.classList.contains('sf3-shown')!==hide)el.classList.toggle('sf3-shown',hide)
    }
    for(const b of batches.values())b.visible=!!b.count
    // Only stationary automatic views qualify. landscape.draw uses these
    // exact ground coordinates and scale to key its tiles and road texture.
    const main=board.closest('main.board')
    const standing=main?.inert&&!main.hasAttribute('data-field-order')&&!main.closest('.app[inert]')
      &&!service.active&&!FS.field.decision&&!all.some(u=>u.selected)
    still.draw(camera,FS.field,standing?[width,height,k,cx,cz,r,depthZ,breadth,span,angle,figures,perspective,
      main.hasAttribute('data-watching')]:null)
    // Match the ground-plane SVG, including its perspective transform.
    // Use actual town centers rather than the offset print-label coordinates.
    function project(id){
      const t=cells.get(id)
      if(!visible(t))return null
      const scale=perspective?1/(1-(t.z-cz)*c/distance):1
      const radius=r*scale
      return {x:width/2+(t.x-cx)*radius,y:height/2+(t.z-cz)*radius*(perspective?s:1),
        r:radius,topRadius:perspective?radius*s/(1+scale*c/distance):radius}
    }
    const serviceBounds=[]
    for(const {spot,row} of hulls){
      const pixel=(dx,dz,y)=>{
        const v=new V(spot.x+dx,elevation(spot.x,spot.z)+y,spot.z+dz).project(camera)
        return [(1+v.x)*width/2,(1-v.y)*height/2]
      }
      const [x,y]=pixel(0,0,.13),origin=project(row.hex)
      if(!origin)continue
      const a=origin.r*.8
      serviceBounds.push({l:x-a,r:x+a,t:y-a,b:y+a*.68})
      // A short dotted mooring leads back to the actual coastal hex.
      const dx=origin.x-x,dy=origin.y-y,len=Math.hypot(dx,dy)
      if(row!==service.active||len<Math.max(32,origin.r*.6))continue
      const start=Math.min(.72,origin.r*.42/len)
      ink.save()
      ink.beginPath();ink.moveTo(x+dx*start,y+dy*start);ink.lineTo(origin.x,origin.y)
      ink.lineCap='round';ink.setLineDash([2,6]);ink.lineWidth=3.5;ink.strokeStyle='#172937aa';ink.stroke()
      ink.lineWidth=1.7;ink.strokeStyle='#ffe8a3';ink.stroke()
      ink.setLineDash([]);ink.beginPath();ink.arc(origin.x,origin.y,4,0,Math.PI*2)
      ink.fillStyle='#183246';ink.fill();ink.stroke();ink.restore()
    }
    // Any ground point, for hex outlines and the front between hexes.
    function point(X,Z){
      const scale=perspective?1/(1-(Z-cz)*c/distance):1
      if(scale<=0||scale>6)return null
      return {x:width/2+(X-cx)*r*scale,y:height/2+(Z-cz)*r*scale*(perspective?s:1)}
    }
    const ink2=service.active?null:fieldOverlay(ink,cells,project,point,{showFront,showTransit,width,height})
    // Project each corner separately so the rim follows the ground at every pitch.
    const site=cells.get(svg.querySelector('.overlays [data-testid="duty-site"]')?.dataset.location)
    if(visible(site)){
      const rim=cells.shape.map(([dx,dz])=>point(site.x+dx,site.z+dz))
      if(rim.every(Boolean)){
        ink.save()
        ink.beginPath()
        ink.moveTo(rim[0].x,rim[0].y)
        for(const p of rim.slice(1))ink.lineTo(p.x,p.y)
        ink.closePath()
        ink.lineJoin='round'
        ink.lineWidth=5;ink.strokeStyle='#083f46';ink.stroke()
        ink.lineWidth=2.5;ink.strokeStyle='#ffdf79';ink.stroke()
        ink.restore()
      }
    }
    canvas.dataset.works=String(works);canvas.dataset.stocks=String(stocks)
    canvas.dataset.front=ink2?ink2.zones+','+ink2.lines:''
    canvas.dataset.trace=ink2?String(ink2.marks):''
    canvas.dataset.waits=ink2?String(ink2.waits):''
    canvas.dataset.record=ink2?String(ink2.record):''
    canvas.dataset.journeys=ink2?ink2.under.links+','+ink2.under.plates+','+ink2.under.pipes:''
    service.draw(project,width,height)
    const selectedPort=service.active?.kind!=='air'?service.active?.hex:null
    const badgesOnMap=stackBadges(ink,board,svg)
    fieldBanners(ink,service.active?[]:all,project,{serviceBounds,selectedPort,figures,perspective,width,height,left,top,board,far:svg.classList.contains('far'),
      record:badgesOnMap.record,transport:!FS.field.decision&&!board.hasAttribute('data-field-order')?transport:null})
    if(figures&&!service.active)svg.stackBadgeAt=badgesOnMap.at
    canvas.dataset.models=String([...field.values()].filter(u=>visible(cells.get(u.hex))).length)
    canvas.dataset.support=String(supportCount)
    canvas.dataset.hexes=String(cells.size)
    return service.active?asUnit(service.active):all.find(u=>u.selected)
  }
  return {draw,dispose(){
    delete svg.stackBadgeAt
    for(const b of batches.values())b.dispose()
    still.dispose()
    ground.dispose()
    sun.shadow.dispose();renderer.dispose()
  }}
}
