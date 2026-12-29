import {drawKit} from './unit-icons.js'
import {takeFieldFlags} from './field-overlay.js'
import './field-guide.js'
import locations from '../vendor/cna/data/map/places.json'

// The order of the public place labels is independent of the order of battle.
const major=p=>p.port||p.kind==='major-city'
const places=[...locations.places].sort((a,b)=>Number(major(b))-Number(major(a)))
const ivory='#fff2d1',brass='#e1bb6d',bright='#ffe5a1',edge='#2b211b'
const navy=['#235275','#122d45','#0b2036'],bronze=['#a3532b','#71351f','#4b231b']
const emblems={
  flag:'M-4 6V-6M-4 -5Q-1 -7 2 -5L6 -5V1Q3 2 0 0L-4 0',
  port:'M0 -4V6M-4 -2H4M-6 1Q0 10 6 1M-6 1L-6 4M6 1L6 4M-2 -5a2 2 0 1 1 4 0a2 2 0 1 1 -4 0',
  city:'M-6 5V-4H-3V0H3V-4H6V5ZM0 5V2M-3 -2L0 -5L3 -2',
  infantry:'M-5 5L5 -5M-5 -5L5 5M-5 3L-3 5M5 3L3 5',
  armor:'M-6 0H6L4 4H-4ZM-2 -1V-4H2V-1M2 -3H6',
  scorpion:'M-6 0H2L1 4H-4ZM-4 -1V-4H0V-1M0 -3H6V4M4 0V4',
  guns:'M-6 4L5 -4M-3 2a3 3 0 1 1 6 0a3 3 0 1 1 -6 0M3 -4L5 -2',
  engineer:'M-6 4V-3H6V4M-6 3Q0 -5 6 3M-3 -3V-5M3 -3V-5',
  supply:'M-5 -4H5V5H-5ZM-5 -4L5 5M5 -4L-5 5',
  lorry:'M-6 2V-4H1V2ZM1 -2H4L6 0V2H1M-3 2a1.5 1.5 0 1 0 .1 0M4 2a1.5 1.5 0 1 0 .1 0',
  returns:'M-2 -5L-6 -1L-2 3M-6 -1H2Q5 -1 5 2T2 5H0',
  scout:'M-5 4L0 0L5 4M-5 -1L0 -5L5 -1',
  camel:'M-5 5V0Q-3 -6 0 -2L2 -1L4 -5H6M-5 1H2V5',
  'motorcycle-infantry':'M-4 -5L4 1M-4 1L4 -5M-6 4H6M-4 3V5M4 3V5',
  'motorcycle-recce':'M-5 0L0 -5L5 0M-6 4H6M-4 3V5M4 3V5',
  antitank:'M-6 3H2M-6 0H6M4 -2L6 0L4 2M-4 3V5M0 3V5',
  'flak-light':'M-5 5H5M0 5V1M-2 1L3 -5M1 2L6 -4',
  'flak-heavy':'M-6 5H6M-3 5V2H3V5M-1 2L5 -6M-5 -2L-3 -4',
  sapper:'M-6 4V-3H6V4M-6 3Q0 -5 6 3M-3 -3V-5M3 -3V-5',
  raider:'M-6 3H6M-4 3V0H2L5 3M-3 0V-3M1 -4L4 -1M4 -4L1 -1',
  commander:'M0 -6L1.8 -1.6L6 -1.6L2.6 1.2L4 6L0 3L-4 6L-2.6 1.2L-6 -1.6L-1.8 -1.6Z'
}
// National colours as three plain stripes: a device, not a copied emblem.
const stripes={de:['#26272b','#ece4cf','#a9261e'],it:['#2c7a3d','#f2ead6','#b02a22'],cw:['#1c3f78','#f2ead6','#b02a22']}
const stateInk={engaged:['E','#b3261e'],contact:['C','#b8741a'],pinned:['P','#6b3fa0'],reserve:['R','#2d6a4f']}
// Strength in three coarse steps, the national stripes and the stack's
// combat state. A strength the view withholds leaves the steps undrawn.
// The seal names what the figure shows. A stack led by a headquarters with
// fighting units under it carries the arm of those units.
const figure=u=>u.cell&&u.kind!=='hq'&&u.kind!=='commander'
function stateStrip(c,u,selected){
  const cell=u.cell
  if(!cell)return null
  const flags=['engaged','contact','pinned','reserve'].filter(k=>k==='contact'?cell.contact&&!cell.engaged:cell[k])
  const notes=[]
  if(Number.isFinite(cell.cohesion)&&cell.cohesion<0)notes.push('coh '+cell.cohesion)
  if(Number.isFinite(cell.morale)&&cell.morale<0)notes.push('mor '+cell.morale)
  const tally=selected&&cell.tally.length>1?cell.tally.map(([arm,n])=>n+' '+({armor:'tank','flak-light':'light AA','flak-heavy':'heavy AA',antitank:'anti-tank',guns:'artillery',hq:'HQ'}[arm]||arm)).join(' · '):''
  c.font='700 9px Plex'
  const noteW=notes.map(n=>c.measureText(n).width+7)
  const bars=cell.band===null?0:29,flag=cell.nation?16:0
  if(cell.arm==='supply'&&!bars&&!flag&&!flags.length&&!notes.length&&!tally)return null
  const w=bars+flag+flags.length*13+noteW.reduce((a,b)=>a+b+2,0)+4
  c.font='600 10px Plex'
  const tallyW=tally?c.measureText(tally).width+10:0
  return {w:Math.max(w,tallyW),h:tally?26:13,paint(x,y){
    c.save();c.translate(x-w/2,y-(tally?6.5:0))
    c.fillStyle='#14212bd9';c.strokeStyle=brass;c.lineWidth=.8
    c.beginPath();c.roundRect(0,-6,w,12,3);c.fill();c.stroke()
    let l=3
    if(flag){
      stripes[cell.nation]?.forEach((color,i)=>{c.fillStyle=color;c.fillRect(l+i*4,-4,4,8)})
      l+=flag
    }
    if(bars){
      const low=cell.band===0
      for(let i=0;i<3;i++){
        c.fillStyle=i<Math.max(cell.band,low?1:0)?(low?'#ff6a4d':cell.band===1?'#ffb347':'#9fe0a0'):'#3a4a52'
        c.fillRect(l+i*9,-3.5,7,7)
      }
      l+=bars
    }
    c.font='800 9px Plex'
    for(const k of flags){
      const [letter,color]=stateInk[k]
      c.fillStyle=color;c.beginPath();c.roundRect(l,-4.5,11,9,2);c.fill()
      c.fillStyle='#fff6dc';c.fillText(letter,l+5.5,.5)
      l+=13
    }
    c.font='700 9px Plex'
    notes.forEach((n,i)=>{
      c.fillStyle='#ffcf8a';c.fillText(n,l+noteW[i]/2,.5)
      l+=noteW[i]+2
    })
    c.restore()
    if(tally){
      c.save()
      c.font='600 10px Plex';c.fillStyle='#14212bd9'
      c.beginPath();c.roundRect(x-tallyW/2,y+1,tallyW,12,3);c.fill()
      c.fillStyle=ivory;c.fillText(tally,x,y+7.5)
      c.restore()
    }
  }}
}
function withState(c,u,badge){
  const strip=stateStrip(c,u,u.selected)
  if(!strip)return badge
  return {w:Math.max(badge.w,strip.w),h:badge.h+strip.h,extra:badge.extra,paint(x,y){
    badge.paint(x,y-strip.h/2)
    strip.paint(x,y+badge.h/2-.5)
  }}
}
const paths=new Map()
function emblem(c,kind,x,y,size){
  c.save();c.translate(x,y)
  c.fillStyle=c.strokeStyle=bright
  if(kind==='hq'){
    c.font='700 '+size*.69+'px Plex';c.fillText('HQ',0,0,size)
  }else{
    if(!paths.has(kind))paths.set(kind,new Path2D(emblems[kind]||emblems.infantry))
    c.scale(size/15,size/15);c.lineWidth=1.7;c.stroke(paths.get(kind))
  }
  c.restore()
}
function enamel(c,path,colors,h,selected){
  const g=c.createLinearGradient(0,-h/2,0,h/2)
  g.addColorStop(0,colors[0]);g.addColorStop(.52,colors[1]);g.addColorStop(1,colors[2])
  c.save();c.shadowBlur=4;c.shadowColor='#241a12b3';c.shadowOffsetY=2
  c.fillStyle=g;c.strokeStyle=edge;c.lineWidth=selected?4.5:3;c.stroke(path);c.fill(path)
  c.restore()
  c.strokeStyle=selected?'#ffdd73':brass;c.lineWidth=selected?2.6:1.15;c.stroke(path)
}

