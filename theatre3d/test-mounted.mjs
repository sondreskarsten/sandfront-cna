// Real deployments, detachments, road steps and fuel payments on the
// native client. A quote must agree with what the player is charged.
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Game,LandOrders} from '../land-runtime.mjs'
import {armOf,readField} from './field-state.js'
import {army} from './miniatures.js'
import {Box3,Vector3} from 'three'

const opening='grazianis-offensive', arrival='rommels-arrival'
const read=g=>JSON.parse(g.view())
function play(g,order){
  const v=read(g)
  const result=JSON.parse(g.apply(v.to_act,JSON.stringify(order)))
  assert.ok(result.ok,JSON.stringify({order,illegal:result.illegal}))
  return result.ok
}
function movement(slug,id){
  const g=Game.newGame(slug,7n)
  LandOrders.deploy(g)
  play(g,{'declare-initiative':{player_a:'axis'}})
  for(let i=0;i<4;i++)play(g,'pass')
  assert.equal(read(g).clock.segment,'movement')
  if(read(g).pieces[id].attached_to)play(g,{detach:{piece:id}})
  return g
}

for(const [slug,id,arm,cost] of [
  [opening,'unit:it:1-sahariano-camel-bn','camel',0],
  [opening,'unit:it:meharisiti-camel-cavalry','camel',0],
  [opening,'unit:it:201st-bersaglieri-mitrg-coy','motorcycle-recce',0],
  [arrival,'unit:it:3rd-bersaglieri-mitrg-bn','motorcycle-infantry',0],
  [arrival,'unit:de:3-aufkl-bn','scout',1]
]){
  test('First step, quotation and payment · '+id,()=>{
    const g=movement(slug,id)
    try{
      const original=g.save(), v=read(g), p=v.pieces[id], from=p.location.hex
      const field=readField(v)
      const {ok:paths}=JSON.parse(g.reachable('axis',JSON.stringify([id]),'move'))
      const step=paths.find(r=>r.path.length===1&&r.dp===0&&!r.short)
      assert.ok(step,'There must be an ordinary adjacent move')
      if(arm==='camel')assert.ok(paths.some(r=>r.dp>0),'Include movement past the allowance')
      const order={move:{pieces:[id],path:step.path}}
      const preview=JSON.parse(g.preview('axis',JSON.stringify(order)))
      assert.ok(preview.ok,JSON.stringify(preview.illegal))
      assert.equal(g.save(),original,'Reading quotes and previews is passive')
      const denied=JSON.parse(g.apply('cw',JSON.stringify(order)))
      assert.ok(denied.illegal,'Only the acting commander may order this step')
      const invalid=JSON.parse(g.apply('axis',JSON.stringify({move:{pieces:[id],path:[from]}})))
      assert.ok(invalid.illegal,'A route must go to a neighbour')
      assert.equal(g.save(),original,'Rejected orders cannot spend fuel or advance the dice')
      assert.deepEqual(read(g),v)
      const events=play(g,order)
      const paid=events.reduce((sum,e)=>sum+(e['fuel-spent']?.fuel??0),0)
      console.log(id,from,step.hex,'quoted',step.fuel,'paid',paid,'model',armOf(p))
      assert.ok(events.some(e=>e.moved?.to===step.hex))
      assert.equal(paid,cost)
      assert.equal(step.fuel,cost)
      if(arm==='camel')assert.ok(paths.every(r=>r.fuel===0))
      assert.equal(field.hexes.get(from).pieces.find(row=>row.id===id).arm,arm)
      assert.equal(armOf(p),arm)
      if(slug===opening)assert.equal(armOf(v.pieces['unit:it:sahariano-camel-regt-hq']),'hq')
      if(slug===arrival)assert.equal(armOf(v.pieces['unit:it:5th-bersaglieri-mitrg-bn']),'infantry')
      const moved=g.save(), loaded=Game.load(moved)
      assert.ok(!moved.includes('"mount":'),'The view symbol does not extend the save format')
      try{
        assert.equal(loaded.save(),moved)
        assert.equal(loaded.view(),g.view())
        assert.equal(armOf(read(loaded).pieces[id]),arm)
      }finally{loaded.free()}
    }finally{g.free()}
  })
}

test('Mounted models have distinct solid geometry and fit their hex',()=>{
  const signatures=new Set()
  for(const arm of ['motorcycle-infantry','motorcycle-recce','camel']){
    const model=army(arm,0xbd5a21,false)
    const bounds=new Box3().setFromObject(model,true)
    const size=bounds.getSize(new Vector3())
    assert.ok(bounds.min.y>=-.01&&bounds.min.y<.01,arm)
    assert.ok(size.x<1.6&&size.z<1.4&&size.y<1.45,arm)
    let meshes=0
    model.traverse(child=>{if(child.isMesh){
      assert.ok(child.geometry.index&&child.geometry.attributes.normal)
      meshes++
    }})
    assert.ok(meshes>25)
    signatures.add(meshes)
  }
  assert.equal(signatures.size,3)
})

test('A camel cannot take motorisation points or act after handover',()=>{
  const g=Game.newGame(opening,7n)
  try{
    LandOrders.deploy(g)
    play(g,{'declare-initiative':{player_a:'axis'}})
    const piece='unit:it:1-sahariano-camel-bn'
    const before=g.save(), own=read(g).pieces[piece]
    assert.equal(own.mount,'camel')
    assert.ok(own.toe>0)
    const denied=JSON.parse(g.apply('axis',JSON.stringify({'attach-motorisation':{piece}})))
    assert.equal(denied.illegal?.case,'32.54')
    assert.match(denied.illegal.reason,/own transport/)
    assert.equal(g.save(),before)
    play(g,'pass')
    const other=read(g)
    assert.equal(other.to_act,'cw')
    assert.equal(other.pieces[piece].mount,'camel')
    const held=g.save()
    const command=JSON.stringify({detach:{piece}})
    assert.ok(JSON.parse(g.apply('cw',command)).illegal)
    assert.ok(JSON.parse(g.apply('axis',command)).illegal)
    assert.equal(g.save(),held)
  }finally{g.free()}
})
