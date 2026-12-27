import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Game,LandOrders} from '../land-runtime.mjs'
import {issue,reopen,roundTrip,view} from './video-tools.mjs'

const detach=piece=>({detach:{piece}})
const form=(group,units)=>({'form-battle-group':{group,units}})
const send=(g,o)=>issue(g,'axis',o)
function refusal(g,o,rule,why){
  const before=g.save()
  const {illegal}=JSON.parse(g.apply('axis',JSON.stringify(o)))
  assert.equal(illegal?.case,rule,JSON.stringify(illegal))
  assert.match(illegal.reason,why)
  assert.ok(g.save()===before)
}

function opening(t,slug){
  const g=Game.newGame(slug,5n)
  t.after(()=>g.free())
  LandOrders.deploy(g)
  issue(g,view(g).to_act,{'declare-initiative':{player_a:'axis'}})
  const v=view(g)
  assert.equal(v.clock.phase,'organisation')
  assert.equal(v.to_act,'axis')
  return g
}

test('2:58:43 | Gruppo Allegri forms from two infantry battalions and I(M), a second group moves from the oasis',t=>{
  const g=opening(t,'grazianis-offensive')
  const [first,second,third]=['allegri','bignami','piana'].map(k=>'unit:it:bg-'+k)
  const [a,b,c,tank,d,e]=['129th-infantry-bn','133rd-infantry-bn','146th-infantry-bn',
    'im-tank-bn','1-saharan-libyan-bn','1st-carabinieri-ccrr-bn'].map(k=>'unit:it:'+k)
  const start=view(g)
  for(const id of [a,b,c,tank]){
    assert.equal(start.pieces[id].location.hex,'C4218')
    send(g,detach(id))
  }
  refusal(g,form(first,[a,b,c]),'19.5',/infantry/)
  const made=send(g,form(first,[a,b,tank]))
  assert.deepEqual(made[0],{'battle-group-formed':{piece:first,hex:'C4218'}})
  assert.ok(!made.some(e=>e.disorganised))
  const q=view(g).pieces
  for(const id of [a,b,tank]){
    assert.equal(q[id].parent,start.pieces[id].parent)
    assert.equal(q[id].attached_to,first)
    assert.equal(q[id].cp_spent,1+2)
  }
  assert.deepEqual([q[first].cpa,q[first].cp_spent,q[first].cohesion.level],['10',6,0])
  assert.equal(JSON.parse(g.save()).pieces[first].cpa,null)
  refusal(g,form(second,[c]),'9.14',/7 SP/)
  send(g,{attach:{piece:c,to:'unit:it:219th-legion-hq'}})
  send(g,detach(d))
  send(g,form(second,[d]))
  const before=view(g).pieces
  assert.equal(before[second].location.hex,'C0716')
  assert.deepEqual([before[second].cpa,before[second].cp_spent,before[second].cohesion.level],['10',2,0])

  // Keep the same two formations for travel. In a second branch test
  // the simultaneous limit and the effect of releasing the last member.
  const branch=reopen(t,g.save())
  send(branch,detach(e))
  refusal(branch,form(third,[e]),'19.73',/already/)
  assert.ok(send(branch,detach(d)).some(ev=>ev['battle-group-disbanded']?.piece===second))
  send(branch,form(third,[e]))
  assert.equal(view(branch).pieces[e].attached_to,third)
  roundTrip(branch)
  for(let n=0;n<8 && view(g).clock.segment!=='movement';n++)issue(g,view(g).to_act,'pass')
  assert.equal(view(g).clock.segment,'movement')
  const reach=id=>JSON.parse(g.reachable('axis',JSON.stringify([id]),'move'))
  assert.equal(reach(d).illegal.case,'19.4x')
  const routes=reach(second)
  assert.ok(routes.ok?.length,JSON.stringify(routes.illegal))
  const step=routes.ok.find(r=>r.path.length===1 && !r.dp && !r.may_be_interrupted)
  assert.ok(step)
  const pieces=view(g).pieces
  send(g,{move:{pieces:[second],path:step.path,assault:false}})
  const finish=view(g).pieces
  for(const id of [second,d]){
    assert.equal(finish[id].location.hex,step.hex)
    assert.equal(finish[id].cp_spent,pieces[id].cp_spent+step.cp)
    assert.equal(finish[id].cohesion.level,0)
  }
  assert.equal(finish[d].attached_to,second)
  assert.equal(finish[first].location.hex,'C4218')
  roundTrip(g)
})

test('2:58:43 | Kampfgruppe Bach rejects a second panzer battalion and disbands after its last member leaves',t=>{
  const g=opening(t,'operation-crusader')
  const group='unit:de:kg-bach'
  const [tank,a,b,other]=['i-8-pz-bn','i-115-schutzen-bn','ii-115-schutzen-bn','ii-8-pz-bn'].map(x=>'unit:de:'+x)
  const start=view(g)
  assert.ok(start.battle_groups.some(o=>o.group===group))
  for(const piece of [tank,a,b,other]){
    assert.equal(start.pieces[piece].location.hex,'C4613')
    send(g,detach(piece))
  }
  refusal(g,form(group,[tank,other]),'19.5',/tank/)
  const members=[tank,a,b]
  const events=send(g,form(group,members))
  assert.deepEqual(events[0],{'battle-group-formed':{piece:group,hex:'C4613'}})
  const made=view(g)
  assert.ok(!made.battle_groups.some(o=>o.group===group))
  for(const id of members){
    assert.equal(made.pieces[id].attached_to,group)
    assert.equal(made.pieces[id].cp_spent,3)
  }
  assert.equal(made.pieces[group].cp_spent,6)
  assert.equal(made.pieces[group].cohesion.level,0)
  refusal(g,form(group,[other]),'19.71',/already/)
  for(const id of [tank,a])assert.ok(!send(g,detach(id)).some(e=>e['battle-group-disbanded']))
  const last=send(g,detach(b))
  assert.deepEqual(last.at(-1),{'battle-group-disbanded':{piece:group}})
  assert.ok(!view(g).pieces[group]?.location?.hex)
  roundTrip(g)
})
