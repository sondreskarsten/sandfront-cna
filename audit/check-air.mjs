// Probes for air.md. P1–P8 are Rust tests: crates/cna-support/src/air/probes.rs.
import assert from 'node:assert/strict'
import test from 'node:test'

// Closing phases. Start from deployed Combined games in memory, then isolate
// the phase, seed and (for P11) raider location. Do not touch browser saves.
import {Game, LandOrders} from '../land-runtime.mjs'
function scene(phase,side,slug='grazianis-offensive'){
  const g=Game.combinedGame(slug,7n)
  try {
    LandOrders.deploy(g)
    const s=JSON.parse(g.save())
    s.sandfront.queue=[]
    s.player_a=side
    s.clock.phase=phase
    if(phase==='organisation')s.initiative=side
    else s.clock.half='A'
    if(phase==='movement-combat')s.clock.segment='movement'
    return s
  } finally {g.free()}
}
function run(s,fn) {
  const g=Game.load(JSON.stringify(s))
  try {return fn(g,(order,side=s.player_a)=>JSON.parse(g.apply(side,JSON.stringify(order))))}
  finally {g.free()}
}
test('P9 Actual Aresca and CV33 eligibility, a 4/4/6 patrol, disclosure, stock and exclusions',()=>{
  const s=scene('patrol','axis'),hq='unit:it:aresca-1st-regt-hq',tank='unit:it:xxil-tank-bn'
  const scout='unit:it:63-bersaglieri-mitrg-coy',target='C3922'
  assert.equal(s.pieces[hq].kind,'hq')
  assert.deepEqual(s.pieces[hq].weapons,[{weapon:'CV33',points:1}])
  assert.equal(s.pieces[tank].weapons[0].weapon,'CV33')
  assert.equal(s.pieces['unit:cw:3-cldgds'].toe,6)
  s.rng.seed=28
  const answered=(apply,order)=>{
    const events=[...apply(order).ok]
    while(!events.some(e=>e.patrolled))events.push(...apply('pass','cw').ok)
    return events
  }
  const patrol=(id,exclude=[])=>({patrol:{target,sources:[[id,1]],exclude}})
  // The motorcycle company has no fuel of its own (§49.12), so the 2 points come from its hex (§16.16).
  run(s,(_,apply)=>assert.equal(apply(patrol(scout)).illegal.case,'16.16'))
  const store=s.sandfront.logistics.axis.dumps,base=s.pieces[scout].location.hex
  store[base]={ammo:0,fuel:0,stores:0,water:0,...store[base]}
  store[base].fuel+=4
  run(s,(g,apply)=>{
    const stocks=JSON.stringify(g.state.logistics)
    const p=answered(apply,patrol(scout)).find(e=>e.patrolled).patrolled
    assert.deepEqual([p.survival_die,p.recon_die,p.objective_die],[4,4,6])
    assert.deepEqual([p.captured,p.killed,p.objective_killed],[0,0,1])
    assert.deepEqual(p.described,[{ piece: 'unit:cw:1-krrc', motorised: false, toe: 6 }])
    const total=(l,k)=>[...Object.values(l.dumps),...Object.values(l.units),...l.trucks.map(t=>t.cargo)].reduce((n,x)=>n+(x[k]||0),0)
    const was=JSON.parse(stocks).axis,is=g.state.logistics.axis
    assert.deepEqual(['ammo','fuel','stores','water'].map(k=>total(was,k)-total(is,k)),[1,2,0,0])
  })
  for(const id of [hq,tank])run(s,(_,apply)=>assert.ok(answered(apply,patrol(id)).some(e=>e.patrolled),id))
  run(s,(_,apply)=>{
    const p=answered(apply,patrol(scout,['unit:cw:1-krrc'])).find(e=>e.patrolled).patrolled
    assert.equal(p.described.length,1)
    assert.notEqual(p.described[0].piece,'unit:cw:1-krrc')
  })
})
test('P10 Three dummy formations cost ten stores each and a fourth is refused',()=>{
  run(scene('organisation','cw'),(g,apply)=>{
    const ledger=structuredClone(g.state.logistics),dumps=ledger.cw.dumps,hexes=['C3922','C3020','C3721','C3520']
    for(const h of hexes)(dumps[h]??={ammo:0,fuel:0,stores:0,water:0}).stores=25
    g.state.logistics=ledger
    const place=hex=>apply({'place-dummy-tank':{hex}})
    for(const h of ['C3922','C3020','C3721'])assert.ok(place(h).ok)
    assert.equal(place('C3520').illegal.case,'16.43')
    assert.deepEqual(hexes.map(h=>g.state.logistics.cw.dumps[h].stores),[15,15,15,25])
  })
})
test('P11 LRDG raid on guarded Rommel in his hex, all two-dice totals and short-game cap',()=>{
  const s=scene('movement-combat','cw','rommels-arrival'),piece='unit:cw:lrdg-1',order={'raid-rommel':{piece}}
  const rommel='unit:de:rommel'
  assert.equal(s.pieces[rommel].location.hex,'A1816')
  assert.ok(s.pieces[piece].hidden)
  s.pieces[piece].location.hex='A1818'
  run(s,(_,apply)=>assert.equal(apply(order).illegal.case,'27.61'))
  s.pieces[piece].location.hex='A1817'
  run(s,(g,apply)=>{
    const events=apply(order).ok,after=JSON.parse(g.save()).pieces[piece]
    assert.ok(events.some(e=>e['raider-spotted']))
    assert.ok(after.location==='eliminated'||after.location.hex==='A1816'&&after.cp_spent>10)
  })
  s.pieces[piece].location.hex='A1816'
  for(const [i,seed] of [54,5,6,7,2,3,17,1,4,94,117].entries()){
    s.rng.seed=seed
    run(s,(g,apply)=>{
      const event=apply(order).ok.find(e=>e['rommel-raided'])['rommel-raided']
      const roll=i+2,after=JSON.parse(g.save())
      assert.equal(event.roll,roll)
      assert.equal(event.lrdg_eliminated,[3,9,11].includes(roll))
      assert.equal(after.pieces[rommel].location==='eliminated',roll===12)
      assert.equal(after.axis_initiative_pinned_through,roll===2?28:undefined)
      if(roll===4||roll===10){
        assert.equal(event.result,'none')
        assert.equal(after.pieces[piece].cp_spent,10)
        assert.ok(!after.pieces[piece].hidden)
        assert.equal(apply(order).illegal.case,'27.64')
      }
    })
  }
})
