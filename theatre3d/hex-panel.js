import {facts,directions,sideLabel,describe} from './hex-facts.js'
import {drawHex} from './hex-diagram.js'
import locations from '../vendor/cna/data/map/places.json'

const names=new Map(locations.places.map(p=>[p.hex,p.name]))
const terrain=tag=>tag[0].toUpperCase()+tag.slice(1).replaceAll('-',' ')

// A read-only map inspector. Only the caller may use an ID for game navigation.
export function mountHex(host,img,onChange){
  host.innerHTML=`
    <div class="hex-heading">
      <div role="status" aria-atomic="true"><h2></h2><div class="hex-summary"></div></div>
      <form aria-label="Inspect campaign hex">
        <input data-probe aria-label="Campaign hex ID" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="E1730">
        <button type="submit">Inspect</button>
      </form>
      <div class="hex-error" role="alert"></div>
    </div>
    <div class="hex-map"><canvas aria-label="Selected hex and neighbors, north up. Use the direction buttons to inspect a neighbor."></canvas></div>
    <div class="hex-links" role="group" aria-label="Inspect a neighboring hex">
      <div class="hex-key"><span>Neighboring hex</span><span>Shared side</span></div>
    </div>`
  const q=s=>host.querySelector(s)
  const input=q('[data-probe]'),error=q('.hex-error'),canvas=q('canvas'),links=q('.hex-links')
  const ctx=canvas.getContext('2d')
  let id,rows=[],hit=null,highlight=null,start=null,disposed=false
  function paint(){
    if(disposed||!id||host.hidden||!img.naturalWidth)return
    const {width:w,height:h}=canvas.getBoundingClientRect()
    if(!w||!h)return
    const ratio=Math.min(2,window.devicePixelRatio||1)
    const width=Math.round(w*ratio),height=Math.round(h*ratio)
    if(canvas.width!==width||canvas.height!==height){canvas.width=width;canvas.height=height}
    ctx.setTransform(width/w,0,0,height/h,0,0)
    ctx.clearRect(0,0,w,h)
    hit=drawHex(ctx,img,id,w,h,highlight)
  }
  function mark(dir){
    if(dir===highlight)return
    highlight=dir
    for(const btn of buttons)btn.classList.toggle('is-highlighted',btn.dataset.dir===dir)
    paint()
  }
  // Keep the same buttons mounted so keyboard focus survives a change of center.
  const buttons=Array.from({length:6},(_,i)=>{
    const btn=document.createElement('button')
    btn.type='button'
    btn.innerHTML='<b></b><span class="hex-destination"><strong></strong><span></span></span><span class="hex-features"></span>'
    btn.onclick=()=>{if(rows[i].id)show(rows[i].id)}
    btn.onpointerenter=e=>{if(e.pointerType==='mouse')mark(rows[i].dir)}
    btn.onfocus=()=>mark(rows[i].dir)
    btn.onblur=btn.onpointerleave=()=>mark(null)
    links.append(btn)
    return btn
  })
  links.insertAdjacentHTML('beforeend',`<div class="hex-guide">Choose a neighbor on the map or in the list. <strong>Gold bars</strong> mark sides with one or more features. Press <strong>−</strong> to return to the maps.</div>`)
  function clearError(){
    error.textContent=''
    input.removeAttribute('aria-invalid')
  }
  function show(next){
    const cell=facts(next)
    if(disposed||!cell)return
    clearError()
    start=null
    id=next
    rows=directions(id)
    input.value=id
    q('h2').textContent=[id,names.get(id)].filter(Boolean).join('  ·  ')
    const info=new Set(describe(id,2).split(' · '))
    if(cell.settlement)info.add(terrain(cell.settlement))
    q('.hex-summary').textContent=[...info].join(' · ')
    rows.forEach((s,i)=>{
      const btn=buttons[i]
      btn.dataset.dir=s.dir
      btn.setAttribute('aria-disabled',String(!s.id))
      btn.querySelector('b').textContent=s.dir
      btn.querySelector('strong').textContent=s.id||'Map edge'
      btn.querySelector('.hex-destination span').textContent=s.id?terrain(facts(s.id).terrain):''
      btn.querySelector('.hex-features').textContent=sideLabel(s)+(s.seam?' · Sheet join':'')
      btn.classList.toggle('is-marked',!!s.features.length)
    })
    onChange(id)
    paint()
  }
  input.onfocus=()=>input.select()
  input.oninput=clearError
  input.onkeydown=e=>{if(e.key!=='Escape')e.stopPropagation()}
  q('form').onsubmit=e=>{
    e.preventDefault()
    const next=input.value.trim().toUpperCase()
    if(facts(next))show(next)
    else{
      input.setAttribute('aria-invalid','true')
      error.textContent='Unknown campaign hex. Try E1730.'
      input.focus()
      input.select()
    }
  }
  function pick(e){
    const box=canvas.getBoundingClientRect()
    const candidate=hit?.(e.clientX-box.left,e.clientY-box.top)
    return rows.find(s=>s.id&&s.id===candidate)
  }
  canvas.onpointerdown=e=>{
    start=e.isPrimary&&e.button===0?{x:e.clientX,y:e.clientY,id:e.pointerId}:null
    if(start)canvas.setPointerCapture(e.pointerId)
  }
  const moved=e=>Math.hypot(e.clientX-start.x,e.clientY-start.y)>6
  canvas.onpointermove=e=>{
    if(start&&moved(e))start=null
    if(e.pointerType==='mouse'&&!e.buttons){
      const target=pick(e)
      canvas.style.cursor=target?'pointer':'default'
      mark(target?.dir??null)
    }
  }
  canvas.onpointerleave=()=>mark(null)
  canvas.onpointercancel=canvas.onlostpointercapture=()=>{start=null}
  canvas.onpointerup=e=>{
    const target=start&&start.id===e.pointerId&&!moved(e)&&pick(e)
    start=null
    if(target){mark(null);show(target.id)}
  }
  const observer=new ResizeObserver(paint)
  observer.observe(canvas)
  img.addEventListener('load',paint)
  document.fonts.ready.then(paint)
  return {show,dispose(){
    disposed=true
    observer.disconnect()
    img.removeEventListener('load',paint)
    host.replaceChildren()
  }}
}
