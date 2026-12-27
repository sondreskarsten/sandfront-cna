// A presentation-only view of a single visible counter. No game state or orders.
import * as THREE from 'three'
import {serviceModel} from './service-models.js'
import {serviceStrip} from './service-icons.js'
import { army } from './miniatures.js'
import { field } from './field-state.js'
import { gear,loadout } from './unit-gear.js'
import { drawKit } from './unit-icons.js'
import { levels,gearBand } from './unit-supplies.js'

const names={
  armor:'Tank',scorpion:'Scorpion flail tank',scout:'Scout car',engineer:'Supply truck',infantry:'Infantry',
  camel:'Camel reconnaissance','motorcycle-infantry':'Motorcycle infantry','motorcycle-recce':'Motorcycle reconnaissance',
  guns:'Field gun',antitank:'Anti-tank gun','flak-light':'Light anti-aircraft gun','flak-heavy':'Heavy anti-aircraft gun',
  sapper:'Engineer tractor',raider:'Raiding car',commander:'Staff car',hq:'Staff car',air:'Fighter',ship:'Destroyer',merchant:'Coastal freighter'
}
// The symbol describes the counter. Only its commander gets a movement
// reminder, with no inference about readiness, stock or current orders.
const movementNotes={
  scorpion:'At six or more Scorpion points, this battalion can escort its stack through mines. Clearing a field takes a full stage without spending CP.',
  camel:'Moves without fuel. Cannot ride in trucks.',
  'motorcycle-recce':'Moves without fuel. Cannot enter desert, even on a track.',
  'motorcycle-infantry':'Moves without fuel. Cannot enter desert, even on a track.'
}
const controls=[
  ['left','Rotate left','M8 4 3 9l5 5 M3 9h11a6 6 0 1 1 0 12h-3'],
  ['right','Rotate right','m16 4 5 5-5 5 M21 9H10a6 6 0 1 0 0 12h3'],
  ['out','Zoom out','M5 12h14'],
  ['in','Zoom in','M5 12h14 M12 5v14'],
  ['reset','Reset view','M4 10a8 8 0 1 1 1 7 M4 4v6h6']
]
const style=`
#sf3-dossier{--d-ink:#202c25;--d-gold:#f9ca6f;--d-paper:#faf3df;--d-edge:#cbbb98;
  box-sizing:border-box;position:fixed;width:min(795px,95vw);padding:0;margin:auto;
  max-width:95vw;max-height:94dvh;overflow:auto;overscroll-behavior:contain;
  border:1px solid #c39c5e;border-radius:8px;box-shadow:0 23px 78px #151b17a6;
  background:var(--d-paper);color:var(--d-ink);font:16px/1.35 var(--body,Plex,sans-serif)}
#sf3-dossier[open]{display:block}
#sf3-dossier::backdrop{background:#101a16b3;backdrop-filter:blur(4px)}
#sf3-dossier *{box-sizing:border-box}
#sf3-dossier header,#sf3-dossier footer{display:flex;align-items:center;justify-content:space-between;gap:18px}
#sf3-dossier header{padding:19px 23px 17px;background:linear-gradient(100deg,#23352d,#202c25);color:#fff7e4;border-bottom:2px solid #dcab53}
#sf3-dossier header>div,#sf3-dossier .d-info{min-width:0;overflow-wrap:anywhere}
#sf3-dossier .d-tag,#sf3-dossier dt{font:600 12px/1.35 var(--body,Plex,sans-serif);text-transform:uppercase;letter-spacing:.11em}
#sf3-dossier .d-tag{display:flex;gap:10px;align-items:center;flex-wrap:wrap;color:var(--d-gold)}
#sf3-dossier .d-tag::before{content:"";display:block;width:14px;height:15px;background:var(--d-side);clip-path:polygon(50% 0,100% 25%,100% 75%,50% 100%,0 75%,0 25%)}
#sf3-dossier .d-tag span+span:before{content:"/";margin-right:10px;color:#c8b881}
#sf3-dossier h2{margin:6px 0 0;font:500 29px/1.22 var(--heading,Oswald,sans-serif)}
#sf3-dossier button{display:flex;align-items:center;justify-content:center;cursor:pointer;flex:none;border:0;
  min-width:42px;min-height:42px;padding:0;background:transparent;color:inherit;font:600 16px var(--body,Plex,sans-serif);border-radius:4px}
#sf3-dossier button:disabled{opacity:.45;cursor:default}
#sf3-dossier button:not(:disabled):hover{background:#fff3c426}
#sf3-dossier button:focus-visible{outline:3px solid #ffbe4b;outline-offset:1px}
#sf3-dossier .d-close{font-size:25px;font-weight:400;border:1px solid #e5d3a262}
#sf3-dossier .d-body{display:grid;grid-template-columns:minmax(0,1fr) 239px}
#sf3-dossier .d-stage{position:relative;isolation:isolate;display:grid;grid-template-rows:minmax(0,1fr) auto;
  background:radial-gradient(ellipse at 49% 29%,#fff0c9,#e7bf83 72%,#c69558);min-height:369px;overflow:hidden}
#sf3-dossier .d-stage:before{position:absolute;inset:0;z-index:-1;content:"";
  background:linear-gradient(90deg,#8d60221f 1px,transparent 1px),linear-gradient(#8d60221f 1px,transparent 1px);
  background-size:34px 34px;background-position:center;mask-image:radial-gradient(ellipse,transparent 20%,black 85%)}
#sf3-dossier .d-view{position:relative;min-height:302px}
#sf3-dossier .d-view canvas{position:absolute;inset:0;display:block;width:100%;height:100%;cursor:grab;touch-action:none}
#sf3-dossier .d-view canvas:active{cursor:grabbing}
#sf3-dossier .d-view canvas:focus-visible{outline:3px solid #85471d;outline-offset:-6px}
#sf3-dossier .d-fallback{position:absolute;inset:0;display:grid;place-content:center;padding:22px;text-align:center;color:#453417}
#sf3-dossier [hidden]{display:none!important}
#sf3-dossier .d-tools{display:flex;align-items:center;justify-self:center;align-self:center;gap:2px;
  margin:1px auto 13px;padding:3px 5px;background:#202c25f7;color:#fff6dc;
  box-shadow:0 4px 12px #57320b3d;border-radius:6px}
#sf3-dossier .d-tools svg{width:20px;height:20px;stroke:currentColor;fill:none;stroke-linecap:round;stroke-linejoin:round;stroke-width:1.85}
#sf3-dossier .d-tools b{height:22px;width:1px;background:#fff0be52;margin:0 3px}
#sf3-dossier .d-info{border-left:1px solid var(--d-edge);padding:21px 20px 18px;display:flex;flex-direction:column;gap:16px}
#sf3-dossier h3{margin:0;font:500 21px/1.25 var(--heading,Oswald,sans-serif)}
#sf3-dossier p{margin:0}
#sf3-dossier .d-note{font-size:14px;color:#615844;line-height:1.36}
#sf3-dossier .d-intro p{margin-top:5px}
#sf3-dossier dl{margin:0;display:grid;gap:14px 10px;grid-template-columns:repeat(2,minmax(0,1fr));padding:15px 0;border-block:1px solid #cfbf9f}
#sf3-dossier dt{color:#69583f;letter-spacing:.065em}
#sf3-dossier dd{margin:4px 0 0;font:500 23px/1.2 var(--heading,Oswald,sans-serif);font-variant-numeric:tabular-nums}
#sf3-dossier .d-wide{grid-column:1/-1}
#sf3-dossier .d-wide dd{font:600 16px/1.28 var(--body,Plex,sans-serif)}
#sf3-dossier .d-hint{margin-top:auto;color:#5e533d}
#sf3-dossier footer{background:#ede3cc;border-top:1px solid var(--d-edge);padding:13px 20px}
#sf3-dossier footer .d-note{font-size:15px}
#sf3-dossier .d-return{background:linear-gradient(#f9cd73,#f0b248);border:1px solid #b78224;
  padding:9px 19px;color:#302916;font:500 16px var(--heading,Oswald,sans-serif);letter-spacing:.025em;text-transform:uppercase}
#sf3-dossier .d-return:not(:disabled):hover{background:#ffc963}
#sf3-dossier .d-return:focus-visible{outline-color:#6f4216}
@media(max-width:670px){
  #sf3-dossier{width:min(455px,95vw)}
  #sf3-dossier .d-body{display:block}
  #sf3-dossier header{padding:13px 15px}
  #sf3-dossier h2{font-size:23px}
  #sf3-dossier .d-stage{min-height:0}
  #sf3-dossier .d-view{height:clamp(185px,32dvh,275px);min-height:0}
  #sf3-dossier .d-tools{margin-bottom:10px}
  #sf3-dossier .d-info{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:10px 12px;padding:15px;border:0;border-top:1px solid var(--d-edge)}
  #sf3-dossier .d-intro{grid-column:1/-1}
  #sf3-dossier .d-intro h3{font-size:19px}
  #sf3-dossier .d-intro p{margin-top:3px}
  #sf3-dossier dl{grid-column:1/-1;grid-template-columns:repeat(3,minmax(0,1fr));padding:10px 0;gap:9px}
  #sf3-dossier .d-wide:first-child{grid-column:auto}
  #sf3-dossier dd{font-size:19px;margin-top:3px}
  #sf3-dossier .d-hint{grid-column:1/-1}
  #sf3-dossier footer{padding:12px 15px;gap:10px}
  #sf3-dossier footer .d-note{font-size:14px}
  #sf3-dossier .d-return{font-size:15px;padding:8px 13px}
}
@media(max-height:540px) and (min-width:671px){
  #sf3-dossier .d-stage{min-height:0}
  #sf3-dossier .d-view{min-height:200px}
  #sf3-dossier header,#sf3-dossier footer{padding:10px 15px}
  #sf3-dossier .d-info{padding:12px 16px;gap:9px}
  #sf3-dossier dl{padding:9px 0;gap:8px}
}
@media(max-width:360px){
  #sf3-dossier .d-tag{font-size:11px;gap:6px}
  #sf3-dossier .d-tag span+span:before{margin-right:6px}
  #sf3-dossier footer{align-items:stretch;flex-direction:column}
}
#sf3-dossier.d-field{width:min(896px,95vw);--d-edge:#b89254;--d-ink:#fff1cd;--d-paper:#102434}
#sf3-dossier.d-field header,#sf3-dossier.d-field footer{background:linear-gradient(110deg,#203c4e,#0d2130)}
#sf3-dossier.d-field footer{border-color:#a17d47}
#sf3-dossier.d-field .d-body{grid-template-columns:minmax(0,1fr) 338px}
#sf3-dossier.d-field .d-info{background:radial-gradient(ellipse at top,#25495e,#0b1d2a 89%);gap:14px}
#sf3-dossier.d-field .d-tools{background:#102636;border:1px solid #cfad68}
#sf3-dossier.d-field .d-note{color:#d9e1df}
#sf3-dossier.d-field h3{color:#ffe1a6;font-family:Georgia,serif}
#sf3-dossier .d-kit{grid-column:1/-1}
#sf3-dossier .d-conditions{margin:10px 0 0;padding:6px 10px;border-left:3px solid #f0b458;
  color:#ffdc98;background:#081826aa;font:500 14px/1.35 Plex,sans-serif;text-wrap:pretty}
#sf3-dossier .d-kit canvas{display:block;width:100%;height:auto}
#sf3-dossier .d-captions{display:grid;grid-template-columns:repeat(4,1fr);text-align:center;font-size:13px;margin:4px 2% 0;line-height:1.25}
#sf3-dossier .d-captions span{color:#c4d6e0}
#sf3-dossier .d-captions b{display:block;font-weight:600;color:#fff1c9;margin-top:4px}
#sf3-dossier .d-captions b[data-alert]{color:#ffac8d}
#sf3-dossier.d-field details{grid-column:1/-1;border-block:1px solid #a8844d}
#sf3-dossier.d-field summary{color:var(--d-gold);padding:10px 1px;cursor:pointer;font-weight:600}
#sf3-dossier.d-field summary:focus-visible{outline:2px solid var(--d-gold)}
#sf3-dossier.d-field dl{padding:4px 8px 14px 0;border:none;gap:10px;max-height:clamp(125px,94dvh - 545px,300px);overflow-y:auto;scrollbar-color:#ac884f #112839}
#sf3-dossier.d-field dt{color:#e0be84}
#sf3-dossier.d-field dd{font:400 14px/1.35 var(--body,Plex,sans-serif);color:#f4efe1}
@media(max-width:670px){
  #sf3-dossier.d-field{width:min(455px,95vw)}
  #sf3-dossier.d-field .d-info{gap:8px;padding-block:11px}
  #sf3-dossier.d-field .d-wide:first-child{grid-column:1/-1}
  #sf3-dossier.d-field dl{max-height:none;overflow:visible}
  #sf3-dossier.d-field .d-intro{display:flex;align-items:baseline;flex-wrap:wrap;gap:0 12px}
  #sf3-dossier.d-field .d-intro p{font-size:13px}
  #sf3-dossier.d-field .d-view{height:clamp(158px,24dvh,265px)}
  #sf3-dossier.d-field .d-hint{font-size:13px}
  #sf3-dossier.d-field footer{position:sticky;bottom:0;z-index:2;flex-direction:column;align-items:stretch;gap:6px;padding-block:9px;text-align:center}
  #sf3-dossier.d-field footer .d-note{font-size:13px}
}
@media(max-width:350px){
  #sf3-dossier .d-captions{font-size:12px}
  #sf3-dossier.d-field .d-info{padding:10px}
}
`

