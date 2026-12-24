import {centre} from '../land/src/geom.ts'
import sides from '../vendor/cna/data/map/hexsides.json'
const bearings={E:0,SE:60,SW:120,W:180,NW:240,NE:300}
export const point=id=>centre(id).map(v=>v/20)
const links=new Map()
for(const {a,b,side,features} of sides.hexsides){
  const [x,z]=point(a),ang=bearings[side]*Math.PI/180
  const [u,v]=b?point(b):[x+Math.cos(ang)*Math.sqrt(3)/2,z+Math.sin(ang)*Math.sqrt(3)/2]
  for(const tag of features){
    if(!links.has(tag))links.set(tag,[])
    links.get(tag).push([x,z,u,v])
  }
}
const paths=new Map()
function path(tag){
  if(!paths.has(tag)){
    const p=new Path2D()
    for(const [x,y,u,v] of links.get(tag)){p.moveTo(x,y);p.lineTo(u,v)}
    paths.set(tag,p)
  }
  return paths.get(tag)
}
const styles={
  track:[[.18,'#75441f61',[.43,.41]]],
  'unfinished-road':[[.32,'#874926',[.72,.47]]],
  'unfinished-railroad':[[.33,'#313c36',[.59,.52]]],
  road:[[.58,'#ffdfa49c'],[.34,'#9f4724']],
  railroad:[[.56,'#fff6cd9e'],[.4,'#283535'],[.21,'#fff3cd',[.45,.43]]]
}
function stroke(c,p,tag,s=1){
  c.lineCap='round'
  for(const [width,col,pattern=[]] of styles[tag]){
    c.strokeStyle=col;c.lineWidth=width*s;c.setLineDash(pattern.map(t=>t*s));c.stroke(p)
  }
}
export function transport(c,w,h,k,live){
  c.save()
  c.translate(w*6/302,h*15/120);c.scale(w/302,h/120)
  for(const tag in styles)stroke(c,path(tag),tag)
  c.restore()
  if(live||w<710)return
  c.save()
  c.font='500 '+12*k+'px Plex'
  const items=[['road','Road'],['railroad','Rail'],['track','Track'],['unfinished-road','Unfinished']]
  const widths=items.map(([,s])=>c.measureText(s).width+44*k)
  let x=w*.70-widths.reduce((s,n)=>s+n,0)/2,y=h*.254
  for(let i=0;i<items.length;i++){
    const [tag,label]=items[i],p=new Path2D()
    p.moveTo(x,y);p.lineTo(x+22*k,y)
    c.lineWidth=4*k;c.strokeStyle='#f3d6a8';c.setLineDash([]);c.stroke(p)
    stroke(c,p,tag,5*k)
    c.fillStyle='#faebc9';c.textAlign='left';c.fillText(label,x+28*k,y)
    x+=widths[i]
  }
  c.restore()
}
import rivers from './atlas-rivers.json'
const channels=[]
for(const [name,line] of rivers){
  const p=new Path2D()
  line.forEach(([x,y],i)=>p[i?'lineTo':'moveTo']((x-13)/21*302,(37-y)/9*120))
  channels.push([p,name==='Nile'?.57:name.includes('Canal')?.25:.4])
}
function gameRiver(tag){
  const p=new Path2D()
  for(const [x,y,u,v] of links.get(tag)){
    const mx=(x+u)/2,my=(y+v)/2,dx=(v-y)/Math.sqrt(12),dy=(x-u)/Math.sqrt(12)
    p.moveTo(mx-dx,my-dy);p.lineTo(mx+dx,my+dy)
  }
  return p
}
const gameChannels=[[gameRiver('minor-river'),.27],[gameRiver('major-river'),.54]]
export function hydro(c,ref,w,h,k){
  c.save()
  if(!ref)c.translate(w*6/302,h*15/120)
  c.scale(w/302,h/120)
  c.lineCap=c.lineJoin='round'
  for(const [p,width] of ref?channels:gameChannels){
    c.strokeStyle='#f0eba595';c.lineWidth=width+.23;c.stroke(p)
    c.strokeStyle=width>.33?'#116081':'#1a7482';c.lineWidth=width;c.stroke(p)
    if(width>.4){c.strokeStyle='#51b0b8';c.lineWidth=.21;c.stroke(p)}
  }
  c.restore()
  if(w<770)return
  c.save()
  c.translate(w*(ref?.83:.902),h*(ref?.902:.868))
  c.rotate(-1.28)
  c.font='italic '+12*k+'px Georgia';c.letterSpacing=1*k+'px'
  c.lineWidth=2.7*k;c.strokeStyle='#f1ddb2';c.fillStyle='#0d3e51'
  c.strokeText('Nile',0,0);c.fillText('Nile',0,0)
  c.restore()
}
