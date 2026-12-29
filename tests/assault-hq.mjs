// Two independent obligations observed near Sollum. Synthetic positions built from a fresh September game.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {Game,LandOrders} from '../land-runtime.mjs'
import {issue,roundTrip,view} from './video-tools.mjs'

const hq='unit:it:1st-libyan-infantry-hq', bn='unit:it:viii-libyan-bn'
const gun='unit:it:1st-libyan-anti-tank-coy', tank='unit:cw:1-rtr', artillery='unit:cw:4-rha'
const source='C3921', target='C4020', second='C4021', exit='C4019'
const assign=assignments=>({'assign-forces':{assignments}})
const save=g=>JSON.parse(g.save())
const baseline=(()=>{
  const g=Game.combinedGame('grazianis-offensive',6n)
  try {
    LandOrders.deploy(g)
    for(let n=0;n<40;n++){
      const v=view(g)
      if(!v.support && v.clock.phase==='reserve-designation')return save(g)
      issue(g,v.to_act,v.support?{campaign:'end'}:v.clock.phase==='initiative-declaration'
        ?{'declare-initiative':{player_a:'cw'}}:'pass')
    }
    assert.fail('Expected first reserve designation')
  } finally {g.free()}
})()
assert.deepEqual(baseline.rng,{seed:6,draws:2})
assert.equal(baseline.ruleset['R-012'],2)
assert.equal(baseline.pieces[hq].toe,1)
assert.equal(baseline.pieces[hq].id_code,'b')
assert.equal(baseline.pieces[bn].id_code,'x')
assert.equal(baseline.pieces[tank].cohesion.level,0)
const ratings=JSON.parse(readFileSync(new URL('../sandfront-rules/unit_types.json',import.meta.url))).unit_types
const defence=(nation,id)=>ratings.find(row=>row.nation===nation&&row.id_code===id).close_assault_defense
assert.deepEqual(defence('Italian','b'),{value:1,parenthesized:true})
assert.equal(defence('Italian','x'),1)

function trial(setup,run){
  const s=structuredClone(baseline)
  setup(s)
  const g=Game.load(JSON.stringify(s))
  try{return run(g)}finally{g.free()}
}

// Rewind only the two opening draws. The regular declaration, sealed assignments,
// morale, loss payment and combat rolls all go through the checked-in game.
function openCombat(g,exerting=[]){
  issue(g,'cw','pass')
  const asked=view(g).pending['declare-zoc']
  for(const hex of exerting)assert.ok(asked.hexes.includes(hex))
  issue(g,'axis',{'declare-zoc':{exerting}})
  issue(g,'cw','end-segment')
  for(const order of [{'gun-positions':{forward:[]}},{barrage:{fires:[]}}])
    for(const side of ['cw','axis'])issue(g,side,order)
  issue(g,'axis','pass')
  assert.equal(view(g).pending.sealed.step,'assign-forces')
}
function fight(g,hex,points){
  issue(g,'cw',assign([{piece:tank,close_assault:[{points:7,target:hex}]}]))
  issue(g,'axis',assign(points?[{piece:bn,close_assault:[{points}]}]:[]))
  assert.deepEqual(view(g).assaults_to_resolve,[hex])
  assert.deepEqual(save(g).rng,{seed:6,draws:0})
  const events=issue(g,'cw',{assault:{target:hex}})
  for(let n=0;view(g).pending?.losses;n++){
    assert.ok(n<10)
    events.push(...issue(g,view(g).to_act,'pass'))
  }
  assert.equal(save(g).pieces[tank].location.hex,source)
  return {events,a:events.find(e=>e.assault).assault}
}
function alternatives(g,remaining){
  const branches={}
  for(const [name,order] of [['stand','pass'],['leave',{retreat:{path:[exit]}}]]){
    const branch=g.fork()
    try{
      const e=issue(branch,'axis',order),p=save(branch).pieces
      assert.equal(view(branch).pending,null)
      if(name==='stand')assert.equal(e.find(x=>x['retreat-bought-out'])['retreat-bought-out'].short,1)
      else assert.equal(e.find(x=>x.moved).moved.to,exit)
      for(const id of remaining)assert.equal(p[id].location.hex,name==='stand'?target:exit)
      assert.equal(p[tank].location.hex,source)
      branches[name]=p[tank].cohesion.level
    } finally {branch.free()}
  }
  return branches
}

