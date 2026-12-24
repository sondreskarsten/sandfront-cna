import texture from '../../theatre3d/world-texture.js'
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
   path([[W/2+dx*402,118],[W/2+dx*579,118]],gold,1.5)
   lozenge(W/2+dx*385,118,8)
 }
 type('V   ·   PROPOSED AGENT DESIGN',W/2,118,'bold 28px Georgia',gold,5.1)
 c.save();c.shadowColor='#030d17';c.shadowOffsetY=5;c.shadowBlur=8
 type('CNA: Sandfront',W/2,208,'italic 102px Georgia',paper,1.25)
 c.restore()
}


// The radios represent command seats. This plate is illustrative only.
const cream='#fff0cd',depth='#071925',amber='#ffba78',blue='#91dbff'
const font=(n,weight=500)=>weight+' '+n+'px Plex'
function shape(pts,fill,line,width=2){
 c.beginPath();for(const pt of pts)c.lineTo(...pt);c.closePath()
 if(fill){c.fillStyle=fill;c.fill()}
 if(line){c.lineWidth=width;c.strokeStyle=line;c.stroke()}
}
function panel(x,y,w,h,r,fill,line,width=2){
 shape([[x+r,y],[x+w-r,y],[x+w,y+r],[x+w,y+h-r],[x+w-r,y+h],[x+r,y+h],[x,y+h-r],[x,y+r]],fill,line,width)
}
function disk(x,y,r,fill,line,width=2){
 c.beginPath();c.arc(x,y,r,0,Math.PI*2)
 if(fill){c.fillStyle=fill;c.fill()}
 if(line){c.lineWidth=width;c.strokeStyle=line;c.stroke()}
}
function signal(x,y,tint,distances,arc=.65){
 for(const r of distances)for(const a of [0,Math.PI]){
  c.beginPath();c.arc(x,y,r,a-arc,a+arc);c.lineWidth=4;c.strokeStyle=tint;c.stroke()
 }
}
function radio(x,y,left,color){
 c.save();c.translate(x,y)
 if(!left)c.scale(-1,1)
 const dark=left?'#75371d':'#184572',mid=left?'#bb623a':'#386d99'
 const bright=left?'#ffe097':'#c5ecff'
 c.lineCap='round'
 path([[-71,-18],[-88,-99]],color,4);disk(-88,-99,4.5,bright)
 signal(-88,-99,color,[14,26],.57)
 path([[-39,-28],[-39,-47],[-32,-54],[36,-54],[43,-47],[43,-28]],depth,13)
 path([[-39,-28],[-39,-47],[-32,-54],[36,-54],[43,-47],[43,-28]],color,5)
 panel(-102,-31,214,102,11,depth,depth,4)
 panel(-106,-36,212,101,9,dark,color,3)
 panel(-99,-29,198,87,5,mid,depth,3)
 for(const a of [-1,1]){
   panel(a*90-5,-25,10,79,2,dark,depth,2)
   for(const j of [-18,47])disk(a*90,j,2.2,bright)
 }
 panel(-77,-20,73,68,4,depth,color,1.7)
 for(let j=0;j<7;j++)path([[-68,-11+j*8.3],[-13,-11+j*8.3]],mid,4.1)
 panel(6,-20,70,29,4,bright,depth,3)
 for(let i=0;i<11;i++)path([[12+i*5.8,-16],[12+i*5.8,i%5===0?-6:-11]],depth,1.8)
 path([[37,-15],[43,3]],'#9c321c',3.5)
 for(const u of [23,60]){
  disk(u,31,15,depth,bright,1.8)
  disk(u,31,9,dark,mid,2)
  path([[u,31],[u+4,22]],cream,3)
 }
 c.restore()
}
function divider(x,y,t,color){
 for(const sign of [-1,1]){
   path([[x+sign*87,y],[x+sign*171,y]],color+'a8',1.6)
   disk(x+sign*87,y,3,color)
 }
 type(t,x,y,font(28,700),color,4)
}
function seat(x,left){
 const hue=left?amber:blue,shade=left?'#482b24':'#103955'
 const g=c.createLinearGradient(x,292,x,976)
 g.addColorStop(0,shade);g.addColorStop(.55,'#0a1e2d');g.addColorStop(1,'#102839')
 panel(x-210,290,420,686,22,g,hue,2.6)
 panel(x-201,299,402,668,17,null,hue+'52',1.25)
 type(left?'Axis agent':'Commonwealth agent',x,355,font(39,600),paper)
 radio(x,513,left,hue)
 divider(x,638,'HOOKS',hue)
 type('My move → Read brief',x,694,font(33),cream)
 type('Hand-off → Pause',x,743,font(33),cream)
 divider(x,812,'SKILLS',hue)
 type(left?'Plan convoy routes':'Coordinate air cover',x,869,font(35,600),paper)
 type(left?'Allocate fuel':'Position warships',x,919,font(35,600),paper)
}
function tower(){
 c.save();c.translate(W/2,377)
 c.lineCap='round'
 signal(0,0,gold,[24,44,65],.74)
 disk(0,0,9,gold)
 for(const side of [-1,1])path([[0,9],[side*33,88]],gold,5)
 for(const y of [33,57])for(const s of [-1,1])path([[s*(y-9)*.41,y],[-s*(y+16)*.41,y+25]],gold,3.4)
 path([[-44,89],[44,89]],gold,6)
 c.restore()
}
function arrow(x,y,x2,y2,color){
 const a=Math.atan2(y2-y,x2-x)
 c.save();c.translate(x,y);c.rotate(a)
 const length=Math.hypot(x2-x,y2-y)
 path([[0,0],[length-17,0]],color,4)
 disk(0,0,5,depth,color,3)
 shape([[length,0],[length-22,-11],[length-18,0],[length-22,11]],color)
 c.restore()
}
function links(left){
 const hue=left?amber:blue,x=left?527:1221,sign=left?1:-1
 arrow(x+152*sign,418,x+5*sign,418,hue)
 arrow(x,527,x+147*sign,527,hue)
 type('Brief',x+sign*75,383,font(32,600),paper)
 type('Order',x+sign*75,492,font(32,600),paper)
}
function engine(img){
 const x=W/2
 panel(x-187,699,374,277,18,'#0a1e2d',gold,2.7)
 type('Game engine',x,737,font(42,600),paper)
 const b=369,bh=b*120/302
 c.save()
 c.drawImage(img,x-b/2,770,b,bh)
 c.restore()
 for(const y of [769,917])path([[x-185,y],[x+185,y]],gold,2)
 type('Validates each order',x,946,font(31),cream)
}
window.commandPlate=async()=>{
 await Promise.all([500,600,700].map(k=>document.fonts.load(k+' 34px Plex')))
 const img=new Image();img.src=texture[0];await img.decode()
 frame()
 seat(311,true);seat(1437,false)
 panel(690,290,368,318,22,'#0f293a',gold,2.5)
 panel(699,299,350,300,16,null,'#e6c18055',1.5)
 tower()
 type('MCP server',W/2,516,font(48,600),paper)
 type('Model Context Protocol',W/2,565,font(27),gold)
 links(true);links(false)
 arrow(827,616,827,691,gold)
 arrow(921,693,921,619,gold)
 type('Order',759,654,font(31,600),paper)
 type('Result',997,654,font(31,600),paper)
 engine(img)
 type('Each agent gets a private brief. Only the active side sends orders.',W/2,1049,'italic 35px Georgia',paper)
 document.body.append(canvas)
}
