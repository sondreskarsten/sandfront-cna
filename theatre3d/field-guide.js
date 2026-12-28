import {field} from './field-state.js'

// A shortcut to the actual controls, including at regional zoom. The
// guide must not send, preselect or reconstruct any of the orders.
const panels={'set-up':'setup',assault:'assault-panel',patrol:'patrol-panel'}
function findPanel(aside){
  const {decision,side}=field
  if(!side||!aside)return
  const id=decision?panels[decision.kind]||'pending':'march-panel'
  const panel=aside.querySelector('[data-testid="'+id+'"]')
  // The whole game is inert during a handover and the sidebar is inert
  // during a draft. Both are temporary. Mount the shortcut if its own
  // section is usable when the player returns to it.
  if(!panel||panel.closest('[inert]:not(.app):not(aside.side)'))return
  if(id==='pending'&&panel.dataset.kind!==decision.kind)return
  return panel
}
let frame=0
export function refreshGuide(){
  document.querySelector('[data-testid=sf3-answer]')?.remove()
  document.querySelector('[data-testid=sf3-retreat-cost]')?.remove()
  cancelAnimationFrame(frame)
  // Svelte updates its controls after publishing the commander's view.
  frame=requestAnimationFrame(()=>{
    const guide=document.querySelector('aside.side .sf-guide')
    const aside=guide?.closest('aside')
    const panel=findPanel(aside)
    if(!panel)return
    if(field.decision?.cost){
      const note=document.createElement('p')
      note.dataset.testid='sf3-retreat-cost'
      note.textContent=field.decision.cost+'.'
      panel.querySelector('[data-testid=retreat-order]')?.after(note)
    }
    const button=document.createElement('button')
    button.type='button'
    button.dataset.testid='sf3-answer'
    button.className='sf-ochre'
    const label=field.decision?.kind==='assault'?'Review targets':field.decision?.label||'Review prisoner movement'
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
}
document.addEventListener('sf3-unit-report', refreshGuide)
