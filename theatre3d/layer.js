import {refreshGuide} from './field-guide.js'
import {mapOrders} from './map-orders.js'
import {viewControls} from './view-controls.js'
import {serviceLayer} from './services.js'
import {supplyDock} from './unit-supplies.js'
import {boardFacts} from './board-facts.js'
import {atlas,fitMap,reliefInset} from './atlas.js'
import {openScene} from './scene.js'
import {inspect} from './inspect.js'
import {traceFrom,clearTrace,ordering} from './field-overlay.js'
import * as FS from './field-state.js'
import {journeys,describe} from './journeys.js'


// This script is mounted beside the existing SVG. All input still goes to
// Sandfront. It neither reads the save nor calls any simulation interface.
let attached=null,on=true,pitch=49,figures=true,perspective=true,grid=false,frontLine=false,keyOpen=false,transitOn=true
// The page hands over the events of the order it has just applied, the
// same list its log prints. They join the still record of the side's orders.
globalThis.sandfrontEvents=result=>{
  try{
    ordering()
    if(Array.isArray(result?.ok))traceFrom(result.ok)
    document.dispatchEvent(new Event('sf3-trace'))
  }catch(error){clearTrace();console.warn('Order trace unavailable',error)}
}

// What each mark on the ground and under a banner stands for.
const keyRows=[
  ['▮▮▮','Strength of the stack in three steps. No bar: the view withholds a strength.'],
  ['E C P R','Engaged, in contact, pinned, in reserve.'],
  ['coh · mor','Lowest cohesion and morale in the stack, when below zero.'],
  ['!','On the supply seal: a store has run out.'],
  ['Gold brackets','An order is due here. The gold label names it. Use the shortcut in orders to review the choices.'],
  ['POW','Your prisoner and guard points in a hex. Select the stack for escort details.'],
  ['Dashed hex','Zone of control, in the colour of the army that exerts it (Front).'],
  ['Pale dashes','Where the two armies face each other (Front).'],
  ['Arrows','Orders of this operations stage, the newest strongest: move, rail (dotted), retreat (dashed), fire and assault (red). Sand dashes: prisoners marched or escapees walked, hex by hex. Brown dots: a tow. Pale blue dashes: an airlift.'],
  ['−n','Strength points lost in the hex. A ring with a bar: a unit is gone.'],
  ['Stacks','Fuel, ammunition, stores and water in a dump: none, some, much, plenty.'],
  ['Under way','Teal plate over a destination or an origin: a ship, convoy, truck shipment or arrival on its way. No line joins the two: nothing can act on these between their ends on the map. Pale blue line: pipeline.'],
  ['Works','Sandbag ring: fortification. Wire and posts with a pennant: minefield of that army. Wire pen: prisoners. Broken track: rail cut.']
]
function weatherLine(w){
  if(!w||w==='normal')return ''
  if(typeof w==='string')return 'Weather: '+w
  const [kind,at]=Object.entries(w)[0]||[]
  return kind?'Weather: '+kind+(at?.sheets?.length?' on map '+at.sheets.join(', '):''):''
}
function attach(svg){
  const board=svg.parentElement,el=document.createElement('div')
  el.className='sf3-tools'
  el.setAttribute('role','group');el.setAttribute('aria-label','Map presentation')
  el.innerHTML=`<button data-testid="terrain-3d" aria-label="3D terrain" aria-pressed="true" title="Switch between the 3D and original views"><svg viewBox="0 0 24 24"><path d="m12 2 10 5v10l-10 5-10-5V7ZM2 7l10 5 10-5m-10 5v10"/></svg>3D</button>
    <button data-testid="sf3-tilt" title="Change viewing angle" aria-label="Change viewing angle"></button>
    <button data-testid="sf3-figures" title="Switch between miniatures and exact counters"></button>
    <button data-testid="sf3-camera" aria-label="Perspective" title="Switch between perspective and overhead views" aria-pressed="false"><svg viewBox="0 0 24 24"><path d="M2 19 8 7l4 7 4-10 6 15zM6 11l2 1 1-1M14 9l2 1 2-1"/></svg><span>Perspective</span></button>
    <button data-testid="sf3-grid" aria-label="Hex grid" title="Show or hide hex boundaries" aria-pressed="false"><svg viewBox="0 0 24 24"><path d="m12 2 8.65 5v10L12 22l-8.65-5V7z"/></svg><span>Grid</span></button>
    <button data-testid="sf3-front" aria-label="Front line" title="Show declared zones of control and the line between the armies" aria-pressed="false"><svg viewBox="0 0 24 24"><path d="M3 18c3-5 5 2 8-3s5 1 10-6M5 6v6M5 6l5 2-5 2"/></svg><span>Front</span></button>
    <button data-testid="sf3-transit" aria-label="Under way" title="Show what is under way: ships, convoys, truck shipments, arrivals, prisoners off the map and the pipeline" aria-pressed="true">Under way</button>
    <button data-testid="sf3-key" aria-label="Key" title="Explain the marks on the map" aria-pressed="false">Key</button>
    <button data-testid="sf3-inspect" title="Inspect top formation" hidden>Inspect ↗</button>
    <button data-testid="sf3-atlas" title="Compare campaign and geographic maps">Atlas</button>
    <span role="status" hidden></span>`
  const [toggle,angle,style,camera,hexes,lines,routes,legend,study,full]=el.querySelectorAll('button'),info=el.querySelector('[role=status]')
  const views=viewControls(el,[angle,style,camera,hexes,lines,routes,legend])
  const make=name=>{const e=document.createElement('canvas');e.setAttribute('aria-hidden','true');e.className='sf3-'+name;board.insertBefore(e,svg);return e}
  const canvas=make('surface'),tags=make('tags')
  board.append(el)
  const focus=document.createElement('button')
  focus.className='sf3-focus'
  focus.dataset.testid='sf3-focus'
  focus.setAttribute('aria-pressed','false')
  focus.innerHTML='<svg aria-hidden="true" viewBox="0 0 24 24"><path d="M3 9V3h6m6 0h6v6M3 15v6h6m6 0h6v-6M4 17l5-6 3 3 4-6 4 6"/></svg><span>Panorama</span>'
  const layout=board.closest('.body')
  function expand(active){
    layout.classList.toggle('sf3-expanded',active)
    focus.setAttribute('aria-pressed',String(active))
    focus.lastChild.textContent=active?'Show orders':'Panorama'
    focus.title=active?'Show the orders panel':'Expand the campaign map'
    focus.setAttribute('aria-label',focus.lastChild.textContent)
  }
  const compact=matchMedia('(max-width:800px), (max-height:550px)')
  let autoExpanded=false
  function room(){
    if((service.active||orders.active)&&compact.matches){
      if(!layout.classList.contains('sf3-expanded')){expand(true);autoExpanded=true}
    }else if(autoExpanded){
      autoExpanded=false;expand(false)
    }
  }
  function leave(){
    autoExpanded=false
    if(compact.matches&&service.active)service.leave()
    expand(false)
  }
  focus.onclick=()=>layout.classList.contains('sf3-expanded')?leave():expand(true)
  function restore(e){
    if(e.key==='Escape'&&!document.querySelector('dialog[open]')&&layout.classList.contains('sf3-expanded'))leave()
  }
  document.addEventListener('keydown',restore)
  board.append(focus)
  expand(false)
  const removeInset=reliefInset(board),regional=fitMap(board,svg),detail=boardFacts(board,svg)
  let dialog=null
  const probe=document.createElement('button')
  probe.dataset.testid='sf3-hex'
  probe.textContent='Hex'
  probe.title='Examine all six sides of the centre hex'
  probe.hidden=true
  el.insertBefore(probe,info)
  full.onclick=()=>openAtlas()
  probe.onclick=()=>openAtlas(detail.center())
  function openAtlas(hex){
    if(dialog)return
    dialog=document.createElement('dialog')
    dialog.setAttribute('aria-label','Field atlas')
    document.body.append(dialog)
    dialog.showModal()
    const dispose=atlas(dialog,id=>{
      const form=board.querySelector('form.controls'),input=form.querySelector('input')
      input.value=id
      input.dispatchEvent(new Event('input',{bubbles:true}))
      form.requestSubmit()
    },hex)
    dialog.addEventListener('close',()=>{dispose();dialog.remove();dialog=null;(hex&&!probe.hidden?probe:full).focus()})
  }
  let scene=null,selected,frame=0,unavailable=false
  const schedule=()=>{if(!frame)frame=requestAnimationFrame(draw)}
  const service=serviceLayer(board,schedule,inspect)
  const orders=mapOrders(board,svg,schedule)
  const dock=supplyDock(board,schedule,inspect,service)
  function invalidate(){
    // A pending animation frame must never leave the previous side's
    // inspector target, signals or cargo on screen after command changes.
    selected=null
    study.hidden=true
    study.title='Inspect top formation'
    tags.hidden=canvas.hidden=true
    schedule()
  }
  document.addEventListener('sf3-unit-report',invalidate)
  document.addEventListener('sf3-trace',schedule)
  // With the orders column closed, say whose decision the game waits for
  // and repeat the newest lines of the log. The text is the page's own.
  const brief=document.createElement('div')
  brief.className='sf3-brief';brief.dataset.testid='sf3-brief';brief.setAttribute('role','status');brief.hidden=true
  board.append(brief)
  const key=document.createElement('div')
  key.className='sf3-key';key.dataset.testid='sf3-key-panel';key.hidden=true
  key.innerHTML=keyRows.map(([mark,text])=>'<p><b>'+mark+'</b><span>'+text+'</span></p>').join('')
  board.append(key)
  // Every journey in words, also those with neither end on the map.
  const way=document.createElement('div')
  way.className='sf3-way';way.dataset.testid='sf3-way';way.hidden=true
  board.append(way)
  function underWay(){
    if(way.dataset.rev===String(journeys.rev))return
    way.dataset.rev=String(journeys.rev)
    way.replaceChildren()
    if(!journeys.list.length)return
    const title=document.createElement('strong')
    const reserved=journeys.list.filter(j=>j.planned).length
    title.textContent=reserved===journeys.list.length?'Booked · '+reserved:
      'Under way · '+(journeys.list.length-reserved)+(reserved?'  /  Booked · '+reserved:'')
    way.append(title)
    for(const j of journeys.list.slice(0,8)){const p=document.createElement('p');p.textContent=describe(j);way.append(p)}
    if(journeys.list.length>8){const p=document.createElement('p');p.textContent='and '+(journeys.list.length-8)+' more';way.append(p)}
  }
  function report(){
    if(!layout.classList.contains('sf3-expanded')||app?.inert)return
    const side=layout.querySelector('aside.side')
    const head=side?.querySelector('.sf-guide h2, .panel h2')?.textContent?.trim()||''
    const who=side?.querySelector('.sf-guide-title small')?.textContent?.trim()||''
    // Reading an older page in the sidebar must not rewind this preview.
    const tail=side?.querySelector('[data-testid=log-entries]')?.dataset
    const lines=[tail?.thirdLast,tail?.secondLast,tail?.last].filter(Boolean)
    const sky=weatherLine(FS.field.weather)
    if(sky)lines.push(sky)
    const key=who+'|'+head+'|'+lines.join('|')
    if(brief.dataset.key===key)return
    brief.dataset.key=key
    brief.replaceChildren()
    if(!head&&!lines.length)return
    const title=document.createElement('strong');title.textContent=[who,head].filter(Boolean).join(' · ')
    brief.append(title)
    for(const text of lines){const p=document.createElement('p');p.textContent=text;brief.append(p)}
  }
  // The SVG resolves the target itself. Unproject only the pan / zoom
  // coordinates passed to the board's existing flat viewport handlers.
  function unproject(event){
    if(!board.classList.contains('sf3-perspective')||event.type==='pointermove'&&!event.buttons)return
    const b=board.getBoundingClientRect(),r=svg.getBoundingClientRect()
    const x=event.clientX-b.left-b.width/2,y=event.clientY-b.top-b.height/2
    const angle=pitch*Math.PI/180,s=Math.sin(angle),c=Math.cos(angle)
    const inv=1/(s+y*c*(2*Math.tan(Math.PI/12))/b.height)
    Object.defineProperties(event,{
      clientX:{value:r.left+b.width/2+x*s*inv,configurable:true},
      clientY:{value:r.top+b.height/2+y*inv,configurable:true}
    })
    setTimeout(()=>{delete event.clientX;delete event.clientY},0)
  }
  for(const type of ['wheel','pointerdown','pointermove'])svg.addEventListener(type,unproject,true)
  toggle.onclick=()=>{if(service.active)service.leave();on=!on;schedule()}
  angle.onclick=()=>{pitch=pitch===49?68:pitch===68?39:49;schedule()}
  style.onclick=()=>{if(service.active)service.leave();figures=!figures;schedule()}
  camera.onclick=()=>{perspective=!perspective;schedule()}
  hexes.onclick=()=>{grid=!grid;show(true)}
  lines.onclick=()=>{frontLine=!frontLine;schedule()}
  legend.onclick=()=>{keyOpen=!keyOpen;show(true)}
  // Keep route and casualty decisions clear of the transport overlay.
  const fieldMove=()=>board.closest('main.board').hasAttribute('data-field-order')
  let fieldTransit=false
  const transitVisible=()=>fieldMove()?fieldTransit:transitOn
  routes.onclick=()=>{
    if(fieldMove())fieldTransit=!fieldTransit
    else transitOn=!transitOn
    schedule()
  }
  study.onclick=()=>{if(selected&&inspect)inspect(dock.unit||selected)}
  function fail(message){
    unavailable=true;on=false;toggle.disabled=true;info.textContent=message;info.hidden=false
    show(false)
  }
  function show(active){
    if(!active)dock.show(null)
    orders.quote()
    study.title=dock.unit?'Inspect '+dock.unit.name:'Inspect top formation'
    probe.hidden=!active||Number(svg.dataset.scale)<3.45
    detail.schedule()
    toggle.setAttribute('aria-pressed',String(on))
    board.classList.toggle('sf3-active',active)
    board.classList.toggle('sf3-minis',active&&figures)
    canvas.hidden=!active;tags.hidden=!active
    board.classList.toggle('sf3-no-grid',active&&!grid)
    board.classList.toggle('sf3-perspective',active&&perspective)
    if(!active)svg.style.removeProperty('transform')
    camera.setAttribute('aria-pressed',String(perspective))
    hexes.setAttribute('aria-pressed',String(grid))
    lines.setAttribute('aria-pressed',String(frontLine))
    if(!fieldMove())fieldTransit=false
    const showTransit=transitVisible()
    routes.setAttribute('aria-pressed',String(showTransit));routes.hidden=!active
    way.hidden=!active||!showTransit||!!service.active||!way.childElementCount
    legend.setAttribute('aria-pressed',String(keyOpen));legend.hidden=!active;key.hidden=!active||!keyOpen
    brief.hidden=!active||app?.inert||!layout.classList.contains('sf3-expanded')||!brief.textContent
    angle.hidden=style.hidden=camera.hidden=hexes.hidden=lines.hidden=!active;study.hidden=!active||!selected||!inspect
    angle.textContent=pitch+'°'
    style.textContent=figures?'Miniatures':'Counters'
  }
  function draw(){
    frame=0
    if(!svg.isConnected)return
    room()
    const far=Number(svg.dataset.scale)<1.17
    views.layout(on&&!far&&!unavailable,svg.clientWidth)
    if(!unavailable){
      info.hidden=true

    }
    regional.show(on&&far&&!unavailable&&!!svg.clientWidth)
    if(!on||far||unavailable||!svg.clientWidth){show(false);return}
    try{
      scene??=openScene(board,svg,canvas,tags)
      report()
      underWay()
      selected=scene.draw(pitch,figures,perspective,dock,service,frontLine,transitVisible())
      show(true)
    }catch(e){console.warn('Sandfront 3D view',e);fail('3D unavailable · using map')}
  }
  let resume3d=false
  canvas.addEventListener('webglcontextlost',event=>{
    event.preventDefault()
    if(!svg.isConnected)return
    resume3d=on
    fail('3D interrupted · using map')
  })
  canvas.addEventListener('webglcontextrestored',()=>{
    if(!svg.isConnected)return
    on=resume3d
    resume3d=false
    unavailable=false
    toggle.disabled=false
    schedule()
  })
  // Hiding a badge under its model changes that badge's class and nothing
  // the next frame would draw differently.
  // The route line and price anchor live in SVG. Crossing a hex
  // should not rebuild a WebGL scene with identical units and terrain.
  const own=r=>r.target.closest?.('.reach-labels')||r.type==='attributes'&&r.attributeName==='class'&&!!r.target.querySelector?.(':scope > circle[r="5.1"]')
  const ob=new MutationObserver(records=>{
    // A change of controller can remove or restore the pending panel
    // without a new game order or unit report.
    if(records.some(r=>r.attributeName==='data-watching'))refreshGuide()
    if(!records.every(own))schedule()
    else orders.quote()
  })
  ob.observe(board.closest('main.board'),{attributes:true,attributeFilter:['data-watching','data-field-order']})
  const app=board.closest('.app')
  if(app)ob.observe(app,{attributes:true,attributeFilter:['inert']})
  ob.observe(svg,{attributes:true,attributeFilter:['viewBox','data-scale','class']})
  ob.observe(svg.querySelector('.overlays'),{childList:true,subtree:true,characterData:true,attributes:true})
  const size=new ResizeObserver(schedule);size.observe(svg)
  document.fonts.ready.then(schedule)
  schedule()
  return {svg,close(){views.close();orders.close();service.close();dock.close();document.removeEventListener('sf3-unit-report',invalidate);document.removeEventListener('sf3-trace',schedule);brief.remove();key.remove();way.remove();document.removeEventListener('keydown',restore);expand(false);focus.remove();cancelAnimationFrame(frame);ob.disconnect();size.disconnect();dialog?.close();removeInset();regional.dispose();detail.dispose();scene?.dispose();el.remove();tags.remove();canvas.remove()}}
}
function watch(){
  if(attached?.svg.isConnected)return
  if(attached){attached.close();attached=null}
  const svg=document.querySelector('main.board svg.map')
  if(svg?.querySelector('.base .hex')&&svg.querySelector('.overlays'))attached=attach(svg)
}
const app=document.getElementById('app')
new MutationObserver(watch).observe(app,{childList:true,subtree:true})
watch()
