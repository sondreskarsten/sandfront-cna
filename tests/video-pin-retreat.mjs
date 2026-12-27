import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Game,LandOrders} from '../land-runtime.mjs'
import {view,issue,reopen,roundTrip} from './video-tools.mjs'

const VIII='unit:it:viii-libyan-bn', IX='unit:it:ix-libyan-bn'
const regiment='unit:it:1st-libyan-regt-hq', division='unit:it:1st-libyan-infantry-hq'
const retreat='retreat-before-assault'
const exits=(g,id)=>JSON.parse(g.reachable('axis',JSON.stringify([id]),retreat))

// Controlled comparison at Sollum. Move the same three Commonwealth
// pieces as the Rust fixture and bring a real supply counter for 7 Med.
function sollum(t){
  const setup=Game.newGame('grazianis-offensive',3n)
  t.after(()=>setup.free())
  LandOrders.deploy(setup)
  issue(setup,'axis',{'declare-initiative':{player_a:'cw'}})
  for(let i=0;i<12 && view(setup).clock.segment!=='movement';i++)issue(setup,view(setup).to_act,'pass')
  assert.equal(view(setup).clock.segment,'movement')
  const state=JSON.parse(setup.save())
  for(const id of ['unit:cw:1-krrc','unit:cw:4-rha','unit:cw:7-med','supply:cw:1']){
    state.pieces[id].location={hex:'C4021'}
  }
  const g=reopen(t,JSON.stringify(state))
  issue(g,'cw','end-segment')
  for(const side of ['cw','axis'])issue(g,side,{'gun-positions':{forward:[]}})
  return g
}

test('F113 A, V497 | the commander can offer VIII a retreat while IX holds the headquarters in place',t=>{
  const g=sollum(t)
  const quiet=reopen(t,g.save())
  for(const side of ['cw','axis'])issue(quiet,side,{barrage:{fires:[]}})
  assert.equal(exits(quiet,VIII).illegal.case,'19.4x')
  // Inspect the blind slot in the referee save only. The order names the slot.
  const infantry=JSON.parse(g.save()).combat.numbering.axis.C4020.infantry
  assert.equal(infantry[4],IX)
  const target='blind:C4020:infantry:5'
  issue(g,'cw',{barrage:{fires:[{piece:'unit:cw:7-med',points:6,target}]}})
  const fire=issue(g,'axis',{barrage:{fires:[]}})
  const shot=fire.find(e=>e.barrage).barrage
  assert.deepEqual([shot.target,shot.points,shot.reading,shot.result],[target,7,35,'pinned'])
  assert.equal(fire.find(e=>e['ammunition-spent'])['ammunition-spent'].ammo,4)
  const before=view(g)
  assert.deepEqual(before.combat.pinned,[IX])
  for(const id of [division,regiment,IX])assert.equal(exits(g,id).illegal.case,'12.44')
  const routes=exits(g,VIII)
  assert.ok(routes.ok?.length,JSON.stringify(routes.illegal))
  const choices=LandOrders.candidates(g,before).map(c=>c.order[retreat]).filter(Boolean)
  assert.ok(choices.every(c=>!c.pieces.some(id=>[division,regiment,IX].includes(id))))
  const offer=choices.find(c=>c.pieces.includes(VIII))
  assert.ok(offer,'the legal sibling was omitted from the commander choices')
  assert.deepEqual(offer.pieces,[VIII])
  const route=routes.ok.find(r=>r.hex===offer.path.at(-1))
  assert.deepEqual(offer.path,route.path)
  assert.deepEqual([route.path.length,route.dp,route.ends_in_zoc],[1,0,false])
  assert.equal(route.cp,Math.min(...routes.ok.filter(r=>r.path.length===1 && !r.dp &&
    !r.ends_in_zoc && !Object.values(before.pieces).some(p=>p.side==='axis'&&p.location?.hex===r.hex)
  ).map(r=>r.cp)))
  issue(g,'axis',{[retreat]:offer})
  const after=view(g)
  assert.equal(after.pieces[VIII].location.hex,route.hex)
  assert.equal(after.pieces[VIII].attached_to,regiment)
  assert.equal(after.pieces[VIII].cp_spent-before.pieces[VIII].cp_spent,route.cp)
  for(const id of [division,regiment,IX]){
    assert.equal(after.pieces[id].location.hex,'C4020')
    assert.equal(after.pieces[id].cp_spent,before.pieces[id].cp_spent)
  }
  assert.equal(exits(g,VIII).illegal.case,'13.28')
  roundTrip(g)
})
