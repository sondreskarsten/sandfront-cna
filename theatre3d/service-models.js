// Original service miniatures. +X is the nose, +Z the near side, Y=0 the
// runway or waterline. Opaque indexed geometry works in both renderers.
import * as T from 'three'
import { gear } from './unit-gear.js'

const steel=0x486070,ink=0x182934,dark=0x111c21,silver=0xb6c9c5,brass=0xfbc64a,
  chalk=0xfff1cb,glass=0x14556c,khaki=0xb28c54,sand=0xdfbc75,red=0xb33c2e
const shapes=new Map(),paints=new Map()
function cached(key,make){
  if(!shapes.has(key))shapes.set(key,make())
  return shapes.get(key)
}
function group(parent,x=0,y=0,z=0){
  const g=new T.Group()
  g.position.set(x,y,z)
  parent?.add(g)
  return g
}
function part(p,shape,color,x,y,z,w=1,h=1,d=1){
  if(!paints.has(color))paints.set(color,new T.MeshStandardMaterial({color,flatShading:true,roughness:.83}))
  const m=new T.Mesh(shape,paints.get(color))
  m.castShadow=m.receiveShadow=true
  m.position.set(x,y,z)
  m.scale.set(w,h,d)
  p.add(m)
  return m
}
function box(p,c,...args){
  return part(p,cached('box',()=>new T.BoxGeometry()),c,...args)
}
function drum(p,c,x,y,z,r,h,taper=1){
  return part(p,cached('drum'+taper,()=>new T.CylinderGeometry(taper,1,1,12)),c,x,y,z,r,h,r)
}
function beam(p,c,a,b,r){
  const u=new T.Vector3(...a),v=new T.Vector3(...b)
  return box(p,c,...u.clone().lerp(v,.5).toArray(),r,u.distanceTo(v),r)
    .quaternion.setFromUnitVectors(new T.Vector3(0,1,0),v.sub(u).normalize())
}
function skin(vertices,index){
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(vertices,3))
  g.setIndex(index)
  g.computeVertexNormals()
  return g
}
// Extrude a convex plan, optionally drawing in the lower edge at the keel.
function outline(name,plan,lower=1){
  return cached(name,()=>{
    const points=[],index=[],n=plan.length
    for(const y of [0,1]){
      const k=y?1:lower
      for(const [x,z] of plan)points.push(k*x,y,k*z)
    }
    for(let i=0;i<n;i++){
      const j=(i+1)%n
      index.push(i,i+n,j+n,i,j+n,j)
      if(i&&j)index.push(0,i,j,n,j+n,i+n)
    }
    return skin(points,index)
  })
}
// Smoothly taper the fuselage through a sequence of elliptical bulkheads.
function body(p,name,c,x,y,z,w,h,d,stations){
  const shape=cached(name,()=>{
    const points=[],index=[],n=12
    for(const [i,[a,b,r,s]] of stations.entries()){
      for(let j=0;j<n;j++){
        points.push(a,b+r*Math.cos(j*Math.PI/6),s*Math.sin(j*Math.PI/6))
        const u=i*n+j,v=i*n+(j+1)%n
        if(i)index.push(u-n,v-n,u,u,v-n,v)
        if(j&&j<n-1){
          if(!i)index.push(0,v,u)
          if(i===stations.length-1)index.push(i*n,u,v)
        }
      }
    }
    return skin(points,index)
  })
  return part(p,shape,c,x,y,z,w,h,d)
}

function band(metric){
  const r=metric?.ratio
  if(Number.isFinite(r))return r<=0?0:r<.5?1:r<1?2:3
  return ({full:3,low:1,empty:0})[metric?.level]??null
}
// A signal flag shows reported condition. A full hoist, short swallowtail,
// and a square with a white bar stay different without the colour cue.
function signal(p,x,y,z,level){
  if(!['full','low','empty'].includes(level))return
  const blocked=level==='empty'
  const color=blocked?0xe74528:level==='low'?0xffb719:0x139a70
  const pole=group(p,x,y,z)
  drum(pole,ink,0,.078,0,.008,.156)
  const width=blocked?.106:.159
  box(pole,color,-width/2,.11,0,width,.099,.013)
  if(level==='low'){
    for(const side of [-1,1])box(pole,color,-.171,.11+side*.035,0,.043,.029,.013)
  }else if(blocked)box(pole,chalk,-.053,.11,0,.074,.019,.016)
  else for(const i of [-1,1])box(pole,chalk,-.08+i*.019,.11,0,.065,.016,.016).rotation.z=i*.74
}

