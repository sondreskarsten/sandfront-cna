import test from 'node:test'
import {readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
import {Game,LandOrders} from './land-runtime.mjs'
import {airReader} from './theatre3d/air-reader.js'

const fresh=[['C30',9,'Hurricane Mk. IID'],['C40',43,'Wellington Mk. I']]
const legacy=[['C30',7,'Hurricane Mk. IIB'],['C40',44,'Wellington Mk. IV']]
const read=g=>JSON.parse(g.view())
// 4/6 SA Armoured Car has eight cars in both openings and six units their
// printed morale and allowance; the rest is the opening in map-settled-frozen.json.
// Since then only the depots changed: ten Axis dumps at El Alamein (63.45), three
// truck parks that stand at them, and the list of dumps their owner may still place.
const opening={'the-last-chance':'152f1835dfd38ea387f36c5c1e4b16f0ff7ee3f2288e1ac7c72ba42fdecd7d87','the-long-retreat':'3006d62c9ab46b5bf482e19b8e44c4d75cb5e1da3353338359be7c4859ce038e'}
const openingLoads=JSON.parse(readFileSync(new URL('./audit/2026-12-26-play/opening-loads.json',import.meta.url)))
function checkRoster(g,expected){
  const v=read(g),rows=airReader(v,g.situation())
  assert.equal(v.to_act,'cw')
  for(const [id,model,name] of expected){
    const q=g.state.air.cw.squadrons.find(q=>q.id===id)
    assert.deepEqual([q.model,q.qty],[model,16])
    assert.equal(rows.find(r=>r.id===id).name,id+' · '+name)
  }
}

for(const slug of ['the-last-chance','the-long-retreat']){
  test('F201 A uses chart ratings and displays the actual model · '+slug,()=>{
    const g=Game.combinedGame(slug,7n)
    try{
      LandOrders.deploy(g)
      checkRoster(g,fresh)
      const crew=g.state.air.cw.squadrons
      assert.equal(crew.find(q=>q.id==='C23').model,7,'Original Mk. IIBs retain their own ratings')
      if(slug==='the-long-retreat')assert.equal(crew.find(q=>q.id==='C45').model,44,'Malta retains its Mk. IVs')
      const ready=crew.reduce((n,q)=>n+q.ready,0)
      assert.equal(ready,slug==='the-last-chance'?807:887)
      const saved=g.save(),loaded=Game.load(saved)
      try{
        checkRoster(loaded,fresh)
        assert.ok(loaded.save()===saved)
      }finally{loaded.free()}
      // The archived deployment predates both F201 and per-weapon loads.
      // Check every adjusted load before undoing the two independent changes.
      // No version of the save reader supplies these values on load.
      const air=structuredClone(g.state.air)
      // The archived openings had only E1730 in Cairo. Verify every added
      // field and the absence of new occupants before projecting the old save.
      for(const hex of ['E1829','E1830','E1930','E1931']){
        assert.deepEqual(air.cw.bases[hex],{hex,capacity:6,maximum:6,offmap:false,water:false})
        assert.ok(!crew.some(q=>q.base===hex))
        delete air.cw.bases[hex]
      }
      for(const [id,model] of legacy)air.cw.squadrons.find(q=>q.id===id).model=model
      g.state.air=air
      const logistics=structuredClone(g.state.logistics)
      for(const side of ['axis','cw']){
        for(const [id,[before,now]] of Object.entries(openingLoads[slug][side])){
          assert.notEqual(before,now,id)
          const unit=logistics[side].units[id]
          assert.equal(unit.ammo,now,id)
          unit.ammo=before
        }
      }
      g.state.logistics=logistics
      assert.equal(createHash('sha256').update(g.save()).digest('hex'),opening[slug])
    }finally{g.free()}
  })
}

function send(g,order){
  const r=JSON.parse(g.apply(read(g).to_act,JSON.stringify(order)))
  assert.ok(r.ok,JSON.stringify({order,illegal:r.illegal}))
}
function missions(g){
  for(let i=0;i<40;i++){
    const v=read(g)
    if(v.to_act==='cw'&&v.support?.phase==='air'){
      send(g,{campaign:'sector.D2833'})
      return read(g).support.commands
    }
    const choices=LandOrders.candidates(g,v)
    const chosen=choices.find(x=>x.order?.campaign==='end'||x.order==='pass'||
      x.order?.['declare-initiative']?.player_a==='axis')||choices[0]
    send(g,chosen.order)
  }
  assert.fail('First Commonwealth air window never opened')
}

test('Stored models keep their own flight eligibility, orders and display across a reload',()=>{
  const g=Game.combinedGame('the-last-chance',7n)
  try{
    LandOrders.deploy(g)
    // Recreate the two numeric assignments in a pre-F201 save. Keep the
    // original aircraft chart, live campaign and every other field intact.
    const air=structuredClone(g.state.air)
    for(const [id,model] of legacy)air.cw.squadrons.find(q=>q.id===id).model=model
    g.state.air=air
    const legacySave=g.save(),old=Game.load(legacySave)
    try{
      assert.ok(old.save()===legacySave)
      checkRoster(old,legacy)
      const choices=missions(old)
      for(const [id,,name] of legacy){
        const pin=id+'.pin.day.D2833'
        assert.ok(choices.find(x=>x.id===pin)?.title.includes(name))
        if(id==='C40')send(old,{campaign:'sector.D2833'})
        send(old,{campaign:pin})
      }
      const planned=old.save(),resume=Game.load(planned)
      try{
        checkRoster(resume,legacy)
        assert.ok(resume.save()===planned)
        assert.deepEqual(resume.state.air.cw.orders.map(o=>[o.id,o.count,o.mission,o.h]),
          [['C30',16,'pin','D2833'],['C40',16,'pin','D2833']])
        for(const game of [old,resume])send(game,{campaign:'end'})
        assert.ok(old.save()===resume.save(),'Both orders resolve identically')
      }finally{resume.free()}
    }finally{old.free()}
  }finally{g.free()}
})

test('New C30 can escort but no longer carries Mk. IIB bombs',()=>{
  const g=Game.combinedGame('the-last-chance',7n)
  try{
    LandOrders.deploy(g)
    const offered=missions(g)
    assert.ok(offered.some(o=>o.id==='C30.escort.day.D2833'&&o.title.includes('Hurricane Mk. IID')))
    assert.ok(!offered.some(o=>o.id.startsWith('C30.pin.')))
    assert.ok(offered.some(o=>o.id==='C40.pin.day.D2833'&&o.title.endsWith('Wellington Mk. I')))
  }finally{g.free()}
})
