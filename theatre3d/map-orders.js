import {railOrder,railDetail,railEnds,railLabels} from './rail-orders.js'
import {delivery,roadDelivery,roadArrival,supplySites,describeSite,fillSites,optionLabel,showEnds,reliefOrders} from './supply-orders.js'
import {centre,polygonPoints} from '../land/src/geom.ts'
import {facts} from './hex-facts.js'
import {fuelCost,caution,compareRoutes,routeWarnings} from './route-comparison.js'
import places from '../vendor/cna/data/map/places.json'

const names=new Map(places.places.map(p=>[p.hex,p.name]))
const place=h=>names.has(h)?h+' · '+names.get(h):h
const verbs={move:'Move',react:'React',rail:'Rail', 'forced-retreat':'Retreat','retreat-before-assault':'Pull back'}
const verb=m=>m.assault?'Assault move':verbs[m.purpose]
const count=(n,word)=>n+' '+word+(n===1?'':'s')
const cost=r=>r.cp+' CP · '+fuelCost(r)+' fuel'+(r.dp?' · up to '+r.dp+' DP':'')

// Prefer the engine's location. Some campaign options only name a base in
// their caption. A named reference is useful for navigation, not a claim
// that this is a destination. Lane-wide and other global orders stay global.
function references(command){
  if(facts(command.hex))return [command.hex]
  const ids=(command.title+' '+(command.detail||'')).match(/\b[A-EM]\d{4}\b/g)||[]
  return [...new Set(ids.filter(facts))]
}

function choices({support,move,supply,side}){
  if(move)return [...move.targets].sort((a,b)=>a.cp-b.cp||a.path.length-b.path.length||a.hex.localeCompare(b.hex))
    .map(r=>({id:r.hex,sites:[r.hex],section:caution(r)||'No listed warnings',title:place(r.hex)+' · '+cost(r),route:r}))
  return support.commands.map(c=>{
    const rail=(support.phase==='axis-rail'||support.phase==='convoy'&&side==='Axis')?railOrder(c,facts):null
    if(rail&&support.phase==='convoy')rail.truckStage=true
    if(rail)return {...c,rail,sites:rail.from?[rail.from,rail.to]:[rail.to]}
    const road=supply&&support.phase==='convoy'?roadDelivery(c,facts):null
    if(road)return {...c,road,sites:[road.to]}
    const trip=supply&&support.phase==='convoy'?delivery(c,facts):null
    return {...c,trip,sites:trip?[trip.from,trip.to]:references(c)}
  })
}

function routeDetail(m,r){
  const notes=[]
  if(m.retreat?.note)notes.push(m.retreat.note)
  else if(m.retreat&&!r.short)notes.push('Meets the '+m.retreat.distance+'-hex order.'+
    (m.retreat.stand!==undefined?' Standing costs '+m.retreat.stand+' damage.':''))
  if(r.break_off_cp)notes.push(r.break_off_cp+' CP to break contact · '+(r.cp-r.break_off_cp)+' CP moving.')
  if(r.carrier_fuel)notes.push('Fuel · '+r.fuel+' for units + '+r.carrier_fuel+' for carriers.')
  else if(r.fuel_source && m.fuelNote)notes.push('Fuel · '+m.fuelNote(r.fuel_source)+'.')
  else if(r.fuel && m.autoSupplyFuel){
    const amount=r.fuel===m.autoSupplyFuel?r.fuel:m.autoSupplyFuel+' of '+r.fuel
    notes.push('Draw '+amount+' fuel automatically at '+m.from+'.')
  }
  else if(r.fuel)notes.push('Fuel from '+m.fuel+'.')
  if(r.dp)notes.push('Up to '+r.dp+' DP can lower cohesion.')
  if(r.ends_in_zoc)notes.push('Enemy control stops the move here.')
  if(r.may_be_interrupted)notes.push('A reaction or hidden zone may stop you early.')
  if(r.short&&!m.retreat?.note)notes.push(r.short+(r.short===1?' hex':' hexes')+' short. Lose 10% of raw points per missing hex.')
  if(m.assault)notes.push('Declares intent to attack adjacent enemies.')
  if(m.stops)notes.push('Rail stops on this route apply.')
  return notes.join(' ')
}