// A forked fly for the Axis, a pointed fly for the Commonwealth. The
// left-hand seal carries the branch or the actual HQ designation.
function pennant(c,u,p,compact,record){
  const f=Math.max(11,Math.min(16,p.r*.225)),h=f+7
  const axis=u.side==='Axis',font='600 '+f+'px Plex'
  const name=compact?'':u.name.replace(/ HQ$/,'')
  const count=u.count>1?'×'+u.count:compact?'1':''
  c.font=font
  const countW=count?c.measureText(count).width+5:0
  const nameW=Math.min(c.measureText(name).width,Math.max(f*2.85,p.r*1.58-countW-h-10))
  const w=Math.ceil(h+nameW+countW+12),a=w/2,b=h/2
  const status=u.cell?'':u.markers
  return {w,h:h+4,extra:status?13:0,paint(x,y){
    c.save();c.translate(x,y)
    const ribbon=new Path2D()
    ribbon.moveTo(-a+b,-b);ribbon.lineTo(a-(axis?0:6),-b)
    ribbon.lineTo(a-(axis?5:0),0);ribbon.lineTo(a-(axis?0:6),b)
    ribbon.lineTo(-a+b,b);ribbon.closePath()
    const colors=axis?bronze:navy
    enamel(c,ribbon,colors,h,u.selected)
    const seal=new Path2D()
    seal.arc(-a+b,0,b+1,0,Math.PI*2)
    enamel(c,seal,colors,h,u.selected)
    record(u,ribbon,seal)
    emblem(c,u.hq&&!figure(u)?'hq':u.kind,-a+b,0,h*.86)
    c.font=font;c.fillStyle=ivory
    if(name)c.fillText(name,-a+h+4+nameW/2,.2,nameW)
    if(count){
      c.fillStyle=bright
      if(name)c.fillRect(-a+h+nameW+5,-f*.39,.8,f*.78)
      c.fillText(count,a-7-countW*.5,.2,countW-2)
    }
    if(status){
      c.font='700 10px Plex'
      const sw=Math.min(w,c.measureText(status).width+8)
      c.fillStyle=edge;c.fillRect(-sw/2,-b-14,sw,13)
      c.fillStyle=bright;c.fillText(status,0,-b-7,sw-5)
    }
    c.restore()
  }}
}

