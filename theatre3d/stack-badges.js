// Collect only shapes that survived label placement, using the paint
// transform (including device scale, kit offsets and collision shifts).
// Neither the transparent padding nor a rejected label covers the ground.
export function stackBadges(c,board,svg){
  const canvas=c.canvas,view=svg.getAttribute('viewBox'),marks=[]
  function record(u,...paths){
    const outline=new Path2D(),matrix=c.getTransform()
    for(const path of paths)outline.addPath(path,matrix)
    marks.push({outline,hex:u.hex,side:u.side==='Axis'?'axis':'cw'})
  }
  function at(x,y){
    if(!marks.length||canvas.hidden||!board.classList.contains('sf3-minis')||board.classList.contains('sf3-filter'))return
    const r=canvas.getBoundingClientRect()
    if(!r.width||!r.height)return
    const px=(x-r.left)*canvas.width/r.width,py=(y-r.top)*canvas.height/r.height
    c.save()
    c.resetTransform()
    const match=marks.find(m=>c.isPointInPath(m.outline,px,py))
    c.restore()
    if(!match)return
    // A move or resize can precede the next paint. Don't select an old
    // badge or send an order through it to the newly visible ground.
    if(view!==svg.getAttribute('viewBox')||!canvas.checkVisibility({checkOpacity:true,checkVisibilityCSS:true}))return null
    const hit=document.elementFromPoint(x,y)
    if(!svg.contains(hit))return null
    if(hit.closest('.ship'))return
    // These readouts intentionally pass through native pointer events.
    for(const el of board.querySelectorAll('.sf3-key,.sf3-brief,.sf3-way,.sf3-facts,.sf3-route-price,.locator')){
      const b=el.getBoundingClientRect()
      if(x>=b.left&&x<b.right&&y>=b.top&&y<b.bottom)return null
    }
    return {hex:match.hex,side:match.side}
  }
  return {record,at}
}