// App.svelte owns the active side, order construction and dispatch. A view
// can arrive before the SVG mounts. Keep only the current offer, never a save.
let offer=null,layer=null
globalThis.sandfrontOrders=next=>{
  offer=next
  layer?.update()
  return (hex,preview)=>layer?.pick(hex,preview)??false
}

export function mapOrders(board,svg,refresh){
  const root=document.createElement('div')
  root.className='sf3-orders'
  root.hidden=true
  root.innerHTML=`
    <button type="button" data-testid="sf3-plan" aria-controls="sf3-draft" aria-expanded="false"></button>
    <section id="sf3-draft" aria-label="Map order preview" hidden>
      <header><div><small></small><strong></strong></div><button type="button" data-testid="sf3-cancel">Cancel</button></header>
      <select data-testid="sf3-supply-site" aria-label="Supply site" hidden></select>
      <p data-hint></p>
      <div role="group" aria-label="Filter deliveries" data-relief hidden></div>
      <select data-testid="sf3-choice"></select>
      <div role="status" aria-live="polite" aria-atomic="true">
        <b></b><p data-detail></p><p data-warning></p>
      </div>
      <div data-ends hidden></div>
      <div data-actions>
        <button type="button" data-testid="sf3-compare" hidden></button>
        <span data-trace-hint hidden>Hover or focus to trace</span>
        <button type="button" data-testid="sf3-routes" aria-expanded="false" aria-controls="sf3-routes" hidden>Compare routes</button>
        <div id="sf3-routes" role="group" aria-label="Preview a destination" hidden>
          <div aria-hidden="true"><span>Destination</span><span>CP</span><span>Fuel</span><span>Steps</span></div>
        </div>
        <footer><button type="button" data-testid="sf3-all">All orders</button><button type="button" data-testid="sf3-confirm" disabled>Confirm</button></footer>
      </div>
    </section>`
  board.append(root)
  const q=s=>root.querySelector(s)
  const [start,cancel,compare,toggle,all,confirm]=root.querySelectorAll('button')
  const routes=q('#sf3-routes')
  const siteSelect=q('[data-testid=sf3-supply-site]'),ends=q('[data-ends]')
  const relief=q('[data-relief]')
  let filter='',matching=[],canFilter=false
  for(const [kind,label] of [['','All'],['water','Water for dry units'],['stores','Stores for short units'],['road','Off-map loads to Nofilia']]){
    const button=document.createElement('button')
    button.type='button'
    button.dataset.kind=kind
    button.setAttribute('aria-label',label)
    button.onclick=()=>{
      if(sending)return
      list(focusSite,kind)
      if(kind==='road'&&matching[0]?.road)frame(matching[0].road.to)
    }
    relief.append(button)
  }
  let railway=false,sites=null,focusSite=null
  const panel=q('section'),select=q('[data-testid=sf3-choice]'),hint=q('[data-hint]'),detail=q('[data-detail]'),warning=q('[data-warning]')
  const ns='http://www.w3.org/2000/svg',marks=document.createElementNS(ns,'g')
  marks.setAttribute('aria-hidden','true')
  marks.setAttribute('class','sf3-orders-marks')
  svg.append(marks)
  // Price a single hovered hex in screen space. Read the projected anchor
  // once per frame, with no unit scan or world render on pointer movement.
  const price=document.createElement('span')
  price.className='sf3-route-price'
  price.dataset.testid='route-quote'
  price.setAttribute('aria-hidden','true')
  const overlays=svg.querySelector('.overlays')
  let priceFrame=0
  function placePrice(){
    priceFrame=0
    const anchor=overlays.querySelector('.quote[data-route]')
    const route=anchor&&bySite.get(anchor.dataset.route)?.[0]?.route
    if(!route||draft||!anchor.getClientRects().length){price.remove();return}
    const box=board.getBoundingClientRect(),at=anchor.getBoundingClientRect()
    const x=at.left-box.left,y=at.top-box.top
    if(x<0||x>box.width||y<0||y>box.height){price.remove();return}
    const risk=caution(route)
    const name=names.get(route.hex)
    const label=(name?name+' · ':'')+cost(route)+(risk&&risk!=='Cohesion cost'?' · '+risk:'')
    if(price.textContent!==label)price.textContent=label
    price.classList.toggle('warning',!!risk)
    price.classList.toggle('below',y<152)
    price.style.left=Math.max(117,Math.min(box.width-117,x))+'px'
    price.style.top=y+'px'
    if(!price.isConnected)board.append(price)
  }
  function quote(){
    labels.schedule()
    if(!offer?.move||draft){price.remove();return}
    if(!priceFrame)priceFrame=requestAnimationFrame(placePrice)
  }
  let alternate=null,low=null
  let rows=[],bySite=new Map(),draft=null,active=false,sending=false
  let comparison=[]
  // An alternative is a transient overlay, separate from the pinned
  // selection. No call to locate, preview or issue on hover or focus.
  const trace=document.createElementNS(ns,'g')
  const traceHint=q('[data-trace-hint]')
  let tracing=null
  trace.dataset.testid='sf3-route-trace'
  const line=document.createElementNS(ns,'polyline'),end=document.createElementNS(ns,'polygon')
  trace.append(line,end)
  function clearTrace(){
    trace.remove()
    if(tracing)delete tracing.dataset.tracing
    tracing=null
    traceHint.textContent='Hover or focus to trace'
  }
  function traceRoute(option,button){
    if(tracing===button)return
    clearTrace()
    if(!active||sending||routes.hidden||!comparison.includes(option)||draft?.row===option)return
    tracing=button
    button.dataset.tracing=''
    traceHint.textContent='Tracing '+option.id
    trace.dataset.site=option.id
    line.setAttribute('points',[offer.move.from,...option.route.path].map(h=>centre(h).join(',')).join(' '))
    end.setAttribute('points',polygonPoints(option.id))
    marks.append(trace)
  }
  function expandRoutes(open){
    clearTrace()
    routes.hidden=!open
    traceHint.hidden=!open
    toggle.setAttribute('aria-expanded',String(open))
    toggle.textContent=open?'Hide routes':'Compare routes'
  }
  function showRoutes(row,previous){
    clearTrace()
    if(!row||rows.length<2){
      toggle.hidden=true
      expandRoutes(false)
      comparison=[]
      routes.querySelectorAll('button').forEach(button=>button.remove())
      return
    }
    toggle.hidden=false
    // Hold destinations in place when switching rows. The dropdown and
    // map can bring a new hex into the comparison alongside the last pick.
    if(!comparison.includes(row)){
      comparison=compareRoutes(rows,row,previous,low)
      routes.querySelectorAll('button').forEach(button=>button.remove())
      for(const option of comparison){
        const r=option.route,button=document.createElement('button')
        button.type='button'
        button.dataset.route=option.id
        const terrain=facts(option.id).terrain.replaceAll('-',' ')
        const notes=terrain+' · '+routeWarnings(r)
        const label=place(option.id)
        button.setAttribute('aria-label','Preview '+label+' · '+cost(r)+' · '+count(r.path.length,'step')+' · '+notes)
        for(const value of [label,r.cp,fuelCost(r),r.path.length,notes]){
          const cell=document.createElement('span')
          cell.textContent=value
          button.append(cell)
        }
        button.classList.toggle('warning',!!caution(r))
        // Opening the panel can put a row under a stationary pointer.
        // Only trace after the user actually moves to it or tabs to it.
        button.onpointermove=button.onfocus=()=>traceRoute(option,button)
        button.onpointerleave=button.onblur=()=>{if(tracing===button)clearTrace()}
        button.onclick=()=>{
          if(!sending&&!routes.hidden&&comparison.includes(option)&&draft?.row!==option)choose(option,true)
        }
        routes.append(button)
      }
    }
    for(const button of routes.querySelectorAll('button')){
      button.setAttribute('aria-pressed',String(button.dataset.route===row.id))
    }
  }
  const selection=document.createElementNS(ns,'g')
  const labels=railLabels(board,selection)
  const baseShapes=new Map(),nearby=new Set()
  function outline(h,target){
    const shape=document.createElementNS(ns,'polygon')
    shape.setAttribute('points',polygonPoints(h))
    shape.dataset.site=h
    if(target===selection)shape.classList.add('chosen')
    else if(sites?.get(h)?.needs.length)shape.classList.add('shortage')
    else if(sites?.get(h)?.stock?.dump)shape.classList.add('depot')
    if(sites&&target!==selection)baseShapes.set(h,shape)
    target.append(shape)
  }
  function mark(row){
    const previous=selection.querySelector('.destination')?.dataset.site
    const destination=row?.route?.hex??row?.trip?.to??row?.rail?.to??row?.road?.to
    selection.replaceChildren()
    for(const h of row?.sites||(focusSite?[focusSite]:[]))outline(h,selection)
    if(row?.trip||row?.rail?.from)selection.firstElementChild.classList.add('source')
    if(destination)selection.lastElementChild.classList.add('destination')
    labels.show(row)
    if(sites){
      for(const h of nearby)baseShapes.get(h)?.classList.remove('related')
      nearby.clear()
      const selected=sites.get(focusSite)
      if(!row&&(selected||filter)){
        for(const r of matching){
          if(r.road)nearby.add(r.road.to)
          if(!r.trip)continue
          if(r.trip.from===focusSite)nearby.add(r.trip.to)
          else if(r.trip.to===focusSite)nearby.add(r.trip.from)
          else if(!focusSite)nearby.add(r.trip.to)
        }
        for(const h of nearby)baseShapes.get(h)?.classList.add('related')
      }
      marks.classList.toggle('focused',!!row?.trip||!!row?.road||nearby.size>0)
    }
    price.remove()
    // A single referenced base can be inspected without committing the
    // order. Trips with two endpoints keep the player's selected site.
    offer.pin(row?.sites.length===1?row.sites[0]:null)
    // Reflow map captions around a new endpoint, never on hover.
    if(previous!==destination)refresh()
  }
  function reset(){
    draft=null
    compare.hidden=true
    alternate=null
    compare.textContent=''
    confirm.disabled=true
    confirm.textContent=offer?.move?'Confirm '+verb(offer.move).toLowerCase():'Confirm order'
    q('b').textContent=detail.textContent=warning.textContent=''
  }
  // Put a requested destination in the unobstructed part of the map.
  // Measure after filling the draft because wrapping changes its height.
  let closeFrame
  function frame(hex){
    const map=board.getBoundingClientRect(), card=panel.getBoundingClientRect()
    const left=card.left-map.left, top=card.top-map.top
    let offset
    if(card.width && left<=map.width/2+135 && top<=map.height/2+135){
      if(left>=Math.max(230,top-48))offset={x:(left-map.width)/2,y:0}
      else if(top>132)offset={x:0,y:(top+48-map.height)/2}
    }
    closeFrame=offer.locate(hex,offset)
  }
  async function choose(row,locate=false){
    const previous=draft?.row
    reset()
    mark(row)
    if(offer.move){
      hint.hidden=!!row
      showRoutes(row,previous)
      alternate=row===low?previous:low
      // A nearby hex at the same price adds no useful trade-off. Still
      // offer a return to the player's own previous destination.
      if(row&&alternate===low&&low&&!caution(row.route)&&low.route.cp===row.route.cp&&
        fuelCost(low.route)>=fuelCost(row.route)&&low.route.path.length>=row.route.path.length)alternate=null
      if(alternate&&alternate!==row){
        compare.hidden=false
        const route=alternate.route
        const saving=row?row.route.cp-route.cp:0
        const verb=alternate!==low?'Back to ':row?'Compare ':'Preview '
        const benefit=saving>0?'save '+saving+' CP':alternate===low?'no listed warning':''
        compare.textContent=verb+alternate.id+' · '+route.cp+' CP'+(benefit?' · '+benefit:'')
        compare.title=alternate===low?'Lowest CP among routes without a listed warning':'Preview the previous destination again'
      }
    }
    if(sites){
      q('strong').textContent=row?.road?'Send '+row.road.amount+' '+row.road.kind+' · '+row.road.park:
        row?.trip?'Send '+row.trip.cargo+' · '+row.trip.park:
        row?'Preview order':focusSite?place(focusSite):'Select a supply site'
      showEnds(ends,row?.trip,sites,h=>{if(!sending)frame(h)},row?.road)
      siteSelect.hidden=!!row
      relief.hidden=!!row||!canFilter
      hint.hidden=!!row
      select.hidden=!select.options.length||select.disabled||!!row?.trip||!!row?.road
      all.hidden=!row
      all.textContent='Change'
    }
    if(railway||row?.rail){
      hint.hidden=!!row
      railEnds(ends,row?.rail,h=>{if(!sending)frame(h)})
    }
    if(!row)return
    select.value=row.id
    const ticket=draft={row}
    let action
    if(row.route){
      const r=row.route
      q('b').textContent=(names.get(offer.move.from)||offer.move.from)+' → '+(names.get(r.hex)||r.hex)+
        ' · '+facts(r.hex).terrain+' terrain · '+count(r.path.length,'step')
      detail.textContent=routeDetail(offer.move,r)
    }else if(row.rail){
      const r=row.rail
      q('b').textContent=r.cargo||row.title
      detail.textContent=railDetail(row)
      action=r.action
    }else if(row.road){
      const r=row.road
      q('b').textContent=r.count+' '+r.class+(r.count===1?' truck':' trucks')+' · '+r.fuel+' travel fuel'
      detail.textContent=(r.fuel-r.extra)+' aboard · '+r.extra+' from '+r.from+'. Travel starts next stage. '+roadArrival(r)
      action='Dispatch to Nofilia'
    }else if(row.trip){
      q('b').textContent='Units draw cargo separately.'
      detail.textContent='Trip · '+row.detail.replace(/^1 (\w+) trucks/,'1 $1 truck')
    }else{
      q('b').textContent=row.title+(row.hex&&!row.title.includes(row.hex)?' · '+place(row.hex):'')
      detail.textContent=row.detail||offer.support.hint
      // Only describe the currently offered action. An ordinary rebuild adds
      // combat strength, and completing a refit is a separate order.
      if(row.id.startsWith('rebuild-')&&row.title.endsWith(' · cadre')){
        detail.textContent+=' · The HQ returns without combat strength.'
        action='Rebuild HQ'
      }else if(row.id.startsWith('refit-')){
        detail.textContent+=' · Guns change when you finish the refit.'
        action='Start refit'
      }else if(row.id.startsWith('stop.field.')){
        detail.textContent+=' · No refund.'
        action='Abandon project'
      }
    }
    confirm.textContent='Checking…'
    if(locate&&row.rail)frame(row.rail.to)
    else if(locate&&row.trip)frame(row.trip.to)
    else if(locate&&row.sites.length===1)frame(row.sites[0])
    try{
      const why=await offer.check(row.id)
      if(draft!==ticket)return
      if(typeof why==='string'&&why){warning.textContent=why;confirm.textContent='Unavailable';return}
      if(why?.extra)detail.textContent='Also moving · '+count(why.extra,'attached unit')+'. '+detail.textContent
      if(why?.pin)ticket.pin=why.pin
      warning.textContent=[ticket.pin,why?.note||row.warning].filter(Boolean).join(' ')
      confirm.textContent=row.trip?'Dispatch trucks':offer.move?'Confirm '+verb(offer.move).toLowerCase():
        row.section==='First line'&&/^attach-T\d+/.test(row.id)?'Assign trucks':action||'Confirm order'
      confirm.disabled=false
    }catch{
      if(draft===ticket){warning.textContent='Could not check this order. Choose again.';confirm.textContent='Unavailable'}
    }
  }
  function list(site,kind=''){
    focusSite=site
    const m=offer.move,available=site?bySite.get(site):rows
    const trips=sites&&offer.support.phase==='convoy'
    const water=trips?reliefOrders(available,sites,'water'):[]
    const stores=trips?reliefOrders(available,sites,'stores'):[]
    const road=trips?available.filter(row=>row.road):[]
    const groups={'':available,water,stores,road}
    filter=groups[kind].length?kind:''
    const items=matching=groups[filter]
    canFilter=[water,stores,road].some(group=>group.length>0&&group.length<available.length)
    for(const btn of relief.children){
      const key=btn.dataset.kind,n=groups[key].length
      btn.hidden=!n||!!key&&n===available.length
      btn.textContent=key==='road'?'Nofilia · '+n:key?(key==='water'?'Water':'Stores')+' · '+n+(n===1?' run':' runs'):'All'
      btn.setAttribute('aria-pressed',String(filter===key))
    }
    all.hidden=!site||items.length===rows.length
    hint.hidden=false
    hint.textContent=m?(m.retreat?'Retreat '+m.retreat.distance+(m.retreat.distance===1?' hex. ':' hexes. '):'')+
      (low?'Teal has no listed warnings. Check amber or dashed edges before moving.':'Pick a destination to check the cost and risks.')
      :site?'Orders at or referring to '+place(site)+'.'
        :bySite.size?'Click a gold outline or choose an order from any site.':'These orders have no single map site.'
    if(m?.retreat?.note)hint.textContent=m.retreat.note
    if(sites){
      siteSelect.value=site||''
      hint.textContent=site
        ?describeSite(sites.get(site),offer.support.phase)||'Orders at '+place(site)
        :'Select a depot or stack. Dashed red edges mark reported shortages.'
      if(filter==='road')hint.textContent='Load off-map for Nofilia. Travel starts next stage. Choose a load to check unloading.'
      else if(filter)hint.textContent=(filter==='water'?'Water for dry units':'Stores for units reporting shortages')+
        ' · most affected units first. Issue supplies separately.'
    }
    if(railway)hint.textContent=(site?place(site)+' · ':'')+count(items.length,'order')+
      ' this turn. Select a marked station or choose an order.'
    const title=m?'Choose destination':'Choose order'
    select.setAttribute('aria-label',title)
    select.replaceChildren(new Option(title+' · '+items.length,''))
    const sections=new Map()
    for(const row of items){
      const need=filter&&row.trip?sites.get(row.trip.to)[filter]+(filter==='water'?' dry':' short')+' · ':''
      const label=row.rail?.kind==='Trucks'?row.rail.from+' → '+row.rail.to+' · '+row.rail.cargo:need+(optionLabel(row,site)||((!m&&row.hex&&!row.title.includes(row.hex)?row.hex+' · ':'')+row.title))
      const section=row.rail?.kind||(row.trip&&site?row.trip.from===site?'Send from '+site:'Deliver to '+site:row.section)
      const option=new Option(label,row.id)
      if(!section)select.add(option)
      else{
        if(!sections.has(section)){
          const group=document.createElement('optgroup')
          group.label=section
          sections.set(section,group)
          select.append(group)
        }
        sections.get(section).append(option)
      }
    }
    select.disabled=!items.length
    const blocked=!!m?.fuelShort&&!items.length
    select.hidden=blocked || !m&&!sites&&items.length===1
    confirm.hidden=blocked
    cancel.textContent=blocked?'Back to stack':'Cancel'
    if(select.hidden&&!railway&&!m)hint.textContent=offer.support.hint
    choose(!sites&&items.length===1?items[0]:null, !site)
    if(!items.length&&sites){
      if(!hint.textContent.includes('No truck delivery'))hint.textContent+='\nNo local order listed now.'
      return
    }
    if(!items.length)hint.textContent=m?.refusal||'No destinations available. Check the selected pieces in the orders panel.'
  }
  function pick(hex,preview=false){
    if(!active && preview && offer?.move?.resumed && bySite.has(hex))setOpen(true)
    if(!active)return false
    if(sending)return true
    const here=bySite.get(hex)
    if(!here){
      choose(null)
      select.hidden=select.disabled
      select.value=''
      warning.textContent='No available '+(offer.move?'route to ':'order at ')+hex+'. Pick another hex or cancel.'
    }else if(offer.move)choose(here[0])
    else list(hex)
    return true
  }
  function setOpen(open){
    active=open
    offer?.planning(open)
    board.classList.toggle('sf3-planning',open)
    start.hidden=open
    start.setAttribute('aria-expanded',String(open))
    panel.hidden=!open
    if(open){
      panel.classList.toggle('supply-orders',!!sites||railway)
      if(sites)fillSites(siteSelect,sites,place)
      all.textContent='All orders'
      // The offer is immutable until invalidation. Draw its sites once and
      // replace only the selected outline while browsing support orders.
      const outlines=document.createDocumentFragment()
      if(!offer.move)for(const h of bySite.keys())outline(h,outlines)
      marks.append(outlines,selection)
      q('small').textContent=offer.side+' · '+(offer.move?offer.move.from:offer.support.title)
      const m=offer.move
      q('strong').textContent=m?verb(m)+' · '+(m.pieces.length===1?'1 selected · '+m.pieces[0]:m.pieces.length+' selected'):'Preview order'
      list(!m&&bySite.has(offer.hex)?offer.hex:null)
      if(railway&&!focusSite&&bySite.size&&!draft)frame(bySite.keys().next().value)
      ;(sites?siteSelect:select.disabled||select.hidden?cancel:select).focus({preventScroll:true})
    }else{
      closeFrame?.()
      closeFrame=undefined
      offer?.pin(null)
      labels.clear()
      selection.replaceChildren()
      focusSite=null
      filter=''
      matching=[]
      relief.hidden=true
      ends.hidden=siteSelect.hidden=true
      siteSelect.replaceChildren()
      ends.replaceChildren()
      marks.replaceChildren()
      marks.classList.remove('focused')
      nearby.clear()
      baseShapes.clear()
      select.replaceChildren()
      showRoutes(null)
      q('small').textContent=q('strong').textContent=hint.textContent=''
      reset()
    }
    refresh()
  }
  function update(){
    sending=false
    price.remove()
    siteSelect.disabled=cancel.disabled=all.disabled=false
    if(active)setOpen(false)
    root.hidden=!offer
    rows=offer?choices(offer):[]
    low=offer?.move?rows.find(row=>!caution(row.route)):null
    bySite=new Map()
    for(const row of rows)for(const h of row.sites){
      if(!bySite.has(h))bySite.set(h,[])
      bySite.get(h).push(row)
    }
    railway=!offer?.move&&offer?.support?.phase==='axis-rail'
    sites=!railway&&offer?.supply?supplySites(offer.supply,bySite,facts):null
    if(sites)for(const hex of sites.keys())if(!bySite.has(hex))bySite.set(hex,[])
    const m=offer?.move,n=bySite.get(offer?.hex)?.length||0
    const only=rows.length===1&&rows[0].sites.length===1?rows[0].sites[0]:null
    start.textContent=!offer?'':m?'Preview '+(m.purpose==='react'?'reaction':verb(m).toLowerCase())+' · '+m.from
      :only?'Order · '+only:n?'Orders · '+n+' here':'Orders · '+rows.length+' total'
    if(sites)start.textContent=sites.has(offer.hex)?'Supply · '+offer.hex:'Supply · '+sites.size+' sites'
    if(railway)start.textContent='Rail · '+count(rows.length,'order')
    start.title=m?.resumed?'Movement after contact. Click a destination to preview it before confirming.':
      m?'Preview a route before committing. Direct map clicks still move immediately.':'Find and preview support orders across the theatre'
    if(m?.purpose==='move' && !rows.length && !m.fuelShort){
      start.textContent='Movement details · '+m.from
      start.title='Review this selection. No move is available.'
    }
    if(m?.fuelShort && !rows.length){
      start.textContent='Need '+m.fuelShort+' more fuel · '+m.from
      start.title=m.refusal
    }
    // Keep the accessible name in step with the location and order mode.
    start.setAttribute('aria-label',start.textContent)
    if(!m&&!rows.length&&!sites?.size)root.hidden=true
  }
  function dismiss(){
    if(sending)return
    setOpen(false)
    start.focus({preventScroll:true})
  }
  function escape(event){
    if(event.key!=='Escape'||!active||event.target?.closest?.('[data-testid="reader"]')||document.querySelector('dialog[open]'))return
    event.preventDefault()
    event.stopPropagation()
    dismiss()
  }
  document.addEventListener('keydown',escape,true)
  // A tap selects a stack on pointerup. On a compact board this can
  // place the new preview button directly under the same finger before
  // the compatibility click arrives. Only open on a separate gesture.
  let pressed=false
  start.onpointerdown=()=>{pressed=true}
  start.onpointercancel=()=>{pressed=false}
  start.onclick=event=>{
    const deliberate=pressed||event.detail===0
    pressed=false
    if(deliberate)setOpen(true)
  }
  cancel.onclick=dismiss
  toggle.onclick=()=>{
    if(sending||!draft?.row.route)return
    expandRoutes(routes.hidden)
    frame(draft.row.id)
  }
  compare.onclick=()=>{
    if(alternate&&!sending)choose(alternate,true)
    if(compare.hidden)select.focus({preventScroll:true})
  }
  select.onchange=()=>choose(rows.find(row=>row.id===select.value),true)
  siteSelect.onchange=()=>{
    const hex=siteSelect.value
    list(hex||null)
    if(hex)frame(hex)
  }
  all.onclick=()=>{
    list(sites?focusSite:null,filter)
    ;(sites?siteSelect:select).focus({preventScroll:true})
  }
  confirm.onclick=async()=>{
    if(!draft||sending||confirm.disabled)return
    clearTrace()
    const ticket=draft
    sending=siteSelect.disabled=confirm.disabled=cancel.disabled=select.disabled=all.disabled=true
    confirm.textContent='Sending…'
    try{
      if(await offer.issue(ticket.row.id))return // a new offer replaces this draft
    }catch{ /* preserve the selection and let the native log explain refusals */ }
    if(ticket!==draft)return
    sending=siteSelect.disabled=cancel.disabled=select.disabled=all.disabled=false
    warning.textContent=offer.move?.assault
      ? (ticket.pin||'Assault move declined. Check the log.')+' To try a normal move, cancel and untick Assault.'
      : 'Order declined. Check the log, then choose again or cancel.'
    confirm.textContent='Declined'
  }
  layer={update,pick}
  update()
  return {
    get active(){return active},
    quote,
    close(){
      layer=null
      if(active)setOpen(false)
      document.removeEventListener('keydown',escape,true)
      cancelAnimationFrame(priceFrame)
      price.remove()
      marks.remove()
      root.remove()
    }
  }
}
