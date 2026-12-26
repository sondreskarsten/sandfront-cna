import {field} from './field-state.js'

// A shortcut to the actual controls, including at regional zoom. The
// guide must not send, preselect or reconstruct any of the orders.
const panels={'set-up':'setup',assault:'assault-panel',patrol:'patrol-panel'}
function findPanel(aside){
  const {decision,side}=field
  if(!side||!aside)return
  const id=decision?panels[decision.kind]||'pending':'march-panel'
  const panel=aside.querySelector('[data-testid="'+id+'"]')
  if(!panel||panel.closest('[inert]'))return
  if(id==='pending'&&panel.dataset.kind!==decision.kind)return
  return panel
}
let frame=0
document.addEventListener('sf3-unit-report',()=>{
  document.querySelector('[data-testid=sf3-answer]')?.remove()
  cancelAnimationFrame(frame)
  // Svelte updates its controls after publishing the commander's view.
  frame=requestAnimationFrame(()=>{
    const guide=document.querySelector('aside.side .sf-guide')
    const aside=guide?.closest('aside')
    const panel=findPanel(aside)
    if(!panel)return
    const button=document.createElement('button')
    button.type='button'
    button.dataset.testid='sf3-answer'
    button.className='sf-ochre'
    const label=field.decision?.label||'Review prisoner movement'
    const hex=field.pending.length===1?field.pending[0].hex:null
    button.textContent=label+(hex?' · '+hex:'')+' →'
    button.onclick=()=>{
      if(findPanel(aside)!==panel)return
      panel.tabIndex=-1
      panel.focus({preventScroll:true})
      panel.scrollIntoView({block:'start'})
    }
    guide.append(button)
  })
})
