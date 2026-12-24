// Offline cartography pass. Reuses the live game surface and actual route paths.
import {noise,layers,surface,paintRoads} from './landscape.js'
const clamp=x=>Math.min(1,Math.max(0,x))
const mix=(a,b,t)=>a+(b-a)*t
function f(x,y){return noise(x,y)*.52+noise(1.73*x+y,1.73*y-x)*.27+noise(x*4,y*4)*.14+noise(x*8,y*8)*.07}
function data(s){return Uint8Array.from(atob(s),c=>c.charCodeAt(0))}
window.paintAtlas=function({reference,d,w}){
  const dem=new Int16Array(data(d).buffer),water=reference?data(w):null
  const W=reference?3840:4228,H=reference?1952:1680
  const canvas=document.createElement('canvas');canvas.width=W;canvas.height=H
  const ctx=canvas.getContext('2d'),image=ctx.createImageData(W,H),rgb=image.data
  const cells=new Map(),svg=document.querySelector('svg.map')
  for(const el of svg.querySelectorAll('.base .hexes polygon[data-hex]')){
    const {points:p}=el,hex=el.dataset.hex,x=(p[0].x+p[3].x)/40,z=(p[0].y+p[3].y)/40
    cells.set(hex,{hex,x,z,terrain:[...el.classList].find(s=>s.startsWith('terrain-')).slice(8)})
  }
  for(const el of svg.querySelectorAll('.base .settlement')){
    const t=cells.get(el.dataset.hex)
    if(t)t.place=[...el.classList].find(a=>a!=='settlement')
  }
  const sample=surface(layers(cells,svg))
  const relief=new Float32Array(W*H),coast=new Float32Array(W*H)
  const v=[],km=reference?3840:3000
  for(let j=0;j<H;j++)for(let i=0;i<W;i++){
    const p=i+j*W,x=i/14-6,z=j/14-15
    const u=reference?13+(i+.5)*21/W:x,t=reference?37-(j+.5)*9/H:z
    const k=reference?p:Math.max(0,Math.min(1079,Math.round(z*10)))*km+Math.max(0,Math.min(2999,Math.round(x*10)))
    const h=dem[k],py=reference?0:sample(x,z,v)
    const land=reference?water[p]&1:v[0]>0
    let shade=f(x*.161,z*.161),detail=f(x*1.14,z*1.14),grain=noise(i*.9,j*.9)
    let r,g,b
    if(land){
      coast[p]=0
      const slope=reference?0:v[1]
      const sand=reference?clamp(.53+(shade-.43)*1.7-h*.0007):v[2]
      const low=clamp((-h+6)/110)
      const salt=reference?low:v[4]
      const ridge=clamp((h-130)/560+slope*.45)
      let green=reference?0:v[3]
      if(!reference&&z>92&&x>260)green=Math.max(green,clamp((z-92)/2)*clamp(2.5-Math.abs(x-273+(z-92)*.31+2*(shade-.5))))
      if(reference){
        const val=t<30.12?clamp(1-Math.abs(u-(31.25+(t-30.12)*.26+.09*Math.sin(t*6)))*5):
          clamp((t-30.06)*1.6+.17-Math.abs(u-31.16)*1.5)*clamp((31.68-t)*8)
        green=Math.max(clamp((h-160)/370)*clamp((t-31.8)*1.62)*clamp((23-u)*2)*clamp((u-19)*2),
          val*clamp((70-h)/40),clamp((t-34)*.7)*.65)
      }
      const plant=clamp(green*1.34+(detail-.52)*.59-.17)
      const wind=Math.pow(.5+.5*Math.sin(x*4.7+z*1.8+shade*16+detail*1.5),3)*sand
      const field=noise(Math.floor(x*2.6+z*.83),Math.floor(z*3.1-x*.65))
      const stone=clamp(.6*ridge+.5*salt+.22*low)
      const value=(shade-.5)*45+(detail-.5)*31+(grain-.5)*17+wind*9
      r=mix(mix(220+10*sand,173,stone),88+field*58,plant)+value
      g=mix(mix(186-13*sand,142,stone),105+field*46,plant)+value
      b=mix(mix(135-35*sand,102+salt*34,stone),59+field*21,plant)+value*.86
      if(reference&&water[p]>1){r=36;g=111;b=128}
      relief[p]=h+(reference?0:80*py+70*slope)+(wind-.2)*6
    }else{
      coast[p]=1e4
      const bath=reference?clamp(-h/2300):clamp(-v[0]/3.6)
      const value=(shade-.5)*19+(detail-.5)*7+(grain-.5)*8
      r=26-10*bath+value*.46;g=97-32*bath+value;b=115-30*bath+value
    }
    rgb[p*4]=r;rgb[p*4+1]=g;rgb[p*4+2]=b;rgb[p*4+3]=255
  }
  for(const step of [1,-1]){
    let p=step>0?W+1:coast.length-W-2
    for(;p>=W+1&&p<coast.length-W-1;p+=step)if(coast[p])
      coast[p]=Math.min(coast[p],coast[p-step]+1,coast[p-step*W]+1,coast[p-step*(W+1)]+1.414,coast[p-step*(W-1)]+1.414)
  }
  const slope=(i,k)=>coast[i+k]||coast[i-k]?0:relief[i+k]-relief[i-k]
  for(let j=1;j<H-1;j++)for(let i=1;i<W-1;i++){
    const p=i+j*W,n=p*4,depth=coast[p]
    if(depth){
      const surf=Math.exp(-depth*.39),shelf=Math.exp(-depth*.042)
      rgb[n]+=surf*161+shelf*5;rgb[n+1]+=surf*117+shelf*53;rgb[n+2]+=surf*89+shelf*32
    }else{
      let light=0
      for(const s of [1,3,8,19]){
        if(i<s||i>=W-s||j<s||j>=H-s)continue
        const dx=slope(p,s),dy=slope(p,s*W),k=reference?1:1.12
        light+=(dx+dy*.78)/(k*(27+6*s)+Math.sqrt(dx*dx+dy*dy))*([0,37,0,23,0,0,0,0,14][s]||10)
      }
      rgb[n]+=light;rgb[n+1]+=light;rgb[n+2]+=light*.87
    }
  }
  ctx.putImageData(image,0,0)
  if(!reference){
    const roads=paintRoads(svg,cells)
    roads.draw(145,45,298,116,14,true)
    ctx.drawImage(roads.texture.image,0,0)
  }
  return canvas.toDataURL('image/webp',.92)
}
