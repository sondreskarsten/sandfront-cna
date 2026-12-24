// Compact stores on a slatted pallet, front facing +Z. Each model represents
// a visible stock band. The number of props is illustrative, never tonnage.
import * as T from 'three'

const paint={fuel:0xe4981c,water:0x1676aa,ammo:0x728644}
const enamel={fuel:0x8d510e,water:0x115281,ammo:0x394c21}
const iron=0x304049, brass=0xffc442, rim=0xc7d0bd
const cube=new T.BoxGeometry(), drum=new T.CylinderGeometry(1,1,1,10)
const tip=new T.CylinderGeometry(.23,1,1,7)
const finishes=new Map()
function finish(color){
  if(!finishes.has(color))finishes.set(color,new T.MeshStandardMaterial({color,flatShading:true,roughness:.87}))
  return finishes.get(color)
}

export function gear(kind,band){
  if(!Object.hasOwn(paint,kind)||!Number.isInteger(band)||band<0||band>3)
    throw new RangeError('Expected a known supply and a stock band from 0 to 3')
  const group=new T.Group(),rack=new T.Group(),color=paint[kind]
  group.add(rack)
  // Local dimensions are thousandths of one hex radius.
  rack.scale.setScalar(.001)
  function part(shape,c,x,y,z,w,h,d){
    const m=new T.Mesh(shape,finish(c))
    m.position.set(x,y,z)
    m.scale.set(w,h,d)
    m.castShadow=m.receiveShadow=true
    rack.add(m)
    return m
  }
  const box=(...args)=>part(cube,...args)
  const round=(c,x,y,z,r,h)=>part(drum,c,x,y,z,r,h,r)
  for(const x of [-85,85])box(0x594330,x,6,0,22,12,158)
  for(let i=-1;i<=1;i++)box(i?0x996138:0xb47a46,0,17,i*54,220,10,52)
  box(color,0,13,76,216,18,8)
  if(!band){
    // All three empty shapes are hollow. Keep the warning colour for
    // fast scanning without painting another interface on the ground.
    if(kind==='water'){
      // Fallen drum. A red cloth around the barrel marks a missed issue.
      const roll=(c,x,r,l)=>round(c,x,70,0,r,l).rotation.z=Math.PI/2
      roll(color,0,46,132)
      roll(iron,66,39,2)
      roll(0x0a202b,68,31,2)
      for(const x of [-50,50])roll(0x87c8d3,x,48,7)
      roll(0xff5940,0,47,27)
      roll(0xffd695,0,47.8,7)
    }else{
      const c=kind==='ammo'?0x757b3b:0xc58c29
      box(0x302621,0,28,3,167,10,100)
      box(enamel[kind],0,30,0,140,8,74)
      for(const side of [-1,1]){
        box(c,side*88,53,0,12,58,117)
        box(c,0,52,side*54,173,52,10)
      }
      if(kind==='ammo'){
        box(0x999859,0,112,-61,183,86,9).rotation.x=-.22
        box(0x4d4a2b,0,113,-56,153,60,4).rotation.x=-.22
      }
      box(0xf24a2c,0,55,60,94,30,5)
      box(0xffebca,0,55,64,63,8,3)
    }
  }else if(kind==='fuel'){
    // Pressed-metal X, short neck, arched carrying handle and dark foot seam.
    for(const [x,z] of [[-51,34],[51,34],[0,-32]].slice(0,band)){
      box(color,x,76,z,89,108,50)
      box(0x895021,x,27,z,91,10,52)
      for(const side of [-1,1]){
        box(0xffcf5e,x,79,z+25,95,7,5).rotation.z=side*.82
        box(0xffbf3c,x+11+side*22,138,z,9,20,14)
      }
      box(0xffcf5e,x+11,149,z,53,9,14)
      round(iron,x-29,135,z,12,11)
    }
  }else if(kind==='water'){
    // Contrasting rolled hoops read from the side, pale bung from overhead.
    const positions=band===1?[[0,0]]:[[-50,32],[50,32],[0,-37]].slice(0,band)
    for(const [x,z] of positions){
      const radius=band===1?58:39
      round(color,x,79,z,radius,114)
      for(const y of [47,110])round(0x8fdded,x,y,z,radius+2,10)
      round(iron,x,135,z,radius+2,6)
      round(0x31acce,x,139,z,radius-4,4)
      round(rim,x+16,144,z+10,8,6)
    }
  }else{
    // Webbed cases beside a tray of upright brass rounds.
    for(const [y,z] of [[22,36],[22,-37],[81,-37]].slice(0,band)){
      box(color,-30,y+26,z,143,52,64)
      box(y>22?0xbac478:0x99a856,-30,y+53,z,149,11,68)
      for(const x of [-76,16])box(0x364334,x,y+30,z,11,60,70)
      if(y>22)box(0xe2c47c,-30,y+60,z,38,4,12)
      box(0xe2c47c,-30,y+34,z+33,30,14,4)
    }
    box(0x48553a,75,36,0,55,28,136)
    for(const z of [44,0,-44].slice(0,band)){
      round(brass,75,81,z,16,62)
      round(0xaf5a21,75,105,z,17,8)
      part(tip,0xe9903c,75,127,z,15,30,15)
    }
  }
  return group
}

// Site the stores in a shallow arc around a particular unit. The centre
// is open for the crew. Water is an issue flag, never a stock estimate.
export function loadout(bands,branch){
  const broad=['armor','engineer','hq'].includes(branch)
  const gun=branch==='guns'
  const reach=broad?.474:gun?.46:.425
  const poses=[
    ['fuel',-reach,broad?.32:.285,1.40,.34],
    ['water',-.045,.51,1.36,-.23],
    ['ammo',reach,gun?.34:.352,1.37,-.35]
  ]
  return poses.flatMap(([kind,dx,dz,scale,yaw],i)=>{
    const band=bands[i]
    if(band==null)return []
    return [{kind,band:kind==='water'&&band?1:band,dx,dz,scale,yaw}]
  })
}