const stores=['fuel','water','ammo']
const keys=[...stores,'readiness']
const captions=['Fuel','Water','Ammo','Readiness']
const shortLabels={
  'None carried':'Empty','Below issue':'Below issue','Standard issue covered':'Covered',
  'Coverage unknown':'Unknown','Not applicable':'N/A','Water shortage':'Shortage'
}
function addKit(el,kit,fact){
  el.classList.add('d-field')
  el.querySelector('h3').textContent='Field condition'
  el.querySelector('footer p').textContent='A check means no shortage, even with no water carried.'
  const strip=document.createElement('div')
  strip.className='d-kit'
  const icons=document.createElement('canvas')
  icons.width=768;icons.height=Math.round(icons.width*.29)
  icons.setAttribute('aria-hidden','true')
  drawKit(icons.getContext('2d'),icons.width/2,icons.height/2,icons.width,levels(kit))
  const labels=document.createElement('div')
  labels.className='d-captions'
  const report=document.createElement('details'),title=document.createElement('summary')
  title.textContent='Field report'
  const list=el.querySelector('dl')
  list.before(strip,report)
  strip.append(icons,labels)
  // Keep actionable restrictions visible on the model without requiring
  // exact quantities, movement costs or a second report.
  const flags=kit.flags.filter(reason=>!['Water shortage','No ammo'].includes(reason))
  if(kit.flags.includes('No ammo'))flags.unshift('No ammo')
  if(flags.length){
    const conditions=document.createElement('p')
    conditions.className='d-conditions'
    conditions.textContent=flags.map(reason=>({
      'No move':'Movement blocked','No assault':'Assault blocked','No ammo':'No ammunition available'
    })[reason]||reason).join('  ·  ')
    strip.append(conditions)
  }
  report.append(title,list)
  keys.forEach((key,i)=>{
    const item=kit[key],slot=document.createElement('span'),state=document.createElement('b')
    slot.textContent=captions[i]
    state.textContent=shortLabels[item.label]||item.label
    slot.title=item.label
    if(item.level==='empty'||item.level==='low')state.dataset.alert=''
    slot.append(state)
    labels.append(slot)
    const quantity=item.value==null?'':item.target>0?' · '+item.value+' / '+item.target:' · '+item.value
    fact(captions[i]+quantity,item.label+(item.detail?' · '+item.detail:''),true)
  })
}

