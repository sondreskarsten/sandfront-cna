// Copper Coast miniatures. X points down the vehicle, Z across it, Y up.
// All parts are opaque, indexed geometry to allow batching into the map.
import * as THREE from 'three'

const PI=Math.PI, half=PI/2, TAU=2*PI
const ink=0x25353a, rubber=0x22282c, iron=0x536165, silver=0x9daba2
const ochre=0xbc7b3e, gold=0xf6b443, straw=0xe8c07e, clay=0xc36240
const stone=0xcc9b68, chalk=0xffebc2, cream=0xfff7dc, plaster=0xe9c597
const timber=0x764132, wood=0xa56437, glass=0x22505b, teal=0x177e82
const palm=0x538043, lime=0x9baf4f, olive=0x747c43, water=0x4eb3b7
const canvas=0xc4ae7c, khaki=0x928052, webbing=0x5d5038, leather=0x47342b
const shade=0x47372d, limewash=0xf1debb, adobe=0xc89867, sand=0xd4b17e
const V=(x,y,z)=>new THREE.Vector3(x,y,z)
const geoCache=new Map(), matCache=new Map()
function geometry(key,create) {
  if (!geoCache.has(key)) geoCache.set(key,create())
  return geoCache.get(key)
}
function material(color) {
  if (!matCache.has(color)) {
    matCache.set(color,new THREE.MeshStandardMaterial({ color, flatShading:true, roughness:.88 }))
  }
  return matCache.get(color)
}
function group(parent,x=0,y=0,z=0,yaw=0) {
  const g=new THREE.Group()
  g.position.set(x,y,z)
  g.rotation.y=yaw
  if(parent) parent.add(g)
  return g
}
function mesh(parent,geo,col,x,y,z,sx=1,sy=1,sz=1) {
  const m=new THREE.Mesh(geo,material(col))
  m.position.set(x,y,z)
  m.scale.set(sx,sy,sz)
  m.castShadow=m.receiveShadow=true
  parent.add(m)
  return m
}
function box(p,c,x,y,z,w,h,d) {
  return mesh(p,geometry('cube',()=>new THREE.BoxGeometry()),c,x,y,z,w,h,d)
}
function cyl(p,c,x,y,z,r,h,n=10,top=1) {
  return mesh(p,geometry('c'+n+':'+top,()=>new THREE.CylinderGeometry(top,1,1,n)),c,x,y,z,r,h,r)
}
function dome(p,c,x,y,z,r,h) {
  return mesh(p,geometry('dome',()=>new THREE.SphereGeometry(1,12,5,0,TAU,0,half)),c,x,y,z,r,h,r)
}
function beam(p,c,a,b,r,round=false) {
  const u=V(...a),v=V(...b),mid=u.clone().lerp(v,.5),len=u.distanceTo(v)
  const m=round?cyl(p,c,mid.x,mid.y,mid.z,r,len,7):box(p,c,mid.x,mid.y,mid.z,r*2,len,r*2)
  m.quaternion.setFromUnitVectors(V(0,1,0),v.sub(u).normalize())
  return m
}
function surface(pts,idx) {
  const g=new THREE.BufferGeometry()
  g.setIndex(idx)
  g.setAttribute('position',new THREE.Float32BufferAttribute(pts,3))
  g.setAttribute('uv',new THREE.Float32BufferAttribute(new Float32Array(pts.length/3*2),2))
  g.computeVertexNormals()
  return g
}
function sheet(pts,idx) {
  // Use distinct vertices for the back so normals on two-sided folds cannot cancel.
  const reverse=idx.slice().reverse().map(i=>i+pts.length/3)
  return surface(pts.concat(pts),idx.concat(reverse))
}
// Sloped armour with clipped corners.
function hull(p,c,x,y,z,w,h,d,topW=.85,topD=.82) {
  const g=geometry('h'+topW+':'+topD,()=>{
    const idx=[],pts=[]
    for (const [a,b,l] of [[1,1,-.5],[topW,topD,.5]]) {
      for(const [i,j] of [[-.38,-.5],[.38,-.5],[.5,-.32],[.5,.32],[.38,.5],[-.38,.5],[-.5,.32],[-.5,-.32]]) pts.push(i*a,l,j*b)
    }
    for(let i=0;i<8;i++) {
      const j=(i+1)%8
      idx.push(i,i+8,j+8,j+8,j,i)
      if (i>0 && i<7) idx.push(0,i,j,8,j+8,i+8)
    }
    return surface(pts,idx)
  })
  return mesh(p,g,c,x,y,z,w,h,d)
}

