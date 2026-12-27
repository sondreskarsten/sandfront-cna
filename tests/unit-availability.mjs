import test from 'node:test'
import assert from 'node:assert/strict'
import {Game,LandOrders} from '../land-runtime.mjs'
import {campaign,issue,reopen,roundTrip,view} from './video-tools.mjs'
import {inventory,sheet} from '../audit/2026-12-27-units/inventory.mjs'

// Replay the two organisation passes in a clock-isolated Land Game save.
// Keeping the division absent exposes an over-broad return even when some
// of its children would normally still be in play. The Rust test also
// exercises the real withdrawal records at GT46/3.
function phaseD(t,seed,turn,stage){
  const opening=Game.newGame('campaign-game',seed)
  t.after(()=>opening.free())
  LandOrders.deploy(opening)
  issue(opening,'axis',{'declare-initiative':{player_a:'axis'}})
  const save=JSON.parse(opening.save())
  assert.equal(save.clock.phase,'organisation')
  Object.assign(save.clock,{game_turn:turn,stage})
  const g=reopen(t,JSON.stringify(save))
  issue(g,'axis','pass')
  const events=issue(g,'cw','pass')
  roundTrip(g)
  return {pieces:view(g).pieces,arrivals:events.flatMap(e=>e.arrived?[e.arrived]:[])}
}

test('4.43a | HQ 5 In Div, 9 In Bde and 144 Field return at 75/3 only',t=>{
  const expected=['5-indian-div-hq','9-in-hq','2-wyork','3-12-ffr','3-5-mah','144-fld'].map(id=>'unit:cw:'+id)
  const division=[...sheet(expected[0],Infinity)].map(u=>u.id)
  const before=phaseD(t,19n,75,2)
  assert.ok(division.every(id=>!before.pieces[id]))
  const {pieces,arrivals}=phaseD(t,37n,75,3)
  const landed=arrivals.flatMap(a=>a.pieces).filter(id=>division.includes(id))
  assert.deepEqual(landed.sort(),expected.sort())
  for(const id of expected) assert.deepEqual(pieces[id].location,{hex:'E1730'})
  for(const id of division) if(!expected.includes(id)) assert.ok(!pieces[id],id)
})

test('4.43 | ordinary division still lands with both regiments and battalions',t=>{
  const head='unit:it:61st-sirte-div-hq'
  const expected=[...sheet(head,33)].map(u=>u.id)
  assert.equal(expected.length,14)
  const {arrivals}=phaseD(t,83n,10,3)
  const group=arrivals.find(a=>a.pieces.includes(head))
  assert.deepEqual(group.at,{box:'tripoli'})
  assert.deepEqual(group.pieces.sort(),expected.sort())
})

test('Deployment, optional counters, E-035 and scenario overrides remain distinct',()=>{
  const index=slug=>new Map(inventory(slug).map(r=>[r.id,r]))
  const campaign=index('campaign-game')
  assert.equal(campaign.size,1045)
  assert.equal(campaign.get('unit:cw:7th-armored-div-hq').status,'deployed')
  assert.equal(campaign.get('unit:de:kg-bach').status,'optional')
  assert.match(campaign.get('unit:cw:42-rtr').detail,/^28\/2 schedule/)
  assert.equal(campaign.get('unit:cw:11-rha').status,'absent')
  const tobruk=index('rommels-arrival')
  assert.match(tobruk.get('unit:cw:2-9-aus').detail,/^27\/1 scenario/)
  assert.equal(tobruk.get('unit:it:i-85-infantry-bn').status,'eliminated')
})

test('Single commander and Guards counters represent both sheet names',t=>{
  const axis=phaseD(t,19n,20,2).pieces
  assert.equal(axis['unit:de:rommel'].kind,'commander')
  assert.equal(axis['unit:de:dak-hq'],undefined)
  const cw=phaseD(t,19n,20,3).pieces
  assert.equal(cw['unit:cw:22-gds'].kind,'hq')
  assert.equal(cw['unit:cw:200-gds'],undefined)
})

test('11 RHA can refit the six existing guns at 92/3 without a second arrival',t=>{
  const id='unit:cw:11-rha-1-armd-div', sp='unit:cw:11-rha'
  const landed=phaseD(t,19n,59,3).pieces[id]
  assert.deepEqual(landed.weapons,[{points:6,weapon:'25-pounders'}])
  assert.equal(phaseD(t,19n,92,3).pieces[sp],undefined)
  // Isolate the landed artillery in Cairo without the rest of the support group.
  let save=JSON.parse(campaign(t,'campaign-game',19n).save())
  delete landed.attached_to
  save.pieces[id]=landed
  const pool=save.sandfront.production.cw
  pool.serial=1
  pool.stocks=[{uid:1,id:'cwInf',n:5,hex:'E1730',ready:1}]
  function window(turn,stage){
    Object.assign(save.clock,{phase:'organisation',game_turn:turn,stage})
    save.sandfront.queue=[{phase:'replacement',side:'cw',turn,stage,started:true,lastSide:true}]
    return reopen(t,JSON.stringify(save))
  }
  const start=window(88,3)
  issue(start,'cw',{campaign:'refit-'+id})
  save=JSON.parse(start.save())
  const finish='refitted-'+id+'-6'
  assert.ok(!view(window(92,2)).support.commands.some(c=>c.id===finish))
  const ready=window(92,3)
  issue(ready,'cw',{campaign:finish})
  const after=view(ready).pieces
  assert.deepEqual(after[id].weapons,[{points:6,weapon:'SP 25-pounder Gun'}])
  assert.equal(after[sp],undefined)
  roundTrip(ready)
  for(const slug of ['the-last-chance','the-long-retreat']){
    const g=Game.combinedGame(slug,37n)
    t.after(()=>g.free())
    const pieces=view(g).pieces
    assert.equal(pieces[id],undefined)
    assert.deepEqual(pieces[sp].weapons,[{points:6,weapon:'SP 25-pounder'}])
  }
})
