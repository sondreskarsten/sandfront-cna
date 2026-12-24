import edge from './atlas-extent.json'
// These wider-region landmarks come from Natural Earth populated places.
// They provide context only and are never treated as matched board targets.
const context=[
  ['Tripoli',13.18,32.8925,1,-1],['Suez',32.5499,30.005,1,1],
  ['Port Said',32.29,31.26,1,-1],['Sirte',16.59,31.21,-1,-1]
]
export function footprint(c,w,h,k,extent){
  c.save()
  const xy=([u,v])=>[w*(u-13)/21,h*(37-v)/9]
  if(extent){
    const p=new Path2D()
    edge.forEach((ll,i)=>p[i?'lineTo':'moveTo'](...xy(ll)))
    p.closePath()
    c.lineJoin='round'
    c.strokeStyle='#38260f92';c.lineWidth=2.05*k;c.stroke(p)
    c.setLineDash([5*k,3.7*k]);c.strokeStyle='#ffe9a8';c.lineWidth=1.3*k;c.stroke(p)
    const a=new Path2D()
    const x=w*.408,y=h*.389
    a.moveTo(x,y);a.lineTo(x+30*k,y);c.stroke(a)
    c.fillStyle='#ffebb8';c.textAlign='left';c.font='500 '+12*k+'px Plex'
    c.fillText('Approx. mainland extent',x+38*k,y)
    c.setLineDash([])
  }
  for(const [name,lon,lat,side,sideY] of context){
    const [x,y]=xy([lon,lat])
    c.beginPath();c.arc(x,y,2.7*k,0,2*Math.PI)
    c.fillStyle='#f3dca4';c.fill();c.lineWidth=1.5*k;c.strokeStyle='#342111';c.stroke()
    c.font='500 '+12*k+'px Plex';c.textAlign=side===1?'left':'right'
    c.strokeStyle='#20343a';c.lineWidth=k*2.8
    c.strokeText(name,x+5*k*side,y+sideY*8*k);c.fillText(name,x+5*k*side,y+sideY*8*k)
  }
  c.restore()
}
