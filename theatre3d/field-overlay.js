import {field} from './field-state.js'
import {journeys,plate} from './journeys.js'

// Flat ink over the ground: zones of control in the colour of the army that
// exerts them, the line where the two armies face each other, hexes that
// wait for a decision and a still record of the orders given. Nothing here animates and nothing accepts a pointer.
const side={axis:'#c9582f',cw:'#2f7fc2'},gold='#ffda59',dark='#1d1712'

// Place the flag itself in the banner pass, before the unit and town names.
// Only the ground layer runs this pass. Consume its anchors once so that a
// service view, a camera change or a handover cannot reuse them.
const anchors=new WeakMap()
export function takeFieldFlags(c){
  const flags=anchors.get(c)||[]
  anchors.delete(c)
  return flags
}
function decisionFlags(c,project){
  const flags=[]
  for(const wait of field.pending){
    const p=project(wait.hex)
    if(!p)continue
    const {x,y}=p,rx=Math.max(10,p.r*.74),ry=Math.max(7,p.topRadius*.78)
    // Opposing brackets still locate the exact stack if there is no
    // room for text. They leave the miniature and counter unobstructed.
    c.beginPath()
    for(const sign of [-1,1]){
      c.moveTo(x+sign*rx*.73,y-ry*.49)
      c.lineTo(x+sign*rx,y)
      c.lineTo(x+sign*rx*.73,y+ry*.49)
    }
    c.lineWidth=5;c.strokeStyle=dark;c.stroke()
    c.lineWidth=2.6;c.strokeStyle=gold;c.stroke()
    flags.push({p,label:wait.label})
  }
  const waits=flags.length
  if(!field.decision)for(const [hex,cell] of field.hexes){
    if(!cell.prisoners&&!cell.guards&&!cell.harbour)continue
    const p=project(hex)
    if(!p||p.r<29)continue
    const parts=[]
    if(cell.prisoners)parts.push((cell.prisoners>5?'Camp · ':'')+cell.prisoners+' POW')
    if(cell.guards)parts.push(cell.guards+(cell.guards===1?' guard':' guards'))
    const missing=Math.ceil(cell.prisoners/5)-(cell.guards||0)
    if(missing>0)parts.push(missing+' short to march')
    if(cell.harbour){
      const {level,max,mined,blocked}=cell.harbour
      // §55.25. A blockage costs efficiency levels. Tobruk still works at 2/5.
      parts.push('Port '+level+'/'+max)
      if(mined)parts.push('mined')
      if(blocked)parts.push(level>0?'partly blocked':'blocked')
    }
    flags.push({p,label:parts.join(' · '),custody:true})
  }
  anchors.set(c,flags)
  return waits
}

