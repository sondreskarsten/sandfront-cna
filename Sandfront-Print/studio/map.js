import {sites, bounds, siteMark} from '../../theatre3d/atlas-sites.js'
import {transport,hydro,point} from '../../theatre3d/atlas-links.js'
import texture from '../../theatre3d/world-texture.js'
import cells from '../../vendor/cna/data/map/hexes.json'
const S=2,W=1748,H=1181,x0=84,y0=290,w=W-2*x0,h=w*120/302
const canvas=document.createElement('canvas')
canvas.width=W*S;canvas.height=H*S;canvas.style='position:fixed;inset:0;width:1748px;height:1181px;z-index:2147483647'
const c=canvas.getContext('2d',{alpha:false})
c.scale(S,S);c.textAlign='center';c.textBaseline='middle';c.lineJoin='round'
const gold='#e6c180',paper='#fff2d8',ink='#182b39'
function type(s,x,y,font,color,tracking=0,outline='',weight=4){
 c.save();c.font=font;c.letterSpacing=tracking+'px';c.fillStyle=color
 if(outline){c.strokeStyle=outline;c.lineWidth=weight;c.strokeText(s,x+tracking/2,y)}
 c.fillText(s,x+tracking/2,y);c.restore()
}
function path(pts,color,width=1){
 c.strokeStyle=color;c.lineWidth=width;c.beginPath();for(const p of pts)c.lineTo(...p);c.stroke()
}
function box(x,y,w,h,color,width=1){
 c.lineWidth=width;c.strokeStyle=color;c.strokeRect(x,y,w,h)
}
function lozenge(x,y,d){
 c.save();c.translate(x,y);c.rotate(Math.PI/4);c.fillStyle=gold;c.fillRect(-d/2,-d/2,d,d);c.restore()
}
function compass(x,y){
 c.save();c.translate(x,y);c.strokeStyle='#ffdf97';c.fillStyle='#ffe8ae';c.lineWidth=1.65
 for(const r of [46,57,61]){c.beginPath();c.arc(0,0,r,0,2*Math.PI);c.stroke()}
 for(let i=0;i<48;i++){
  c.beginPath();c.moveTo(0,-55);c.lineTo(0,-(i%3===0?47:51));c.stroke();c.rotate(Math.PI/24)
 }
 for(let i=0;i<8;i++){
  const len=i%2===0?70:40
  c.beginPath();c.moveTo(0,-len);c.lineTo(10,0);c.lineTo(-10,0);c.closePath();c.fillStyle='#183551';c.fill();c.stroke()
  c.beginPath();c.moveTo(0,-len);c.lineTo(10,0);c.lineTo(0,0);c.fillStyle='#ffde93';c.fill();c.rotate(Math.PI/4)
 }
 c.beginPath();c.arc(0,0,6,0,2*Math.PI);c.fill()
 type('N',0,-86,'bold 22px Georgia',paper);c.restore()
}
function frame(){
 const navy=c.createRadialGradient(W/2,H/2,170,W/2,H/2,1020)
 navy.addColorStop(0,'#1e4960');navy.addColorStop(1,'#081a28')
 c.fillStyle=navy;c.fillRect(0,0,W,H)
 for(let j=0;j<32;j++){
    const a=j*Math.PI/16
    path([[W/2,H/2],[W/2+Math.cos(a)*1400,H/2+Math.sin(a)*1400]],'#d4e9eb10',1)
 }
 box(58,57,W-116,H-114,gold,2)
 box(66,65,W-132,H-130,'#e6c18077',1)
 for(const x of [66,W-66])for(const y of [65,H-65])lozenge(x,y,12)
 for(const dx of [-1,1]){
   path([[W/2+dx*366,118],[W/2+dx*579,118]],gold,1.5)
   lozenge(W/2+dx*348,118,8)
 }
 type('NORTH AFRICA   ·   1940–1943',W/2,118,'bold 28px Georgia',gold,6.5)
 c.save();c.shadowColor='#030d17';c.shadowOffsetY=5;c.shadowBlur=8
 type('CNA: Sandfront',W/2,214,'italic 114px Georgia',paper,1.25)
 c.restore()
}
const pos=([x,y])=>[(x+6)*w/302,(y+15)*h/120]
const names=[
 ['benghazi',-74,-45],['derna',53,-29],['tobruk',52,-34],['bardia',60,-37],['sollum',-60,36],
 ['mersa-matruh',44,-81],['alexandria',-95,-28],['cairo',-50,36],['siwa',46,-21],['el-agheila',-77,31],
 ['valletta',-12,88],['agedabia',75,-19],['giarabub',66,-36],['rosetta',50,-30],
 ['jalo',-53,-20],['nofilia',43,47],['sidi-barrani',59,77]
]
function map(image){
 c.save();c.translate(x0,y0)
 c.imageSmoothingQuality='high';c.drawImage(image,0,0,w,h)
 hydro(c,0,w,h,1.7);transport(c,w,h,1.6,true)
 c.globalAlpha=.6;bounds(c,w,h,false);c.globalAlpha=1
 for(const t of sites)siteMark(c,...pos(t.xy),t,t.port?4.3:2.5,1.3)
 compass(w-126,121)
 c.setLineDash([5,4]);box(25,101,96,127,'#efdb9f',1.5);c.setLineDash([])
 type('MALTA',75,78,'600 22px Plex',paper,3)
 type('MEDITERRANEAN SEA',1013,74,'italic 32px Georgia','#def1ef',7,'#163f57',3)
 type('GULF OF SIDRA',145,305,'italic 21px Georgia','#d8ebec',2,'#163f57',3)
 type('CYRENAICA',w*.349,h*.48,'italic 26px Georgia','#573921',4,'#f5dda8bd',3)
 type('LIBYAN DESERT',w*.335,h*.689,'italic 28px Georgia','#573921',4,'#f5dda8bd',3)
 type('QATTARA DEPRESSION',w*.716,h*.718,'italic 19px Georgia','#573921',1.4,'#f5dda8bd',3)
 for(const [id,dx,dy] of names){
   const p=id==='alexandria'?{...sites.find(p=>p.id==='alexandria-west'),name:'Alexandria'}:sites.find(p=>p.id===id)
   if(!p)throw Error('Missing '+id)
   const [x,y]=pos(p.xy),a=x+dx,b=y+dy
   const size=['benghazi','tobruk','cairo','alexandria'].includes(id)?31:26
   const font='600 '+size+'px Plex'
   c.font=font
   const end=id==='valletta'?[a+19,b-17]:id==='mersa-matruh'?[a-32,b+17]:id==='sidi-barrani'?[a-48,b-17]:[a-Math.sign(dx)*(c.measureText(p.name).width/2+3),b]
   path([[x,y],end],'#382419',4.2);path([[x,y],end],'#fbebc6',1.8)
   siteMark(c,x,y,p,p.port?6.2:5.7,2.55)
   type(p.name,a,b,font,'#fff7de',0,'#302218',5)
 }
 c.restore()
 box(x0-2,y0-2,w+4,h+4,'#edce8e',3)
 box(x0-8,y0-8,w+16,h+16,'#a9834c',1)
}
function key(){
 const Y=1022
 for(const [name,t,x] of [['Port',{port:true},181],['Oasis',{kind:'oasis'},378],['Settlement',{},586]]){
   siteMark(c,x,Y,t,9,3)
   type(name,x+26+c.measureText(name).width/2,Y,'500 29px Plex',paper)
 }
 for(const [s,x,col,dash] of [['Road',865,'#e48441',[]],['Rail',1097,'#22303b',[6,4]],['Track',1320,'#f8cb81',[7,7]]]){
   const pts=[[x,Y],[x+60,Y]]
   if(s!=='Track')path(pts,'#ffe7ba',7)
   c.setLineDash(dash);path(pts,col,4.7);c.setLineDash([])
   type(s,x+119,Y,'500 29px Plex',paper)
 }
}
window.fullMap=async()=>{
 await Promise.all([document.fonts.load('600 26px Plex'),document.fonts.load('500 29px Plex')])
 const image=new Image();image.src=texture[0];await image.decode()
 if(cells.hexes.length!==7073)throw Error('Incomplete map')
 const pp=cells.hexes.map(({id})=>pos(point(id)))
 if(pp.some(([x,y])=>x<6||x>w-6||y<6||y>h-6))throw Error('Clipped hexes')
 console.log('Full campaign extent',pp.length,Math.min(...pp.map(p=>p[0])), Math.max(...pp.map(p=>p[0])))
 frame();map(image);c.font='500 29px Plex';key()
 document.body.append(canvas)
}
