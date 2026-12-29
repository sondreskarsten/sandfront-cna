import {centre} from '../land/src/geom.ts'
import {describe,directions} from './hex-facts.js'
import {field} from './field-state.js'
import {visibleTransport,transportText} from './transport.js'
import places from '../vendor/cna/data/map/places.json'
const names=new Map(places.places.map(p=>[p.hex,p.name]))

// Ask the game's own projected SVG for the hex. Pointer capture during a drag
// can report the map itself, so refresh the hit after camera or pitch changes.
export function boardFacts(board,svg){
  const overlays=svg.querySelector('.overlays')
  const panel=document.createElement('div')
  panel.className='sf3-facts'
  panel.hidden=true
  panel.innerHTML='<strong></strong><small></small><span></span>'
  board.append(panel)
  // A transparent sibling uses the exact same camera as the playable SVG.
  // Bars are visual only and never participate in picking or order routing.
  const marks=document.createElementNS('http://www.w3.org/2000/svg','svg')
  marks.setAttribute('class','sf3-sides')
  marks.setAttribute('aria-hidden','true')
  board.append(marks)
  function mark(id){
    const [x,y]=centre(id)
    const strokes=[]
    for(const [i,s] of directions(id).entries()){
      if(!s.features.length)continue
      const a=i*Math.PI/3,dx=Math.cos(a),dy=Math.sin(a)
      const u=x+dx*17.32,v=y+dy*17.32
      strokes.push('M'+(u-dy*5)+','+(v+dx*5)+'l'+(dy*10)+','+(-dx*10))
    }
    marks.replaceChildren()
    if(!strokes.length)return
    for(const [width,color] of [[6,'#291d13'],[3,'#ffdf74']]){
      const path=document.createElementNS(marks.namespaceURI,'path')
      for(const [k,v] of Object.entries({d:strokes.join(''),stroke:color,'stroke-width':width,'stroke-linecap':'round','vector-effect':'non-scaling-stroke'}))path.setAttribute(k,v)
      marks.append(path)
    }
  }
  function center(){
    const r=board.getBoundingClientRect()
    return document.elementsFromPoint(r.left+r.width/2,r.top+r.height/2).find(el=>el.dataset.hex&&svg.contains(el))?.dataset.hex
  }
  let pointer=null,last='',frame=0,highlight=null
  function highlightStack(hex){
    if((highlight?.dataset.hex??null)===(hex??null))return
    highlight?.removeAttribute('data-stack-hover')
    highlight=hex?svg.querySelector('.base .hex[data-hex="'+hex+'"]'):null
    highlight?.setAttribute('data-stack-hover','')
    svg.toggleAttribute('data-over-stack',!!highlight)
  }
  function hide(){
    panel.hidden=true
    // No previous commander's loadout should remain in a hidden report.
    delete panel.dataset.hex
    for(const node of panel.children)node.textContent=''
  }
  function show(){
    frame=0
    const badge=pointer?svg.stackBadgeAt?.(...pointer):undefined
    highlightStack(badge?.hex)
    const scale=Number(svg.dataset.scale)
    const tier=scale>=6.5?4:scale>=4.5?3:scale>=3.45?2:0
    const transport=visibleTransport(board,field.transport)
    const selected=!pointer&&transport?board.closest('.body')?.querySelector('aside [data-testid=stack-panel] .hex')?.textContent?.trim():null
    const pinned=selected&&transport.has(selected)
    if((!tier&&!pinned&&(!pointer||(!transport&&!overlays.querySelector('[data-works-at]'))))||!board.classList.contains('sf3-active')){
      marks.style.display='none';hide();last='';return
    }
    const r=board.getBoundingClientRect()
    const [x,y]=pointer||[r.left+r.width/2,r.top+r.height/2]
    const hit=document.elementsFromPoint(x,y).find(el=>el.dataset.hex&&svg.contains(el))
    const id=pinned?selected:badge===undefined?hit?.dataset.hex:badge?.hex
    const works=id&&overlays.querySelector(`[data-works-at="${id}"]`)?.getAttribute('aria-label')
    const logistics=transportText(transport?.get(id))
    const key=id?String(tier)+id+!!pointer+!!pinned+(works||'')+logistics:''
    marks.style.display=id&&tier===4?'block':'none'
    if(tier===4){
      marks.setAttribute('viewBox',svg.getAttribute('viewBox'))
      marks.style.transform=svg.style.transform
    }
    if(last===key)return
    if(tier===4&&id)mark(id)
    last=key
    if(!id||(!tier&&!works&&!logistics)){hide();return}
    panel.hidden=false
    panel.dataset.hex=id
    panel.dataset.tier=tier
    panel.firstChild.textContent=(pointer||pinned?'':'Centre   ·   ')+id+(names.has(id)?'   /   '+names.get(id):'')
    const text=tier?describe(id,tier):''
    const count=text.match(/(?:^| · )(\d+ marked sides?)$/)
    panel.children[1].textContent=count?.[1]||''
    panel.lastChild.textContent=[logistics,works,count?text.slice(0,count.index):text].filter(Boolean).join(' · ')
  }
  function schedule(){if(!frame)frame=requestAnimationFrame(show)}
  function move(e){
    pointer=e.pointerType!=='touch'&&!e.buttons?[e.clientX,e.clientY]:null
    schedule()
  }
  function leave(){pointer=null;schedule()}
  svg.addEventListener('pointermove',move)
  svg.addEventListener('click',schedule)
  svg.addEventListener('pointerleave',leave)
  return {center,schedule,dispose(){highlightStack();marks.remove();cancelAnimationFrame(frame);svg.removeEventListener('click',schedule);svg.removeEventListener('pointermove',move);svg.removeEventListener('pointerleave',leave);panel.remove()}}
}