// In Panorama represent visible stack size, never inferred combat power.
function insignia(c,u,p,record){
  const r=Math.max(8,Math.min(13,p.r*.177)),step=r*.51
  const layers=u.count>=10?3:u.count>=5?2:u.count>=2?1:0
  const colors=u.side==='Axis'?bronze:navy
  return {w:r*2+step*layers+3,h:r*2+4,paint(x,y){
    c.save();c.translate(x-step*layers/2,y)
    const discs=[]
    for(let i=layers;i>=0;i--){
      const disc=new Path2D()
      disc.arc(i*step,0,r,0,Math.PI*2)
      enamel(c,disc,colors,2*r,u.selected&&i===0)
      discs.push(disc)
    }
    record(u,...discs)
    emblem(c,u.hq&&!figure(u)?'flag':u.kind,0,0,r*1.63)
    c.restore()
  }}
}

// Lay out the seal and its stack report as one object. Even the fallback
// warning travels with the seal when there is too little room for a strip.
function withKit(c,u,p,badge,small){
  if(!u.stock)return badge
  const alert=u.stock.some(n=>Number.isFinite(n)&&n<1)
  const unknown=u.partial||u.stock.includes(null)
  const focusedStack=u.active&&u.members.length>1
  const short=small||(p.r<36&&!u.selected)||(focusedStack&&p.r<75)
  const note=short?(alert?'!':'')+(unknown?'?':''):u.partial?'?':''
  if(short&&!note)return badge
  const kit=short?0:Math.min(98,Math.max(66,Math.round(p.r*1.14)))
  // The model and dock describe one member. Label this separate
  // formation-wide reading so it cannot be mistaken for that unit.
  const scope=focusedStack?39:0
  const extra=note?note.length*9+6:0
  const w=scope+kit+extra,h=short?18:Math.round(.29*kit)
  function report(x,y){
    const l=x-w/2+scope
    if(scope){
      c.save()
      c.fillStyle='#102534';c.strokeStyle=brass;c.lineWidth=1
      c.beginPath();c.roundRect(l-scope+.5,y-8.5,scope-1,17,3);c.fill();c.stroke()
      c.fillStyle=ivory;c.font='600 12px Plex';c.fillText('Stack',l-scope/2,y)
      c.restore()
    }
    if(note){
      c.save()
      c.fillStyle='#112638';c.strokeStyle=brass;c.lineWidth=1.2
      c.beginPath();c.roundRect(l+.6+kit,y-7.4,extra-1.2,14.8,3);c.fill();c.stroke()
      c.fillStyle=alert&&short?'#ffbb69':ivory;c.font='bold 14px sans-serif'
      c.fillText(note,l+kit+extra/2,y+.5)
      c.restore()
    }
    if(kit)drawKit(c,l+kit/2,y,kit,u.stock)
  }
  if(short&&(!focusedStack||p.r>=75)||p.r>=120&&badge.w<65)return {w:badge.w+w,h:Math.max(badge.h,h),extra:badge.extra,paint(x,y){
    badge.paint(x-w/2,y)
    report(x+badge.w/2,y)
  }}
  return {w:Math.max(w,badge.w),h:badge.h+h-1,extra:badge.extra,paint(x,y){
    badge.paint(x,y-(h-1)/2)
    report(x,y+(badge.h-1)/2)
  }}
}

