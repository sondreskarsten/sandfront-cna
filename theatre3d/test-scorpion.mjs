// The active flail marker conveys an escort capability, never enemy kit.
import test from 'node:test'
import assert from 'node:assert/strict'
import {Box3,Vector3} from 'three'
import {Game,LandOrders} from '../land-runtime.mjs'
import {readField,armOf} from './field-state.js'
import {army} from './miniatures.js'

const id='unit:cw:42-rtr'
const read=g=>JSON.parse(g.view())
function play(g,order){
  const result=JSON.parse(g.apply(read(g).to_act,JSON.stringify(order)))
  assert.ok(result.ok,JSON.stringify({order,illegal:result.illegal}))
}

test('Scorpion flails require six weapon points and an active friendly viewer',()=>{
  const p={id,kind:'combat',side:'cw',unit_type:'Tank Bn-Eq',location:{hex:'E2904'}}
  const kit=points=>({weapon:'Scorpion',points})
  assert.equal(armOf(p,'cw'),'armor')
  p.weapons=[kit(5),{weapon:'Matilda',points:7}]
  assert.equal(armOf(p,'cw'),'armor')
  p.weapons.push(kit(1))
  assert.equal(armOf(p,'cw'),'scorpion')
  assert.equal(armOf(p,'axis'),'armor')
  assert.equal(armOf(p),'armor')
  const field=(to_act,over)=>readField({to_act,over,pieces:{[id]:p}}).hexes.get('E2904')
  assert.equal(field('cw').arm,'scorpion')
  assert.equal(field('axis').arm,'armor')
  assert.equal(field('cw',{}).arm,'armor')
  assert.ok(!JSON.stringify(field('axis')).includes('Scorpion'))
})

test('The flail assembly is indexed and fits the map hex',()=>{
  const size=kind=>{
    const model=army(kind,0x25689d,false)
    const bounds=new Box3().setFromObject(model,true)
    const dimensions=bounds.getSize(new Vector3())
    assert.ok(bounds.min.y>=-.01&&bounds.min.y<.01)
    assert.ok(dimensions.x<1.6&&dimensions.z<1.4&&dimensions.y<1.45)
    let meshes=0
    model.traverse(m=>{if(m.isMesh){
      assert.ok(m.geometry.index&&m.geometry.attributes.normal)
      meshes++
    }})
    return meshes
  }
  assert.ok(size('scorpion')>size('armor'))
})

test('Scorpion regiments deploy as tanks and lead a real minefield move at El Alamein',()=>{
  const g=Game.newGame('the-last-chance',7n)
  try{
    LandOrders.deploy(g)
    const opening=read(g)
    assert.equal(opening.to_act,'axis')
    assert.equal(readField(opening).hexes.get('E2904').pieces.find(r=>r.id===id).arm,'armor')
    for(let n=0;n<50;n++){
      const v=read(g)
      if(v.to_act==='cw'&&!v.pending&&v.clock.segment==='movement')break
      const choices=LandOrders.candidates(g,v)
      const option=choices.find(x=>x.order?.['declare-initiative']?.player_a==='cw'||x.order==='pass')||choices[0]
      play(g,option.order)
    }
    assert.equal(read(g).clock.segment,'movement')
    play(g,{detach:{piece:id}})
    const v=read(g),before=g.save()
    for(const unit of [id,'unit:cw:44-rtr']){
      const p=v.pieces[unit]
      assert.deepEqual(p.weapons,[{weapon:'Scorpion',points:10}])
      assert.equal(armOf(p,v.to_act),'scorpion')
    }
    const quote=game=>JSON.parse(game.reachable('cw',JSON.stringify([id]),'move')).ok
    const routes=quote(g)
    // Compare the actual counter to two controlled strength fixtures.
    // Distinguish the enemy minefield from an already protected approach.
    assert.equal(v.minefields.D2433.side,'axis')
    const full=routes.find(r=>r.hex==='D2433').cp
    for(const points of [5,6]){
      const sample=JSON.parse(before)
      sample.pieces[id].weapons[0].points=points
      sample.pieces[id].toe=points
      const x=Game.load(JSON.stringify(sample))
      try{
        const cost=quote(x).find(r=>r.hex==='D2433').cp
        assert.equal(armOf(read(x).pieces[id],'cw'),points===6?'scorpion':'armor')
        if(points===6)assert.equal(cost,full)
        else assert.ok(cost>full)
      }finally{x.free()}
    }
    const route=routes.find(r=>r.hex==='D3033')
    assert.ok(v.minefields[route.hex])
    assert.ok(g.save()===before)
    play(g,{move:{pieces:[id],path:route.path,assault:false}})
    assert.equal(read(g).pieces[id].location.hex,route.hex)
    const saved=g.save(),loaded=Game.load(saved)
    try{
      const restored=read(loaded)
      assert.equal(armOf(restored.pieces[id],restored.to_act),'scorpion')
      assert.ok(loaded.save()===saved)
    }finally{loaded.free()}
  }finally{g.free()}
})
