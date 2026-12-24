import {zoomTools} from './atlas-zoom.js'
import {mountHex} from './hex-panel.js'
import {drawBand} from './hex-diagram.js'
import {point as position} from './atlas-links.js'
import {facts as record,pickHex,describe} from './hex-facts.js'
import {footprint} from './atlas-footprint.js'
import {sites,minorPlaces,bounds,siteMark,focusSite} from './atlas-sites.js'
import {transport,hydro} from './atlas-links.js'
import {north} from './compass.js'
import textures from './world-texture.js'
import points from './atlas-places.json'
const images=textures.map(src=>{const img=new Image();img.src=src;return img})
const ready=Promise.all([...images.map(img=>img.decode()),document.fonts.load('600 39px Oswald'),document.fonts.load('600 14px Plex'),document.fonts.load('500 14px Plex')])
const ratios=[302/120,3840/1952]
const byHex=new Map(sites.map(p=>[p.hex,p]))
const extras=sites.filter(p=>!points.some(t=>t.hex===p.hex))
const index=Object.fromEntries([...points,...extras].map(p=>[p.hex,p]))
// All location targets are kept in the source coordinate system until paint.
const offset=[
  [[-1,-1],[1,-.65],[1,-1],[1,-1],[1,-1],[-1,-1],[-1,.75],[1,-.6],[-1,1],[1,.3],[-1,.75],[-1,-.3],[1,-1]],
  [[-1,-1],[1,-1],[1,-1],[-1,1],[1,-1],[-1,-1],[1,.5],[1,1],[-1,1],[1,.4],[1,.8],[-1,-1],[1,-1]]
]
function project(p,ref){
  return ref?[(p.ll[0]-13)/21,(37-p.ll[1])/9]:[(p.xy[0]+6)/302,(p.xy[1]+15)/120]
}
const names=[
  [['MEDITERRANEAN SEA',.635,.14,0,1],['GULF OF SIDRA',.104,.451,0,1],['CYRENAICA',.34,.466,.12],['LIBYAN DESERT',.36,.68,.07],['QATTARA DEPRESSION',.709,.71,-.29],['NILE DELTA',.924,.538,.2],['JEBEL AKHDAR',.295,.235,-.18]],
  [['MEDITERRANEAN SEA',.48,.307,0,1],['GULF OF SIDRA',.23,.562,0,1],['LIBYA',.382,.933,0],['EGYPT',.742,.936,0],['QATTARA DEPRESSION',.714,.777,-.24],['CRETE',.563,.139,0,1],['MALTA',.064,.063,0,1],['CYPRUS',.94,.279,0,1],['NILE DELTA',.839,.69,.06]]
]
function cartography(c,ref,ox,oy,w,h,selected,live=false,showGrid=false,extent=true,print=false,zoom=1){
  const size=Math.max(live?10:12.6,Math.min(w/78,live?18:print?w*.017:22))
  const k=size/14
  c.save()
  c.translate(ox,oy)
  c.lineJoin='round';c.textBaseline='middle';c.textAlign='center'
  const text=(s,x,y,f,color,halo,stroke=3)=>{
    c.font=f;c.fillStyle=color;c.strokeStyle=halo;c.lineWidth=stroke*k
    c.strokeText(s,x,y);c.fillText(s,x,y)
  }
  hydro(c,ref,w,h,k)
  if(w>=715)north(c,(ref?.749:.949)*w,(ref?.283:.168)*h,k*18)
  if(!ref){
    bounds(c,w,h,showGrid)
    transport(c,w,h,k,live)
    if(!live){
      c.save()
      c.translate(.145*w,.076*h)
      c.scale(k,k);c.textAlign='left';c.font='500 12px Plex'
      for(const [title,site] of [['Port',{port:true}],['Oasis',{kind:'oasis'}],['Other site',{}]]){
        siteMark(c,0,0,site,3.5,1.4)
        c.fillStyle='#ffebbf';c.fillText(title,9,0)
        c.translate(59,0)
      }
      c.restore()
    }
    c.lineWidth=1.2*k;c.strokeStyle='#fbe5aaad';c.setLineDash([3*k,3*k])
    c.strokeRect((live?6.5:5)*w/302,19*h/120,(live?15.5:17)*w/302,24*h/120)
    c.setLineDash([])
    if(w>670)text('MALTA  /  INSET',.056*w,.132*h,'600 '+size*.82+'px Plex','#fff2cc','#143747')
  }else{
    c.lineWidth=k;c.strokeStyle='#f3ead32a'
    for(let u=15;u<34;u+=5){
      const x=w*(u-13)/21
      c.lineWidth=k;c.strokeStyle="#f3ead32a"
      c.beginPath();c.moveTo(x,0);c.lineTo(x,h);c.stroke()
      text(u+'° E',x,h-12*k,'600 '+size*.79+'px Plex','#ffefcc','#4b371fc9')
    }
    c.lineWidth=k;c.strokeStyle="#f3ead32a"
    for(let y of [2*h/9,7*h/9]){
      c.save();c.beginPath();c.moveTo(0,y);c.lineTo(w,y);c.stroke()
      text((y<h/2?'35':'30')+'° N',22*k,y-9*k,'600 '+size*.79+'px Plex','#ffefcc','#21383b')
      c.restore()
    }
    c.fillStyle='#f7e4b8';c.strokeStyle='#19363a';c.lineWidth=1.5*k
    const x=w*.036,y=h*.356,length=200*w/(21*111.32*Math.cos(32.5*Math.PI/180))
    c.fillRect(x,y,length,3*k);c.strokeRect(x,y,length,3*k)
    text('200 km  ·  32.5° N',x+length/2,y-11*k,'600 '+size*.85+'px Plex','#ffedca','#133542')
  }
  if(ref)footprint(c,w,h,k,extent)
  if(w>=715)for(const [s,u,v,a,sea] of names[ref]){
    c.save();c.translate(w*u,h*v);c.rotate(a)
    const main=s==='MEDITERRANEAN SEA',big=s==='EGYPT'||s==='LIBYA'||s==='CYRENAICA'
    c.letterSpacing=(main?6:big?4:1.5)*k+'px'
    c.globalAlpha=main?.98:.93
    text(s,0,0,'italic '+(big?'bold ':'')+size*(main?1.34:big?1.09:.92)+'px Georgia',sea?'#d0ece7':'#402b18',sea?'#133d4f':'#f4ddaedb',2.7)
    c.restore()
  }
  const hits=[],boxes=[]
  // A nearby label must not occupy the ring or conceal a marked side.
  const focus=!ref&&selected&&byHex.get(selected)
  if(focus){
    const [u,v]=project(focus,0)
    boxes.push([u*w,v*h,22*k])
  }
  for(let i=0;i<points.length;i++){
    const p=points[i],active=selected===p.hex
    if(w<775&&i>=8&&!active)continue
    if(live&&w<600&&![0,2,4,5,8].includes(i))continue
    const [u,v]=project(p,ref),x=u*w,y=v*h
    const [sx,sy]=offset[ref][i]
    const font='600 '+size*(i<7?1.1:.98)+'px Plex'
    c.font=font
    const len=c.measureText(p.name).width
    let a=x+sx*(len*.5+13*k),b=y+sy*18*k
    a=Math.max(len/2+3,Math.min(w-len/2-3,a))
    for(let j=0;j<4;j++){
      const collision=boxes.find(([X,Y,L],index)=>{
        if(active&&focus&&index===0)return false
        return Math.abs(a-X)<(L+len)*.5+5*k&&Math.abs(b-Y)<size*1.28
      })
      if(!collision)break
      // Route a leader away from the focus instead of extending it through the ring.
      if(focus&&collision===boxes[0])b=y+(y<collision[1]?-1:1)*20*k
      else b+=size*1.5*(sy>0?1:-1)
    }
    boxes.push([a,b,len])
    c.strokeStyle='#3c291b';c.lineWidth=2.7*k
    c.beginPath();c.moveTo(x,y);c.lineTo(a-sx*len*.5,b);c.stroke()
    c.strokeStyle='#f8e7bf';c.lineWidth=1*k;c.stroke()
    if(active&&ref){
      c.strokeStyle='#332617bb';c.lineWidth=k*4.8
      c.beginPath();c.arc(x,y,k*10,0,Math.PI*2);c.stroke()
      c.strokeStyle='#ffca59' ;c.lineWidth=k*3;c.beginPath();c.arc(x,y,k*10,0,Math.PI*2);c.stroke()}
    if(ref){
      c.fillStyle=active?'#ffc94b':'#fff4c9';c.strokeStyle='#282317';c.lineWidth=k*2
      c.beginPath();c.arc(x,y,k*(i<7?4.5:3.25),0,Math.PI*2)
      c.fill();c.stroke()
    }else if(!active)siteMark(c,x,y,byHex.get(p.hex),k*(i<7?4:3.25),1.8*k)
    text(p.name,a,b,font,active?'#ffdb73':'#fffbe8','#312112',3.6)
    hits.push({x,y,a,b,len,k,id:p.hex})
  }
  if(!ref&&(!live||w>1380))minorPlaces(c,w,h,k,extras,hits,boxes,selected,print)
  if(focus)focusSite(c,w,h,k,focus,zoom)
  else if(!ref&&selected&&record(selected)){
    const [x,y]=position(selected)
    c.beginPath();c.arc((x+6)*w/302,(y+15)*h/120,k*9,0,Math.PI*2)
    c.strokeStyle='#382913';c.lineWidth=k*5;c.stroke()
    c.strokeStyle='#ffdc79';c.lineWidth=k*2.6;c.stroke()
  }
  if(!live){
    c.strokeStyle='#edcf8caa';c.lineWidth=1.05*k;c.strokeRect(3*k,3*k,w-6*k,h-6*k)
    c.lineWidth=1.8*k
    for(const [x,y,a,b] of [[0,0,1,1],[w,0,-1,1],[0,h,1,-1],[w,h,-1,-1]]){
      c.beginPath();c.moveTo(x+a*k*20,y+b*k*7);c.lineTo(x+a*k*7,y+b*k*7);c.lineTo(x+a*k*7,y+b*k*20);c.stroke()
    }
  }
  c.restore()
  return hits
}
function scaleCanvas(canvas){
  const {width:w,height:h}=canvas.getBoundingClientRect()
  const k=Math.min(2,devicePixelRatio,4600/w)
  if(!w||!h)return
  canvas.width=Math.round(w*k);canvas.height=Math.round(h*k)
  const c=canvas.getContext('2d')
  c.scale(k,k)
  return {c,w,h}
}
// A lightweight strategic level below the existing interactive SVG.
export function fitMap(board,svg){
  const canvas=document.createElement('canvas')
  canvas.className='sf3-regional';canvas.hidden=true;canvas.setAttribute('aria-hidden','true')
  board.insertBefore(canvas,svg)
  let loaded=false,last=''
  ready.then(()=>{loaded=true;if(!canvas.hidden)draw()})
  function draw(){
    if(!loaded)return
    const vb=svg.viewBox.baseVal
    const key=[svg.getAttribute('viewBox'),board.clientWidth,board.clientHeight].join()
    if(key===last)return
    last=key
    const data=scaleCanvas(canvas);if(!data)return
    const {c,w,h}=data,r=Math.min(w/vb.width,h/vb.height)*20
    const x=w/2-((vb.x+vb.width/2)/20+6)*r,y=h/2-((vb.y+vb.height/2)/20+15)*r
    const W=302*r,H=120*r
    const bg=c.createLinearGradient(0,0,0,h)
    bg.addColorStop(0,'#10333e');bg.addColorStop(.53,'#173337');bg.addColorStop(1,'#262a23')
    c.fillStyle=bg;c.fillRect(0,0,w,h)
    // Extend the edge colors into the letterbox and shade the unplayable margins.
    if(y>0&&x<2){
      c.save()
      c.globalAlpha=.45;c.filter="blur(19px)"
      const t=images[0]
      c.drawImage(t,0,0,t.width,42,x,0,W,y)
      if(y+H<h)c.drawImage(t,0,t.height-32,t.width,32,x,y+H,W,h-y-H)
      c.restore()
      const v=c.createLinearGradient(0,0,0,h)
      v.addColorStop(0,'#0b242ade');v.addColorStop(.46,'#0b242a00');v.addColorStop(1,'#17241ff5')
      c.fillStyle=v;c.fillRect(0,0,w,h)
    }
    c.drawImage(images[0],x,y,W,H)
    c.strokeStyle='#fedda775';c.strokeRect(x,y,W,H)
    cartography(c,0,x,y,W,H,'',true)
    if(y>98&&w>600&&x<2&&x+W>w-2){
      c.textAlign='center';c.fillStyle='#f3c675';c.font='600 13px Plex';c.letterSpacing='3px'
      c.fillText('NORTH AFRICA   /   CAMPAIGN MAP',w/2,y-24)
      if(y>135){
        c.letterSpacing='0px';c.font='500 14px Plex';c.fillStyle='#ffedca'
        c.fillText('Axis',w/2-52,y-55);c.fillText('Commonwealth',w/2+48,y-55)
        c.fillStyle='#982e0e';c.strokeStyle='#fff8d6';c.fillRect(w/2-86,y-65,11,11);c.strokeRect(w/2-86,y-65,11,11)
        c.fillStyle='#154377';c.beginPath();c.arc(w/2-13,y-60,6,0,Math.PI*2);c.fill();c.stroke()
      }
      if(y+H<h-84){
        c.letterSpacing='0px';c.font='500 14px Plex';c.fillStyle='#efdfbf'
        c.fillText('Scroll to zoom   ·   Open Atlas to compare the terrain',w/2,y+H+32)
      }
    }
  }
  return {show(visible){
    board.classList.toggle('sf3-wide',visible);canvas.hidden=!visible
    if(visible)draw()
  },dispose(){canvas.remove()}}
}
export function atlas(container,navigate,initialHex){
  container.addEventListener('keydown',e=>e.stopPropagation())
  container.classList.add('sf-atlas')
  const embedded=!!navigate
  container.innerHTML=`<header><div><b>SANDFRONT</b><span>Field atlas</span></div>
  <div class="atlas-mag" role="group" aria-label="Map zoom"><button data-zoom="out" aria-label="Zoom out of atlas">−</button><button data-zoom="reset" aria-label="Reset atlas zoom">1×</button><button data-zoom="in" aria-label="Zoom into atlas">+</button></div>
  <nav aria-label="Atlas view"><button data-view="both">Compare</button><button data-view="game">Campaign</button><button data-view="geo">Geography</button></nav>
  ${embedded?'<button data-testid="atlas-close" aria-label="Close atlas">Close ×</button>':''}</header>
  <div class="atlas-scroll"><article>
  <p class="atlas-load" role="status">Loading maps…</p>
  <section><h2><small>01</small> Campaign map <em>Libya to Egypt &nbsp; · &nbsp; 7,073 hexes</em><button data-grid aria-pressed="false">Grid</button></h2>
  <div tabindex="0" role="region" aria-label="Campaign map, use arrow keys to pan"><canvas style="aspect-ratio:302/120" aria-label="Full campaign map with Malta inset"></canvas></div></section>
  <section><h2><small>02</small> Geographic relief <em>Central and eastern Mediterranean &nbsp; · &nbsp; north up</em><button data-extent aria-pressed="true">Extent</button></h2>
  <div tabindex="0" role="region" aria-label="Geographic relief, use arrow keys to pan"><canvas style="aspect-ratio:3840/1952" aria-label="Elevation and coastline from Malta to Egypt"></canvas></div></section>
  <aside><strong>Reading the maps</strong> Zoom centers on the selected place. Use + and − to zoom, or press 0 to reset. Drag or focus a map and use arrow keys to pan. Choose a matched town to highlight it on both maps. Campaign-only locations have a game position. Zoom in for the place type and terrain. At 3×, gold strokes identify marked sides of the selected campaign hex. A side can carry several features. At 4× tap a campaign cell or press + for a close view. Hex shows the six neighbors and their shared features. Press − to return to your town. The Grid button reveals the playable cells. The campaign moves Malta into an inset and keeps its own coastline, routes and terrain. The geographic map shows the wider region in geographic coordinates. Relief is exaggerated and vegetation is illustrative. The dashed outline estimates the mainland boundary from 12 matched towns. Only the geographic map has a distance scale.</aside>
  <details><summary>Map data and credits</summary>Mapzen Terrain Tiles on AWS, accessed 24 December 2026. Global GMTED2010 and SRTM terrain data courtesy of the U.S. Geological Survey. Global ETOPO1 terrain data from the U.S. National Oceanic and Atmospheric Administration. European terrain produced using Copernicus data and information funded by the European Union, EU-DEM layers. Land, lakes, rivers and town locations from Natural Earth at 1:10m. The game relief uses a fit through 12 mainland locations. Display elevations have no effect on movement.</details>
  </article><div class="hex-panel" hidden></div></div>
  <footer><select aria-label="Find a town">${[[points,'Matched locations'],[extras,'Campaign locations']].map(([list,title])=>'<optgroup label="'+title+'">'+[...list].sort((a,b)=>a.name.localeCompare(b.name)).map(p=>'<option value="'+p.hex+'">'+p.name+'</option>').join('')+'</optgroup>').join('')}</select>
  <output aria-live="polite" aria-atomic="true"><span class="atlas-summary"></span><span class="atlas-facts"></span></output>
  <button data-download title="Save the complete view, including the selected site and visible layers">Save maps ↓</button>
  ${embedded?'<button data-testid="atlas-locate">Go to hex →</button>':''}
  </footer>`
  const q=s=>container.querySelector(s)
  const panels=[...container.querySelectorAll('section')],hits=[[],[]],select=q('select')
  let grid=false,extent=true,zoom=1,inspected=null,lens=null
  const host=q('.hex-panel')
  function inspect(id){
    if(!record(id))return
    inspected=id
    resize.inspect()
  }
  function setTarget(id){
    inspected=id
    q('.atlas-summary').textContent='Campaign hex  ·  '+id
    q('.atlas-facts').textContent=''
    q('[data-download]').textContent='Save '+id+' ↓'
    if(embedded)q('[data-testid=atlas-locate]').textContent='Go to '+id+' →'
  }
  q('[data-extent]').onclick=e=>{extent=!extent;e.currentTarget.setAttribute('aria-pressed',String(extent));draw()}
  q('[data-grid]').onclick=e=>{grid=!grid;e.currentTarget.setAttribute('aria-pressed',String(grid));draw()}
  select.value=index[initialHex]?initialHex:'C4807'
  function draw(){
    if(zoom===5)return
    panels.forEach((panel,i)=>{
      if(panel.hidden||!images[i].naturalWidth)return
      const canvas=panel.querySelector('canvas'),d=scaleCanvas(canvas)
      if(!d)return
      const {c,w,h}=d
      c.drawImage(images[i],0,0,w,h)
      hits[i]=cartography(c,i,0,0,w,h,select.value,false,grid,extent,false,zoom)
    })
  }
  let resize
  function view(mode){
    container.dataset.mode=mode
    q('[data-download]').textContent=mode==='both'?'Save maps ↓':'Save map ↓'
    panels[0].hidden=mode==='geo';panels[1].hidden=mode==='game'
    for(const button of container.querySelectorAll('nav button'))button.setAttribute('aria-pressed',button.dataset.view===mode)
    q('.atlas-scroll').scrollTop=0
    if(zoom===5)resize.overview()
    else resize?.()
  }
  function focusPlace(factor=zoom){
    const previous=zoom
    zoom=factor
    const deep=zoom===5
    q('article').hidden=deep
    host.hidden=!deep
    for(const button of container.querySelectorAll('nav button'))button.setAttribute('aria-pressed',String(!deep&&button.dataset.view===container.dataset.mode))
    if(deep){
      if(previous===5)return
      if(!container.querySelector('header').contains(document.activeElement))q('[data-zoom=out]').focus({preventScroll:true})
      q('.atlas-scroll').scrollTop=0
      lens??=mountHex(host,images[0],setTarget)
      const target=inspected||select.value
      setTarget(target)
      lens.show(target)
      return
    }
    if(previous===5){
      if(host.contains(document.activeElement))q('[data-zoom=reset]').focus({preventScroll:true})
      inspected=null
      q('.atlas-scroll').scrollTop=0
      q('[data-download]').textContent=container.dataset.mode==='both'?'Save maps ↓':'Save map ↓'
      if(embedded)q('[data-testid=atlas-locate]').textContent='Go to hex →'
    }
    const point=index[select.value]
    const summary=point.hex+'  ·  '+(point.ll?point.ll[1].toFixed(2)+'° N  '+point.ll[0].toFixed(2)+'° E':'Campaign only')
    const facts=panels[0].hidden?'':describe(point.hex,zoom)
    const update=(el,text)=>{if(el.textContent!==text)el.textContent=text}
    update(q('.atlas-summary'),summary)
    update(q('.atlas-facts'),facts)
    panels.forEach((panel,i)=>{
      const scroller=panel.querySelector('div')
      if(!panel.hidden&&(!i||point.ll)){
        const [u,v]=project(point,i)
        scroller.scrollTo(scroller.scrollWidth*u-scroller.clientWidth/2,scroller.scrollHeight*v-scroller.clientHeight/2)
      }
    })
    draw()
  }
  select.onchange=()=>{if(!index[select.value].ll&&panels[0].hidden)view('both');else focusPlace()}
  for(const button of container.querySelectorAll('nav button'))button.onclick=()=>view(button.dataset.view)
  panels.forEach((panel,i)=>{
    const canvas=panel.querySelector('canvas')
    function locate(e){
      const x=e.offsetX,y=e.offsetY
      const distance=t=>Math.hypot(t.x-x,t.y-y)
      return hits[i].filter(t=>distance(t)<Math.max(5,6*t.k)).sort((a,b)=>distance(a)-distance(b))[0]
        ||hits[i].find(t=>t.len&&Math.abs(t.a-x)<t.len/2+2&&Math.abs(t.b-y)<8*t.k)
    }
    canvas.onclick=e=>{
      if(e.detail>1)return
      if(i===0&&zoom===4){
        const r=canvas.getBoundingClientRect()
        inspect(pickHex((e.clientX-r.left)/r.width,(e.clientY-r.top)/r.height))
        return
      }
      const t=locate(e)
      if(t){select.value=t.id;focusPlace()}
    }
    canvas.onpointermove=e=>canvas.style.cursor=locate(e)?'pointer':container.classList.contains('atlas-zoomed')?'grab':'default'
  })
  if(embedded){
    q('[data-testid=atlas-close]').onclick=()=>container.close()
    q('[data-testid=atlas-locate]').onclick=()=>{container.close();navigate(inspected||select.value)}
    q('[data-view=both]').focus({preventScroll:true})
  }
  const download=q('[data-download]')
  download.disabled=true
  const notice=q('.atlas-load')
  ready.then(()=>{
    notice.hidden=true
    download.disabled=false
    draw()
  },()=>{
    notice.textContent='Some map data could not load. Reopen the atlas or reload the page to retry. Saving is unavailable.'
    draw()
  })
  download.onclick=()=>{
    const a=document.createElement('a'),mode=inspected?'game':container.dataset.mode,site=inspected||select.value
    a.download='Sandfront-'+mode+'-'+site+'.png'
    a.href=printMap({both:'both',game:'0',geo:'1'}[mode],{site,grid,extent})
    a.click()
  }
  view('both')
  resize=zoomTools(container,panels,focusPlace)
  const ob=new ResizeObserver(resize)
  ob.observe(container)
  if(record(initialHex))inspect(initialHex)
  return ()=>{ob.disconnect();lens?.dispose()}
}
export function printMap(mode,{site='C4807',grid=false,extent=true}={}){
  const focus=index[site]||{name:'Campaign hex',hex:site}
  const canv=document.createElement('canvas'),c=canv.getContext('2d')
  const W=3300,ids=mode==='both'?[0,1]:[+mode]
  const extra=ids.includes(0)?1000:0
  canv.width=W+128;canv.height=extra+ids.reduce((s,i)=>s+Math.round(W/ratios[i])+120,354)
  c.fillStyle='#142824';c.fillRect(0,0,canv.width,canv.height)
  const reference=focus.ll
  c.fillStyle='#203931';c.fillRect(0,0,canv.width,200)
  c.fillStyle='#f9ebcc';c.font='600 83px Oswald';c.fillText('NORTH AFRICA',64,118)
  c.fillStyle='#efbd66';c.font='500 39px Plex';c.fillText('SANDFRONT     /     FIELD ATLAS',650,117)
  c.textAlign='right';c.fillStyle='#ffeabd';c.font='600 55px Plex'
  c.fillText(focus.name+'   /   '+site,canv.width-64,89)
  c.fillStyle='#d7d8c6';c.font='500 35px Plex'
  c.fillText(reference?reference[1].toFixed(2)+'° N     '+reference[0].toFixed(2)+'° E':'Campaign location only',canv.width-64,145)
  c.fillStyle='#b49358';c.fillRect(64,195,W,3)
  let y=200
  for(const i of ids){
    const H=Math.round(W/ratios[i])
    c.fillStyle='#f3c478';c.font='600 39px Oswald';c.textAlign='left'
    c.fillText(i?'02    GEOGRAPHIC RELIEF':'01    CAMPAIGN MAP',64,y+79)
    c.fillStyle='#eee2c3';c.textAlign='right';c.font='500 33px Plex'
    c.fillText(i?'Central and eastern Mediterranean   /   North up':site+'    /    '+describe(site,4),W+64,y+79,W-510)
    // A full-sheet export keeps overview markers and prints the close-up facts above.
    y+=120;c.drawImage(images[i],64,y,W,H);cartography(c,i,64,y,W,H,site,false,grid,extent,true,1);y+=H
  }
  if(extra){c.save();drawBand(c,images[0],site,64,y,W,extra);c.restore();y+=extra}
  c.textAlign='left';c.fillStyle='#f1ddb4';c.font='500 30px Plex'
  c.fillText('Mapzen Terrain Tiles   ·   USGS GMTED2010 & SRTM   ·   NOAA ETOPO1   ·   EU-funded Copernicus EU-DEM   ·   Natural Earth',64,y+60)
  c.fillText('Terrain height is exaggerated. Vegetation is illustrative. The campaign moves Malta into an inset and preserves its original playable cells.',64,y+108)
  return canv.toDataURL()
}

// Use the same north-up crop behind the minimap's own viewport, army,
// and support symbols. Its button and coordinate transform stay untouched.
export function reliefInset(board){
  let disposed=false,target
  function paint(){
    const el=board.querySelector('.inset button.overview')
    if(disposed||!el||target===el||!images[0].naturalWidth)return
    const b=el.querySelector('svg')?.viewBox.baseVal
    if(!b?.width)return
    const map=document.createElement('canvas')
    map.width=765;map.height=228
    const c=map.getContext('2d'),image=images[0]
    const sx=image.naturalWidth/302,sy=image.naturalHeight/120
    c.drawImage(image,(b.x/20+6)*sx,(b.y/20+15)*sy,b.width/20*sx,b.height/20*sy,0,0,map.width,map.height)
    el.style.backgroundImage='url('+map.toDataURL()+')'
    el.classList.add('sf3-relief')
    target=el
  }
  const observer=new MutationObserver(paint)
  observer.observe(board,{subtree:true,childList:true})
  ready.then(paint)
  return ()=>{disposed=true;observer.disconnect()}
}