// Only fixed markup goes through innerHTML. Counter strings are always text.
function addService(el,row,fact){
  el.classList.add('d-field','d-service')
  const air=row.kind==='air',merchant=row.kind==='merchant'
  el.querySelector('h3').textContent=air?'Squadron status':merchant?'Coastal shipping':'Fleet status'
  el.querySelector('footer p').textContent=air?'Equipment shows the share of aircraft fuelled and armed at the squadron’s base.':
    merchant?'Deck loads represent freight. Sailing uses movement points.':'Gun and AA symbols show ratings. The pennant reflects station orders.'
  el.querySelector('.d-return').textContent=air?'Return to squadron':'Return to ship'
  const strip=document.createElement('div'),icons=document.createElement('canvas')
  strip.className='d-kit'
  serviceStrip(icons,row,384)
  const labels=document.createElement('div')
  labels.className='d-captions'
  const report=document.createElement('details'),title=document.createElement('summary')
  title.textContent=air?'Squadron report':'Ship report'
  const list=el.querySelector('dl')
  list.before(strip,report)
  strip.append(icons,labels)
  const note=document.createElement('p')
  note.className='d-conditions';note.textContent=row.note;strip.append(note)
  report.append(title,list)
  for(const item of row.metrics){
    const slot=document.createElement('span'),state=document.createElement('b')
    slot.textContent=item.title
    state.textContent=item.label
    slot.title=item.detail
    if(item.level==='empty'||item.level==='low')state.dataset.alert=item.level
    slot.append(state)
    labels.append(slot)
    fact(item.title,item.detail,true)
  }
}
function createDialog(info) {
  const el=document.createElement('dialog')
  el.id='sf3-dossier'
  el.dataset.testid='model-inspector'
  el.setAttribute('aria-labelledby','sf3-name')
  el.setAttribute('aria-describedby','sf3-intro')
  el.style.setProperty('--d-side','#'+new THREE.Color(info.color).getHexString())
  el.innerHTML=`
    <style>${style}</style>
    <header>
      <div><div class="d-tag"><span></span><span></span></div><h2 id="sf3-name"></h2></div>
      <button class="d-close" type="button" data-testid="inspect-close" aria-label="Close unit inspection" autofocus>×</button>
    </header>
    <div class="d-body">
      <section class="d-stage" aria-label="Miniature viewer">
        <div class="d-view">
          <canvas tabindex="0" data-testid="model-canvas" aria-describedby="sf3-hint" role="img"></canvas>
          <p hidden class="d-fallback" role="status">3D preview unavailable on this device.</p>
        </div>
        <div class="d-tools" role="group" aria-label="Model controls">
          ${controls.map(([id,label,path])=>`
            ${id==='out'||id==='reset'?'<b aria-hidden="true"></b>':''}
            <button type="button" data-view="${id}" title="${label}" aria-label="${label}">
             <svg viewBox="0 0 24 24" aria-hidden="true"><path d="${path}"/></svg>
            </button>`).join('')}
        </div>
      </section>
      <section class="d-info" aria-label="Counter details">
        <div class="d-intro">
          <h3>Top counter</h3>
          <p class="d-note" id="sf3-intro"></p>
        </div>
        <dl></dl>
        <p class="d-note d-hint" id="sf3-hint">Drag or use the arrow keys to rotate and tilt. Use the wheel or + and − to zoom.</p>
      </section>
    </div>
    <footer>
      <p class="d-note">Select individual counters and issue orders in the stack.</p>
      <button type="button" class="d-return" data-testid="inspect-return">Return to stack</button>
    </footer>`
  const set=(selector,text)=>{ el.querySelector(selector).textContent=text }
  const row=info.service
  const model=row?.kind==='ship'?row.variant[0].toUpperCase()+row.variant.slice(1):
    row?.kind==='air'?(row.floats?'Seaplane':row.biplane?'Biplane':({single:'Single-engine',twin:'Twin-engine',triple:'Three-engine',quad:'Four-engine'})[row.variant]+' aircraft'):names[info.kind]||'Unit'
  set('.d-tag span:first-child',info.side)
  set('.d-tag span:last-child',row?row.location:'Hex '+info.hex)
  set('#sf3-name',info.name)
  set('#sf3-intro',info.kit?model+' miniature':'Representative '+model.toLowerCase()+' model')
  if(info.kit||row)set('.d-hint','Drag or use arrow keys to rotate. Zoom with + or −.')
  el.querySelector('canvas').setAttribute('aria-label',model+' miniature of '+info.name)
  const fact=(term,value,wide=false)=>{
    if(value==null||String(value).trim()==='')return
    const row=document.createElement('div')
    if(wide)row.className='d-wide'
    const dt=document.createElement('dt'),dd=document.createElement('dd')
    dt.textContent=term
    dd.textContent=String(value)
    row.append(dt,dd)
    el.querySelector('dl').append(row)
  }
  if(row)addService(el,row,fact)
  if(info.kit)addKit(el,info.kit,fact)
  if(!row&&movementNotes[info.kind]){
    const acting=field.side===(info.side==='Axis'?'axis':'cw')
    set('.d-intro h3',model)
    set('#sf3-intro',acting?movementNotes[info.kind]:'')
  }
  if(info.count!=null)fact('Stack size',info.count+' '+(info.count===1?'counter':'counters'),true)
  fact('TOE',info.toe)
  fact('CPA',info.cpa)
  fact('Markers',info.markers,true)
  return el
}

