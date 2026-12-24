import {services} from './unit-reader.js'
import {serviceStrip} from './service-icons.js'

export function asUnit(row){
 const axis=row.side==='axis'
 return {kind:row.kind,side:axis?'Axis':'Commonwealth',color:axis?0xb54c2b:0x25689d,
  name:row.name,hex:row.hex,service:row}
}

// A branch is a map filter. A marker always refers to one identified
// squadron or vessel, never a synthetic blend of everyone at a base.
export function serviceLayer(board,refresh,inspect){
 const tabs=document.createElement('div'),pins=document.createElement('div')
 tabs.className='sf3-services'
 tabs.setAttribute('role','group');tabs.setAttribute('aria-label','Air and naval resources')
 tabs.innerHTML='<button data-branch="air" aria-pressed="false"><svg viewBox="0 0 24 24"><path d="M10 9L11 3Q12 0 13 3L14 9L22 14V16L13 14V19L16 21V22L12 21L8 22V21L11 19V14L2 16V14Z"/></svg>Air</button><button data-branch="navy" aria-pressed="false"><svg viewBox="0 0 24 24"><circle cx="12" cy="5" r="3"/><path d="M12 8V21M6 10H18M3 14Q4 19 12 21Q20 19 21 14M2 18L3 14L7 16M17 16L21 14L22 18"/></svg>Navy</button>'
 pins.className='sf3-pins'
 board.append(pins,tabs)
 const buttons=Array.from(tabs.children)
 let mode='',chosen=null,rows=[],byHex=new Map(),lastSide=null
 const available=hex=>hex&&board.querySelector('.base .hexes [data-hex="'+hex+'"]')
 function locate(row){
  if(!available(row.hex))return
  const form=board.querySelector('form.controls'),input=form.querySelector('input')
  input.value=row.hex
  input.dispatchEvent(new Event('input',{bubbles:true}))
  form.requestSubmit()
 }
 function pick(row,go=true){
  chosen=row
  if(go)locate(row)
  refresh()
 }
 function setMode(key,go=true){
  const previous=chosen
  mode=key;rows=services[key]||[];chosen=null;byHex=new Map()
  pins.replaceChildren()
  if(!rows.length)mode=''
  board.classList.toggle('sf3-filter',!!mode)
  for(const b of buttons){
   b.setAttribute('aria-pressed',String(b.dataset.branch===mode))
   b.hidden=!services[b.dataset.branch].length
   b.title=b.dataset.branch==='air'?'Squadrons and flight readiness':'Ships, cargo and operations'
  }
  tabs.hidden=buttons.every(b=>b.hidden)
  if(!mode){refresh();return}
  lastSide=rows[0].side
  for(const row of rows){
   if(!row.hex)continue
   if(!byHex.has(row.hex))byHex.set(row.hex,[])
   byHex.get(row.hex).push(row)
  }
  pick(rows.find(r=>r.id===previous?.id&&r.kind===previous.kind)||rows.find(r=>r.hex)||rows[0],go)
 }
 for(const b of buttons)b.onclick=()=>setMode(mode===b.dataset.branch?'':b.dataset.branch)
 function reload(){
  if(services[mode]?.[0]?.side!==lastSide)mode=''
  setMode(mode,false)
 }
 function escape(e){
  if(mode&&e.key==='Escape'&&!document.querySelector('dialog[open]')&&!board.querySelector('.sf3-roster:not([hidden])')){
   e.stopPropagation()
   const tab=buttons.find(b=>b.dataset.branch===mode)
   setMode('');tab.focus({preventScroll:true})
  }
 }
 document.addEventListener('sf3-unit-report',reload)
 board.addEventListener('keydown',escape)
 reload()
 function mapRows(){
  const result=new Map()
  for(const [hex,members] of byHex)result.set(hex,chosen.hex===hex?chosen:members[0])
  return result
 }
 function draw(project,width,height){
  const occupied=[],keep=new Set()
  if(!mode)return
  const entries=[...mapRows()].sort((a,b)=>Number(b[1]===chosen)-Number(a[1]===chosen))
  for(const [hex,row] of entries){
   const point=project(hex)
   if(!point)continue
   const {x,y,r,topRadius}=point,active=row===chosen,members=byHex.get(hex)
   const w=active?106:76,cy=y+Math.min(114,topRadius*.74)+14
   if(x<w/2||x>width-w/2||cy>height-24||cy<26||occupied.some(b=>Math.abs(b.x-x)<(b.w+w)/2+4&&Math.abs(b.cy-cy)<51))continue
   occupied.push({x,cy,w});keep.add(hex)
   let pin=pins.querySelector('[data-base="'+hex+'"]')
   if(!pin){
    pin=document.createElement('button');pin.dataset.base=hex
    pin.innerHTML='<span></span><canvas></canvas>'
    pins.append(pin)
   }
   if(pin._row!==row||pin._active!==active){
    pin._row=row;pin._active=active
    pin.setAttribute('aria-pressed',String(active))
    const label=row.kind==='air'?row.id:row.name.replace('Coastal ship ','Ship ')
    pin.firstChild.textContent=label+(members.length>1?'  +'+(members.length-1):'')
    pin.title=row.name+' · '+row.location
    pin.setAttribute('aria-label',pin.title+(active?' · Inspect':' · Select'))
    serviceStrip(pin.lastChild,row,w)
    pin.onclick=()=>active?inspect(asUnit(row)):pick(row)
   }
   Object.assign(pin.style,{left:x+'px',top:cy+'px',width:w+'px'})
  }
  for(const b of Array.from(pins.children))if(!keep.has(b.dataset.base))b.remove()
 }
 return {pick,draw,mapRows,get active(){return chosen},
  get stack(){return chosen?{service:true,hex:'@'+mode,members:rows,active:chosen}:null},
  leave(){setMode('')},locate(){if(chosen)locate(chosen)},
  close(){document.removeEventListener('sf3-unit-report',reload);board.removeEventListener('keydown',escape);tabs.remove();pins.remove();board.classList.remove('sf3-filter')}}
}
