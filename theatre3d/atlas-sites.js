import locations from '../vendor/cna/data/map/places.json'
import cells from '../vendor/cna/data/map/hexes.json'
import {point} from './atlas-links.js'
import {facts} from './hex-facts.js'
export const sites=locations.places.map(p=>({...p,xy:point(p.hex)}))

// Use the same silhouettes in the legend, map and export.
export function siteMark(c,x,y,site,r,outline){
  c.beginPath()
  if(site.port){
    c.rect(x-r,y-r,2*r,2*r)
    c.fillStyle='#144056'
  }else if(site.kind==='oasis'){
    const d=r*1.38
    c.moveTo(x,y-d);c.lineTo(x+d,y);c.lineTo(x,y+d);c.lineTo(x-d,y);c.closePath()
    c.fillStyle='#206948'
  }else{
    c.arc(x,y,r,0,Math.PI*2)
    c.fillStyle='#55341d'
  }
  c.fill();c.lineWidth=outline;c.strokeStyle='#fff1c6';c.stroke()
}

const bearings=['E','SE','SW','W','NW','NE']
export function focusSite(c,w,h,k,site,zoom){
  const [u,v]=site.xy,side=w/302
  const detail=zoom>=3&&side>=7.5
  c.save()
  c.translate((u+6)*side,(v+15)*h/120)
  const ring=detail?Math.max(10*k,side+4):10*k
  c.beginPath();c.arc(0,0,ring,0,Math.PI*2)
  c.strokeStyle='#432913';c.lineWidth=detail?4:5*k;c.stroke()
  c.strokeStyle='#ffcc55';c.lineWidth=detail?2.2:3*k;c.stroke()
  if(detail){
    // The centre of a pointy hex is sqrt(3)/2 side lengths from a face.
    // Mark a shared side once, even when several features occupy it.
    const length=side*.32,mid=side*Math.sqrt(3)/2
    c.beginPath()
    for(const {a,b,side:direction} of facts(site.hex).sides){
      let angle
      if(b){
        const [x,y]=point(a===site.hex?b:a)
        angle=Math.atan2(y-v,x-u)
      }else angle=bearings.indexOf(direction)*Math.PI/3
      const dx=Math.cos(angle),dy=Math.sin(angle)
      c.moveTo(dx*mid-dy*length,dy*mid+dx*length)
      c.lineTo(dx*mid+dy*length,dy*mid-dx*length)
    }
    c.strokeStyle='#332212';c.lineWidth=4;c.stroke()
    c.strokeStyle='#ffdd68';c.lineWidth=2;c.stroke()
  }
  siteMark(c,0,0,site,detail?side*.36:4*k,detail?1.4:1.8*k)
  c.restore()
}
// Each seam occurs twice in opposite directions. Keep only unpaired sides
// for the perimeter so the grid can be switched off without losing the edge.
const edges=new Map()
const grid=new Path2D(),boundary=new Path2D()
for(const {id} of cells.hexes){
  const [x,y]=point(id)
  const corners=Array.from({length:6},(_,i)=>[x+Math.sin(i*Math.PI/3),y-Math.cos(i*Math.PI/3)])
  for(let i=0;i<6;i++){
    const a=corners[i],b=corners[(i+1)%6]
    const key=Math.round((a[0]+b[0])*100)+','+Math.round((a[1]+b[1])*100)
    if(edges.has(key)){edges.delete(key);continue}
    edges.set(key,[a,b])
    grid.moveTo(...a);grid.lineTo(...b)
  }
}
for(const [a,b] of edges.values()){boundary.moveTo(...a);boundary.lineTo(...b)}
export function bounds(c,w,h,showGrid){
  c.save();c.translate(w*6/302,h*15/120);c.scale(w/302,h/120)
  c.lineCap='round'
  if(showGrid){
    c.lineWidth=.064;c.strokeStyle='#49372290';c.stroke(grid)
    c.lineWidth=.052;c.strokeStyle='#fff3c678';c.stroke(grid)
  }
  c.lineWidth=showGrid?.26:.14;c.strokeStyle=showGrid?'#ffe2a7':'#5239206e';c.stroke(boundary)
  c.restore()
}
const labels={A2703:[1,-1],B0513:[1,.65],C4321:[1,-1],C4131:[1,-1],C4108:[-1,.8],C4020:[-1,1.4],A2021:[1,1.4],A4829:[1,1],C4507:[-1,1.35],C3019:[1,.6]}
export function minorPlaces(c,w,h,k,extras,hits,boxes,selected,print){
  const preferred=extras.filter(p=>labels[p.hex]||p.hex===selected)
  for(const p of [...extras].sort((a,b)=>Number(b.hex===selected)-Number(a.hex===selected))){
    const x=w*(p.xy[0]+6)/302,y=h*(p.xy[1]+15)/120
    const active=p.hex===selected
    if(!active)siteMark(c,x,y,p,p.port?2.7*k:2.15*k,k)
    const hit={x,y,a:x,b:y,len:0,k:k*.45,id:p.hex}
    hits.push(hit)
    if(!active&&!(w>=1000&&preferred.includes(p))&&!(!print&&selected&&w>1900))continue
    c.font=(active?'600 ':'500 ')+(active?14:11.4)*k+'px Plex'
    const len=c.measureText(p.name).width
    const [sx,sy]=labels[p.hex]||[x>w*.75?-1:1,1]
    for(const [dx,dy] of [[sx,sy],[sx,-sy],[-sx,sy],[-sx,-sy],[sx,2.5],[sx,-2.5],[sx,4],[-sx,4]]){
      if(p.hex==='C4507'&&dy<0)continue
      const a=x+dx*(len/2+8*k),b=y+dy*16*k
      if(a<len/2+4*k||a>w-len/2-4*k||b<h*.03||b>h*.97)continue
      if(boxes.some(([X,Y,L])=>Math.abs(a-X)<(L+len)/2+5*k&&Math.abs(b-Y)<18*k))continue
      Object.assign(hit,{a,b,len,k});boxes.push([a,b,len])
      c.beginPath();c.moveTo(x,y);c.lineTo(a-dx*len/2,b)
      c.strokeStyle='#35220d';c.lineWidth=1.2*k;c.stroke()
      c.strokeStyle=active?'#392614':'#f7dfb4';c.lineWidth=2.7*k;c.strokeText(p.name,a,b)
      c.fillStyle=active?'#ffdb65':'#332419';c.fillText(p.name,a,b)
      break
    }
  }
}