// Cloning keeps the renderer and its cleanup independent of the map's caches.
function privateModel(kind,color,kit,service) {
  const model=new THREE.Group(),unit=service?serviceModel(service):army(kind,color)
  model.add(unit)
  if(kit&&kind!=='ship'&&kind!=='air'){
    const arrangement=loadout(levels(kit).map(gearBand),kind)
    if(arrangement.length){
      unit.scale.multiplyScalar(.91)
      unit.position.z-=.125
      for(const {kind,band,dx,dz,scale,yaw} of arrangement){
        const prop=gear(kind,band)
        prop.position.set(dx*1.06,0,dz*1.06)
        prop.rotation.y=yaw
        prop.scale.setScalar(scale*1.08)
        model.add(prop)
      }
    }
  }
  const copies=new Map()
  const copy=asset=>{
    if(!copies.has(asset))copies.set(asset,asset.clone())
    return copies.get(asset)
  }
  model.traverse(part=>{
    if(part.isMesh) {
      part.geometry=copy(part.geometry)
      part.material=copy(part.material)
    }
  })
  return model
}
function turntable(kind,color,kit,service) {
  const root=new THREE.Group()
  root.add(privateModel(kind,color,kit,service))
  const metal=0x303a34,brass=0xc48b41
  const disk=(top,bottom,h,y,c)=>{
    const geo=new THREE.CylinderGeometry(top,bottom,h,96)
    const mat=new THREE.MeshStandardMaterial({color:c,roughness:.84})
    const part=new THREE.Mesh(geo,mat)
    part.position.y=y
    part.receiveShadow=part.castShadow=true
    root.add(part)
  }
  disk(.94,.916,.066,-.097,metal)
  disk(.948,.943,.027,-.053,brass)
  disk(.936,.946,.034,-.029,metal)
  disk(.9,.908,.014,-.011,brass)
  disk(.883,.884,.008,-.004,kind==='ship'||kind==='merchant'?0x448d9d:0xe3b573)
  const mark=new THREE.InstancedMesh(new THREE.BoxGeometry(1,1,1),new THREE.MeshBasicMaterial({color:0xffce70}),60)
  const tick=new THREE.Object3D()
  for(let i=0;i<60;i++) {
    const a=i*Math.PI/30,long=i%5===0
    tick.position.set(.918*Math.sin(a),-.011,.918*Math.cos(a))
    tick.rotation.y=a
    tick.scale.set(long?.019:.008,.004,long?.033:.018)
    tick.updateMatrix()
    mark.setMatrixAt(i,tick.matrix)
  }
  root.add(mark)
  return root
}
function sceneFor(info) {
  const scene=new THREE.Scene()
  const model=turntable(info.kind,info.color,info.kit,info.service)
  const sun=new THREE.DirectionalLight(0xffebc8,2.2)
  sun.position.set(-3.2,6,3.1)
  sun.castShadow=true
  sun.shadow.mapSize.set(1024,1024)
  Object.assign(sun.shadow.camera,{left:-1.6,right:1.6,bottom:-1.6,top:1.6,near:.2,far:15})
  sun.shadow.bias=-.00012
  sun.shadow.normalBias=.002
  const floor=new THREE.Mesh(new THREE.PlaneGeometry(16,16),new THREE.ShadowMaterial({opacity:.22,color:0x543009}))
  floor.rotation.x=-Math.PI/2
  floor.position.y=-.133
  floor.receiveShadow=true
  scene.add(model,sun,floor,new THREE.HemisphereLight(0xf3f9ff,0xffdec5,1.91))
  return {scene,model}
}

