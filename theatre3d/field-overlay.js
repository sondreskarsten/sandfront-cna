import {field} from './field-state.js'

// Flat ink over the ground: declared zones of control, the line where the
// two armies' reach meets, hexes that wait for a decision and a still trace
// of the last order. Nothing here animates and nothing accepts a pointer.
const side={axis:'#c9582f',cw:'#2f7fc2'},gold='#ffda59',dark='#1d1712'

// The last order's events, kept only until the next order replaces them.
// It is never stored with the game and never rebuilt by comparing views.
let trace={rev:0,items:[]}
export const lastTrace=()=>trace
function hexOf(id){
  for(const [hex,cell] of field.hexes)if(cell.pieces.some(p=>p.id===id))return hex
  return null
}
export function traceFrom(events){
  const items=[],moved=new Map()
  const where=id=>moved.get(id)||hexOf(id)
  for(const event of events||[]){
    const [type,e]=Object.entries(event)[0]||[]
    if(!e)continue
    if(type==='moved'||type==='railed'){
      if(e.from&&e.to)items.push({kind:type==='railed'?'rail':'move',from:e.from,to:e.to})
      for(const id of e.pieces||[])moved.set(id,e.to)
    }else if(type==='retreated-before-assault'){
      const from=where(e.pieces?.[0])
      if(from&&e.to)items.push({kind:'retreat',from,to:e.to})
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
    }else if(type==='anti-armour'){
      if(e.target)items.push({kind:'burst',hex:e.target})
    }else if(type==='assault'){
      for(const id of e.attackers||[]){
        const from=where(id)
        if(from&&from!==e.target)items.push({kind:'charge',from,to:e.target})
      }
      items.push({kind:'clash',hex:e.target})
    }
  }
  // One mark of a kind per place: a long march is a line, not a pile.
  const seen=new Set(),unique=[]
  for(const item of items){
    const key=item.kind+':'+(item.hex||item.from+'>'+item.to)
    if(item.kind==='loss'){
      const same=unique.find(x=>x.kind==='loss'&&x.hex===item.hex)
      if(same){same.points+=item.points;continue}
    }else if(seen.has(key))continue
    seen.add(key);unique.push(item)
  }
  trace={rev:trace.rev+1,items:unique.slice(0,160)}
  return trace
}
export function clearTrace(){trace={rev:trace.rev+1,items:[]}}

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
  const near=neighbours(cells),owner=new Map()
  let wave=[]
  for(const [hex,cell] of field.hexes){
    if(cell.pieces.length&&cells.has(hex)){owner.set(hex,{side:cell.side,d:0});wave.push(hex)}
  }
  for(let depth=1;depth<=3&&wave.length;depth++){
    const next=[]
    for(const hex of wave){
      const from=owner.get(hex)
      if(from.side==='both')continue
      for(const o of near.get(hex)||[]){
        if(o.terrain==='sea')continue
        const held=owner.get(o.hex)
        if(!held){owner.set(o.hex,{side:from.side,d:depth});next.push(o.hex)}
        else if(held.d===depth&&held.side!==from.side)held.side='both'
      }
    }
    wave=next
  }
  const edges=[]
  for(const [hex,held] of owner){
    if(held.side!=='axis')continue
    const a=cells.get(hex)
    for(const b of near.get(hex)||[]){
      if(owner.get(b.hex)?.side!=='cw')continue
      const mx=(a.x+b.x)/2,mz=(a.z+b.z)/2,d=Math.hypot(b.x-a.x,b.z-a.z)
      const px=-(b.z-a.z)/d*d/3.46,pz=(b.x-a.x)/d*d/3.46
      edges.push([mx-px,mz-pz,mx+px,mz+pz])
    }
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
export function fieldOverlay(c,cells,project,point,{showFront,width,height}){
  c.save();c.textAlign='center';c.textBaseline='middle';c.lineJoin=c.lineCap='round'
  let zones=0,lines=0,marks=0,waits=0
  if(showFront){
    for(const hex of field.zoc){
      if(!project(hex)||!hexPath(c,cells,point,hex))continue
      c.fillStyle=(side[field.side]||gold)+'30';c.fill()
      c.setLineDash([5,4]);c.lineWidth=1.6;c.strokeStyle=side[field.side]||gold;c.stroke();c.setLineDash([])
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
  for(const hex of field.pending){
    const p=project(hex)
    if(!p)continue
    const y=p.y-p.topRadius*.9
    c.beginPath();c.moveTo(p.x,y-11);c.lineTo(p.x+10,y);c.lineTo(p.x,y+11);c.lineTo(p.x-10,y);c.closePath()
    c.fillStyle=gold;c.strokeStyle=dark;c.lineWidth=2;c.fill();c.stroke()
    c.fillStyle=dark;c.font='800 13px Plex';c.fillText('!',p.x,y+.5)
    waits++
  }
  for(const item of trace.items){
    if(item.from){
      const a=project(item.from),b=project(item.to)
      if(!a||!b)continue
      if(item.kind==='move')arrow(c,a,b,'#ffe9a8')
      else if(item.kind==='rail')arrow(c,a,b,'#cfd6d2',[2,5])
      else if(item.kind==='retreat')arrow(c,a,b,'#ffb169',[7,5])
      else if(item.kind==='fire')arrow(c,a,b,'#ff7a4d',[3,4])
      else arrow(c,a,b,'#ff5a3c')
      marks++
      continue
    }
    const p=project(item.hex)
    if(!p)continue
    const y=p.y-p.topRadius*.35
    if(item.kind==='loss')chip(c,p.x+p.r*.3,y,'−'+item.points,'#a3261d')
    else if(item.kind==='fallback')chip(c,p.x,y+18,item.text,'#8a5a1c')
    else if(item.kind==='gone'){
      c.beginPath();c.moveTo(p.x-8,y-8);c.lineTo(p.x+8,y+8);c.moveTo(p.x+8,y-8);c.lineTo(p.x-8,y+8)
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
  c.restore()
  return {zones,lines,marks,waits}
}