// The sun and the cloth follow the same wave. The folds stay visible from above.
function banner(p,c,x,y,z,h) {
  const f=group(p,x,y,z,.13)
  cyl(f,timber,0,h/2,0,.014,h,6)
  cyl(f,gold,0,h+.016,0,.029,.067,7,.28)
  const fold=(u,v,offset=0)=>[u,-.023-v+.026*Math.sin(u*16)-.08*u,.042*Math.sin(u*20)+.116*v+offset]
  const cloth=geometry('flag',()=>{
    const pts=[],idx=[]
    for(let i=0;i<=10;i++) {
      const a=i*2
      pts.push(...fold(i*.038,0),...fold(i*.038,.215))
      if(i) idx.push(a-2,a-1,a,a,a-1,a+1)
    }
    return sheet(pts,idx)
  })
  mesh(f,cloth,c,0,h,0)
  const sun=geometry('standard',()=>{
    const pts=[],idx=[]
    for(const side of [-1,1]) {
      const k=pts.length/3
      pts.push(...fold(.178,.103,.013*side))
      for(let i=0;i<16;i++) {
        const r=i%2?.044:.083,t=TAU*i/16
        pts.push(...fold(.178+r*Math.cos(t),.103+r*Math.sin(t),.013*side))
        const a=k+1+i,b=k+1+(i+1)%16
        idx.push(k,side>0?b:a,side>0?a:b)
      }
    }
    return surface(pts,idx)
  })
  mesh(f,sun,cream,0,h,0)
}
function wheel(p,x,z,r,s) {
  const tire=cyl(p,rubber,x,r,z,r,.117,12)
  tire.rotation.x=half
  cyl(p,iron,x,r,z+s*.061,r*.66,.022,10).rotation.x=half
  cyl(p,straw,x,r,z+s*.076,r*.29,.016,8).rotation.x=half
}
function crate(p,x,y,z,w=.14) {
  box(p,wood,x,y+w/2,z,w,w,w)
  for(const s of [-1,1]) box(p,straw,x+w*.3*s,y+w/2,z,w*.105,w*1.028,w*1.04)
}
function tank(p,c) {
  for(const s of [-1,1]) {
    const z=s*.235
    const track=group(p,-.065,.121,z)
    hull(track,rubber,0,0,0,.98,.153,.242,1,1).rotation.x=half
    hull(track,iron,0,0,s*.08,.908,.026,.176,1,1).rotation.x=half
    for (let i=-2;i<=2;i++) {
      const x=i*.169,y=i===-2||i===2?.012:-.026
      cyl(track,rubber,x,y,s*.096,.079,.022).rotation.x=half
      cyl(track,stone,x,y,s*.108,.046,.025,8).rotation.x=half
    }
    box(p,iron,-.05,.24,z,.984,.045,.188)
    box(p,c,-.085,.253,z+s*.075,.764,.045,.04)
  }
  hull(p,iron,-.065,.179,0,.94,.185,.432,1,1)
  hull(p,stone,-.052,.313,0,.98,.155,.494,.81,.85)
  for(let i=0;i<4;i++) box(p,ink,-.397+i*.036,.397,0,.018,.021,.272)
  for(const s of [-1,1]) {
    box(p,straw,-.16,.328,s*.266,.31,.113,.119)
    box(p,timber,-.18,.328,s*.266,.042,.12,.125)
    cyl(p,cream,.38,.333,s*.2,.035,.037,8).rotation.z=half
  }
  cyl(p,ink,.048,.405,0,.228,.05,12)
  hull(p,khaki,.023,.502,0,.512,.184,.412,.78,.78)
  for(const s of [-1,1])box(p,c,.045,.497,s*.196,.145,.11,.011)
  const roll=cyl(p,canvas,-.237,.493,0,.057,.326,8)
  roll.rotation.x=half
  for(const s of [-1,1])cyl(p,webbing,-.237,.493,s*.093,.061,.026,7).rotation.x=half
  beam(p,ink,[-.15,.575,-.104],[-.227,.894,-.118],.007)
  cyl(p,iron,0,.601,0,.119,.032)
  cyl(p,c,0,.629,0,.101,.03)
  box(p,cream,-.119,.523,0,.048,.155,.377)
  box(p,iron,.248,.506,0,.128,.136,.181)
  cyl(p,iron,.446,.516,0,.039,.414,8).rotation.z=half
  cyl(p,stone,.603,.516,0,.053,.1,8).rotation.z=half
  cyl(p,rubber,.675,.516,0,.049,.049,8).rotation.z=half
}
// A tank with a driven flail in front of its tracks. Offset the chassis
// so the rotor, arms and hanging chains fit in the same hex as other armour.
function scorpion(p,c) {
  const chassis=group(p,-.16)
  chassis.scale.setScalar(.87)
  tank(chassis,c)
  const axle=.89, height=.307
  for(const s of [-1,1]){
    const z=s*.409
    box(chassis,khaki,.056,.29,z,.34,.201,.109)
    for(let i=0;i<4;i++)box(chassis,ink,-.045+i*.065,.302,z+s*.056,.028,.107,.01)
    beam(chassis,stone,[.14,.352,z],[axle,height,z],.036)
    beam(chassis,iron,[.19,.19,z],[.71,.31,z],.023)
    for(const [x,y] of [[.21,.346],[axle,height]]){
      cyl(chassis,iron,x,y,z,.066,.118,10).rotation.x=half
      cyl(chassis,gold,x,y,z+s*.066,.033,.02,8).rotation.x=half
    }
  }
  cyl(chassis,ink,axle,height,0,.058,.84,12).rotation.x=half
  for(let i=-5;i<=5;i++){
    const z=i*.065,off=i%2?.045:-.045
    cyl(chassis,silver,axle,height,z,.071,.026,9).rotation.x=half
    for(let link=0;link<4;link++){
      const x=axle+off*(1+link*.17),y=height-.067-link*.06
      beam(chassis,link%2?iron:silver,[x,y,z],[x+off*.17,y-.056,z],.012)
      cyl(chassis,ink,x,y,z,.018,.036,6).rotation.x=half
    }
    box(chassis,iron,axle+off*1.64,.027,z,.046,.043,.041)
  }
}
function car(p,c) {
  hull(p,iron,0,.19,0,1.03,.152,.414,1,1)
  hull(p,khaki,.012,.302,0,1.055,.151,.451,.92,.94)
  for(const s of [-1,1]){
    for(const x of [-.332,.327]) {
      wheel(p,x,s*.25,.154,s)
      box(p,stone,x,.332,s*.252,.335,.044,.144)
    }
    cyl(p,cream,.518,.323,s*.164,.037,.048,8).rotation.z=half
  }
  box(p,rubber,.523,.297,0,.044,.138,.208)
  for(let i=-1;i<=1;i++) box(p,silver,.548,.295,i*.051,.012,.128,.018)
  hull(p,glass,-.064,.424,0,.559,.168,.415,.745,.74)
  hull(p,stone,-.067,.491,0,.511,.087,.394,.85,.81)
  hull(p,c,-.074,.567,0,.293,.106,.288)
  cyl(p,iron,.18,.561,0,.024,.303,7).rotation.z=half
  box(p,cream,.341,.384,0,.062,.022,.321)
  cyl(p,rubber,-.516,.354,0,.147,.096,12).rotation.z=half
  cyl(p,stone,-.569,.354,0,.071,.023,9).rotation.z=half
}
function truck(p,c) {
  box(p,iron,.012,.181,0,1.189,.097,.414)
  for(const s of [-1,1]) for(const x of [-.442,-.152,.422]) wheel(p,x,s*.244,.128,s)
  box(p,ochre,-.249,.262,0,.717,.067,.574)
  for(const s of [-1,1]){
    box(p,wood,-.259,.36,s*.257,.682,.158,.048)
    for (let i=-1;i<=1;i++) box(p,straw,-.27+i*.268,.369,s*.286,.042,.169,.022)
  }
  box(p,khaki,.314,.321,0,.439,.211,.492)
  box(p,glass,.264,.481,0,.297,.158,.473)
  box(p,canvas,.264,.573,0,.347,.045,.543)
  for(const x of [.201,.292]) box(p,ink,x,.598,.086,.038,.007,.253).rotation.y=-.346
  box(p,ochre,.519,.343,0,.18,.162,.454)
  box(p,ink,.611,.327,0,.036,.145,.299)
  box(p,iron,.61,.217,0,.066,.052,.549)
  for(const s of [-1,1]){
    box(p,c,.199,.475,s*.236,.052,.173,.032)
    cyl(p,cream,.612,.371,s*.19,.029,.037,7).rotation.z=half
  }
  crate(p,-.073,.301,.113,.203)
  crate(p,-.085,.301,-.117,.159)
  box(p,iron,-.372,.384,0,.216,.167,.326)
  beam(p,gold,[-.322,.395,0],[-.634,.726,0],.051)
  beam(p,ink,[-.438,.39,0],[-.541,.569,0],.024)
  beam(p,ink,[-.64,.731,0],[-.64,.517,0],.011)
  box(p,gold,-.64,.517,0,.064,.061,.067)
}
function squad(p,c) {
  // Staggered patrol. +X is forward and +Z is the soldier's right.
  // The forward pair brace on one knee. Others carry, aim and signal.
  const formation=[
    [-.397,-.156,.19,0,.87],[-.018,-.228,.36,0,.08],[.374,-.104,.03,1,.03],
    [-.285,.206,-.31,0,.51],[.131,.254,-.39,1,.185]
  ]
  const helmet=geometry('field helmet',()=>new THREE.SphereGeometry(1,9,3,0,TAU,0,half))
  for (const [i,[x,z,yaw,kneel,angle]] of formation.entries()) {
    const man=group(p,x,0,z,yaw)
    const waist=kneel?.178:.31,cloth=[khaki,canvas,0xad9764,0x887b55,0xc0aa78][i]
    const march=i===3?-1:1
    for(const side of [-1,1]){
      const back=side===march
      const foot=kneel?(back?-.22:.112):back?-.104:.094
      const knee=kneel?(back?[-.085,.036,.069]:[.147,.188,-.072]):[foot*.38+.038,.169,side*.065]
      beam(man,cloth,[0,waist-.01,side*.042],knee,.041)
      beam(man,webbing,knee,[foot,.045,side*.075],.032)
      box(man,leather,foot+.021,.025,side*.075,.111,.05,.068)
    }
    const body=group(man,0,waist,0)
    body.rotation.z=kneel?-.155:i===1?0:-.08
    hull(body,cloth,0,.077,0,.126,.196,.151,.97,1.2)
    box(body,leather,0,.009,0,.14,.034,.179)
    box(body,webbing,-.093,.097,0,.078,.138,.147)
    box(body,sand,-.098,.16,0,.088,.045,.167)
    for(const side of [-1,1]){
      box(body,webbing,.06,.107,side*.048,.021,.159,.019)
      box(body,khaki,.073,.018,side*.036,.041,.05,.057)
    }
    const head=group(body,.022,.225,0,i===1?-.45:.06)
    cyl(head,0xb17c55,0,0,0,.057,.108,7,.92)
    box(head,shade,.046,.014,0,.022,.014,.071)
    cyl(head,c,0,.046,0,.093,.021,9,.88)
    mesh(head,helmet,i%2?0x857855:0xaba076,0,.054,0,.074,.052,.076)
    const arm=(s,elbow,hand)=>{
      beam(body,cloth,[0,.151,s*.098],elbow,.033)
      beam(body,0xb68a61,elbow,hand,.024)
      box(body,leather,...hand,.05,.042,.041)
    }
    // A left-hand signal, otherwise both hands support the same stock.
    const raised=i===1,aim=i===2
    const grip=[.097,aim?.145:.096,.077]
    const end=[.097+.136*Math.cos(angle),grip[1]+.136*Math.sin(angle),-.015]
    arm(1,[.006,.058,.131],grip)
    if(raised)arm(-1,[.07,.22,-.143],[.102,.353,-.165])
    else arm(-1,[.112,.07,-.121],end)
    const rifle=group(body,...grip,.57)
    rifle.rotation.z=angle
    box(rifle,leather,.006,.023,0,.294,.041,.036)
    box(rifle,ink,.205,.034,0,.231,.023,.024)
    if(raised){
      box(body,c,.019,.18,-.112,.076,.041,.062)
      box(body,leather,.087,.115,0,.065,.062,.101)
    }
  }
}