let active=null
export function inspect(info) {
  active?.()
  const dialog=createDialog(info)
  const canvas=dialog.querySelector('canvas'),toolbar=dialog.querySelector('.d-tools')
  const signalController=new AbortController()
  const on=(target,type,fn,opts={})=>target.addEventListener(type,fn,{...opts,signal:signalController.signal})
  let renderer,world,frame,observer,closed=false
  function close() {
    if(closed)return
    closed=true
    active=null
    signalController.abort()
    observer?.disconnect()
    cancelAnimationFrame(frame)
    if(dialog.open)dialog.close()
    dialog.remove()
    const assets=new Set()
    world?.scene.traverse(obj=>{
      if(obj.isMesh) {
        assets.add(obj.geometry)
        assets.add(obj.material)
        if(obj.isInstancedMesh)obj.dispose()
      }
      if(obj.shadow)obj.shadow.dispose()
    })
    for(const asset of assets)asset.dispose()
    renderer?.dispose()
    renderer?.forceContextLoss()
  }
  active=close
  on(document,'sf3-unit-report',close)
  on(dialog,'close',close)
  on(dialog,'cancel',ev=>{ev.preventDefault();close()})
  on(dialog.querySelector('.d-close'),'click',close)
  on(dialog.querySelector('.d-return'),'click',close)
  on(dialog,'click',ev=>{
    if(ev.target!==dialog)return
    const rect=dialog.getBoundingClientRect()
    if(ev.clientX<rect.left||ev.clientX>rect.right||ev.clientY<rect.top||ev.clientY>rect.bottom)close()
  })
  on(dialog,'keydown',ev=>ev.stopPropagation())
  document.body.append(dialog)
  dialog.showModal()
  function unavailable() {
    canvas.hidden=true
    toolbar.hidden=true
    dialog.querySelector('.d-hint').hidden=true
    dialog.querySelector('.d-fallback').hidden=false
    observer?.disconnect()
    cancelAnimationFrame(frame)
  }
  const gl=canvas.getContext('webgl2',{alpha:true,antialias:true})
  if(!gl||!Object.hasOwn(names,info.kind)) {
    unavailable()
    return dialog
  }
  on(canvas,'webglcontextlost',unavailable)
  try {
    renderer=new THREE.WebGLRenderer({canvas,context:gl,alpha:true,antialias:true})
    renderer.setPixelRatio(Math.min(devicePixelRatio,2))
    renderer.shadowMap.enabled=true
    renderer.shadowMap.type=THREE.PCFSoftShadowMap
    world=sceneFor(info)
  } catch {
    unavailable()
    return dialog
  }
  const camera=new THREE.OrthographicCamera(-1,1,1,-1,.1,20)
  const start=.52
  const limits=[.76,1.75]
  const btn=id=>toolbar.querySelector('[data-view="'+id+'"]')
  let yaw=0,tilt=start,zoom=1,width=0,height=0
  function paint() {
    frame=null
    const w=canvas.clientWidth,h=canvas.clientHeight
    if(!w||!h||closed)return
    if(w!==width||h!==height) {
      width=w;height=h
      renderer.setSize(w,h,false)
    }
    const aspect=w/h
    const v=Math.max(.925+Math.max(0,tilt-start)*.225,1.12/aspect)/zoom
    const centre=.383*Math.cos(tilt)**2
    camera.top=v
    camera.bottom=-v
    camera.left=-v*aspect
    camera.right=v*aspect
    camera.position.set(0,centre+4*Math.sin(tilt),4*Math.cos(tilt))
    camera.lookAt(0,centre,0)
    camera.updateProjectionMatrix()
    world.model.rotation.y=yaw
    renderer.render(world.scene,camera)
  }
  function schedule() {
    if(!frame&&!closed)frame=requestAnimationFrame(paint)
  }
  function adjust(dx,dy,k=1) {
    yaw+=dx
    tilt=THREE.MathUtils.clamp(tilt+dy,.16,1.29)
    zoom=THREE.MathUtils.clamp(zoom*k,...limits)
    btn('in').disabled=zoom===limits[1]
    btn('out').disabled=zoom===limits[0]
    schedule()
  }
  function action(id) {
    if(id==='reset') {yaw=0;tilt=start;zoom=1}
    adjust(id==='left'?-.39:id==='right'?.39:0,id==='up'?.14:id==='down'?-.14:0,id==='in'?1.15:id==='out'?1/1.15:1)
  }
  for(const [id] of controls)on(btn(id),'click',()=>action(id))
  on(dialog,'keydown',ev=>{
    if(ev.altKey||ev.metaKey||ev.ctrlKey)return
    const keys={ArrowLeft:'left',ArrowRight:'right',ArrowUp:'up',ArrowDown:'down','+':'in','=':'in','-':'out',Home:'reset'}
    if(!Object.hasOwn(keys,ev.key))return
    ev.preventDefault()
    action(keys[ev.key])
  })
  let drag=null
  on(canvas,'pointerdown',ev=>{
    if(ev.button!==0||!ev.isPrimary)return
    canvas.setPointerCapture(ev.pointerId)
    drag={id:ev.pointerId,x:ev.clientX,y:ev.clientY}
  })
  on(canvas,'pointermove',ev=>{
    if(drag?.id!==ev.pointerId)return
    adjust((ev.clientX-drag.x)*.014,(ev.clientY-drag.y)*.009)
    drag.x=ev.clientX
    drag.y=ev.clientY
  })
  on(canvas,'lostpointercapture',ev=>{if(drag?.id===ev.pointerId)drag=null})
  on(canvas,'wheel',ev=>{
    if(ev.ctrlKey||ev.metaKey)return
    ev.preventDefault()
    const dy=ev.deltaY*(ev.deltaMode===1?16:ev.deltaMode===2?height:1)
    adjust(0,0,Math.exp(THREE.MathUtils.clamp(-dy*.0015,-.29,.29)))
  },{passive:false})
  observer=new ResizeObserver(schedule)
  observer.observe(canvas)
  paint()
  return dialog
}
