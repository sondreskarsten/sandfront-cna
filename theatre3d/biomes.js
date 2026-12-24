// Small patches of landscape, in map-radius units. Each one is rooted at
// y=0. Color lives on the mesh so scene.js can flatten the group unchanged.
import * as THREE from 'three'

const turn=Math.PI*2
const mix=(a,b,t)=>a+(b-a)*t
const point=(a,b,t)=>a.map((x,i)=>mix(x,b[i],t))

export function biome(kind,n=0){
  const group=new THREE.Group(),faces=new Map()
  let seed=Math.imul(n+1,0x85ebca6b)
  const rnd=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296)
  const pick=palette=>palette[Math.floor(rnd()*palette.length)]
  function tri(color,a,b,c){
    if(!faces.has(color))faces.set(color,[])
    faces.get(color).push(...a,...b,...c)
  }
  function quad(color,a,b,c,d){
    tri(color,a,b,c)
    tri(color,a,c,d)
  }
  // Consecutive cross sections of an open strip, e.g. a sand ridge.
  function strip(sections,colors){
    for(let i=1;i<sections.length;i++){
      const a=sections[i-1],b=sections[i]
      for(let j=0;j<colors.length;j++)quad(colors[j],a[j],b[j],b[j+1],a[j+1])
    }
  }
  // Radii vary together across tiers, preserving the broken outline of a cliff.
  function strata(x,z,rx,rz,sides,layers,cap){
    const angles=Array.from({length:sides},(_,i)=>{
      const a=(i+rnd()*.39)*turn/sides,r=.715+.285*rnd()
      return [rx*r*Math.cos(a),rz*r*Math.sin(a),rnd()-.5]
    })
    let last
    for(const [y,scale,rough,color] of layers){
      const ring=angles.map(([u,v,q])=>[x+u*scale,y+q*rough,z+v*scale])
      if(last)for(let i=0;i<sides;i++){
        const j=(i+1)%sides
        quad(color,last[i],ring[i],ring[j],last[j])
      }
      last=ring
    }
    const top=[x,layers.at(-1)[0]+.005,z]
    for(let i=0;i<sides;i++)tri(cap,top,last[(i+1)%sides],last[i])
  }

  if(kind==='dune'){
    // Barchan horns trail downwind. A broad windward ramp folds abruptly
    // over the bright crest onto the shorter, darker slip face.
    const skew=(rnd()-.5)*.24,h=[.052,.071,.062,.045][n%4]
    const ridge=(x,z,r,scale,height,bend)=>{
      const sections=[]
      for(let i=-8;i<=8;i++){
        const t=i/8,v=1-t*t,u=.03+.97*v
        const X=x+scale*(bend*t*t+skew*t+.024*Math.sin(4*t+n)),Z=z+t*r
        const y=height*v*(1+.24*Math.sin(4*t+n))-.004
        sections.push([[X-.234*scale*u,-.027,Z],[X-.105*scale*u,y*.46,Z],
          [X-.024*scale*u,y*.93,Z],[X,y,Z],[X+.066*scale*u,y*.36,Z],[X+.16*scale*u,-.025,Z]])
      }
      strip(sections,[0xe9b372,0xf6c67f,0xffdf9f,0xe5a35f,0xeab06b])
    }
    ridge(-.026,0,[.36,.29,.42,.33][n%4],1,h,[.05,.134,.08,-.024][n%4])
    if(n%2)ridge(-.18,n===1?.104:-.11,.18,.44,h*.5,.067)
  }else if(kind==='mesa'){
    const h=.23+.029*n
    const bluff=(x,z,w,d,H,sides)=>strata(x,z,w,d,sides,[
      [-.052,1,0],[H*.28,.8,.04,0xb06c41],[H*.53,.63,.028,0x885036],
      [H*.65,.68,.022,0xf0af66],[H*.88,.58,.028,0xad6240],
      [H,.54,.014,0xd99050]],0xf4c683)
    bluff(-.054,-.045,.27,.228,h,7)
    bluff(.142,.042+n*.016,.156,.123,h*(.51+.29*rnd()),6)
    for(let i=0;i<3;i++)strata(-.17+i*.095,.135+rnd()*.051,.09,.076,5,
      [[-.046,1,0],[.033+rnd()*.052,.64,.039,0xb0754d]],0xde9e5e)
  }else if(kind==='shale'){
    for(let i=0;i<13;i++){
      const x=(i%7-3)*.083+.016*rnd(),z=.073*Math.sin(x*13+n)+.052*(i<7?1:-1)+.042*(rnd()-.5)
      const w=.041+.047*rnd(),h=.017+.043*rnd()
      strata(x,z,w,w*(.53+.32*rnd()),5,[[-.029,1,0],[h,.71,h*.7,0x60483b]],
        pick([0x766457,0xa1886b,0x504944,0x876448,0x6c6560]))
    }
  }else if(kind==='salt'){
    // Clip irregular salt plates to the perpendicular bisectors between
    // drying centers. Shrink each one slightly to leave a branching crack.
    const rim=Array.from({length:12},(_,i)=>{
      const a=i*turn/12,r=.233+.097*rnd()
      return [Math.cos(a)*r,Math.sin(a)*r*.69+.026*Math.sin(a*3+n)]
    })
    const sites=[[-.083,.041*rnd()],[.052,.057*rnd()]]
    for(let i=0;i<8;i++){
      const a=(i+.39*rnd())*turn/8
      sites.push([Math.cos(a)*(.165+rnd()*.045),Math.sin(a)*(.108+rnd()*.052)])
    }
    for(const site of sites){
      const [x,z]=site
      let poly=rim
      for(const other of sites){
        if(other===site)continue
        const [u,v]=other
        const dist=p=>(p[0]-(x+u)/2)*(u-x)+(p[1]-(z+v)/2)*(v-z)
        const next=[]
        poly.forEach((a,i)=>{
          const b=poly[(i+1)%poly.length],s=dist(a),t=dist(b)
          if(s<=0)next.push(a)
          if((s<=0)!==(t<=0))next.push(point(a,b,s/(s-t)))
        })
        poly=next
      }
      const h=.019+.017*rnd(),cap=pick([0xeeead5,0xfff6d8,0xe1dbbc,0xf5e5c9])
      const edge=poly.map(p=>[mix(x,p[0],.924),h+rnd()*.012,mix(z,p[1],.924)])
      for(let i=0;i<edge.length;i++){
        const a=edge[i],b=edge[(i+1)%edge.length]
        tri(cap,[x,h-.006,z],b,a)
        quad(0xb9a68d,[a[0],-.023,a[2]],a,b,[b[0],-.023,b[2]])
      }
    }
  }else if(kind==='reeds'){
    strata(0,0,.33,.241,11,[[-.034,1,0],[.012,.903,0,0x9b904d],[.014,.734,0,0x58b2a1]],0x2b8780)
    for(let j=0;j<4;j++){
      const x=[-.183,-.072,.172,.082][j],z=[-.039,-.129,-.022,.141][j]
      for(let i=0;i<8;i++){
        const a=i*2.4+n,w=.012+.009*rnd(),r=.037+rnd()*.07,h=(.093+.142*rnd())*(j===3?.67:1)
        const dx=Math.cos(a),dz=Math.sin(a),X=x+r*dx,Z=z+r*dz
        const color=pick([0x47702d,0x788733,0x8fa847,0xb9b95a])
        const base=[x+r*dx*.48,-.018,z+r*dz*.48]
        const left=[X-w*dz,h*.57,Z+w*dx],right=[X+w*dz,h*.57,Z-w*dx]
        tri(color,base,left,right)
        tri(i%3?color:0xd9c45c,left,[X+.064*dx,h,Z+.063*dz],right)
      }
      strata(x,z,.01,.01,3,[[-.02,1,0],[.157,1,0,0x59642e],[.207,1.52,.006,0xb46128]],0xffc35b)
    }
  }else if(kind==='fields'){
    // Two planted strips follow the bends of a narrow irrigation ditch.
    const bend=z=>.032*Math.sin(z*10+n)
    const canal=[]
    for(let i=0;i<=5;i++){
      const z=(i-2.5)*.101,X=bend(z),y=i===0||i===5?-.026:.014
      canal.push([[X-.057,-.026,z],[X-.025,y+.003,z],[X+.023,y,z],[X+.047,-.022,z]])
    }
    strip(canal,[0xa89351,0x3aa6a1,0x816c3a])
    for(const sign of [-1,1]){
      const green=sign===(n%2?1:-1)
      for(let i=0;i<6;i++){
        const z=(i-2.5)*.071+.019*sign
        const from=bend(z)+sign*.023,to=sign*(.225-.031*Math.abs(i-2.5)+.061*rnd())
        const h=(green?.046:.058)+.021*rnd()
        const top=green?pick([0x94af48,0x759e38,0xa8bb46]):pick([0xe7b03d,0xf0c354,0xc79839])
        const row=[]
        for(const [dx,y] of [[-.039,-.019],[0,h],[.039,-.019]]){
          row.push([[from,y*.62,z+dx],[mix(from,to,.25),y,z+dx+.011],
            [mix(from,to,.8),y*.97,z+dx+.022],[to,y<0?y:.009,z+dx+.03]])
        }
        const dark=green?0x41642b:0x9f7033
        strip(row,[top,top,dark])
        tri(dark,row[0][0],row[1][0],row[2][0])
        tri(dark,row[2][3],row[1][3],row[0][3])
      }
    }
  }else if(kind==='swell'){
    for(let j=0;j<3;j++){
      const len=.107+.078*rnd(),offset=[-.105,.105,-.029][j],ridge=[]
      for(let i=-4;i<=4;i++){
        const t=i*.25,x=offset+t*len,z=(j-1)*.137+.035*t*t+.008*Math.sin(i+n)
        const h=.015*(1-t*t)+.003*rnd()
        ridge.push([[x,-.008,z-.022],[x,h*.69,z-.007],[x,h,z],[x,-.005,z+.013]])
      }
      strip(ridge,[0x258995,j===1?0x83c7bd:0xfff1cc,0x52abae])
    }
  }else throw new Error('Unknown biome '+kind)

  for(const [color,positions] of faces){
    const geo=new THREE.BufferGeometry()
    geo.setAttribute('position',new THREE.Float32BufferAttribute(positions,3))
    geo.computeVertexNormals()
    const material=new THREE.MeshStandardMaterial({color,roughness:.96,flatShading:true,side:THREE.DoubleSide})
    const mesh=new THREE.Mesh(geo,material)
    mesh.castShadow=mesh.receiveShadow=true
    group.add(mesh)
  }
  return group
}
