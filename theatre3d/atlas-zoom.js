// Zoom changes only the atlas viewport. No game pointer or order handlers are involved.
export function zoomTools(container,panels,focusPlace){
  const button=s=>container.querySelector('[data-zoom="'+s+'"]')
  const levels=[1,1.5,2,3,4,5]
  let level=0
  // Campaign detail advances even at the raster limit. Geography has no extra layers.
  function limit(){
    if(!panels[0].hidden)return levels.length-1
    const width=Math.max(panels[1].querySelector('div').clientWidth,775)
    const stop=levels.findIndex(f=>width*f>=4200)
    return stop===-1?4:Math.min(4,stop)
  }
  function set(l){
    const max=limit()
    level=Math.max(0,Math.min(max,l))
    const factor=levels[level]
    container.classList.toggle('atlas-zoomed',level>0)
    container.classList.toggle('atlas-deep',level===5)
    container.dataset.zoomLevel=String(factor)
    if(level!==5)for(const panel of panels){
      const box=panel.querySelector('div'),map=panel.querySelector('canvas')
      map.style.width=level?Math.min(4200,Math.max(box.clientWidth,775)*factor)+'px':'100%'
    }
    const current=document.activeElement
    button('in').disabled=level===max
    button('out').disabled=!level
    const title=level===5?'Hex':factor+'×'
    button('reset').textContent=title
    button('reset').setAttribute('aria-label','Reset atlas zoom, currently '+title)
    button('in').textContent=level===4&&!panels[0].hidden?'+ Hex':'+'
    button('in').title=level===4&&!panels[0].hidden?'Examine the six sides':'Zoom in'
    button('out').title=level===5?'Return to the maps':'Zoom out'
    if(current?.disabled&&container.contains(current))button('reset').focus({preventScroll:true})
    focusPlace(factor)
  }
  button('in').onclick=()=>set(level+1)
  button('reset').onclick=()=>set(0)
  button('out').onclick=()=>set(level-1)
  container.addEventListener('keydown',e=>{
    if(e.ctrlKey||e.altKey||e.metaKey||e.target.closest('select,input'))return
    const action=e.key==='+'||e.key==='='?'in':e.key==='-'?'out':e.key==='0'?'reset':null
    if(action){e.preventDefault();button(action).click()}
  })
  for(const panel of panels){
    const box=panel.querySelector('div'),canvas=panel.querySelector('canvas')
    let start=null,drag=false
    canvas.addEventListener('pointerdown',e=>{
      if(e.button!==0||!e.isPrimary){drag=true;return}
      drag=false
      start={id:e.pointerId,x:e.clientX,y:e.clientY,left:box.scrollLeft,top:box.scrollTop}
      if(e.pointerType!=='touch')canvas.setPointerCapture(e.pointerId)
    })
    canvas.addEventListener('pointermove',e=>{
      if(start?.id!==e.pointerId)return
      const x=e.clientX-start.x,y=e.clientY-start.y
      if(Math.hypot(x,y)>4)drag=true
      if(drag&&e.pointerType!=='touch'){box.scrollTo(start.left-x,start.top-y);canvas.style.cursor='grabbing'}
    })
    canvas.addEventListener('pointerup',e=>{if(start?.id===e.pointerId)start=null})
    const cancel=e=>{if(start?.id===e.pointerId){start=null;drag=true}}
    canvas.addEventListener('pointercancel',cancel)
    canvas.addEventListener('lostpointercapture',cancel)
    canvas.addEventListener('click',e=>{if(drag)e.stopImmediatePropagation()},true)
    canvas.addEventListener('dblclick',()=>{if(!drag)button('in').click()})
  }
  set(0)
  return Object.assign(()=>set(level),{inspect:()=>set(5),overview:()=>set(4)})
}
