import {channels,levels,individual,revision} from './unit-reader.js'
export {levels,gearBand,individual,supplyStack,stackLevels,channels} from './unit-reader.js'
import {drawKit} from './unit-icons.js'
import {asUnit} from './services.js'
import {serviceStrip} from './service-icons.js'
const titles=['Fuel','Water','Ammo','Readiness']
const shortLabels={
  'None carried':'Empty','Standard issue covered':'Covered','Not applicable':'N/A',
  'Coverage unknown':'Unknown','Water shortage':'Shortage','Below issue':'Low'
}
function renderIcon(canvas,row,width){
  if(row.metrics)return serviceStrip(canvas,row,width)
  const values=levels(row)
  canvas.width=width*2;canvas.height=Math.round(width*.29)*2
  const ctx=canvas.getContext('2d',{willReadFrequently:true})
  canvas.hidden=!ctx||!!ctx.isContextLost?.()
  if(!canvas.hidden){
    ctx.scale(2,2)
    drawKit(ctx,width/2,canvas.height/4,width,values)
  }
  const summary=channels.map((k,i)=>titles[i]+' '+row[k].label).join(', ')
  canvas.setAttribute('role','img')
  canvas.setAttribute('aria-label',summary)
  canvas.title=summary
}

// Input here changes only the chosen miniature. The original movement
// checkboxes and stack order stay with the game.
export function supplyDock(board,refresh,inspect,service){
  const panel=document.createElement('section')
  panel.className='sf3-supply'
  panel.setAttribute('aria-label','Formation supplies')
  panel.hidden=true
  panel.innerHTML=`<div class="sf3-team">
    <button data-prev aria-label="Previous unit">‹</button>
    <button data-list aria-expanded="false"></button>
    <button data-next aria-label="Next unit">›</button>
    <button data-dismiss aria-label="Hide unit supplies">×</button>
  </div>
  <div class="sf3-roster" role="group" aria-label="Choose a unit" hidden></div>
  <button data-location hidden></button>
  <button data-status><canvas></canvas>
    ${titles.map(t=>'<span>'+t+'<b></b></span>').join('')}
    <strong>Inspect unit ↗</strong>
  </button>
  <div class="sf3-announcement" role="status" aria-atomic="true"></div>`
  const reopen=document.createElement('button')
  reopen.dataset.reopen=''
  reopen.textContent='Unit supplies ▴'
  reopen.hidden=true
  board.append(panel,reopen)
  const $=s=>panel.querySelector(s)
  const base=$('[data-location]')
  base.onclick=()=>service.locate()
  const target=()=>current.metrics?asUnit(current):individual(stack,current)
  const list=$('[data-list]'),roster=$('.sf3-roster'),status=$('[data-status]')
  const announcement=$('.sf3-announcement')
  let stack=null,current=null,last='',hex=null,dismissed=null,restoring=false
  // The textual readings remain available if the graphics device resets.
  // Rebuild using the current side and selection, never a captured unit.
  panel.addEventListener('contextlost',event=>{
    if(event.target instanceof HTMLCanvasElement)event.target.hidden=true
  },true)
  panel.addEventListener('contextrestored',event=>{
    if(event.target instanceof HTMLCanvasElement && current && !panel.hidden){
      last=''
      refresh()
    }
  },true)
  function layout(){
    if(roster.hidden)return
    const box=board.getBoundingClientRect(),dock=panel.getBoundingClientRect()
    const right=box.right-dock.right>=dock.width+16
    const space=dock.bottom-Math.max(0,box.top)-86
    const above=space-dock.height-6
    // On a short board swap the icon strip for a scrolling picker. Measuring
    // the team header leaves the active row visible even with wrapped names.
    const inline=!right&&(panel.dataset.roster==='inline'||above<144)
    panel.dataset.roster=right?'right':inline?'inline':'above'
    const room=right?space:inline?space-$('.sf3-team').offsetHeight-8:above
    roster.style.maxHeight=Math.max(54,Math.min(310,room))+'px'
  }
  function reveal(button){
    if(!button)return
    button.focus({preventScroll:true})
    roster.scrollTop=Math.max(0,button.offsetTop-(roster.clientHeight-button.offsetHeight)/2)
  }
  function open(show){
    roster.hidden=!show
    list.setAttribute('aria-expanded',String(show))
    if(show){
      layout()
      reveal(roster.querySelector('[aria-pressed=true]'))
    }else delete panel.dataset.roster
  }
  function choose(row){
    if(row.metrics)service.pick(row)
    current=row
    open(false)
    refresh()
  }
  function step(n){
    const rows=stack.members
    choose(rows[(rows.findIndex(t=>t.id===current.id)+n+rows.length)%rows.length])
  }
  $('[data-prev]').onclick=()=>step(-1)
  $('[data-next]').onclick=()=>step(1)
  list.onclick=()=>open(roster.hidden)
  function clear(){
    stack=null;current=null;last=''
    base.hidden=true;base.textContent='';base.title=''
    panel.hidden=true;open(false);roster.replaceChildren()
    delete panel.dataset.unit;delete panel.dataset.hex
    list.textContent='';list.removeAttribute('aria-label');list.removeAttribute('title')
    status.removeAttribute('aria-label');status.removeAttribute('title')
    const canvas=status.querySelector('canvas')
    canvas.width=0;canvas.removeAttribute('aria-label');canvas.removeAttribute('title')
    status.querySelectorAll('span').forEach(node=>{
      delete node.dataset.status;node.removeAttribute('title');node.querySelector('b').textContent=''
    })
    announcement.textContent=''
  }
  // A transfer locator selects one member, once. Resolve it only from
  // this viewer's current stack. Normal roster navigation then takes over.
  let request=null
  function focusMember(e){
    if(!e.detail?.id||!e.detail?.hex)return
    request=e.detail
    refresh()
  }
  document.addEventListener('sf3-locate-member',focusMember)
  function reset(){
    request=null
    clear()
    hex=null;dismissed=null;restoring=false;reopen.hidden=true
  }
  // Drop the previous side's presentation before the next animation frame.
  document.addEventListener('sf3-unit-report',reset)
  $('[data-dismiss]').onclick=()=>{
    if(current.metrics){reset();service.leave();return}
    dismissed=current.id
    clear()
    reopen.hidden=false
    reopen.focus({preventScroll:true})
    refresh()
  }
  reopen.onclick=()=>{
    restoring=true
    refresh()
  }
  status.onclick=()=>{if(stack&&current)inspect(target())}
  panel.addEventListener('keydown',e=>{
    if(roster.hidden)return
    if(e.key==='Escape'){e.stopPropagation();open(false);list.focus({preventScroll:true});return}
    if(!roster.contains(e.target))return
    const i=Array.from(roster.children).indexOf(e.target),n=roster.childElementCount
    const target={ArrowUp:(i+n-1)%n,ArrowDown:(i+1)%n,Home:0,End:n-1}[e.key]
    if(target!==undefined){e.preventDefault();e.stopPropagation();reveal(roster.children[target])}
  })
  roster.addEventListener('focusout',e=>{
    if(!roster.contains(e.relatedTarget)&&e.relatedTarget!==list)open(false)
  })
  const observer=new ResizeObserver(()=>{
    if(roster.hidden)return
    layout()
    if(roster.contains(document.activeElement))reveal(document.activeElement)
  })
  observer.observe(board)
  return {
    get focus(){return request?.id??(restoring?dismissed:current?.id)},
    get unit(){return stack&&current?target():null},
    show(u){
      const wanted=request&&u?.hex===request.hex&&!u.service?
        u.members?.find(row=>row.id===request.id):null
      request=null
      if(wanted){dismissed=null;open(false)}
      if(u?.hex!==hex||!u?.members?.length){
        if(hex!==null)reset()
        if(!u?.members?.length)return
        hex=u.hex
      }
      if(dismissed!==null&&!restoring)return
      const rows=u.members
      stack=u
      current=u.service?u.active:wanted||rows.find(t=>t.id===(dismissed??current?.id))||rows[0]
      dismissed=null
      reopen.hidden=true
      const key=[revision,u.hex,current.id].join('/')
      if(last===key)return
      last=key;panel.hidden=false
      panel.dataset.unit=current.id
      panel.dataset.hex=u.service?(current.hex||''):u.hex
      panel.setAttribute('aria-label',u.service?(current.kind==='air'?'Squadrons':'Ships'):'Formation supplies')
      base.hidden=!u.service
      base.disabled=!current.hex
      base.textContent=u.service?current.location+(current.hex?'  ⌖':' · Off map'):''
      base.title=u.service&&current.hex?'Centre on '+current.location:''
      panel.classList.toggle('sf3-service-card',!!u.service)
      list.textContent=current.name
      list.setAttribute('aria-label',current.name+(rows.length>1?' · Choose a unit':''))
      status.title='Inspect '+current.name
      list.title=current.name+' · Choose a unit'
      list.disabled=rows.length===1
      $('[data-prev]').disabled=$('[data-next]').disabled=rows.length===1
      renderIcon(status.querySelector('canvas'),current,218)
      const summary=status.querySelector('canvas').getAttribute('aria-label')
      status.setAttribute('aria-label','Inspect '+current.name+'. '+summary)
      announcement.textContent=current.name+'. '+summary
      status.querySelectorAll('span').forEach((el,i)=>{
        const reading=current.metrics?.[i]||current[channels[i]]
        el.firstChild.textContent=reading.title||titles[i]
        el.dataset.status=reading.level
        el.querySelector('b').textContent=shortLabels[reading.label]||reading.label
        el.title=reading.label+' · '+reading.detail
      })
      roster.replaceChildren()
      for(const row of rows){
        const button=document.createElement('button'),canvas=document.createElement('canvas'),label=document.createElement('span')
        label.textContent=row.name
        if(row.metrics){
          const port=document.createElement('small')
          port.textContent=row.location;label.append(port)
        }
        renderIcon(canvas,row,94)
        button.dataset.piece=row.id
        button.setAttribute('aria-pressed',String(row===current))
        button.append(label,canvas)
        button.onclick=()=>{choose(row);list.focus({preventScroll:true})}
        roster.append(button)
      }
      if(restoring){restoring=false;(list.disabled?status:list).focus({preventScroll:true})}
      if(!u.active)refresh()
    },
    close(){
      observer.disconnect()
      document.removeEventListener('sf3-locate-member',focusMember)
      document.removeEventListener('sf3-unit-report',reset)
      reset();panel.remove();reopen.remove()
    }
  }
}
