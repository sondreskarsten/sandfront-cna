// A die-cut strip, in 96 × 28 design units. Keep all ink inside its bounds so
// the label placer can reserve exactly width × round(.29 * width) on the map.
const symbols=[
  // Folded steel can with handle and a stiffening cross
  ['M-7 10L-3 6H6Q7 6 7 7V20H-7Z M-.6 8H4V10H-.6Z',
   'M-7 7L-5 5','M-4 12L4 18M-4 18L4 12','#ffca42'],
  ['M0 4C-1 7-6.7 12-6.7 14.8A6.7 6.7 0 0 0 6.7 14.8C6.7 12 1 7 0 4Z',
   '', 'M-3.4 14.8L-1 17.1L3.5 12.2','#56d8ff'],
  ['M-7.4 20V10Q-7.4 7-4.4 4Q-1.4 7-1.4 10V20Z M1.4 20V10Q1.4 7 4.4 4Q7.4 7 7.4 10V20Z',
   '', 'M-7.4 11H-1.4M1.4 11H7.4','#ff9352'],
  ['M0 4Q4 6.4 7.5 6.4V11Q7.5 17 0 21Q-7.5 17-7.5 11V6.4Q-4 6.4 0 4Z',
   '', 'M-4 13L-1 16L4.4 9.5','#86e6a6']
]
let dies
const muted=['#d3bb82','#88bbc8','#cea383','#94b99a']
function mark(c,path,ink){
  c.strokeStyle='#0a1b28';c.lineWidth=4.5;c.stroke(path)
  c.strokeStyle=ink;c.lineWidth=2.45;c.stroke(path)
}

function stamp(c,i,level,compact){
  const [body,trim,detail,tint]=dies.icons[i]
  const measured=i===0||i===2,known=Number.isFinite(level)
  const n=known?Math.max(0,Math.min(1,level)):0
  const clear=known&&n===1,empty=known&&n===0
  const warning=empty?'#ff866b':'#ffca59'
  const ink=clear?(compact?muted[i]:tint):warning
  c.save()
  // Only the two carried stores have issue gauges. Centre the categorical
  // drop and shield in the space the gauge would otherwise occupy.
  if(!measured)c.translate(0,1.5)
  c.fillStyle='#0a1b28';c.fill(body,'evenodd')
  // The drop reports a shortage flag. A full blue reservoir next to two
  // measured gauges suggests the unit is carrying a full load of water.
  if(i===1&&clear){
    c.strokeStyle=ink;c.lineWidth=2.3;c.stroke(detail)
  }else if(known&&(!empty||i===3)){
    c.save()
    c.clip(body,'evenodd')
    c.fillStyle=ink
    c.fillRect(-9,measured?20-16*n:3,18,20)
    if(clear){c.strokeStyle='#102332';c.lineWidth=1.8;c.stroke(detail)}
    c.restore()
  }
  c.strokeStyle=!known?'#8296a5':i===1&&clear?tint:clear?(compact?'#d8d5bc':'#fff1d1'):warning
  c.lineWidth=known&&(!clear||i===1)?1.9:1.4;c.stroke(body)
  c.lineWidth=2.2;c.stroke(trim)
  if(i===0&&known){c.fillStyle='#102332';c.fillRect(-.6,7.9,5,2.1)}
  if(!known){
    mark(c,level===false?dies.dash:dies.unknown,level===false?'#b6c6cf':'#fff3d4')
  }else if(!clear){
    if(i===3&&empty){
      c.strokeStyle='#132532';c.lineWidth=2.6;c.stroke(dies.fracture)
    }else if(measured&&empty)mark(c,dies.slash,warning)
    else mark(c,dies.alert,'#fff5ce')
  }
  if(measured&&known){
    c.fillStyle='#788b98';c.fillRect(-8,23,16,2)
    c.fillStyle=ink;c.fillRect(-8,23,16*n,2)
  }
  c.restore()
}

// [fuel, water, ammunition, readiness]. null = unknown, false = not applicable.
export function drawKit(ctx,x,y,width,levels){
  if(!dies)dies={
    plate:new Path2D('M4 1H92L95 4V24L92 27H4L1 24V4Z'),
    alert:new Path2D('M0 8V13M0 16.5V16.65'),
    fracture:new Path2D('M1 3L-2 12H2L-1 22'),
    slash:new Path2D('M-7.5 20.5L7.5 5.5'),
    dash:new Path2D('M-4 13H4'),
    unknown:new Path2D('M-3.6 10Q-3.4 7 0 7Q3.6 7 3.6 10Q3.6 12 1.4 13Q0 13.7 0 15M0 19V19.2'),
    icons:symbols.map(([body,trim,detail,tint])=>[new Path2D(body),new Path2D(trim),new Path2D(detail),tint])
  }
  const h=Math.round(width*.29)
  ctx.save()
  const bounds=new Path2D()
  bounds.rect(x-width/2,y-h/2,width,h)
  ctx.clip(bounds)
  ctx.translate(x-width/2,y-h/2)
  ctx.scale(width/96,h/28)
  ctx.lineJoin=ctx.lineCap='round'
  ctx.setLineDash([])
  const enamel=ctx.createLinearGradient(0,0,0,28)
  enamel.addColorStop(0,'#24445b');enamel.addColorStop(1,'#091b29')
  ctx.fillStyle=enamel;ctx.fill(dies.plate)
  ctx.strokeStyle='#271d19';ctx.lineWidth=2;ctx.stroke(dies.plate)
  ctx.strokeStyle='#e9c680';ctx.lineWidth=1.15;ctx.stroke(dies.plate)
  ctx.fillStyle='#7897a552'
  for(const x of [25,48])ctx.fillRect(x-.5,5,1,18)
  ctx.fillStyle='#bfad7c';ctx.fillRect(70.5,4,1,20)
  ctx.translate(13.5,0)
  for(let i=0;i<4;i++){
    stamp(ctx,i,levels[i],width<=108)
    ctx.translate(23,0)
  }
  ctx.restore()
}