function gun(p,c) {
  // Split trails and stabilising spades mark a deployed, towed field piece.
  for(const s of [-1,1]) {
    beam(p,iron,[.025,.201,s*.128],[-.584,.063,s*.313],.045)
    box(p,stone,-.583,.048,s*.309,.124,.087,.134).rotation.y=.246*s
    wheel(p,.036,.286*s,.203,s)
  }
  cyl(p,iron,.036,.203,0,.068,.681,8).rotation.x=half
  box(p,olive,.01,.293,0,.239,.13,.376)
  const shield=group(p,.055,.433,0)
  shield.rotation.z=.217
  box(shield,khaki,0,0,0,.075,.32,.51)
  box(shield,c,.038,.003,0,.012,.312,.094)
  box(shield,straw,0,.159,0,.083,.039,.521)
  for(const s of [-1,1]) {
    box(shield,ink,.04,.076,.16*s,.011,.041,.081)
    box(shield,iron,.04,-.103,.163*s,.013,.036,.096)
  }
  const cradle=group(p,.018,.441,0)
  cradle.rotation.z=.286
  hull(cradle,iron,-.133,0,0,.287,.149,.149,.942,.962)
  cyl(cradle,ink,.34,0,0,.051,.666,9,.795).rotation.z=-half
  cyl(cradle,stone,.189,-.068,0,.042,.284,8).rotation.z=-half
  cyl(cradle,olive,.136,0,0,.072,.167,9).rotation.z=-half
  cyl(cradle,iron,.626,0,0,.071,.118,9).rotation.z=-half
  cyl(cradle,rubber,.69,0,0,.045,.02,9).rotation.z=-half
  crate(p,-.26,0,.078,.164)
}
function staffCar(p,c) {
  box(p,iron,.002,.156,0,1.02,.106,.407)
  hull(p,stone,0,.263,0,1.089,.17,.499,.949,.987)
  const cab=group(p,-.141,.345,0)
  hull(cab,c,0,.044,0,.732,.147,.478,.963,.977)
  hull(cab,glass,0,.171,0,.721,.154,.457,.867,.89)
  for(const s of [-1,1]) {
    for(const x of [-.354,.349]) {
      wheel(p,x,s*.244,.149,s)
      box(p,stone,x,.314,s*.255,.327,.036,.136)
    }
    for (const x of [-.09,.123]) box(cab,c,x,.162,.219*s,.034,.192,.037)
    box(cab,straw,-.273,.175,.216*s,.11,.182,.046)
    cyl(p,cream,.528,.31,s*.186,.038,.062,7).rotation.z=half
  }
  hull(cab,cream,0,.259,0,.722,.055,.497,.931,.939)
  box(cab,c,0,.287,0,.119,.009,.429)
  box(p,stone,.368,.335,0,.293,.13,.379)
  box(p,ink,.524,.279,0,.047,.164,.232)
  for(let j=-2;j<=2;j++) box(p,silver,.551,.276,.045*j,.021,.131,.014)
  box(p,iron,.541,.176,0,.068,.042,.521)
  cyl(p,rubber,-.522,.362,0,.135,.095,10).rotation.z=half
  cyl(p,straw,-.576,.362,0,.063,.019,8).rotation.z=half
  const mast=[.055,.975,-.091]
  box(p,iron,.025,.662,-.091,.112,.072,.119)
  beam(p,ink,[.055,.686,-.091],mast,.014)
  beam(p,ink,[-.129,.945,-.091],[.227,.945,-.091],.013)
  for(const x of [-.111,.054,.21]) beam(p,iron,[x,.945,-.188],[x,.945,.006],.011)
  beam(p,ink,[.468,.337,-.195],[.441,.76,-.195],.01)
  cyl(p,gold,.441,.765,-.195,.023,.032,8)
}

// Convex footprint swept upwards, with optional flare towards the upper deck.
function slab(key,profile,lower=1) {
  return geometry('slab:'+key,()=>{
    const idx=[],pts=[],n=profile.length
    for(const h of [0,1]) {
      const k=h?1:lower
      for(const [x,z] of profile)pts.push(x*k,h,z*k)
    }
    for(let i=0;i<n;i++) {
      const j=(i+1)%n
      idx.push(i,i+n,j+n,j+n,j,i)
      if(i>0&&i<n-1) idx.push(0,i,j,n,j+n,i+n)
    }
    return surface(pts,idx)
  })
}
function fighter(p,c) {
  const wing=slab('wing',[[.23,0],[.188,.561],[.113,.731],[-.011,.764],[-.135,.706],[-.226,.286],[-.242,0],[-.226,-.286],[-.135,-.706],[-.011,-.764],[.113,-.731],[.188,-.561]])
  mesh(p,wing,stone,.046,.263,0,1,.062,1)
  mesh(p,wing,c,-.531,.324,0,.509,.038,.418)
  for(const s of [-1,1]){
    box(p,c,.058,.325,.395*s,.369,.012,.081)
    cyl(p,cream,.067,.329,.586*s,.105,.014,12)
    cyl(p,c,.067,.337,.586*s,.078,.012,12)
    cyl(p,gold,.067,.346,.586*s,.027,.012,9)
    beam(p,iron,[.141,.081,s*.224],[.045,.302,s*.159],.02)
    cyl(p,rubber,.139,.079,s*.231,.079,.063,10).rotation.x=half
    cyl(p,silver,.139,.079,s*.265,.036,.015,8).rotation.x=half
  }
  cyl(p,stone,-.209,.365,0,.155,.859,10,.305).rotation.z=half
  cyl(p,c,.299,.365,0,.162,.327,10,.874).rotation.z=-half
  cyl(p,ink,.466,.365,0,.153,.054,10).rotation.z=half
  dome(p,glass,-.01,.46,0,.132,.139).scale.x=.227
  box(p,straw,-.037,.576,0,.031,.041,.12)
  hull(p,c,-.526,.449,0,.239,.241,.049,.477,.77).rotation.z=.21
  box(p,cream,-.533,.507,0,.173,.033,.054)
  beam(p,iron,[-.525,.082,0],[-.554,.32,0],.018)
  cyl(p,rubber,-.521,.061,0,.061,.054,9).rotation.x=half
  const prop=group(p,.549,.365,0)
  cyl(prop,gold,.019,0,0,.085,.154,9,.191).rotation.z=-half
  for(let i=0;i<3;i++){
    const blade=group(prop)
    blade.rotation.x=i*TAU/3+.32
    box(blade,ink,0,.18,0,.043,.235,.061)
    box(blade,gold,0,.303,0,.044,.046,.062)
  }
}
function destroyer(p,c) {
  const profile=[[.743,0],[.531,.098],[.241,.168],[-.427,.168],[-.67,.11],[-.698,.054],[-.698,-.054],[-.67,-.11],[-.427,-.168],[.241,-.168],[.531,-.098]]
  mesh(p,slab('keel',profile,.863),ink,0,0,0,.989,.07,.981)
  mesh(p,slab('hull',profile,.975),iron,0,.065,0,1,.146,1)
  mesh(p,slab('deck',profile),silver,0,.204,0,.983,.024,.979)
  box(p,iron,-.028,.267,0,.712,.087,.234)
  box(p,cream,.198,.361,0,.212,.167,.236)
  box(p,glass,.198,.419,0,.239,.077,.258)
  box(p,silver,.198,.471,0,.261,.047,.278)
  cyl(p,iron,.164,.521,0,.041,.063,8)
  cyl(p,cream,.184,.561,0,.04,.057,8).rotation.z=half
  for(const s of [-1,1]) box(p,cream,.216,.412,.134*s,.015,.067,.009)
  for(const x of [-.286,-.088]) {
    const stack=group(p,x,.308,0)
    stack.rotation.z=.119
    cyl(stack,iron,0,.111,0,.074,.221,9)
    cyl(stack,c,0,.176,0,.078,.069,9)
    cyl(stack,ink,0,.228,0,.078,.043,9)
  }
  for(const s of [-1,1]) {
    const x=s*.46
    cyl(p,iron,x,.266,0,.095,.077,10)
    hull(p,ink,x,.318,0,.149,.083,.159)
    for(const z of [-.038,.038]) beam(p,iron,[x,.332,z],[x+s*.181,.376,z],.016)
    hull(p,plaster,-.16,.326,s*.118,.246,.059,.067,.771,.847)
    beam(p,iron,[.044,.296,s*.067],[.027,.69,0],.016)
  }
  cyl(p,ink,.027,.573,0,.015,.531,7)
  box(p,ink,.023,.721,0,.032,.025,.269)
  box(p,iron,.027,.79,0,.04,.03,.129)
}