// A still record of the orders given, drawn from the events the page's log
// prints. The latest order is drawn in full strength and the earlier orders
// of the same operations stage, by either side, fainter. The stage before is
// shown until the first order of the new stage. It is never stored with the game and never
// rebuilt by comparing views, so it starts empty after a save is loaded.
let record={rev:0,stage:null,now:[],run:[],last:[]}
export const lastTrace=()=>({rev:record.rev,items:record.now})
export const turnRecord=()=>record
function hexOf(id){
  for(const [hex,cell] of field.hexes)if(cell.pieces.some(p=>p.id===id))return hex
  return null
}
function marksOf(events){
  const items=[],moved=new Map()
  const where=id=>moved.get(id)||hexOf(id)
  for(const event of events||[]){
    const [type,e]=Object.entries(event)[0]||[]
    if(!e)continue
    if(type==='moved'||type==='railed'){
      if(e.from&&e.to)items.push({kind:type==='railed'?'rail':'move',from:e.from,to:e.to,ids:e.pieces||[]})
      for(const id of e.pieces||[])moved.set(id,e.to)
    }else if(type==='retreated-before-assault'){
      const from=where(e.pieces?.[0])
      if(from&&e.to)items.push({kind:'retreat',from,to:e.to,ids:e.pieces||[]})
      for(const id of e.pieces||[])moved.set(id,e.to)
    }else if(type==='retreat-ordered'){
      const hex=where(e.pieces?.[0])
      if(hex)items.push({kind:'fallback',hex,text:'retreat '+e.hexes})
    }else if(type==='losses'){
      const hex=where(e.piece)
      if(hex)items.push({kind:'loss',hex,points:e.points})
    }else if(type==='eliminated'||type==='surrendered'){
      for(const id of e.pieces||[e.piece]){
        const hex=where(id)
        if(hex)items.push({kind:'gone',hex})
      }
    }else if(type==='tanks-destroyed'){
      if(e.hex)items.push({kind:'loss',hex:e.hex,points:e.points})
    }else if(type==='barrage'){
      const to=where(e.target)
      // A withheld firer gives a burst and no line back to a battery.
      for(const id of e.firers||[]){
        const from=where(id)
        if(from&&to&&from!==to)items.push({kind:'fire',from,to})
      }
      if(to)items.push({kind:'burst',hex:to})
    }else if(type==='facility-barrage'){
      if(e.hex)items.push({kind:'burst',hex:e.hex})
    }else if(type==='anti-armour'){
      if(e.target)items.push({kind:'burst',hex:e.target})
    }else if(type==='assault'){
      for(const id of e.attackers||[]){
        const from=where(id)
        if(from&&from!==e.target)items.push({kind:'charge',from,to:e.target})
      }
      items.push({kind:'clash',hex:e.target})
    }else if(type==='broke-down'){
      const hex=where(e.piece)
      if(hex)items.push({kind:'stall',hex})
    }else if(type==='prisoners-marched'){
      const path=(e.path||[]).filter(Boolean)
      for(let i=1;i<path.length;i++)items.push({kind:'march',from:path[i-1],to:path[i]})
    }else if(type==='escapees-walked'){
      if(e.from&&e.to&&e.from!==e.to)items.push({kind:'march',from:e.from,to:e.to})
    }else if(type==='towed'||type==='reserve-moved'){
      if(e.from&&e.to&&e.from!==e.to)items.push({kind:'haul',from:e.from,to:e.to})
    }else if(type==='air-lifted'){
      if(e.from?.hex&&e.to?.hex)items.push({kind:'lift',from:e.from.hex,to:e.to.hex})
    }else if(type==='moved-off-map'){
      const hex=where(e.piece)
      if(hex&&!e.location?.hex)items.push({kind:'leave',hex})
    }else if(type==='move-interrupted'){
      if(e.at)items.push({kind:'halt',hex:e.at,ids:e.pieces||[]})
    }else if(type==='transferred'){
      items.push({kind:'sail',hex:'E3613',text:e.to==='valletta'?'sailed for Valletta':'due from Valletta'})
    }else if(type==='arrived'){
      if(e.at?.hex)items.push({kind:'arrive',hex:e.at.hex,ids:e.pieces||[]})
    }
  }
  return items
}
// One mark of a kind per place: a long march is a line, not a pile.
function merge(items,cap){
  const seen=new Set(),unique=[]
  for(const item of items){
    const key=item.kind+':'+(item.hex||item.from+'>'+item.to)
    if(item.kind==='loss'){
      const same=unique.find(x=>x.kind==='loss'&&x.hex===item.hex)
      if(same){same.points+=item.points;continue}
    }else if(seen.has(key))continue
    seen.add(key);unique.push({...item})
  }
  return unique.slice(-cap)
}
// Call before the view of the new position is read: the reader still names
// the side that gave the order and the hexes its pieces stood in.
export function traceFrom(events){
  const stage=field.stage
  if(record.stage!==null&&stage!==record.stage)record={...record,last:merge([...record.run,...record.now],240),run:[],now:[]}
  record={rev:record.rev+1,stage,last:record.last,run:merge([...record.run,...record.now],240),now:merge(marksOf(events),160)}
  return lastTrace()
}
export function clearTrace(){record={rev:record.rev+1,stage:null,now:[],run:[],last:[]}}
// Pieces that stand elsewhere although no order was reported mean another
// game was opened: its record is not this one's.
let stamp='',ordered=false
export function ordering(){ordered=true}
export function viewed(view){
  const next=Object.values(view?.pieces||{}).map(p=>p.id+'@'+(p.location?.hex||'')).join()
  if(stamp&&next!==stamp&&!ordered)clearTrace()
  stamp=next;ordered=false
}
// A move is drawn only while the view still names one of its pieces, so a
// raider the viewer cannot see leaves no line.
const shown=item=>!item.ids?.length||item.ids.some(id=>field.ids.has(id))

