// Decorative, cell-local artwork. Work at a radius of 100 for the fine
// linework, then project onto the existing surface texture in world units.
const tau=2*Math.PI
const edge=50*Math.sqrt(3)
function fill(c,p,color){
  c.fillStyle=color
  c.fill(p)
}
function stroke(c,p,color,width,dash=[]){
  c.strokeStyle=color;c.lineWidth=width;c.setLineDash(dash);c.stroke(p)
}
function oval(c,x,y,rx,ry,color,angle=0){
  const p=new Path2D()
  p.ellipse(x,y,rx,ry,angle,0,tau)
  fill(c,p,color)
}
function garden(c,x,y,rnd){
  c.save();c.translate(x,y);c.rotate(rnd()*.7)
  oval(c,3,3,9,4,'#3928125c',.32)
  for(let i=0;i<8;i++){
    const length=6+5*rnd()
    c.rotate(tau/8)
    const leaf=new Path2D()
    leaf.moveTo(0,0);leaf.quadraticCurveTo(length*.62,-4,length,1)
    leaf.quadraticCurveTo(length*.48,.5,0,2)
    fill(c,leaf,['#234739','#49703b','#719140','#335835'][i%4])
    const rib=new Path2D()
    rib.moveTo(0,0);rib.quadraticCurveTo(length*.55,-1,length*.86,.3)
    stroke(c,rib,'#c9d87199',.64)
  }
  oval(c,-1,-1,1.8,1.4,'#c4d16b')
  c.restore()
}

function pool(c,rnd){
  // Draw all contours from the same closed shoreline to preserve the
  // shallow shelf, even around the hooked inlet along the western bank.
  const shore=new Path2D()
  shore.moveTo(-55,-13)
  shore.bezierCurveTo(-64,-31,-41,-30,-35,-43)
  shore.bezierCurveTo(-24,-62,-12,-45,2,-53)
  shore.bezierCurveTo(18,-61,22,-42,35,-42)
  shore.bezierCurveTo(61,-40,40,-22,54,-11)
  shore.bezierCurveTo(70,1,48,12,48,23)
  shore.bezierCurveTo(48,39,30,30,20,42)
  shore.bezierCurveTo(9,54,-2,36,-15,40)
  shore.bezierCurveTo(-34,46,-28,26,-45,26)
  shore.bezierCurveTo(-64,22,-37,1,-55,-13)
  shore.closePath()
  stroke(c,shore,'#65522c33',21)
  stroke(c,shore,'#9e914e8a',15)
  stroke(c,shore,'#e6bc67',10)
  stroke(c,shore,'#ffdf96',5)
  const water=c.createRadialGradient(5,-6,1,0,-4,57)
  for(const [t,col] of [[0,'#064d70'],[.38,'#057b97'],[.72,'#17b5be'],[1,'#75debc']])water.addColorStop(t,col)
  fill(c,shore,water)
  c.save();c.clip(shore)
  stroke(c,shore,'#aeecbb6e',12)
  stroke(c,shore,'#c5f1d780',6)
  stroke(c,shore,'#fffbda',2,[10,4,3,7,18,3])
  for(let i=0;i<70;i++){
    const x=rnd()*110-55,y=rnd()*98-53,w=2+rnd()*9
    const line=new Path2D()
    line.moveTo(x,y);line.quadraticCurveTo(x+w*.6,y-1.5,x+w,y-.8)
    stroke(c,line,i%4?'#a4fff26b':'#00465552',.5+rnd())
  }
  c.restore()
  for(const [x,y] of [[-42,-44],[-33,-52],[-49,-37],[17,-56],[26,-50],[52,28],[33,39],[-25,44],[-36,36]]){
    for(let i=0;i<6;i++){
      const a=x+rnd()*20-10,b=y+rnd()*13-6
      oval(c,a,b,1+rnd()*3,1+rnd()*2,i%3?'#819238':'#586630',rnd()*tau)
    }
    garden(c,x,y,rnd)
  }
}