// A low anti-tank piece: long thin barrel, wide flat shield, no trail crate.
function antitank(p,c) {
  for(const s of [-1,1]) {
    beam(p,iron,[-.02,.13,s*.1],[-.56,.05,s*.3],.036)
    wheel(p,.03,.25*s,.15,s)
  }
  box(p,olive,.02,.2,0,.2,.09,.34)
  const shield=group(p,.1,.27,0)
  shield.rotation.z=.42
  box(shield,khaki,0,0,0,.05,.24,.66)
  box(shield,c,.027,0,0,.012,.2,.1)
  const tube=cyl(p,ink,.5,.27,0,.03,.95,8,.8)
  tube.rotation.z=-half
  box(p,iron,.99,.27,0,.07,.07,.1)
  box(p,iron,.1,.27,0,.24,.09,.11)
}
// Light anti-air: a pedestal mount with paired barrels raised steeply.
function flakLight(p,c) {
  cyl(p,iron,0,.05,0,.3,.1,10)
  for(let i=0;i<3;i++) {
    const a=i*TAU/3
    beam(p,iron,[0,.06,0],[.46*Math.cos(a),.03,.46*Math.sin(a)],.035)
  }
  cyl(p,olive,0,.23,0,.11,.28,8)
  box(p,khaki,-.02,.42,0,.24,.16,.3)
  box(p,c,-.15,.42,0,.014,.14,.12)
  for(const s of [-1,1]) beam(p,ink,[.02,.44,s*.07],[.42,.92,s*.07],.022,true)
  box(p,straw,-.16,.3,.2,.1,.1,.1)
}
// Heavy anti-air: cruciform platform, tall cradle, one long heavy barrel.
function flakHeavy(p,c) {
  box(p,iron,0,.05,0,1.2,.07,.13)
  box(p,iron,0,.05,0,.13,.07,.9)
  for(const [x,z] of [[.6,0],[-.6,0],[0,.45],[0,-.45]]) cyl(p,stone,x,.04,z,.07,.08,8)
  cyl(p,olive,0,.24,0,.17,.3,9)
  box(p,khaki,-.06,.5,0,.3,.26,.36)
  box(p,c,-.22,.5,0,.014,.22,.14)
  beam(p,ink,[.02,.52,0],[.62,1.22,0],.045,true)
  beam(p,iron,[.02,.52,0],[.26,.8,0],.07,true)
  for(const s of [-1,1]) box(p,khaki,.1,.46,s*.2,.3,.3,.02)
}
// Engineers: a tractor with a raised blade and a bridging girder on the bed.
function sapper(p,c) {
  box(p,iron,0,.17,0,.95,.09,.4)
  for(const s of [-1,1]) {
    box(p,rubber,0,.12,s*.23,.92,.2,.1)
    for(const x of [-.36,-.12,.12,.36]) cyl(p,iron,x,.12,s*.285,.07,.02,8).rotation.x=half
  }
  box(p,ochre,-.1,.32,0,.5,.2,.38)
  box(p,glass,-.2,.47,0,.22,.12,.34)
  box(p,canvas,-.2,.55,0,.28,.04,.4)
  box(p,c,.02,.47,.2,.2,.1,.02)
  for(const s of [-1,1]) beam(p,iron,[.3,.3,s*.17],[.6,.16,s*.17],.03)
  const blade=box(p,silver,.64,.19,0,.05,.28,.62)
  blade.rotation.z=-.22
  beam(p,gold,[-.52,.34,-.12],[.34,.62,-.12],.035)
  beam(p,gold,[-.52,.34,.12],[.34,.62,.12],.035)
  for(let i=0;i<4;i++) beam(p,ink,[-.42+i*.22,.38+i*.07,-.12],[-.42+i*.22,.38+i*.07,.12],.014)
}
// The same seated pose reaches for reins or handlebars. +X is forward.
function rider(p,c,x,y,z,mounted){
  const g=group(p,x,y,z)
  const cloth=mounted?cream:khaki
  for(const s of [-1,1]){
    const knee=[.135,-.084,s*.152],boot=[.026,-.232,s*.157]
    beam(g,cloth,[0,.02,s*.067],knee,.045)
    beam(g,webbing,knee,boot,.032)
    box(g,leather,boot[0]+.025,boot[1],boot[2],.124,.056,.067)
    const elbow=[.092,.105,s*.131],hand=[.241,.108,s*(mounted?.053:.142)]
    beam(g,cloth,[.025,.227,s*.087],elbow,.039)
    beam(g,cloth,elbow,hand,.031)
    box(g,leather,...hand,.068,.063,.058)
  }
  hull(g,cloth,.021,.135,0,.168,.266,.203,.9,1.15).rotation.z=-.17
  box(g,leather,0,.063,0,.173,.04,.22)
  box(g,c,-.085,.154,0,.063,.162,.189)
  cyl(g,wood,.068,.312,0,.073,.141,9)
  cyl(g,mounted?cream:olive,.055,.365,0,.109,.038,10)
  dome(g,mounted?chalk:khaki,.055,.381,0,.096,.077)
  if(mounted)box(g,cream,-.022,.298,0,.043,.159,.148)
  else box(g,ink,.136,.324,0,.026,.034,.117)
}

function camel(p,c){
  const g=group(p,-.05,0,0)
  g.scale.setScalar(.92)
  const coat=0xbc7c44,light=0xe1aa66
  const oval=geometry('dromedary',()=>new THREE.SphereGeometry(1,10,7))
  mesh(g,oval,coat,0,.48,0,.397,.192,.153)
  mesh(g,oval,light,-.112,.611,0,.192,.155,.15)
  for(const s of [-1,1]){
    for(const end of [-1,1]){
      const hip=[end*.249,.475,s*.085]
      const knee=[end*.267+s*.057,.224,s*.101]
      const hoof=[end*.254+s*.093,.034,s*.116]
      beam(g,coat,hip,knee,.055,true)
      beam(g,light,knee,hoof,.029,true)
      mesh(g,oval,leather,hoof[0]+.024,.034,hoof[2],.071,.034,.043)
    }
    box(g,c,-.071,.571,s*.154,.301,.18,.028)
    box(g,cream,-.071,.51,s*.171,.302,.02,.012)
    box(g,canvas,-.237,.532,s*.17,.142,.147,.084)
    box(g,webbing,-.237,.533,s*.17,.027,.152,.09)
  }
  beam(g,coat,[.26,.46,0],[.442,.614,0],.109,true)
  beam(g,light,[.415,.555,0],[.497,.946,0],.084,true)
  mesh(g,oval,coat,.546,.942,0,.132,.083,.074)
  mesh(g,oval,light,.656,.915,0,.089,.055,.067)
  for(const s of [-1,1]){
    beam(g,coat,[.475,.969,s*.038],[.446,1.049,s*.075],.021,true)
    mesh(g,oval,ink,.572,.96,s*.068,.014,.015,.01)
    beam(g,leather,[.31,.79,s*.057],[.617,.901,s*.069],.008,true)
  }
  cyl(g,leather,.627,.92,0,.074,.018).rotation.z=half
  beam(g,leather,[-.334,.513,0],[-.432,.261,0],.018,true)
  rider(g,c,.068,.671,0,true)
}

// Reconnaissance rides singly. The infantry bike has a low sidecar.
function motorcycle(p,c,recce){
  const g=group(p,0,0,recce?0:-.15)
  for(const x of [-.356,.356]){
    cyl(g,rubber,x,.177,0,.177,.087,16).rotation.x=half
    cyl(g,iron,x,.177,0,.13,.091,12).rotation.x=half
    cyl(g,silver,x,.177,0,.058,.102,9).rotation.x=half
    for(const s of [-1,1]){
      beam(g,webbing,[x,.177,s*.066],[x*.62,.451,s*.063],.022,true)
      beam(g,iron,[x,.177,s*.065],[0,.184,s*.065],.018,true)
    }
  }
  box(g,iron,0,.261,0,.216,.173,.163)
  hull(g,c,.112,.387,0,.254,.125,.199)
  box(g,leather,-.126,.407,0,.223,.07,.167)
  box(g,canvas,-.331,.412,0,.176,.122,.259)
  box(g,webbing,-.331,.413,0,.042,.127,.263)
  cyl(g,cream,.304,.402,0,.062,.086).rotation.z=half
  beam(g,iron,[.247,.398,0],[.155,.55,0],.024,true)
  beam(g,iron,[.155,.55,-.18],[.155,.55,.18],.015,true)
  rider(g,c,-.085,.441,0,false)
  if(!recce){
    box(g,iron,0,.205,.232,.123,.077,.416)
    hull(g,c,-.015,.267,.396,.619,.222,.264,1.08,1)
    box(g,leather,-.066,.38,.396,.261,.022,.206)
    box(g,glass,.084,.438,.396,.023,.121,.24).rotation.z=.16
    wheel(g,-.089,.564,.151,1)
  }
}