// Same opening attack. Only the garrison left in C4020 varies.
function assaultCase(keep,points){
  return trial(s=>{
    for(const p of Object.values(s.pieces))if(p.location.hex===target&&!keep.includes(p.id))p.location.hex='C4220'
    for(const id of keep)delete s.pieces[id].attached_to
    if(points)s.pieces[bn].toe=points
    s.pieces[tank].location={hex:source}
    s.rng.draws=0
  },g=>{
    openCombat(g)
    const {events,a}=fight(g,target,points)
    const v=view(g),p=save(g).pieces,q=v.pending?.['forced-retreat']
    roundTrip(g)
    const remaining=Object.values(p).filter(x=>x.location.hex===target).map(x=>x.id).sort()
    const ordered=events.find(e=>e['retreat-ordered'])?.['retreat-ordered']
    assert.deepEqual(ordered?.pieces,q?.pieces)
    if(q){
      assert.deepEqual([v.to_act,q.reason,q.hexes,q.pieces.slice().sort()],['axis','assault-result',1,remaining])
    }else assert.equal(v.pending,null)
    if(points){
      assert.deepEqual([a.column,a.defender_raw,a.defender.reading,a.defender.pct,a.defender.retreat,a.defender.captured],
        ['+11',points,34,20,1,false])
      assert.equal(p[bn].toe,points-1)
      if(points===1)assert.equal(p[bn].location,'eliminated')
      if(keep.includes(hq))assert.equal(p[hq].toe,1)
      assert.equal(a.defender.raw_lost,Math.ceil(0.20*(q?.raw??points)))
    }
    const result={column:a.column,defence:a.defender_raw,reading:a.defender.reading,
      percent:a.defender.pct,prisonerRoll:a.defender.captured,rawLost:a.defender.raw_lost,
      toeLost:a.defender.toe_lost,rolledHexes:a.defender.retreat,remaining,
      orderedHexes:ordered?.hexes??0,next:v.to_act,attackerHex:p[tank].location.hex,
      attackerCohesion:p[tank].cohesion.level,
      surrender:events.some(x=>x.surrendered?.pieces.includes(hq))}
    if(q)result.cohesionAfter=alternatives(g,remaining)
    else{
      // Ensure the choice is not simply deferred to the end of combat.
      issue(g,'cw','end-segment')
      assert.equal(view(g).clock.segment,'reserve-release')
      assert.equal(view(g).pending,null)
      for(const id of remaining)assert.equal(save(g).pieces[id].location.hex,target)
    }
    return result
  })
}

const lone=assaultCase([bn,hq],1)
const ordinary=assaultCase([bn,hq],2)
const withheld=assaultCase([bn,gun],1)
const empty=assaultCase([bn],1)
const sweep=assaultCase([hq],0)
assert.deepEqual(lone.remaining,[hq])
assert.equal(lone.surrender,false)
assert.deepEqual(ordinary.remaining,[hq,bn])
assert.deepEqual(withheld.remaining,[gun])
for(const control of [ordinary,withheld]){
  assert.equal(control.orderedHexes,1)
  assert.equal(control.attackerCohesion,0)
  assert.deepEqual(control.cohesionAfter,{stand:0,leave:3})
}
assert.deepEqual([empty.remaining,empty.orderedHexes,empty.attackerCohesion],[[],0,3])
assert.deepEqual([sweep.remaining,sweep.percent,sweep.surrender],[[],20,true])

// Separate capture control. Reverse the phasing side so the deployed Axis
// stacks project an actual zone of control when movement opens (§3.36).
function exposed(id){
  return trial(s=>{
    s.player_a='axis'
    s.pieces[id].location={hex:source}
    delete s.pieces[id].attached_to
  },g=>{
    const events=issue(g,'axis','pass')
    const captured=events.some(e=>e.captured?.piece===id&&e.captured.hex===source)
    return {id,captured,location:save(g).pieces[id].location}
  })
}
const unrated=exposed('unit:cw:11-in-hq'),rated=exposed('unit:cw:17-aus-hq')
assert.equal(defence('Commonwealth',baseline.pieces[unrated.id].id_code),null)
assert.equal(defence('Commonwealth',baseline.pieces[rated.id].id_code),1)
assert.deepEqual([unrated.captured,unrated.location,rated.captured,rated.location.hex],[true,'eliminated',false,source])

// Independent §10.3 test at C3921. Only the battalion is at C4021, so this
// assault cannot hit the HQ branch. Leave the main Axis stack at C4020.
function duty(stack,exerts,attack){
  return trial(s=>{
    s.pieces['unit:cw:sgsu-1'].location={hex:'C3520'}
    s.pieces[bn].location={hex:second}
    delete s.pieces[bn].attached_to
    s.pieces[bn].toe=1
    for(const id of stack)s.pieces[id].location={hex:source}
    s.rng.draws=0
  },g=>{
    openCombat(g,exerts?[target]:[])
    let assault=null,events
    if(attack){
      const played=fight(g,second,1)
      assault=played.a
      assert.equal(view(g).pending,null)
      assert.ok(!played.events.some(e=>e['retreat-ordered']))
      events=issue(g,'cw','end-segment')
    }else{
      issue(g,'cw',assign([]))
      events=issue(g,'axis',assign([])) // Empty assault step closes automatically.
    }
    const v=view(g),q=v.pending?.['forced-retreat']
    if(exerts&&stack.includes(tank)){
      assert.deepEqual([q.side,q.from,q.reason,q.hexes,q.pieces],['cw',[target],'must-attack',3,stack])
      assert.ok(events.some(e=>e['retreat-ordered']?.hexes===3))
    }else{
      assert.equal(v.pending,null)
      assert.equal(v.clock.segment,'reserve-release')
    }
    return {assault,retreat:q??null}
  })
}
const exert=duty([tank,artillery],true,true),decline=duty([tank,artillery],false,true)
const tankOnly=duty([tank],true,false),gunsOnly=duty([artillery],true,false)
assert.deepEqual(exert.assault,decline.assault)
const expected={orderedHexes:1,next:'axis',attackerCohesion:0,cohesionAfter:{stand:0,leave:3}}
const observed=Object.fromEntries(Object.keys(expected).map(k=>[k,lone[k]??null]))
assert.deepEqual(observed,expected,'§15.82 and §6.24, surviving rated HQ')

console.log('Assault retreat, HQ survival and separate must-attack duties passed')