function route(c,kind,lake){
  // Keep the three corridors distinct. The track bends around the shallows.
  const rail=kind==='rail',road=kind==='road'
  const z=rail?x=>6+4*Math.sin(x*.036):
    road?x=>-19-6*Math.sin(x*.05+.6):
      x=>27+5*Math.sin(x*.08)+(lake?34*Math.exp(-x*x/2950):0)
  const path=(offset=0,extent=81)=>{
    const p=new Path2D()
    for(let x=-extent;x<=extent;x+=2){
      if(x===-extent)p.moveTo(x,z(x)+offset)
      else p.lineTo(x,z(x)+offset)
    }
    return p
  }
  const bed=path()
  if(!road&&!rail){
    stroke(c,bed,'#e8b46999',8)
    for(const side of [-2.2,2.2]){
      const rut=path(side)
      stroke(c,rut,'#66422abe',2.2,[5,3,9,2])
      stroke(c,rut,'#f7d38baa',.85,[5,3,9,2])
    }
    return
  }
  if(lake){
    const deck=path(0,60)
    stroke(c,path(3,60),'#0b343c96',17)
    stroke(c,deck,'#4d3926',16)
    stroke(c,deck,'#dba868',13)
    for(const x of [-58,-31,0,31,58]){
      for(const side of [-7,7]){
        const y=z(x)+side
        c.fillStyle='#4c321e';c.fillRect(x-2,y-2,5,5)
        c.fillStyle='#f3d28d';c.fillRect(x-2,y-2,4,3)
      }
    }
  }
  if(road){
    stroke(c,bed,'#673f26',10)
    stroke(c,bed,'#eacd93',8)
    stroke(c,bed,'#a96942',5.4)
    stroke(c,path(-1),'#c98b54',1.6)
    stroke(c,path(1.3),'#74412180',1)
  }else{
    stroke(c,bed,'#c4a379',11)
    stroke(c,bed,'#5c4b3c',10,[2.8,3])
    for(const side of [-2.8,2.8]){
      const line=path(side)
      stroke(c,line,'#21252a',2.6)
      stroke(c,path(side-.4),'#bfc6b8',.9)
    }
  }
}

export function paintModifiers(ctx,layers,cells,cx,cz,w,h){
  if(!layers?.size)return
  const hex=new Path2D()
  hex.moveTo(0,-100);hex.lineTo(edge,-50);hex.lineTo(edge,50)
  hex.lineTo(0,100);hex.lineTo(-edge,50);hex.lineTo(-edge,-50);hex.closePath()
  for(const [id,layer] of layers){
    const cell=cells.get(id)
    if(!cell||Math.abs(cell.x-cx)>w/2+1||Math.abs(cell.z-cz)>h/2+1)continue
    ctx.save()
    ctx.translate(cell.x,cell.z);ctx.scale(.01,.01);ctx.clip(hex)
    ctx.rotate((layer.angle||0)*Math.PI/3)
    ctx.lineJoin='round';ctx.lineCap='round'
    if(layer.lake){
      let seed=Math.round(cell.x*10531+cell.z*7919)
      pool(ctx,()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296))
    }
    for(const kind of ['track','road','rail'])if(layer[kind])route(ctx,kind,layer.lake)
    ctx.restore()
  }
}

// Source-backed campaign routes are never inferred from the decorative
// layers. Reuse each original Path2D for every pass, including the sleepers.
// Nested strokes create paired rails without moving any supplied centerline.
const finishes={
  track:[
    [.068,'#f2c77e87'],[.044,'#653d25d9',[.081,.048]],[.015,'#edbf76',[.081,.048]]
  ],
  'unfinished-road':[
    [.107,'#6d3a21',[.18,.11]],[.068,'#e7ac64',[.18,.11]],[.032,'#b56336',[.18,.11]]
  ],
  road:[
    [.143,'#7c4c3166'],[.115,'#6e4026'],[.087,'#f9da99'],[.061,'#b56c3c'],[.034,'#d79556']
  ],
  'unfinished-railroad':[
    [.116,'#4a3422',[.028,.067,.028,.19]],[.073,'#2c3032',[.157,.156]],
    [.035,'#ccc3a1',[.157,.156]]
  ],
  railroad:[
    [.104,'#bfaa87cf'],[.12,'#473326',[.029,.062]],[.079,'#242d31'],
    [.046,'#b8a281'],[.046,'#513f31',[.029,.062]]
  ]
}
export function paintRoutes(ctx,paths,scale){
  const visible=new Map()
  for(const {kind,d} of paths){
    if(!Object.hasOwn(finishes,kind))continue
    if(!visible.has(kind))visible.set(kind,[])
    visible.get(kind).push(d)
  }
  // Keep thin lines and dashes visible as the surface resolution drops.
  const k=Math.min(1.8,Math.max(1,35/scale))
  ctx.save()
  ctx.lineJoin='round';ctx.lineDashOffset=0
  for(const [kind,passes] of Object.entries(finishes)){
    const pieces=visible.get(kind)
    if(!pieces)continue
    for(const [width,color,pattern] of passes){
      ctx.lineCap=pattern?'butt':'round'
      ctx.strokeStyle=color;ctx.lineWidth=width*k
      ctx.setLineDash(pattern?pattern.map(n=>n*k):[])
      for(const d of pieces)ctx.stroke(d)
    }
  }
  ctx.restore()
}