// A raiding party: an open desert car loaded with cans, no pennant staff.
function raider(p,c) {
  box(p,iron,0,.17,0,.92,.08,.36)
  for(const s of [-1,1]) for(const x of [-.3,.3]) wheel(p,x,s*.22,.15,s)
  box(p,sand,0,.27,0,.96,.13,.42)
  box(p,sand,.36,.36,0,.24,.07,.4)
  box(p,glass,.2,.42,0,.02,.1,.36)
  for(const [x,z] of [[-.34,.1],[-.34,-.1],[-.2,.1],[-.2,-.1]]) box(p,olive,x,.39,z,.1,.14,.14)
  beam(p,ink,[0,.36,.1],[.26,.6,.1],.018,true)
  box(p,c,-.44,.34,0,.03,.12,.3)
  cyl(p,rubber,-.5,.36,0,.13,.08,10).rotation.z=half
}
// The same cargo silhouette for supplies and dummies. A stationary pile
// never implies that a truck or a combat platoon came with the stores.
function supplies(p,c){
  for(const z of [-.21,.21])box(p,timber,0,.035,z,.98,.07,.08)
  for(const x of [-.3,0,.3])crate(p,x,.07,-.14,.29)
  for(const x of [-.3,0])crate(p,x,.07,.16,.29)
  for(const x of [-.18,.12])crate(p,x,.36,-.1,.29)
  cyl(p,iron,.31,.245,.17,.138,.35,12)
  for(const y of [.1,.23,.38])cyl(p,straw,.31,y,.17,.145,.021,12)
  box(p,c,0,.219,.315,.23,.108,.015)
}
// An exhausted convoy still has a return location, without a vehicle.
function returnPost(p){
  box(p,timber,0,.36,0,.066,.72,.066)
  box(p,ink,0,.59,.04,.57,.35,.069)
  box(p,straw,.01,.59,.081,.35,.043,.015)
  for(const d of [-1,1])beam(p,straw,[-.18,.59,.09],[-.06,.59+.105*d,.09],.036)
}
// A supply column: the bed load and number of axles grow with the class.
function lorry(p,c,size) {
  const len=[.78,.98,1.22][size],bed=[.34,.5,.72][size]
  box(p,iron,0,.17,0,len,.08,.38)
  const axles=size===2?[-len*.38,-len*.16,len*.34]:[-len*.3,len*.32]
  for(const s of [-1,1]) for(const x of axles) wheel(p,x,s*.23,.12,s)
  box(p,khaki,len*.3,.32,0,.3,.22,.42)
  box(p,glass,len*.3-.03,.46,0,.2,.1,.4)
  box(p,ochre,len*.3+.19,.3,0,.12,.14,.4)
  box(p,wood,-len*.5+bed*.5+.02,.25,0,bed,.05,.46)
  box(p,canvas,-len*.5+bed*.5+.02,.42,0,bed*.96,.28,.44)
  for(let i=0;i<=size+1;i++) box(p,webbing,-len*.5+.06+i*bed/(size+2),.42,0,.02,.3,.46)
  box(p,c,-len*.5+.02,.42,0,.012,.18,.2)
}
// Fieldworks by level: a sandbag ring, then a roofed bunker, then walls.
function fort(p,level) {
  const ring=level===1?9:12,r=level===1?.5:.62
  for(let i=0;i<ring;i++) {
    if(i===0)continue
    const a=i*TAU/ring
    const bag=box(p,level===3?stone:sand,r*Math.cos(a),level===3?.11:.06,r*Math.sin(a),.3,level===3?.22:.12,.13)
    bag.rotation.y=half-a
    if(level>1&&i%2) box(p,level===3?chalk:straw,r*Math.cos(a),level===3?.26:.15,r*Math.sin(a),.16,.08,.13).rotation.y=half-a
  }
  if(level>1) {
    box(p,level===3?stone:shade,-.05,.09,0,.42,.18,.36)
    box(p,level===3?chalk:canvas,-.05,.2,0,.5,.05,.44)
    box(p,ink,.17,.11,0,.02,.05,.24)
  }
  if(level===3) for(const [x,z] of [[.4,.4],[-.4,.4],[.4,-.4],[-.4,-.4]]) {
    box(p,stone,x,.17,z,.2,.34,.2)
    box(p,chalk,x,.36,z,.24,.05,.24)
  }
}
// A mined belt: wire on short pickets and a warning board. One design
// serves every minefield, so the model can never tell a real one apart.
function mines(p,owner) {
  const posts=[[-.5,-.2],[-.18,-.3],[.16,-.22],[.5,-.28],[-.44,.22],[-.1,.3],[.24,.24],[.52,.2]]
  for(const [x,z] of posts) cyl(p,timber,x,.09,z,.016,.18,5)
  for(const row of [posts.slice(0,4),posts.slice(4)]) for(let i=0;i<3;i++) {
    beam(p,iron,[row[i][0],.15,row[i][1]],[row[i+1][0],.15,row[i+1][1]],.007)
    beam(p,iron,[row[i][0],.08,row[i][1]],[row[i+1][0],.08,row[i+1][1]],.007)
  }
  for(const [x,z] of [[-.3,0],[0,-.04],[.3,.03],[-.14,.1],[.16,-.1]]) cyl(p,shade,x,.012,z,.05,.024,8)
  // A tall pole with the owner's pennant, so the field reads from a distance
  // and says whose it is. The warning board is the same for every field.
  cyl(p,timber,0,.3,.36,.016,.6,5)
  box(p,owner,.11,.52,.36,.22,.13,.012)
  box(p,owner,.25,.52,.36,.08,.07,.012)
  const board=box(p,gold,0,.27,.36,.18,.12,.016)
  board.rotation.y=.2
  box(p,ink,0,.27,.37,.1,.02,.01).rotation.y=.2
}
// Prisoners under guard: a wire pen with a gate and a watch post.
function pen(p) {
  const r=.34,posts=8
  for(let i=0;i<posts;i++) {
    const a=i*TAU/posts,b=(i+1)*TAU/posts
    cyl(p,timber,r*Math.cos(a),.11,r*Math.sin(a),.018,.22,5)
    if(i===0)continue
    for(const y of [.07,.14,.2]) beam(p,iron,[r*Math.cos(a),y,r*Math.sin(a)],[r*Math.cos(b),y,r*Math.sin(b)],.006)
  }
  for(const [x,z] of [[-.1,-.06],[.08,-.1],[0,.1],[-.14,.12],[.14,.08]]) {
    cyl(p,canvas,x,.06,z,.03,.12,6)
    dome(p,sand,x,.12,z,.03,.03)
  }
  for(const [x,z] of [[.4,.3],[.46,.24]]) cyl(p,timber,x,.2,z,.014,.4,5)
  box(p,wood,.43,.4,.27,.16,.02,.16)
  box(p,canvas,.43,.5,.27,.18,.02,.18)
}
// A cut line: sleepers thrown aside, rails bent upward, a crater between.
function railcut(p) {
  cyl(p,shade,0,.006,0,.2,.012,10)
  cyl(p,ink,0,.01,0,.12,.012,10)
  for(const side of [-1,1]) {
    for(const z of [-.06,.06]) {
      beam(p,iron,[side*.52,.03,z],[side*.24,.03,z],.014)
      beam(p,iron,[side*.24,.03,z],[side*.12,.16,z+side*.03],.014)
    }
    for(const x of [.3,.4,.5]) box(p,timber,side*x,.012,0,.04,.024,.2)
  }
  box(p,timber,.08,.02,.2,.2,.024,.04).rotation.y=.6
  box(p,timber,-.1,.02,-.2,.2,.024,.04).rotation.y=-.4
}
// A knocked-out tank: scorched hull heeled over, turret thrown beside it.
function hulk(p) {
  const body=group(p,0,.02,0)
  body.rotation.z=.13
  body.rotation.x=-.1
  hull(body,shade,0,.17,0,.86,.2,.5,.9,.86)
  for(const s of [-1,1]) box(body,ink,0,.08,s*.25,.84,.14,.09)
  cyl(body,ink,-.02,.29,0,.14,.03,9)
  const turret=group(p,.3,.03,.42,.9)
  turret.rotation.z=.5
  hull(turret,shade,0,.08,0,.34,.14,.3,.8,.8)
  cyl(turret,ink,.26,.09,0,.026,.34,7).rotation.z=half
  for(const [x,z] of [[-.36,-.3],[.44,-.2]]) box(p,ink,x,.02,z,.16,.03,.1).rotation.y=x
}
// A repair shop: an awning over a pit, with a lifting frame for the major one.
function workshop(p,major) {
  box(p,shade,0,.02,0,major?.9:.6,.04,.5)
  for(const [x,z] of [[-.3,-.22],[.3,-.22],[-.3,.22],[.3,.22]]) cyl(p,timber,x*(major?1.35:1),.2,z,.018,.4,5)
  const roof=box(p,canvas,0,.42,0,major?.94:.7,.03,.56)
  roof.rotation.x=.12
  box(p,iron,-.08,.1,0,.3,.14,.2)
  crate(p,.2,.04,.12,.12)
  cyl(p,clay,.2,.1,-.12,.05,.14,8)
  if(major) {
    for(const s of [-1,1]) beam(p,iron,[.62,0,s*.2],[.62,.7,0],.022)
    beam(p,iron,[.62,.7,0],[.2,.7,0],.022)
    beam(p,ink,[.24,.7,0],[.24,.46,0],.008)
    box(p,gold,.24,.44,0,.05,.05,.05)
    box(p,stone,-.62,.14,0,.3,.28,.44)
    box(p,clay,-.62,.3,0,.34,.04,.48)
  }
}
// Stock at a dump. Each commodity has its own container and stack height.
const stockColor={fuel:gold,ammo:clay,stores:wood,water:water}
function stock(p,kind,band) {
  const n=[0,2,4,7][band]
  for(let i=0;i<n;i++) {
    const col=i%3,row=Math.floor(i/3),x=(col-1)*.13,y=row*.13
    if(kind==='fuel') {
      box(p,stockColor.fuel,x,y+.065,0,.09,.13,.06)
      box(p,ink,x,y+.14,0,.04,.02,.02)
    } else if(kind==='water') {
      cyl(p,stockColor.water,x,y+.065,0,.055,.13,8)
      cyl(p,cream,x,y+.1,0,.057,.016,8)
    } else if(kind==='ammo') {
      box(p,stockColor.ammo,x,y+.05,0,.12,.1,.08)
      box(p,straw,x,y+.05,0,.02,.104,.084)
    } else crate(p,x,y,0,.11)
  }
  if(!n) {
    box(p,shade,0,.008,0,.3,.016,.12)
    box(p,stockColor[kind],-.13,.03,0,.03,.045,.03)
  }
}
// Work in hand: trestles, spoil and a marker pole.
function site(p) {
  for(const x of [-.28,.28]) {
    beam(p,wood,[x-.08,0,-.1],[x,.18,0],.016)
    beam(p,wood,[x+.08,0,.1],[x,.18,0],.016)
  }
  beam(p,gold,[-.34,.19,0],[.34,.19,0],.02)
  dome(p,sand,.02,0,.24,.2,.1)
  cyl(p,timber,-.3,.2,-.26,.012,.4,5)
  box(p,clay,-.24,.36,-.26,.12,.07,.01)
}
export function fieldwork(kind,n=0) {
  const root=group()
  const g=group(root,0,0,0,-.3)
  if(kind==='fort') fort(g,n)
  else if(kind==='mines') mines(g,n)
  else if(kind==='pen') pen(g)
  else if(kind==='railcut') railcut(g)
  else if(kind==='hulk') hulk(g)
  else if(kind==='workshop') workshop(g,!!n)
  else if(kind==='site') site(g)
  else if(kind==='lorry') lorry(g,0x476354,n)
  else if(kind==='return-post') returnPost(g)
  else if(stockColor[kind]) stock(g,kind,n)
  else throw Error('Unknown fieldwork '+kind)
  return root
}