function prop(p,x,y,z,scale,c){
  const hub=group(p,x,y,z)
  hub.scale.setScalar(scale)
  drum(hub,c,-.085,0,0,.12,.153,.944).rotation.z=-Math.PI/2
  drum(hub,ink,-.011,0,0,.116,.04).rotation.z=-Math.PI/2
  drum(hub,brass,.067,0,0,.062,.11,.22).rotation.z=-Math.PI/2
  for(let n=0;n<3;n++){
    const blade=group(hub,.038)
    blade.rotation.x=n*2*Math.PI/3+.34
    box(blade,dark,0,.143,0,.025,.204,.043).rotation.y=.23
    box(blade,brass,0,.261,0,.026,.038,.042).rotation.y=.23
  }
}
function wings(p,y,c,paint,upper){
  const wing=outline('wing',[[.222,0],[.179,.574],[.12,.752],[.06,.803],[-.079,.811],[-.132,.755],[-.206,.31],[-.218,0],
    [-.206,-.31],[-.132,-.755],[-.079,-.811],[.06,-.803],[.12,-.752],[.179,-.574]])
  const deck=group(p,upper?.167:.087,y)
  deck.scale.z=upper?.964:1
  part(deck,wing,paint,0,0,0,1,.048,1)
  for(const s of [-1,1]){
    // Broad unit recognition bands and two-tone sun roundels.
    box(deck,c,.001,.049,.533*s,.337,.006,.06)
    box(deck,chalk,.001,.05,.49*s,.341,.006,.018)
    drum(deck,chalk,.006,.052,.665*s,.097,.008)
    drum(deck,c,.006,.059,.665*s,.073,.008)
    drum(deck,brass,.006,.066,.665*s,.031,.009)
    box(deck,steel,-.137,.048,s*.467,.009,.004,.294).rotation.y=.17*s
    if(upper){
      for(const d of [-1,1]){
        beam(deck,ink,[.107*d,0,.501*s],[.107*d-.08,-.234,.466*s],.019)
        beam(deck,steel,[.072*d,0,.159*s],[.054*d-.08,-.222,.111*s],.014)
      }
      beam(deck,steel,[.107,0,.501*s],[-.187,-.234,.466*s],.007)
    }
  }
}
function aircraft(p,row,c,fuel,ammo,assigned,condition){
  const twin=['twin','quad'].includes(row.variant)
  const multi=twin||row.variant==='triple'
  const paint=row.side==='axis'?sand:0x99b3ac, trim=row.side==='axis'?khaki:steel
  const plane=group(p,0,0,-.04)
  plane.rotation.y=-.32
  const y=.308, wing=row.floats?.324:.232
  body(plane,'airframe',paint,0,y,0,1,1,1,[
    [-.708,.002,.026,.02],[-.583,.007,.057,.035],[-.218,.016,.108,.078],
    [.027,.012,.137,.105],[.269,0,.131,.106],[.417,0,.114,.091],[.49,0,.047,.053]
  ])
  body(plane,'cockpit',glass,twin?.268:-.016,y+.11,0,1,1,1,[
    [-.177,0,.021,.044],[-.074,.016,.082,.075],[.052,.015,.081,.08],[.141,-.006,.048,.055]
  ])
  for(const dx of [-.052,.021]){
    box(plane,paint,(twin?.268:-.016)+dx,y+.203,0,.015,.011,.076)
    for(const s of [-1,1])beam(plane,trim,[(twin?.268:-.016)+dx,y+.115,s*.08],[(twin?.268:-.016)+dx,y+.203,s*.032],.011)
  }
  if(twin)body(plane,'glazed-nose',glass,.422,y,0,1,1,1,[[0,0,.106,.092],[.076,0,.082,.075],[.116,0,.018,.02]])
  else prop(plane,.493,y,0,multi?.69:1,c)
  wings(plane,wing,c,paint,false)
  if(row.biplane)wings(plane,wing+.282,c,paint,true)
  part(plane,shapes.get('wing'),c,-.536,y+.009,0,.50,.035,.348)
  const rudder=outline('rudder',[[-.095,0],[.134,0],[.051,.163],[-.025,.207],[-.111,.207],[-.129,.136]])
  part(plane,rudder,c,-.56,y,.017,1,.034,1).rotation.x=-Math.PI/2
  box(plane,chalk,-.592,y+.139,0,.168,.034,.039)
  for(const s of [-1,1]){
    drum(plane,chalk,-.266,y+.015,s*.072,.059,.016).rotation.x=Math.PI/2
    drum(plane,c,-.266,y+.015,s*.081,.044,.014).rotation.x=Math.PI/2
    if(!twin)for(let i=0;i<4;i++)box(plane,ink,.191+.035*i,y+.032,s*.105,.018,.04,.019).rotation.z=.28
    if(multi)for(const z of row.variant==='quad'?[.207,.477]:[row.variant==='triple'?.363:.289]){
      const scale=row.variant==='quad'?.446:.691
      drum(plane,trim,.077,wing+.026,s*z,.119*scale,.371,.55).rotation.z=Math.PI/2
      prop(plane,.361,wing+.026,s*z,scale,c)
    }
    if(row.floats){
      body(plane,'float',steel,-.015,.059,s*.229,1,1,1,[
        [-.425,0,.029,.029],[-.18,0,.059,.061],[.33,0,.059,.061],[.505,.037,.027,.023]
      ])
      for(const x of [-.088,.207])beam(plane,ink,[x,.09,s*.229],[x,.313,s*.127],.024)
    }else{
      beam(plane,steel,[.141,.075,s*.221],[.109,wing+.018,s*.171],.033)
      drum(plane,dark,.153,.077,s*.223,.077,.052).rotation.x=Math.PI/2
      drum(plane,silver,.153,.077,s*.252,.037,.014).rotation.x=Math.PI/2
    }
  }
  if(!row.floats){
    beam(plane,ink,[-.545,.054,0],[-.592,.306,0],.02)
    drum(plane,dark,-.545,.054,0,.054,.044).rotation.x=Math.PI/2
  }
  // Bands represent the share of aircraft fuelled or armed. They are
  // illustrative equipment on the apron, never quantities at a depot.
  for(const [kind,n,x] of [['fuel',fuel,-.453],['ammo',ammo,.488]]){
    if(n==null)continue
    const rack=gear(kind,n)
    rack.position.set(x,0,.47)
    rack.scale.setScalar(1.38)
    rack.rotation.y=x<0?.13:-.065
    p.add(rack)
  }
  if(assigned||['full','low','empty'].includes(condition)){
    // A short pole keeps the warning clear of the tail at inspection angle.
    const pole=group(p,-.607,0,.274)
    box(pole,steel,0,.021,0,.102,.042,.091)
    drum(pole,ink,0,.143,0,.011,.241)
    signal(pole,0,.259,0,condition)
    // Blue streamers indicate partial or complete assignment.
    for(let i=0;i<assigned;i++){
      const y=.223-.061*i
      box(pole,0x188ed0,-.065,y,0,.13,.039,.014)
      box(pole,chalk,-.106,y,0,.016,.04,.016)
    }
  }
}

