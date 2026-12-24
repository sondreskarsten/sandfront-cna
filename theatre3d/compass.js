// The north arrow is a screen-space ornament. All maps share north-up orientation.
export function north(c,x,y,r){
  c.save();c.translate(x,y)
  c.fillStyle='#f5dfac';c.textAlign='center';c.textBaseline='bottom'
  c.font='600 '+r*.69+'px Plex';c.fillText('N',0,-r*1.18)
  c.scale(r,r);c.strokeStyle='#f5dfac';c.lineWidth=.038
  c.beginPath();c.arc(0,0,.84,0,Math.PI*2);c.stroke()
  for(let j=0;j<16;j++){
    c.rotate(Math.PI/8)
    c.beginPath();c.moveTo(0,-.84);c.lineTo(0,j%2?.69:.76);c.strokeStyle='#f5dfac52';c.stroke()
  }
  c.strokeStyle='#f5dfac';c.lineWidth=.032
  for(let j=0;j<4;j++){
    c.beginPath();c.moveTo(-.15,0);c.lineTo(0,-1.12);c.lineTo(.15,0);c.closePath()
    c.fillStyle='#113d46';c.fill();c.stroke()
    c.beginPath();c.moveTo(0,0);c.lineTo(0,-1.12);c.lineTo(.15,0);c.fillStyle='#f5dfac';c.fill()
    c.rotate(Math.PI/2)
  }
  c.beginPath();c.arc(0,0,.11,0,Math.PI*2);c.fill();c.restore()
}