export function army(kind,color,showFlag=true) {
  const root=group()
  const vehicle=group(root,0,0,0,-.38)
  if (kind==='engineer'||kind==='infantry'||kind==='guns') vehicle.scale.x=.92
  if (kind==='ship') vehicle.scale.x=.95
  if(kind==='armor') tank(vehicle,color)
  else if(kind==='scorpion') scorpion(vehicle,color)
  else if(kind==='camel') camel(vehicle,color)
  else if(kind==='motorcycle-infantry'||kind==='motorcycle-recce') motorcycle(vehicle,color,kind==='motorcycle-recce')
  else if(kind==='scout') car(vehicle,color)
  else if(kind==='engineer') truck(vehicle,color)
  else if(kind==='supply') supplies(vehicle,color)
  else if(kind==='loaded-supply') lorry(vehicle,color,1)
  else if(kind==='infantry') squad(vehicle,color)
  else if(kind==='guns') gun(vehicle,color)
  else if(kind==='hq'||kind==='commander') staffCar(vehicle,color)
  else if(kind==='antitank') antitank(vehicle,color)
  else if(kind==='flak-light') flakLight(vehicle,color)
  else if(kind==='flak-heavy') flakHeavy(vehicle,color)
  else if(kind==='sapper') sapper(vehicle,color)
  else if(kind==='raider') raider(vehicle,color)
  else if(kind==='air') fighter(vehicle,color)
  else if(kind==='ship') destroyer(vehicle,color)
  else throw Error('Unknown formation '+kind)
  if(!showFlag)return root
  if(kind==='infantry') {
    vehicle.position.x=-.067
    banner(root,color,-.548,0,-.058,1.069)
  }
  else if(kind==='air') return root
  else if(kind==='ship') banner(vehicle,color,-.629,.221,0,.815)
  else if(kind==='hq'||kind==='commander') banner(root,color,-.501,0,-.268,.951)
  else if(kind==='raider') return root
  else if(kind==='antitank'||kind==='flak-light'||kind==='flak-heavy') banner(root,color,-.5,0,-.4,.89)
  else if(kind==='guns') banner(root,color,-.443,0,-.337,.89)
  else banner(root,color,-.337,0,-.257,1.015)
  return root
}