// Distinct merchant coamings and warship barbettes keep the two silhouettes
// legible even when the labels are culled. The same hull is used at sea and
// in port. The ships do not have simulated fuel or personal water supplies.
function shipHull(p,c,merchant){
  const plan=[[.825,0],[.641,.109],[.341,.189],[-.459,.189],[-.688,.143],[-.782,.076],
    [-.782,-.076],[-.688,-.143],[-.459,-.189],[.341,-.189],[.641,-.109]]
  part(p,outline('keel',plan,.868),red,0,0,0,.981,.049,.94)
  part(p,outline('hull',plan,.969),merchant?ink:steel,0,.046,0,1,.133,1)
  part(p,outline('cap',plan),merchant?khaki:silver,0,.178,0,.997,.019,.996)
  for(const s of [-1,1]){
    box(p,c,-.049,.149,s*.189,.797,.029,.005)
    for(const x of [-.382,-.279,-.176,-.073,.03,.133,.236,.339]){
      drum(p,chalk,x,.1,s*.19,.013,.009).rotation.x=Math.PI/2
    }
  }
  drum(p,ink,.709,.211,0,.028,.034)
  const bridge=group(p,merchant?.01:.082,.197)
  box(bridge,merchant?chalk:silver,0,.066,0,.217,.132,.274)
  box(bridge,c,0,.116,0,.243,.021,.286)
  box(bridge,glass,0,.162,0,.211,.072,.266)
  for(const s of [-1,1]){
    for(const x of [-.074,0,.074])box(bridge,chalk,x,.164,s*.134,.012,.074,.009)
    for(const z of [-.082,0,.082])box(bridge,chalk,s*.106,.164,z,.009,.074,.012)
  }
  box(bridge,chalk,0,.207,0,.269,.028,.30)
  drum(bridge,steel,.058,.241,0,.048,.047)
  drum(bridge,chalk,.078,.279,0,.04,.063).rotation.z=Math.PI/2
  // Sling clinker life boats beside the engine room.
  const boat=outline('dinghy',[[.124,0],[.075,.038],[-.074,.038],[-.114,.019],[-.114,-.019],[-.074,-.038],[.075,-.038]],.68)
  for(const s of [-1,1]){
    const x=merchant?-.188:-.128,z=s*.144
    for(const dx of [-.073,.073])beam(p,steel,[x+dx,.196,z],[x+dx,.292,z],.014)
    part(p,boat,chalk,x,.264,z,1,.05,1)
    part(p,boat,red,x,.314,z,.86,.01,.74)
    box(p,khaki,x,.326,z,.028,.008,.07)
  }
  const funnel=group(p,merchant?-.187:-.103,.197)
  funnel.rotation.z=.103
  drum(funnel,merchant?sand:ink,0,.134,0,.084,.27)
  drum(funnel,c,0,.241,0,.087,.071)
  drum(funnel,chalk,0,.274,0,.087,.017)
  drum(funnel,dark,0,.301,0,.089,.045)
}
function hold(p,x,kind,n){
  const bay=group(p,x,.197)
  box(bay,dark,0,.01,0,.323,.02,.229)
  for(const s of [-1,1]){
    box(bay,steel,.164*s,.031,0,.021,.062,.249)
    box(bay,steel,0,.03,.12*s,.324,.06,.018)
  }
  if(n==null){
    box(bay,0x8d917a,0,.066,0,.305,.019,.218)
    for(const d of [-1,1])box(bay,ink,0,.078,0,.327,.008,.014).rotation.y=.57*d
    return
  }
  if(!n)return
  if(kind==='stores'){
    for(const [dx,z,y] of [[-.069,.048,0],[.069,.048,0],[0,-.047,0]].slice(0,n)){
      box(bay,0xc07838,dx,.079+y,z,.121,.119,.089)
      for(const s of [-1,1])box(bay,0xffdb87,dx+s*.039,.079+y,z,.013,.123,.092)
    }
  }else if(['ammo','fuel','water'].includes(kind)){
    const stock=gear(kind,n)
    stock.position.y=.02
    stock.scale.setScalar(1.30)
    bay.add(stock)
  }
}
function merchant(p,c,kind,amount,speed,port){
  shipHull(p,c,true)
  hold(p,.346,kind,amount)
  hold(p,-.493,kind,amount===3?3:amount===2?1:amount===1?0:amount)
  const derrick=group(p,.557,.197)
  drum(derrick,ink,0,.034,0,.049,.068)
  drum(derrick,sand,0,.219,0,.019,.428)
  beam(derrick,khaki,[0,.057,0],[-.239,.293,-.016],.031)
  beam(derrick,ink,[0,.411,0],[-.239,.293,-.016],.009)
  beam(derrick,steel,[-.239,.293,-.016],[-.239,.244,-.016],.009)
  drum(derrick,ink,-.239,.234,-.016,.016,.023)
  signal(derrick,0,.426,0,port)
  drum(p,steel,-.474,.401,-.108,.011,.416)
  beam(p,ink,[-.474,.55,-.108],[-.668,.202,-.061],.009)
  signal(p,-.474,.593,-.108,speed)
}
function warship(p,c,variant,station,aa,atSea){
  shipHull(p,c,false)
  const heavy=variant==='battleship',light=variant==='destroyer'
  const turrets=light?[.479,-.48]:[.528,.319,-.554,-.345]
  for(const x of turrets){
    const s=Math.sign(x),raised=!light&&Math.abs(x)<.4
    const base=raised?.343:.24
    drum(p,steel,x,(base+.197)/2,0,.106,base-.197)
    drum(p,ink,x,base+.018,0,.103,.036)
    drum(p,silver,x,base+.068,0,.108,.092,.77)
    for(const z of heavy?[-.059,0,.059]:[-.036,.036]){
      beam(p,ink,[x,base+.07,z],[x+s*(heavy?.246:.201),base+(heavy?.14:.124),z],heavy?.034:.026)
    }
  }
  drum(p,ink,-.047,.523,0,.015,.396)
  box(p,steel,-.047,.609,0,.027,.025,.315)
  for(const s of [-1,1]){
    beam(p,ink,[-.047,.706,0],[-.047,.607,.142*s],.009)
    beam(p,steel,[-.047,.61,.139*s],[-.049,.28,.092*s],.012)
    if(aa){
      drum(p,ink,.202,.235,.143*s,.041,.079)
      drum(p,silver,.202,.277,.143*s,.051,.023)
      for(let i=0;i<aa;i++){
        const x=.202+(i-(aa-1)/2)*.025
        beam(p,ink,[x,.288,.143*s],[x,.378,.182*s],.014)
      }
    }
    if(atSea===false){
      // White fouled anchor stowed against the forward hull.
      const anchor=group(p,.552,.112,.148*s)
      anchor.rotation.y=s*.259
      box(anchor,chalk,0,0,0,.014,.109,.02)
      box(anchor,chalk,0,.026,0,.057,.012,.02)
      for(const d of [-1,1])beam(anchor,chalk,[0,-.05,0],[d*.04,-.019,0],.014)
    }
  }
  signal(p,-.047,.72,0,station)
  if(heavy)box(p,steel,-.047,.687,0,.038,.04,.159)
}

// Cache on geometry choices only, with no unit names, counts or locations.
function assignment(n){return n===3?2:n?1:0}
export function serviceModelKey(row){
  const [a,b,d,e]=row.metrics
  const shape=row.kind==='air'?[!!row.biplane,!!row.floats,band(a),band(b),assignment(band(d))]:
    row.kind==='merchant'?[band(a),d.level]:[band(b),row.atSea]
  return JSON.stringify([row.kind,row.side,row.variant,e.level,...shape])
}
export function serviceModel(row){
  const p=group(),c=row.side==='axis'?0xb54c2b:0x25689d
  const [a,b,d,e]=row.metrics
  if(row.kind==='air')aircraft(p,row,c,band(a),band(b),assignment(band(d)),e.level)
  else{
    const hull=group(p)
    hull.rotation.y=-.32
    if(row.kind==='merchant')merchant(hull,c,row.variant,band(a),d.level,e.level)
    else warship(hull,c,row.variant,e.level,band(b),row.atSea)
  }
  return p
}