function title(c,t,p,plaque){
  const f=Math.max(12,Math.min(plaque?19:16,p.r*.265))
  const font='bold '+f+'px Georgia,serif'
  c.font=font
  const text=c.measureText(t.name).width
  const w=text+(plaque?f*1.45+24:6),h=f+(plaque?11:6)
  return {w,h,paint(x,y){
    c.save();c.translate(x,y);c.font=font
    if(plaque){
      const a=w/2,b=h/2,d=5
      const path=new Path2D()
      path.moveTo(-a+d,-b);path.lineTo(a-d,-b);path.lineTo(a,-b+d)
      path.lineTo(a,b-d);path.lineTo(a-d,b);path.lineTo(-a+d,b)
      path.lineTo(-a,b-d);path.lineTo(-a,-b+d);path.closePath()
      enamel(c,path,['#264658','#132b41','#0c2031'],h,false)
      emblem(c,t.port?'port':'city',-a+f*.67+5,0,f*1.02)
      c.fillStyle=brass;c.fillRect(-a+f*1.35+6,-b+5,1,h-10)
      c.translate(f*.68+2,0)
    }else{
      c.lineWidth=3.4;c.strokeStyle='#2e251c';c.strokeText(t.name,0,.6)
    }
    c.fillStyle=ivory;c.fillText(t.name,0,.6);c.restore()
  }}
}

