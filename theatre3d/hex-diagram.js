import {centre,corners,SIZE} from '../land/src/geom.ts'
import {directions,facts,describe,sideLabel} from './hex-facts.js'
import {north} from './compass.js'

const pitch=Math.sqrt(3)
const label=tag=>tag[0].toUpperCase()+tag.slice(1).replaceAll('-',' ')
const terrain=id=>id?label(facts(id).terrain):'Map edge'

const routes=new Set(['track','road','railroad','unfinished-road','unfinished-railroad'])
// Paint along the local x axis. Roads cross a face, terrain follows the
// face. A second route is offset a few pixels so neither hides the other.
function symbol(c,tag,start,end,down){
  const p=new Path2D()
  p.moveTo(start,0);p.lineTo(end,0)
  const line=(color,width,dashes=[])=>{
    c.strokeStyle=color;c.lineWidth=width;c.setLineDash(dashes);c.stroke(p)
  }
  if(routes.has(tag)){
    const rail=tag.endsWith('railroad'),unfinished=tag.startsWith('unfinished')
    const pattern=unfinished?[6,4]:tag==='track'?[1,4]:[]
    c.lineCap=tag==='track'?'round':'butt'
    line('#fff1c6',5.2,pattern)
    if(rail){
      line('#263330',3.7,pattern)
      if(!unfinished)line('#fff3d5',1.6,[3,3])
      c.fillStyle='#263330'
      for(let x=start+2;x<end;x+=unfinished?10:6)c.fillRect(x,-3.6,1.5,7.2)
    }else line(tag==='track'?'#563015':'#a43b1c',tag==='track'?2.6:3.4,pattern)
  }else if(tag.includes('river')||tag==='lake'||tag==='sea'||tag==='wadi'){
    const width=tag==='major-river'?6:3.5,dash=tag==='wadi'?[4,3]:[]
    line('#fff3d5',width+2,dash)
    line(tag==='lake'||tag==='sea'?'#00776b':'#00577a',width,dash)
    if(width===6)line('#80d9ea',2)
  }else{
    line('#ffe2ad',5);line('#64381e',2.8)
    // Unknown height is never assigned a downhill direction.
    if(tag==='ridge'||down){
      const sign=down||1
      c.beginPath()
      for(let x=start+4;x<end-2;x+=8){
        if(tag==='slope'){
          c.moveTo(x,0);c.lineTo(x,sign*6)
        }else if(tag==='escarpment'){
          c.moveTo(x-3,0);c.lineTo(x,sign*6);c.lineTo(x+3,0);c.closePath()
        }else{
          c.moveTo(x-3,-3);c.lineTo(x,3);c.lineTo(x+3,-3)
        }
      }
      c.strokeStyle='#fff2c9';c.lineWidth=4;c.stroke()
      c.strokeStyle=c.fillStyle='#64381e';c.lineWidth=2;c.stroke()
      if(tag==='escarpment')c.fill()
    }
  }
  c.setLineDash([])
}

function sideInk(c,cell,id,selected,r){
  const links=cell.features.filter(t=>routes.has(t))
  const terrain=cell.features.filter(t=>!routes.has(t))
  // Midpoint is the origin. Positive x points toward the neighbor.
  c.save();c.rotate(cell.angle);c.scale(r/54,r/54)
  c.fillStyle='#2c2116';c.fillRect(-4,-23,8,46)
  c.fillStyle=selected?'#fff6ce':'#ffcb52';c.fillRect(-2.5,-21.5,5,43)
  terrain.forEach((tag,i)=>{
    c.save();c.translate(i?8:0,0);c.rotate(-Math.PI/2)
    symbol(c,tag,-16,16,cell.up?cell.up===id?1:-1:0)
    c.restore()
  })
  links.forEach((tag,i)=>{
    c.save();c.translate(0,links.length===1?0:i?4.5:-4.5)
    symbol(c,tag,-27*pitch,cell.id?27*pitch:0)
    c.restore()
  })
  c.restore()
}