// Hexes within reach of each army's visible units, and the edges between.
let frontKey='',frontEdges=[]
function neighbours(cells){
  if(cells.near)return cells.near
  const grid=new Map(),near=new Map()
  for(const t of cells.values()){
    const k=Math.floor(t.x/2)+','+Math.floor(t.z/2)
    if(!grid.has(k))grid.set(k,[])
    grid.get(k).push(t)
  }
  for(const t of cells.values()){
    const list=[]
    for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++){
      for(const o of grid.get((Math.floor(t.x/2)+i)+','+(Math.floor(t.z/2)+j))||[]){
        if(o!==t&&Math.hypot(o.x-t.x,o.z-t.z)<1.9)list.push(o)
      }
    }
    near.set(t.hex,list)
  }
  cells.near=near
  return near
}
function front(cells){
  const key=field.rev+':'+cells.size
  if(key===frontKey)return frontEdges
  const near=neighbours(cells),edges=[],gaps=new Map()
  const holder=hex=>{const cell=field.hexes.get(hex);return cell?.pieces.length?cell.side:null}
  // Only where the armies face each other: across a shared hexside, or
  // across one empty hex between them. Open desert carries no line.
  for(const [hex,cell] of field.hexes){
    if(cell.side!=='axis'||!cell.pieces.length)continue
    const a=cells.get(hex)
    if(!a)continue
    for(const b of near.get(hex)||[]){
      const d=Math.hypot(b.x-a.x,b.z-a.z)
      if(holder(b.hex)==='cw'){
        const mx=(a.x+b.x)/2,mz=(a.z+b.z)/2
        const px=-(b.z-a.z)/d*d/3.46,pz=(b.x-a.x)/d*d/3.46
        edges.push([mx-px,mz-pz,mx+px,mz+pz])
        continue
      }
      if(holder(b.hex)||b.terrain==='sea')continue
      for(const far of near.get(b.hex)||[]){
        if(holder(far.hex)!=='cw'||Math.hypot(far.x-a.x,far.z-a.z)<1.9)continue
        const g=gaps.get(b.hex)||{t:b,x:0,z:0}
        g.x+=far.x-a.x;g.z+=far.z-a.z;gaps.set(b.hex,g)
      }
    }
  }
  for(const {t,x,z} of gaps.values()){
    const d=Math.hypot(x,z)
    if(d<.01)continue
    const px=-z/d*.9,pz=x/d*.9
    edges.push([t.x-px,t.z-pz,t.x+px,t.z+pz])
  }
  frontKey=key;frontEdges=edges
  return edges
}