// Whitewashed parapets, shaded archways and inset flat roofs break up
// the silhouette at strategic zoom without relying on texture resolution.
function house(p,x,z,w,d,h,c=chalk,roof=stone) {
  const b=group(p,x,0,z)
  box(b,c,0,h/2-.014,0,w,h+.028,d)
  // Small shadow band below a projecting limewashed roof edge.
  box(b,adobe,0,h-.033,0,w+.006,.026,d+.006)
  box(b,limewash,0,h-.004,0,w+.02,.035,d+.02)
  box(b,roof,0,h+.014,0,w-.047,.008,d-.047)
  for(const i of w>.222?[-1,1]:[0])box(b,shade,w*.222*i,h*.56,d*.5,.044,.067,.012)
  for(const i of [-1,1])box(b,shade,i*w*.5,h*.56,0,.012,.071,.042)
  return b
}
function arch(p,x,y,z,r,h,c) {
  box(p,c,x,y+h/2,z,r*2,h,.016)
  cyl(p,c,x,y+h,z,r,.017,12).rotation.x=half
}
function gate(p,x,z,w,h) {
  const g=group(p,x,0,z)
  const r=Math.min(.109,w*.265)
  box(g,plaster,0,h*.5,0,w,h,.129)
  box(g,cream,0,h,0,w+.012,.042,.15)
  arch(g,0,0,.065,r,h*.47,stone)
  arch(g,0,0,.078,r*.765,h*.45,timber)
  box(g,ink,0,h*.282,.089,.009,h*.54,.014)
  for(const s of [-1,1]) box(g,chalk,s*(w*.49-.027),h*.51,.068,.053,h*1.02,.069)
}
function tower(p,x,z,w,h,c=chalk) {
  const b=house(p,x,z,w,w,h,c)
  for(const i of [-1,1]) for(const j of [-1,1]) box(b,cream,i*w*.379,h+.041,j*w*.379,w*.27,.077,w*.27)
  box(b,stone,0,h-.056,0,w+.013,.039,w+.015)
}
function awning(p,c,x,y,z,w,d) {
  const a=group(p,x,y,z)
  for(const i of [-1,1]) cyl(a,timber,i*w*.453,y*-.51,d*.432,.01,y*.985,5)
  const cloth=geometry('market shade',()=>sheet([-.5,.12,-.5,.5,.12,-.5,-.5,-.08,.12,.5,-.08,.12,-.5,-.06,.5,.5,-.06,.5,-.5,-.23,.5,.5,-.23,.5],
    [0,2,1,1,2,3,2,4,3,3,4,5,4,6,5,5,6,7]))
  for(let i=-2;i<=2;i++)mesh(a,cloth,i%2?limewash:c,i*w/5,0,0,w*.201,d,d)
}
function datePalm(p,x,z,k=1) {
  const t=group(p,x,0,z,x*7+z*9+k)
  t.scale.setScalar(k)
  beam(t,0x70502f,[0,-.028,0],[.05,.201,.012],.024)
  beam(t,0x987241,[.05,.19,.012],[.061,.389,.023],.02)
  // Map vegetation is batched with DoubleSide. One surface per frond suffices.
  const leaf=geometry('frond',()=>surface([
    0,0,0, .105,.081,-.047, .106,.099,0, .105,.081,.047,
    .203,.043,-.033, .214,.057,0, .203,.043,.033, .266,-.069,0
  ],[0,1,2,0,2,3,1,4,2,2,4,5,2,5,3,3,5,6,4,7,5,5,7,6]))
  for(let i=0;i<9;i++) {
    const len=i<5?1-.037*i:.77
    const m=mesh(t,leaf,[0x324b26,0x54763a,0x789140,0x366137,0x788644][i%5],.061,.384,.023,len,1,.97)
    m.rotation.order='YXZ'
    m.rotation.y=i*2.4
    m.rotation.z=i<5?-.12-i*.061:.33+i*.037
  }
}
function capital(p,c) {
  const cit=group(p,0,.056,0,.107)
  house(cit,.017,-.163,.545,.421,.41,cream,plaster)
  cyl(cit,c,.017,.478,-.163,.222,.074,12)
  dome(cit,teal,.017,.508,-.163,.215,.208)
  cyl(cit,gold,.017,.743,-.163,.029,.125,8,.15)
  for(const x of [-.337,.38]) {
    house(cit,x,-.302,.154,.157,x<0?.596:.53)
    const peak=x<0?.632:.567
    box(cit,c,x,peak,-.302,.201,.047,.201)
    cyl(cit,cream,x,peak+.048,-.302,.067,.09,8)
    dome(cit,gold,x,peak+.093,-.302,.069,.069)
  }
  house(cit,-.11,-.46,.297,.167,.281,plaster)
  house(cit,.422,-.064,.278,.27,.315,plaster,clay)
  house(cit,-.463,-.068,.277,.274,.334)
  house(cit,-.485,.189,.225,.207,.194,plaster)
  house(cit,.476,.209,.242,.248,.174)
  house(cit,.012,.131,.472,.179,.256,plaster)
  for(let i=-1;i<=1;i++) arch(cit,.012+i*.133,0,.228,.047,.133,glass)
  gate(cit,0,.472,.387,.238)
  for(let i of [-1,1]) tower(cit,i*.274,.419,.182,.291)
  awning(cit,clay,-.256,.166,.218,.235,.181)
  awning(cit,c,.263,.188,.207,.195,.185)
  datePalm(cit,-.57,.292,.83)
  datePalm(cit,.567,-.218,.76)
  banner(p,c,-.346,.523,-.281,.56)
}
function outpost(p,c) {
  const fort=group(p,0,.055,0,-.101)
  // Settlement around an enclosed trading yard, with a taller rear lookout.
  box(fort,adobe,-.009,.003,.021,.83,.032,.74)
  tower(fort,-.26,-.277,.262,.489,plaster)
  house(fort,.103,-.317,.442,.25,.289,limewash,sand)
  house(fort,.409,-.197,.197,.32,.232,adobe,plaster)
  house(fort,-.388,-.023,.244,.294,.322,cream,sand)
  house(fort,-.36,.258,.28,.264,.179,plaster,adobe)
  house(fort,.335,.24,.303,.228,.278,chalk,adobe).rotation.y=-.09
  house(fort,.36,.024,.248,.223,.181,plaster).rotation.y=-.09
  box(fort,plaster,.002,.071,.353,.489,.162,.087)
  gate(fort,-.034,.385,.293,.236)
  // The open front arcade and sagging fabric cast shade into the courtyard.
  for(const x of [-.049,.081,.211])arch(fort,x,.008,-.184,.046,.117,shade)
  awning(fort,0x92553d,.095,.212,-.089,.41,.21)
  box(fort,timber,.061,.074,-.051,.267,.105,.083)
  crate(fort,-.197,.017,.121,.113)
  crate(fort,-.131,.017,.207,.074)
  datePalm(fort,-.541,.106,.907)
  datePalm(fort,.189,.45,.607)
  banner(p,c,-.231,.439,-.293,.486)
}
function port(p,c) {
  const pier=group(p,0,.056,0,.058)
  house(pier,-.22,-.24,.363,.285,.368,plaster,clay)
  house(pier,.136,-.326,.278,.239,.304,cream)
  house(pier,.303,-.149,.417,.192,.205,chalk,clay)
  house(pier,-.025,-.044,.258,.154,.25)
  arch(pier,-.025,0,.04,.068,.112,glass)
  const light=group(pier,-.427,.001,.048)
  cyl(light,stone,0,.079,0,.17,.158,8,.83)
  cyl(light,cream,0,.308,0,.139,.436,10,.717)
  cyl(light,0x9f5036,0,.276,0,.133,.061,10,.924)
  cyl(light,0x9f5036,0,.488,0,.111,.048,10,.917)
  cyl(light,ink,0,.552,0,.151,.068,10)
  cyl(light,gold,0,.639,0,.092,.128,8)
  for(const i of [-1,1]) for (const j of [-1,1]) cyl(light,ink,.071*i,.641,j*.071,.01,.155,5)
  cyl(light,clay,0,.735,0,.128,.108,10,.152)
  // A quay with bollards, loading crane and slung freight.
  for (let i=-5;i<=5;i++) box(pier,wood,i*.088,.032,.324,.084,.065,.275)
  for(let i of [-1,1]) cyl(pier,iron,i*.436,.087,.438,.036,.177,8)
  for(const [x,z,r] of [[-.292,.263,.159],[-.114,.238,.151],[.016,.321,.098]]) crate(pier,x,.065,z,r)
  const crane=group(pier,.343,0,.148)
  cyl(crane,iron,0,.147,0,.063,.252,8)
  box(crane,ochre,0,.287,0,.193,.146,.188)
  for(const s of [-1,1]) beam(crane,ochre,[s*.079,.32,0],[0,.672,.055],.022)
  beam(crane,ochre,[.065,.35,-.068],[-.179,.551,.354],.034)
  beam(crane,iron,[0,.663,.05],[-.179,.551,.354],.01)
  beam(crane,ink,[-.179,.551,.354],[-.179,.309,.354],.01)
  crate(crane,-.179,.205,.354,.109)
  awning(pier,0x34696b,-.019,.191,.107,.247,.146)
  for(const x of [-.302,-.199,-.096])box(pier,shade,x,.124,-.089,.071,.176,.025)
  datePalm(pier,.525,.089,.702)
  banner(p,c,-.04,.242,-.197,.688)
}
export function town(kind,color) {
  const root=group()
  if(kind==='capital') capital(root,color)
  else if(kind==='port') port(root,color)
  else if(kind==='outpost') outpost(root,color)
  else throw Error('Unknown town '+kind)
  return root
}