// Only key the features that occur here. The adjacent directional list
// supplies the full names when a narrow viewport leaves no clear corner.
function key(c,cluster,w,h,r){
  const tags=[...new Set(cluster.flatMap(cell=>cell.features||[]))]
  if(!tags.length)return
  const names={'unfinished-road':'Unfin. road','unfinished-railroad':'Unfin. rail',railroad:'Rail'}
  const size=Math.max(12,r*.14),step=size*1.48
  const room=w/2-pitch*r-size*1.2
  c.save()
  c.font='500 '+size+'px Plex';c.textAlign='left';c.fillStyle='#f9eed3'
  const labels=tags.map(tag=>names[tag]||label(tag))
  const width=Math.max(...labels.map(s=>c.measureText(s).width))+size*2.6
  if(width<=room&&step*tags.length<h/2-r*.65){
    tags.forEach((tag,i)=>{
      const x=w-width-size*.55,y=(i+1)*step
      c.save();c.translate(x+size,y);c.scale(size/15,size/15)
      symbol(c,tag,-15,15,1)
      c.restore()
      c.fillText(labels[i],x+size*2.55,y)
    })
  }
  c.restore()
}

function caption(c,cell,r,selected){
  const {x,y,dir,id}=cell
  const title=dir||id,ground=terrain(id)
  const size=Math.max(12,r*.245)
  const weight='600 '+size+'px Plex'
  c.font=weight
  const lines=c.measureText(ground).width>r*1.34?ground.split(' '):[ground]
  const line=size*1.15
  const width=Math.min(r*1.38,Math.max(...[title,...lines].map(t=>c.measureText(t).width))+size)
  const height=(lines.length+1)*line+size*.48
  c.beginPath()
  c.roundRect(x-width/2,y-height/2,width,height,size*.29)
  c.fillStyle=selected?'#f9dc91':dir?'#102824e6':'#102824'
  c.fill()
  if(!dir||selected){
    c.strokeStyle=selected?'#342414':'#ffcf68';c.lineWidth=size*.1;c.stroke()
  }
  c.fillStyle=selected?'#172623':'#ffcf68'
  c.fillText(title,x,y-lines.length*line/2)
  c.fillStyle=selected?'#172623':id?'#fff6d9':'#c8d5c7'
  lines.forEach((s,i)=>c.fillText(s,x,y+(1+i-lines.length/2)*line,width-size*.5))
}

// The texture is registered to the same 302 by 120 campaign frame as the
// atlas. Clip the crop to printed cells so Malta cannot borrow mainland art.
export function drawHex(c,img,id,w,h,highlight=null){
  const cx=w/2,cy=h/2,r=Math.min((w-16)/(3*pitch),(h-16)/5)
  const scale=Math.max(1,r/58)
  const cluster=[{id,x:cx,y:cy},...directions(id).map((side,i)=>{
    const angle=i*Math.PI/3
    return {...side,angle,x:cx+Math.cos(angle)*pitch*r,y:cy+Math.sin(angle)*pitch*r}
  })]
  c.save()
  c.fillStyle='#132d29';c.fillRect(0,0,w,h)
  c.textAlign='center';c.textBaseline='middle';c.lineJoin='round'
  const clip=new Path2D()
  for(const cell of cluster){
    const shape=new Path2D()
    corners([cell.x,cell.y],r).forEach(([x,y],i)=>i?shape.lineTo(x,y):shape.moveTo(x,y))
    shape.closePath();cell.shape=shape
    if(cell.id)clip.addPath(shape)
    else{
      c.save();c.clip(shape)
      c.strokeStyle='#6c867660';c.lineWidth=scale
      c.beginPath()
      for(let d=-2*r;d<2*r;d+=8*scale){
        c.moveTo(cell.x+d-r,cell.y+r);c.lineTo(cell.x+d+r,cell.y-r)
      }
      c.stroke();c.restore()
    }
  }
  const [u,v]=centre(id).map(q=>q/SIZE)
  c.save();c.clip(clip)
  const sx=img.naturalWidth/302,sy=img.naturalHeight/120
  c.drawImage(img,(u+6-3)*sx,(v+15-3)*sy,6*sx,6*sy,cx-3*r,cy-3*r,6*r,6*r)
  c.restore()
  function outline(path,color,width){
    c.strokeStyle=color;c.lineWidth=width*scale;c.stroke(path)
  }
  for(const {shape,id} of cluster){
    outline(shape,'#1d261f',3)
    outline(shape,id?'#fce6ae':'#758c7c',1.35)
  }
  const hovered=cluster.find(cell=>cell.dir&&cell.dir===highlight)
  if(hovered){
    c.fillStyle='#fff4b43b';c.fill(hovered.shape)
    outline(hovered.shape,'#342414',6)
    outline(hovered.shape,'#ffebae',3.5)
  }
  outline(cluster[0].shape,'#302114',5)
  outline(cluster[0].shape,'#ffca59',2.6)
  for(const cell of cluster)if(cell.features?.length){
    c.save();c.translate((cx+cell.x)/2,(cy+cell.y)/2)
    sideInk(c,cell,id,cell===hovered,r)
    c.restore()
  }
  for(const cell of cluster)caption(c,cell,r,cell===hovered)
  north(c,23*scale,34*scale,14*scale)
  key(c,cluster,w,h,r)
  c.restore()
  // Match the drawn polygons in local CSS units, independent of the DPR.
  return (x,y)=>cluster.find(cell=>{
    const dx=Math.abs(x-cell.x),dy=Math.abs(y-cell.y)
    return dx<=pitch*r/2&&dy+dx/pitch<=r
  })?.id??null
}

