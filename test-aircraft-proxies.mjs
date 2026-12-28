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
const currentOpening={
  'the-last-chance':'bad8840e830d01a93209f9c9f223386fe3d8372e06c86688d88c0c1fe5862e27',
  'the-long-retreat':'6812ef706ebfa43a0df9c09b79893a6a79823830d8930db49db49b5407ef79e6'
}
const openingLoads=JSON.parse(readFileSync(new URL('./audit/2026-12-26-play/opening-loads.json',import.meta.url)))
// Both archived byte comparisons predate R-072 and the optional dated
// division assignments. Check the fresh module before projecting the
// original absent switch, preserving every other byte of the native save.
function previousOpening(raw){
  const {modules,ruleset,rule_reference:ref,sandfront}=JSON.parse(raw)
  const catalogue=JSON.parse(readFileSync(new URL('./crates/cna-game/src/reading-profiles-legacy.json',import.meta.url)))
  assert.equal(modules.dated_division_assignments,true)
  assert.equal(ruleset['R-072'],2)
  assert.deepEqual(ref,{catalogue_commit:catalogue.catalogue_commit,version:catalogue.version,
    reference_points:90,rules_hash:catalogue.reference_hashes.AB,
    rulings:{...catalogue.rulings,F20:'A',F204:'A',F206:'B'}})
  const train=sandfront.queue.filter(q=>q.phase==='axis-rail')
  assert.deepEqual(train,[{phase:'axis-rail',turn:102,stage:1,side:'axis',lastSide:true,started:false}])
  return raw.replace(',"rule_reference":'+JSON.stringify(ref),'')
    .replace(',\n    "dated_division_assignments": true','')
    .replace(',\n    "R-072": 2','').replace(JSON.stringify(train[0])+',','')
}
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
      assert.equal(crew.find(q=>q.id==='C45').model,44,'Malta retains its Mk. IVs')
      const ready=crew.reduce((n,q)=>n+q.ready,0)
      assert.equal(ready,887)
      const saved=g.save(),loaded=Game.load(saved)
      try{
        checkRoster(loaded,fresh)
        assert.ok(loaded.save()===saved)
        assert.equal(createHash('sha256').update(previousOpening(saved)).digest('hex'),currentOpening[slug])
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
      for(const [hex,aa] of Object.entries({Tunis:15,Gabes:10,Tripoli:26,Tripolitania:10})){
        const b=air.axis.bases[hex]
        assert.deepEqual(b,{hex,capacity:6,maximum:6,offmap:true,water:false,aa})
        delete b.aa
      }
      if(slug==='the-last-chance'){
        // The archived opening omitted the entire island. Check its full
        // roster against the other §63 opening before comparing old bytes.
        const sites=[
          ['M0802','Takali',6,10],['M0704','Luqa',6,11],['M0604','Safi',6,10],
          ['M0505','Hal Far',6,10],['M0506','Kalafrana',3,5],['M0805','Valletta',1,2]
        ]
        for(const [hex,name,capacity,aa] of sites){
          assert.deepEqual(air.cw.bases[hex],{hex,name,capacity,maximum:capacity,offmap:true,water:capacity<6,aa})
          delete air.cw.bases[hex]
        }
        const island=[
          [44,0,5,5,[]],[28,1,4,4,[]],[28,2,3,3,[]],[0,3,12,5,[2]],[1,3,8,6,[2]],
          [15,0,24,24,[3,1]],[15,1,24,9,[2,1]],[15,3,6,0,[1]],[16,2,18,10,[2,1]],
          [8,2,8,8,[2,1]],[22,3,3,3,[]],[40,1,3,3,[]]
        ]
        assert.equal(air.cw.serial,56)
        assert.deepEqual(air.cw.squadrons.splice(44),island.map(([model,site,qty,ready,pilots],i)=>({
          id:'C'+(45+i),nation:'cw',model,base:sites[site][0],qty,ready,fuelled:qty,armed:qty,pilots,
          flying:0,strategic:0,tactical:0,fuelDebt:[],armDebt:0
        })))
        air.cw.serial=44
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
      const archived=previousOpening(g.save())
      assert.equal(createHash('sha256').update(archived).digest('hex'),opening[slug])
      const old=Game.load(archived)
      try{
        assert.ok(old.save()===archived,'Reading an old opening must preserve its original fields and roster')
      }finally{old.free()}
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
