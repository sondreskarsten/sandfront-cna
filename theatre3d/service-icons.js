// Shared enamel strip for the board, chooser and turntable. Shapes and
// marks carry the meaning even when colours are indistinguishable.
const art={
 fuel:['M-7-3L-3-7H6V7H-7Z','M-2-5H4M-4-1L3 5M-4 5L3-1','#ffcd57'],
 ammo:['M-7 7V-2Q-7-5-4-8Q-1-5-1-2V7Z M1 7V-2Q1-5 4-8Q7-5 7-2V7Z','M-7-1H-1M1-1H7','#ffa366'],
 water:['M0-8C-1-5-6 0-6 2A6 6 0 0 0 6 2C6 0 1-5 0-8Z','M-3 2L-1 4','#63d4ff'],
 flight:['M0-8Q1-8 1-6L2-3L8 1V3L1 1L1 5L4 7V8L0 7L-4 8V7L-1 5L-1 1L-8 3V1L-2-3L-1-6Z','','#9fe6fa'],
 readiness:['M0-8Q3-6 7-6V-2Q7 5 0 8Q-7 5-7-2V-6Q-3-6 0-8Z','M-4 0L-1 3L4-3','#89eab9'],
 hold:['M-8-1H8L5 6H-5Z M-5-3V-7H5V-3Z','M-5 1H5M0-7V-3','#8cdce3'],
 stores:['M-7-6H7V6H-7Z','M-5-4L5 4M-5 4L5-4','#f1c485'],
 speed:['M-7-7L-1-1V2L-7 8V4L-3 0L-7-4Z M0-7L7 0L0 7V4L4 0L0-4Z','','#9ee4c3'],
 anchor:['M0-8A3 3 0 1 1-.01-8M-5-1H5M0-2V7M-7 2Q0 12 7 2M-7 5V2L-4 3M7 5V2L4 3','line','#9fdef6'],
 guns:['M-8 6L-6-1H0L7-5L8-3L1 1L3 6Z M-6-3L5-8L6-7L-2-3Z','M-5 3H0','#ffcc85'],
 aa:['M-7 6V1L-2-1L3-8L5-7L1 0L7-5L8-3L3 2L4 6Z','M-5 3H1','#b4d9ff'],
 waves:['M-7-4Q-4-8 0-4Q4 0 7-4M-7 1Q-4-3 0 1Q4 5 7 1M-7 6Q-4 2 0 6Q4 10 7 6','line','#84dbff'],
 clock:['M0-7A7 7 0 1 1-.01-7','M0-5V0L4 2','#8ddae7']
}
art.shield=art.readiness
const paths=new Map()
function path(d){if(!paths.has(d))paths.set(d,new Path2D(d));return paths.get(d)}
export function drawService(ctx,x,y,width,row){
 const h=Math.round(width*.29),ink='#091b29'
 ctx.save();ctx.translate(x-width/2,y-h/2);ctx.scale(width/96,h/28)
 ctx.lineCap=ctx.lineJoin='round'
 const fill=ctx.createLinearGradient(0,0,0,28)
 fill.addColorStop(0,'#25465d');fill.addColorStop(1,ink)
 ctx.fillStyle=fill;ctx.lineWidth=1.1;ctx.strokeStyle='#e5c17c'
 const plate=path('M4 1H92L95 4V24L92 27H4L1 24V4Z')
 ctx.fill(plate);ctx.stroke(plate)
 row.metrics.forEach(({icon,level,ratio,label},i)=>{
  ctx.save();ctx.translate(13.5+23*i,13)
  if(i){ctx.fillStyle='#557284';ctx.fillRect(-12,-8, .6,18)}
  const [body,trim,tint]=art[icon==='anchor'&&label==='At sea'?'waves':icon]||art.shield
  const outline=(level==='info'&&ratio===0)||(icon==='shield'&&level==='info')
  const low=level==='low',empty=level==='empty',unknown=level==='unknown',na=level==='na'
  const c=empty?'#ff8367':low?'#ffce68':na||unknown?'#93a9b9':tint
  ctx.lineWidth=trim==='line'?1.9:1.1
  ctx.strokeStyle=c;ctx.stroke(path(body))
  if(outline&&icon==='flight'){
    ctx.strokeStyle=c;ctx.stroke(path('M-7 7H-4M4 7H7'))
  }
  if(trim!=='line'&&!outline&&!unknown&&!na&&!empty){
    ctx.fillStyle=c;ctx.fill(path(body))
    if(trim&&!low){ctx.lineWidth=1.55;ctx.strokeStyle=ink;ctx.stroke(path(trim))}
  }
  const mark=unknown?'M-3-3Q-3-6 0-6Q4-6 3-3Q3-2 0 0V1M0 5V5.1':na?'M-4 0H4':empty?'M-7 7L7-7':low?'M0-5V1M0 5V5.1':null
  if(mark){
    ctx.strokeStyle=low?'#fff1bb':ink;ctx.lineWidth=4;ctx.stroke(path(mark))
    ctx.strokeStyle=low?ink:empty?c:'#e2f1f9';ctx.lineWidth=2.2;ctx.stroke(path(mark))
  }
  if(Number.isFinite(ratio)&&!unknown&&!na){
    ctx.fillStyle='#5b7180';ctx.fillRect(-8,9,16,2)
    ctx.fillStyle=c;ctx.fillRect(-8,9,Math.max(0,Math.min(1,ratio))*16,2)
  }
  ctx.restore()
 })
 ctx.restore()
}
export function serviceStrip(canvas,row,width){
 canvas.width=2*width;canvas.height=2*Math.round(width*.29)
 const ctx=canvas.getContext('2d',{willReadFrequently:true})
 canvas.hidden=!ctx||!!ctx.isContextLost?.()
 if(!canvas.hidden){
  ctx.scale(2,2);drawService(ctx,width/2,canvas.height/4,width,row)
 }
 canvas.setAttribute('role','img')
 canvas.title=row.metrics.map(m=>m.title+' '+m.label).join(', ')
 canvas.setAttribute('aria-label',canvas.title)
}