// The printable field key keeps the inspected position independent of the
// named geographic reference in the overview above it.
export function drawBand(c,img,id,x,y,w,h){
  c.save();c.translate(x,y);c.scale(w/3300,h/1000)
  c.fillStyle='#1b352e';c.fillRect(0,0,3300,1000)
  c.save();c.translate(20,20)
  drawHex(c,img,id,1040,960)
  c.restore()
  c.textBaseline='middle';c.textAlign='left'
  const sides=directions(id),marked=sides.filter(s=>s.features.length).length
  const text=(s,x,y,font,color,maxWidth)=>{
    c.font=font;c.fillStyle=color;c.fillText(s,x,y,maxWidth)
  }
  text('CAMPAIGN HEX     /     '+id,1130,89,'600 57px Oswald','#f3c478',1020)
  c.textAlign='right'
  const attributes=new Set(describe(id,2).split(' · '))
  if(facts(id).settlement)attributes.add(label(facts(id).settlement))
  text([...attributes].join(' · '),3240,89,'500 42px Plex','#fff0d4',1090)
  c.textAlign='left'
  text('Direction',1130,195,'500 35px Plex','#d4d9c1',176)
  text('Neighbor',1360,195,'500 35px Plex','#d4d9c1',222)
  text('Terrain',1650,195,'500 35px Plex','#d4d9c1',392)
  text('Shared side',2110,195,'500 35px Plex','#d4d9c1',310)
  c.textAlign='right'
  text(marked+' marked '+(marked===1?'side':'sides'),3240,195,'500 35px Plex','#ffcd6a',500)
  c.textAlign='left'
  sides.forEach((side,i)=>{
    const y=290+i*122
    c.fillStyle='#537061';c.fillRect(1130,y-61,2110,2)
    if(side.features.length){
      c.fillStyle='#ffcb52';c.fillRect(1130,y-24,10,48)
    }
    text(side.dir,1160,y,'600 46px Plex','#ffda8a',150)
    text(side.id||'Map edge',1360,y,'600 44px Plex','#fff3cd',265)
    text(side.id?terrain(side.id):'—',1650,y,'500 41px Plex','#fff3cd',435)
    const detail=sideLabel(side)+(side.seam?' · Sheet join':'')
    text(detail,2110,y,'500 39px Plex',side.features.length?'#fff3cd':'#c0cebf',1130)
  })
  c.restore()
}
