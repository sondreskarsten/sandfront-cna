import {test} from 'node:test'
import assert from 'node:assert/strict'
import {stackBadges} from './stack-badges.js'

// Exercise the canvas/DOM boundary with translated test rectangles. Chrome
// tests the real pennant outlines, projection and selection in test-stack-badges.py.
function fixture(){
  globalThis.Path2D=class {
    parts=[]
    addPath({l,r,t,b},{scale,x,y}){
      this.parts.push({l:l*scale+x,r:r*scale+x,t:t*scale+y,b:b*scale+y})
    }
  }
  const matrix={x:320,y:160,scale:1.6}
  const canvas={width:1280,height:640,visible:true,checkVisibility(){return this.visible},
    getBoundingClientRect:()=>({left:11,top:72,width:800,height:400})}
  const c={canvas,getTransform:()=>matrix,save(){},resetTransform(){},restore(){},
    isPointInPath:({parts},x,y)=>parts.some(({l,r,t,b})=>x>=l&&x<=r&&y>=t&&y<=b)}
  const flags=new Set(['sf3-minis']),covers=[]
  const board={classList:{contains:k=>flags.has(k)},querySelectorAll:()=>covers}
  const svg={view:'front',getAttribute(){return this.view},contains:el=>!!el?.ground}
  const target={ground:true,closest:()=>null}
  globalThis.document={elementFromPoint:()=>target}
  const frame=stackBadges(c,board,svg)
  frame.record({hex:'C3923',side:'Axis'},{l:-18,r:12,t:-7,b:7},{l:-24,r:-16,t:-3,b:3})
  matrix.x+=160
  frame.record({hex:'C3922',side:'Commonwealth'},{l:-10,r:10,t:-6,b:6})
  return {at:frame.at,c,board,svg,canvas,flags,target,covers}
}

test('projected count and seal pick only their own painted pixels and side',()=>{
  const {at,c,board,svg}=fixture()
  assert.deepEqual(at(211,172),{hex:'C3923',side:'axis'})
  assert.deepEqual(at(189,172),{hex:'C3923',side:'axis'})
  assert.equal(at(189,166),undefined)
  assert.deepEqual(at(311,172),{hex:'C3922',side:'cw'})
  assert.equal(stackBadges(c,board,svg).at(211,172),undefined)
})

test('skip hidden labels and service modes, swallow covered and stale hits',()=>{
  const {at,canvas,flags,svg,target,covers}=fixture()
  canvas.hidden=true
  assert.equal(at(211,172),undefined)
  canvas.hidden=false
  flags.add('sf3-filter')
  assert.equal(at(211,172),undefined)
  flags.delete('sf3-filter')
  flags.delete('sf3-minis')
  assert.equal(at(211,172),undefined)
  flags.add('sf3-minis')
  canvas.visible=false
  assert.equal(at(211,172),null)
  canvas.visible=true
  target.ground=false
  assert.equal(at(211,172),null)
  target.ground=true
  covers.push({getBoundingClientRect:()=>({left:200,top:165,right:220,bottom:185})})
  assert.equal(at(211,172),null)
  covers.pop()
  assert.equal(at(211,172).hex,'C3923')
  svg.view='zoomed'
  assert.equal(at(211,172),null)
})
