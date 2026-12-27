// The same controls serve a wide board and a compact one. Group only
// camera and overlay settings. Keep inspection and navigation in reach.
export function viewControls(toolbar,controls){
  const trigger=document.createElement('button')
  trigger.type='button'
  trigger.dataset.testid='sf3-view'
  trigger.textContent='View'
  trigger.hidden=true
  const options=document.createElement('div')
  options.className='sf3-views'
  options.id='sf3-views'
  options.setAttribute('role','group')
  options.setAttribute('aria-label','Camera and overlays')
  trigger.setAttribute('aria-controls',options.id)
  toolbar.insertBefore(trigger,controls[0])
  trigger.after(options)
  options.append(...controls)
  function expand(open){
    trigger.setAttribute('aria-expanded',String(open))
    options.hidden=!trigger.hidden&&!open
  }
  function dismiss(){
    expand(false)
    trigger.focus({preventScroll:true})
  }
  function outside(event){
    if(!trigger.hidden&&!options.hidden&&!toolbar.contains(event.target))expand(false)
  }
  trigger.onclick=()=>expand(options.hidden)
  options.onclick=event=>{if(!trigger.hidden&&event.target.closest('button'))dismiss()}
  toolbar.addEventListener('keydown',event=>{
    if(event.key==='Escape'&&!trigger.hidden&&!options.hidden){
      event.stopPropagation()
      dismiss()
    }
  })
  document.addEventListener('pointerdown',outside,true)
  document.addEventListener('focusin',outside)
  return {
    layout(active,width){
      const compact=active&&width<850
      if(compact===!trigger.hidden)return
      toolbar.classList.toggle('sf3-compact',compact)
      trigger.hidden=!compact
      expand(false)
    },
    close(){
      document.removeEventListener('pointerdown',outside,true)
      document.removeEventListener('focusin',outside)
    }
  }
}