// Private Land details come after ordinary banners. An
// empty row is a return location, not a parked truck or a zero-strength unit.
function transportTag(c,site){
  const parked=site.parked.length>0,free=site.medium+site.heavy
  const ready=site.loads.filter(p=>p.held>=p.need).length
  const single=site.loads[0]
  const text=parked?(free?free+' free':site.light?'Light':'Empty')
    :site.loads.length===1?single.held+'/'+single.need:ready+'/'+site.loads.length+' full'
  const icon=parked?free||site.light?'lorry':'returns':'supply'
  const font='600 11px Plex'
  c.font=font
  const w=Math.ceil(c.measureText(text).width)+26
  return {w,h:18,paint(x,y){
    c.save();c.translate(x,y)
    c.fillStyle=parked?'#172c39':ready===site.loads.length?'#174841':'#5d411d'
    c.strokeStyle=brass;c.lineWidth=1.2
    c.beginPath();c.roundRect(-w/2,-9,w,18,4);c.fill();c.stroke()
    emblem(c,icon,10-w/2,0,15)
    c.font=font;c.fillStyle=ivory;c.fillText(text,8,.3)
    c.restore()
  }}
}

export function fieldBanners(c,units,project,{figures,perspective,width,height,left,top,board,far,serviceBounds=[],selectedPort,transport,record}){
  c.save();c.textAlign='center';c.textBaseline='middle';c.lineJoin=c.lineCap='round'
  const panorama=!!board.closest('.sf3-expanded')
  const occupied=[...serviceBounds],garrison=new Set(units.map(u=>u.hex))
  // Support marks sit on the interactive SVG above this canvas. Their
  // projected bounds include the current pitch and the symbol's CSS scale.
  const works=new Set()
  for(const el of board.querySelectorAll('.sf3-services,.sf3-pins button,.sf3-tools,.sf3-orders > *,.sf3-supply,.sf3-roster,[data-reopen],.sf3-focus,.inset,.locator,.sf3-facts,form.controls,.key,.overlays g[transform] > circle[r="5.1"],.overlays [data-works-at] > circle')){
    const box=el.getBoundingClientRect()
    // A symbol behind the perspective camera can project across the
    // horizon. It cannot cover the board or suppress foreground labels.
    if(el.localName==='circle'&&(box.width>=width*.5||box.height>=height*.5))continue
    if(box.right<=left||box.bottom<=top||box.left>=left+width||box.top>=top+height)continue
    if(!box.width||!box.height)continue
    occupied.push({l:box.left-left,t:box.top-top,r:box.right-left,b:box.bottom-top})
    const site=el.parentElement?.dataset.worksAt
    if(site)works.add(site)
  }
  // The gold outline is SVG ink above us. Use its actual projected
  // extremities, allowing space for a badge inside the lower sloping edges.
  const halo=board.querySelector('.overlays polygon[stroke="#ffda59"]')?.getBoundingClientRect()
  function crossesHalo(x,t,a,bottom){
    if(!halo||!halo.width)return false
    const dx=Math.abs(x+left-(halo.left+halo.right)/2)
    const dy=Math.max(halo.bottom-top-t,bottom+top-halo.top)
    const margin=Math.max(2,halo.width*.016)
    if(dx-a>halo.width/2+margin||t+top>halo.bottom+margin||bottom+top<halo.top-margin)return false
    return dx+a+margin>halo.width*.45||dy+margin>halo.height*(1-(dx+a)/halo.width*.5)
  }
  for(const u of units){
    if(!u.outfitted)continue
    const p=project(u.hex)
    if(!p)continue
    const {x,y,r,topRadius}=p
    occupied.push({l:x-r*.52,t:y+topRadius*.14,r:x+r*.52,b:y+topRadius*.69})
  }
  function place(label,x,y){
    const a=label.w/2+2,b=label.h/2+2
    if(x<a||x>width-a||y<b+(label.extra||0)||y>height-b)return false
    const t=y-b-(label.extra||0)
    if(crossesHalo(x,t,a,y+b))return false
    if(occupied.some(box=>x+a>box.l&&x-a<box.r&&y+b>box.t&&t<box.b))return false
    occupied.push({l:x-a,t,r:x+a,b:y+b})
    label.paint(x,y)
    return true
  }
  // A decision takes priority over regiment and town names. Let the
  // existing collision checks move those names away from the answer.
  for(const {p,label,custody} of takeFieldFlags(c)){
    const {x,y,topRadius}=p
    if(x<0||x>width||y<0||y>height)continue
    c.font='700 12px Plex'
    const w=c.measureText(label).width+16
    const fill=custody?'#233442':'#ffda59',ink=custody?'#ffedc3':edge
    const flag={w,h:22,paint(cx,cy){
      const sign=cy<y?1:-1
      c.beginPath();c.roundRect(cx-w/2,cy-10,w,20,4)
      c.fillStyle=fill;c.strokeStyle=ink;c.lineWidth=1.6;c.fill();c.stroke()
      c.beginPath();c.moveTo(cx-5,cy+sign*9);c.lineTo(cx,cy+sign*15);c.lineTo(cx+5,cy+sign*9)
      c.stroke();c.fill();c.fillStyle=ink;c.fillText(label,cx,cy+.4)
    }}
    const lift=Math.max(22,topRadius+15)
    if(!place(flag,x,y-lift))place(flag,x,y+lift)
  }
  // A rail cut and supply mark can block both sides of a stack. Connect
  // its whole report to the figure without displacing another unit's
  // normal banner. Only an explicitly selected stack gets first refusal.
  const deferred=[]
  function diagonal({x,y,r},badge,reach,nudge){
    const cy=y+r*.5
    for(const sign of [-1,1]){
      const cx=x+sign*(reach+nudge),end=cx-sign*badge.w/2
      const l=Math.min(x,end),right=Math.max(x,end)
      if(occupied.some(box=>right>box.l&&l<box.r&&cy>box.t&&y<box.b))continue
      if(!place(badge,cx,cy))continue
      occupied.push({l,t:y,r:right,b:cy})
      c.save();c.beginPath();c.moveTo(end,cy);c.lineTo(x,y)
      c.lineWidth=2.5;c.strokeStyle=edge;c.stroke()
      c.lineWidth=1;c.strokeStyle=bright;c.stroke();c.restore()
      return
    }
  }
  for(const u of [...units].sort((a,b)=>Number(b.selected)-Number(a.selected))){
    const p=project(u.hex)
    if(!p)continue
    const {x,y,r}=p
    if(!u.selected&&occupied.some(box=>x>=box.l&&x<=box.r&&y>=box.t&&y<=box.b))continue
    if(!figures){
      occupied.push({l:x-r*.55,t:y-r*.5,r:x+r*.55,b:y+r*.5})
      continue
    }
    if(!u.selected&&(x<0||x>width||y<0||y>height))continue
    const foot=u.outfitted?p.topRadius*.69:r*(perspective?.22:.34)
    const variants=!panorama&&(r>=37||u.selected)?[false,true]:[true]
    const badges=variants.map(compact=>withState(c,u,panorama?insignia(c,u,p,record):pennant(c,u,p,compact,record)))
    const labels=badges.map(base=>withKit(c,u,p,base,false))
    const fallback=withKit(c,u,p,badges.at(-1),true)
    if(u.stock&&!labels.includes(fallback))labels.push(fallback)
    for(const badge of labels){
      const below=y+foot+badge.h/2+3+(badge.extra||0)
      const nudge=Math.min(r*.22,24)
      if(place(badge,x,below)||place(badge,x+nudge,below)||place(badge,x-nudge,below))break
      if(u.selected&&halo){
        if(place(badge,x,halo.bottom-top+badge.h/2+(badge.extra||0)+Math.max(6,r*.04)))break
      }
      // Never detach the kit or cover a rack to squeeze in a label.
      const reach=r*.49+badge.w/2
      if(r>=70&&[.24,.4,.15].some(offset=>
        place(badge,x-reach,y-r*offset)||place(badge,x+reach,y-r*offset)))break
      if(badge!==labels.at(-1))continue
      if(!u.outfitted&&[.32,.24,.18].some(offset=>place(badge,x,y+r*offset)))break
      if(place(badge,x,y-r*.77-badge.h/2))break
      if(place(badge,x-reach,y)||place(badge,x+reach,y))break
      if(works.has(u.hex)&&u.count>1&&!panorama){
        if(u.selected)diagonal(p,badge,reach,nudge)
        else deferred.push(()=>diagonal(p,badge,reach,nudge))
        break
      }
    }
  }
  for(const draw of deferred)draw()
  // Offset place names can otherwise land over the neighboring town
  // (Fort Capuzzo and Sollum) or inside a white destination outline.
  // Reserve only the visible town cores, after laying out unit badges.
  const captions=[]
  const endpoint=far?null:board.querySelector('.sf3-orders-marks .destination')?.dataset.site
  const dest=endpoint&&project(endpoint)
  if(dest)occupied.push({l:dest.x-dest.r,t:dest.y-dest.topRadius-3,r:dest.x+dest.r,b:dest.y+dest.topRadius*1.15+3})
  if(!far)for(const town of places){
    if(town.hex===selectedPort)continue
    const p=project(town.hex)
    if(!p)continue
    if(town.hex===endpoint)captions.unshift({town,p})
    else{
      const a=p.r*.48,b=p.topRadius*.48
      occupied.push({l:p.x-a,t:p.y-b,r:p.x+a,b:p.y+b})
      captions.push({town,p})
    }
  }
  // Keep an occupied town's name and transport on the same vertical.
  // The label nearest the model is its truck status.
  const tagTop=new Map()
  if(transport&&!panorama&&!far)for(const [hex,site] of transport){
    const p=project(hex)
    if(!p||p.r<34)continue
    const tag=transportTag(c,site)
    const cy=p.y-Math.max(p.topRadius*.8+5,p.topRadius*.48+tag.h/2+4)
    for(const dir of [0,1,-1])if(place(tag,p.x+dir*p.r*.44,cy)){
      tagTop.set(hex,cy-tag.h/2-5)
      break
    }
  }
  for(const {town,p} of captions){
    const {x,y,r}=p,held=garrison.has(town.hex)
    const plaque=major(town)&&r>=(held?74:36)
    const caption=title(c,town,p,plaque)
    // Keep large titles clear of the interactive SVG's selected-hex stroke.
    const ceiling=y-(r>=64||town.hex===endpoint?p.topRadius+6:r*(held?.78:.62))
    const above=Math.min(ceiling,tagTop.get(town.hex)??ceiling)-caption.h/2
    if(place(caption,x,above))continue
    const reach=town.hex===endpoint?r+5:r>=64?r*.93:r*.67
    const sides=town.port?[1,-1]:[-1,1]
    function beside(dir,cy,offset){
      if(!place(caption,x+dir*(offset+caption.w/2),cy))return false
      c.beginPath();c.moveTo(x+dir*r*.15,y-r*.12)
      c.lineTo(x+dir*offset,cy)
      c.strokeStyle=edge;c.lineWidth=2.7;c.stroke()
      c.strokeStyle=bright;c.lineWidth=1.1;c.stroke()
      return true
    }
    if(sides.some(dir=>beside(dir,y-r*.27,reach)||beside(dir,y,reach)))continue
    // A nearby town can block the top and the order card can block the
    // side. Try the upper corners beyond that town's reserved half-radius,
    // retaining the full plaque, its leader and all placement checks.
    if(town.hex===endpoint)sides.some(dir=>beside(dir,above,reach+r*.5))
  }
  c.restore()
}