function oil(p) {
  const rig=group(p,-.087,0,-.105,-.088)
  box(rig,iron,0,.027,0,.462,.054,.46)
  const levels=[[.052,.209],[.274,.157],[.517,.103],[.74,.055]]
  for(let s of [-1,1]) for(let t of [-1,1]) {
    beam(rig,ink,[.209*s,.039,.209*t],[.055*s,.739,.055*t],.023)
    for(let k=1;k<levels.length;k++) {
      const [a,r]=levels[k-1],[b,q]=levels[k]
      beam(rig,iron,[r*s,a,r*t],[t*q,b,-s*q],.013)
      beam(rig,ink,[s*q,b,t*q],[t*q,b,-s*q],.014)
    }
  }
  cyl(rig,clay,0,.45,0,.029,.77,6)
  box(rig,ochre,0,.758,0,.205,.051,.194)
  box(rig,ink,0,.829,0,.069,.095,.092)
  for(const [x,z] of [[.259,-.139],[.257,.107],[-.094,.242]]) {
    cyl(p,ink,x,.123,z,.109,.246,10)
    cyl(p,clay,x,.139,z,.113,.061,10)
    cyl(p,silver,x,.238,z,.111,.024,10)
    cyl(p,iron,x,.257,z,.03,.018,7)
  }
  beam(p,ochre,[.263,.179,.153],[.263,.179,.328],.028,true)
  beam(p,ochre,[.263,.179,.328],[.032,.179,.328],.028,true)
}
function well(p) {
  const tower=group(p,.091,0,-.094)
  for(const s of [-1,1]) for(const t of [-1,1]) {
    beam(tower,timber,[s*.17,.008,t*.17],[s*.123,.354,t*.123],.022)
    beam(tower,wood,[s*.167,.034,t*.167],[t*.123,.333,-s*.123],.014)
  }
  box(tower,timber,0,.357,0,.371,.046,.375)
  cyl(tower,cream,0,.495,0,.19,.252,12)
  for(const y of [.41,.55]) cyl(tower,teal,0,y,0,.2,.045,12)
  cyl(tower,teal,0,.678,0,.224,.122,12,.074)
  cyl(p,plaster,-.091,.06,.207,.211,.119,12)
  cyl(p,water,-.091,.12,.207,.166,.01,12)
  beam(p,teal,[.094,.35,.088],[.094,.2,.232],.025,true)
  beam(p,teal,[.094,.2,.232],[.031,.137,.232],.025,true)
  datePalm(p,-.238,-.121,1.071)
}
function mine(p) {
  cyl(p,ochre,0,.056,0,.471,.112,9,.839)
  cyl(p,timber,0,.138,-.062,.375,.136,9,.899)
  cyl(p,stone,-.051,.234,-.112,.319,.104,8,.762)
  const vein=group(p,-.084,.275,-.137)
  for(const [x,z,h,r] of [[0,-.027,.318,.16],[-.148,.018,.181,-.58],[.144,0,.235,.568],[-.039,.104,.139,-.25]]) {
    const shard=group(vein,x,0,z,-.25)
    shard.rotation.z=-r
    cyl(shard,clay,0,h*.376,0,.092,h*.852,5,.815)
    cyl(shard,gold,0,h*.872,0,.075,h*.32,5,.051)
  }
  const shaft=group(p,.074,0,.218)
  box(shaft,rubber,0,.149,.045,.229,.254,.163)
  for(const s of [-1,1]) {
    box(shaft,wood,s*.126,.147,.087,.045,.298,.083).rotation.z=s*.114
    box(shaft,iron,s*.072,.112,.152,.024,.028,.165).rotation.x=.777
  }
  for(const z of [.125,.192]) box(shaft,timber,0,.243-z,z,.204,.023,.024).rotation.x=.777
  box(shaft,straw,0,.294,.083,.351,.063,.091)
}
function farm(p) {
  const plot=group(p,0,0,0,.33)
  box(plot,wood,0,.023,0,.757,.047,.645)
  for(const side of [-1,1]) {
    for(let i=-2;i<=2;i++) {
      const green=side>0?[lime,palm,olive,lime,palm]:[gold,olive,lime,gold,olive]
      box(plot,green[i+2],i*.14,.066,side*.18,.113,.067,.254)
      for(const z of [.093,.171,.251]) hull(plot,green[i+2],i*.14,.111,side*z,.11,.058,.082,.677,.714)
    }
  }
  box(plot,water,0,.058,0,.753,.028,.061)
  const shed=house(plot,-.212,-.182,.229,.184,.193,cream,clay)
  shed.position.y=.045
  datePalm(plot,.235,.181,.775)
}
function depot(p) {
  const lot=group(p,0,0,0,-.247)
  const roof=geometry('hangar',()=>new THREE.CylinderGeometry(1,1,1,12,1,false,-half,PI))
  const hangar=group(lot,-.125,0,-.031)
  box(hangar,iron,0,.073,0,.416,.146,.544)
  mesh(hangar,roof,silver,0,.14,0,.209,.542,.209).rotation.x=-half
  for(const z of [-.254,0,.254]) mesh(hangar,roof,iron,0,.14,z,.219,.035,.219).rotation.x=-half
  box(hangar,ink,0,.126,.278,.299,.252,.024)
  box(hangar,ochre,0,.254,.284,.32,.059,.036)
  box(hangar,silver,0,.122,.292,.017,.231,.008)
  for(const [x,y,z] of [[.184,0,-.22],[.184,0,-.032],[.184,.173,-.114],[.186,0,.16],[.023,0,.34]]) crate(lot,x,y,z,.164)
  cyl(lot,clay,.273,.099,.303,.067,.197,10)
  cyl(lot,cream,.273,.109,.303,.069,.038,10)
}
function ruin(p) {
  const court=group(p,0,0,0,.298)
  box(court,stone,0,.041,0,.727,.081,.634)
  box(court,plaster,0,.105,0,.646,.052,.573)
  box(court,teal,0,.134,.012,.291,.012,.218)
  box(court,straw,0,.142,.012,.129,.012,.092)
  for(const [x,z,h] of [[-.229,-.197,.465],[0,-.197,.465],[.229,-.197,.198],[-.229,.193,.188],[.229,.193,.091]]) {
    box(court,stone,x,.153,z,.166,.047,.151)
    cyl(court,chalk,x,.176+h*.5,z,.068,h,9,.838)
    if(h>.37) box(court,cream,x,.167+h,z,.134,.047,.136)
  }
  box(court,plaster,-.103,.697,-.197,.449,.094,.149)
  const fallen=cyl(court,chalk,-.033,.189,.216,.057,.232,8)
  fallen.rotation.z=half
  fallen.rotation.y=.204
}
export function deposit(kind) {
  const root=group()
  if(kind==='oil') oil(root)
  else if(kind==='mine') mine(root)
  else if(kind==='well') well(root)
  else if(kind==='farm') farm(root)
  else if(kind==='depot') depot(root)
  else if(kind==='ruin') ruin(root)
  else throw Error('Unknown site '+kind)
  return root
}

// Small groups of trees and sandstone, independent of formation symbols.
export function scatter(kind,n){
  const g=group()
  let seed=n*3457+14437
  const rnd=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296)
  if(kind==='palms'){
    datePalm(g,0,0,.84+.19*rnd())
    if(n%2)datePalm(g,.201,-.117,.59+.13*rnd())
  }else if(kind==='homes'){
    // A lane between staggered flat-roof homes. No additional site markers.
    for(let i=0;i<3;i++){
      const x=(i-1)*.238,z=i===1?-.11:.063+rnd()*.113
      const h=.128+rnd()*.136,w=.164+rnd()*.065,d=.163+rnd()*.077
      const home=group(g,x,0,z,rnd()*.34-.17)
      box(home,[limewash,plaster,sand][(n+i)%3],0,h*.5-.018,0,w,h+.036,d)
      box(home,limewash,0,h,0,w+.014,.026,d+.014)
      box(home,adobe,0,h+.014,0,w-.038,.006,d-.038)
      box(home,shade,-.025,.055,d*.5,.043,.111,.008)
      if(i===1)box(home,limewash,.043,h+.044,-.042,.079,.08,.094)
    }
    box(g,adobe,.002,.043,.157,.285,.114,.044)
    if(n%2)datePalm(g,-.263,-.101,.67)
  }else if(kind==='rocks'){
    // Parallel, broken sandstone beds. Keep the long axis of each group.
    const rock=geometry('split sandstone',()=>{
      const lower=[[-.48,-.36],[-.16,-.52],[.36,-.47],[.51,.13],[.13,.53],[-.36,.42]]
      const pts=lower.flatMap(([x,z])=>[x,-.52,z])
      pts.push(-.38,.18,-.14, -.11,.57,-.34, .23,.43,-.27, .42,.18,.05, .03,.49,.36, -.29,.28,.29, -.02,.61,.04)
      const idx=[]
      for(let i=0;i<6;i++){
        const j=(i+1)%6
        idx.push(i,i+6,j+6,j+6,j,i,12,j+6,i+6)
      }
      return surface(pts,idx)
    })
    for(let j=0;j<6;j++){
      const r=(.72+rnd()*.61)*(j===0?1:.57)
      const x=j?(rnd()-.5)*.59:0,z=j?(rnd()-.5)*.41:0
      const m=mesh(g,rock,[0xad744a,0xd4a36e,0x925d3b,0xe6bc83][(n+j)%4],x,.023*r,z,.427*r,.164*r,.241*r)
      m.rotation.set(.085*rnd(),.49*rnd(),.11+rnd()*.28)
    }
  }else{
    const low=kind==='scrub'
    const leaf=geometry('canopy',()=>new THREE.IcosahedronGeometry(1,0))
    const colors=low?[0x897343,0xb09a57,0x786d34,0x91834d]:[0x304821,0x4a642e,0x718645,0x526832]
    for(let j=0;j<(low?5:3);j++){
      const x=j?(rnd()-.5)*.56:0,z=j?(rnd()-.5)*.43:0
      const r=(.67+rnd()*.66)*(j?.73:1),h=(low?.046:.208)*r
      if(!low)beam(g,0x64482e,[x,-.052,z],[x+.023,h,z],.036*r)
      const m=mesh(g,leaf,colors[(n+j)%4],x,h,z,.208*r,(low?.083:.13)*r,.165*r)
      m.rotation.set(rnd()*.21,rnd()*6,rnd()*.27)
      if(!low)mesh(g,leaf,colors[1+(n+j)%3],x-.075*r,h*1.39,z+.021,.128*r,.091*r,.114*r)
    }
  }
  return g
}