function hexPath(c,cells,point,hex){
  const t=cells.get(hex)
  if(!t)return false
  c.beginPath()
  const shape=cells.shape||[]
  if(shape.length<3)return false
  for(let i=0;i<shape.length;i++){
    const p=point(t.x+shape[i][0],t.z+shape[i][1])
    if(!p)return false
    i?c.lineTo(p.x,p.y):c.moveTo(p.x,p.y)
  }
  c.closePath()
  return true
}
function arrow(c,a,b,color,dash){
  const dx=b.x-a.x,dy=b.y-a.y,len=Math.hypot(dx,dy)
  if(len<6)return
  const ux=dx/len,uy=dy/len,tip={x:b.x-ux*5,y:b.y-uy*5},start={x:a.x+ux*5,y:a.y+uy*5}
  c.setLineDash(dash||[])
  c.beginPath();c.moveTo(start.x,start.y);c.lineTo(tip.x,tip.y)
  c.lineWidth=5;c.strokeStyle=dark+'b0';c.stroke()
  c.lineWidth=2.4;c.strokeStyle=color;c.stroke()
  c.setLineDash([])
  c.beginPath();c.moveTo(tip.x,tip.y)
  c.lineTo(tip.x-ux*9-uy*5,tip.y-uy*9+ux*5);c.lineTo(tip.x-ux*9+uy*5,tip.y-uy*9-ux*5);c.closePath()
  c.fillStyle=color;c.strokeStyle=dark;c.lineWidth=1;c.fill();c.stroke()
}
function chip(c,x,y,text,fill){
  c.font='700 12px Plex'
  const w=c.measureText(text).width+10
  c.beginPath();c.roundRect(x-w/2,y-9,w,18,4)
  c.fillStyle=fill;c.strokeStyle='#fff2d1';c.lineWidth=1.2;c.fill();c.stroke()
  c.fillStyle='#fff7e0';c.fillText(text,x,y+.5)
}
// Journeys: a pipeline along the hexes it is laid in, a straight link from
// origin to destination where both are on the map, and a plate over the
// destination. The link says only where from and where to. It is not a
// route, and nothing is placed along it.
const transit='#7fe3d4'
function drawJourneys(c,cells,point){
  let links=0,plates=0,pipes=0
  const at=hex=>{const t=cells.get(hex);return t?point(t.x,t.z):null}
  if(journeys.pipe.length){
    const laid=new Set(journeys.pipe),near=neighbours(cells)
    c.beginPath()
    for(const hex of laid){
      const a=at(hex)
      if(!a)continue
      for(const o of near.get(hex)||[]){
        if(!laid.has(o.hex)||o.hex<hex)continue
        const b=point(o.x,o.z)
        if(b){c.moveTo(a.x,a.y);c.lineTo(b.x,b.y);pipes++}
      }
    }
    c.lineWidth=4.5;c.strokeStyle=dark+'c0';c.stroke()
    c.lineWidth=2;c.strokeStyle='#8fc7e8';c.stroke()
  }
  const ends=new Map()
  const note=(hex,p,text)=>{
    if(!ends.has(hex))ends.set(hex,{p,rows:[]})
    ends.get(hex).rows.push(text)
  }
  for(const j of journeys.list){
    const A=j.from?cells.get(j.from):null,B=j.to?cells.get(j.to):null
    const a=A?point(A.x,A.z):null,b=B?point(B.x,B.z):null
    if(a&&B)note(j.from,a,plate(j)+' out')
    if(b)note(j.to,b,plate(j))
  }
  c.font='700 11px Plex'
  for(const {p,rows} of ends.values()){
    const shown=rows.length>3?[...rows.slice(0,2),'+'+(rows.length-2)+' more']:rows
    const w=Math.max(...shown.map(r=>c.measureText(r).width))+14,h=shown.length*14+6,y=p.y-34-h
    c.beginPath();c.roundRect(p.x-w/2,y,w,h,4)
    c.moveTo(p.x-5,y+h);c.lineTo(p.x,y+h+7);c.lineTo(p.x+5,y+h);c.closePath()
    c.fillStyle='#103a3cf0';c.strokeStyle=transit;c.lineWidth=1.4;c.fill();c.stroke()
    c.fillStyle='#e9fffb'
    shown.forEach((r,i)=>c.fillText(r,p.x,y+10.5+i*14))
    plates++
  }
  return {links,plates,pipes}
}
export function fieldOverlay(c,cells,project,point,{showFront,showTransit,width,height}){
  c.save();c.textAlign='center';c.textBaseline='middle';c.lineJoin=c.lineCap='round'
  let zones=0,lines=0,marks=0
  const under=showTransit?drawJourneys(c,cells,point):{links:0,plates:0,pipes:0}
  if(showFront){
    for(const [hex,by] of field.zoc){
      if(!project(hex)||!hexPath(c,cells,point,hex))continue
      const color=side[by]||gold
      c.fillStyle=color+'30';c.fill()
      c.setLineDash([5,4]);c.lineWidth=1.6;c.strokeStyle=color;c.stroke();c.setLineDash([])
      zones++
    }
    c.beginPath()
    for(const [x1,z1,x2,z2] of front(cells)){
      const a=point(x1,z1),b=point(x2,z2)
      if(!a||!b||Math.max(a.x,b.x)<0||Math.min(a.x,b.x)>width||Math.max(a.y,b.y)<0||Math.min(a.y,b.y)>height)continue
      c.moveTo(a.x,a.y);c.lineTo(b.x,b.y);lines++
    }
    c.lineWidth=6;c.strokeStyle=dark+'a0';c.stroke()
    c.lineWidth=3;c.strokeStyle='#fff2d1';c.setLineDash([9,6]);c.stroke();c.setLineDash([])
  }
  const fresh=record.now.length||record.run.length
  const layers=fresh?[[record.run,.45],[record.now,1]]:[[record.last,.6]]
  for(const [items,alpha] of layers){
   c.globalAlpha=alpha
   for(const item of items){
    if(item.from){
      if(!shown(item))continue
      const a=project(item.from),b=project(item.to)
      if(!a||!b)continue
      if(item.kind==='move')arrow(c,a,b,'#ffe9a8')
      else if(item.kind==='rail')arrow(c,a,b,'#cfd6d2',[2,5])
      else if(item.kind==='retreat')arrow(c,a,b,'#ffb169',[7,5])
      else if(item.kind==='fire')arrow(c,a,b,'#ff7a4d',[3,4])
      else if(item.kind==='march')arrow(c,a,b,'#d9c7a0',[6,4])
      else if(item.kind==='haul')arrow(c,a,b,'#b9a48a',[1,4])
      else if(item.kind==='lift')arrow(c,a,b,'#bfe3ff',[12,5])
      else arrow(c,a,b,'#ff5a3c')
      marks++
      continue
    }
    if(!shown(item))continue
    const p=project(item.hex)
    if(!p)continue
    const y=p.y-p.topRadius*.35
    if(item.kind==='loss')chip(c,p.x+p.r*.3,y,'−'+item.points,'#a3261d')
    else if(item.kind==='fallback')chip(c,p.x,y+18,item.text,'#8a5a1c')
    else if(item.kind==='stall')chip(c,p.x-p.r*.3,y+18,'broke down','#5d554b')
    else if(item.kind==='leave')chip(c,p.x,y-18,'left the map','#3f5a6b')
    else if(item.kind==='halt')chip(c,p.x,y-18,'halted','#8a5a1c')
    else if(item.kind==='sail')chip(c,p.x,y-18,item.text,'#3f5a6b')
    else if(item.kind==='arrive')chip(c,p.x,y-18,'arrived','#2f6b4a')
    else if(item.kind==='gone'){
      // An open ring with a bar: the rail-cut disc on the board keeps its cross.
      c.beginPath();c.arc(p.x,y,9,0,Math.PI*2);c.moveTo(p.x-9,y+9);c.lineTo(p.x+9,y-9)
      c.lineWidth=6;c.strokeStyle=dark;c.stroke();c.lineWidth=3;c.strokeStyle='#ff5a3c';c.stroke()
    }else{
      const rays=item.kind==='clash'?8:12,r=item.kind==='clash'?13:10
      c.beginPath()
      for(let i=0;i<rays*2;i++){
        const a=Math.PI*i/rays,d=i%2?r*.45:r
        i?c.lineTo(p.x+Math.cos(a)*d,p.y+Math.sin(a)*d*.8):c.moveTo(p.x+d,p.y)
      }
      c.closePath()
      c.fillStyle=item.kind==='clash'?'#ff5a3c':'#ffb347';c.strokeStyle=dark;c.lineWidth=1.5;c.fill();c.stroke()
    }
    marks++
   }
  }
  c.globalAlpha=1
  const waits=c.canvas?.closest?.('[data-watching]') ? 0 : decisionFlags(c,project)
  c.restore()
  return {zones,lines,marks,waits,under,record:record.last.length+record.run.length+record.now.length}
}
