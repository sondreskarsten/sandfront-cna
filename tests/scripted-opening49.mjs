// Ordinary Land ranking for both sides from fresh deployment. The treatment
// adds only one legal flight. Set SANDFRONT_SCRIPTED49=before to verify
// the original prefix fallback against the pre-fix controller.
import assert from 'node:assert/strict'
import {test} from 'node:test'
import {Game,LandOrders} from '../land-runtime.mjs'
import {issue,roundTrip,view} from './video-tools.mjs'

const pre=process.env.SANDFRONT_SCRIPTED49==='before'
const receiver='unit:it:maletti-div-hq'
const oasis='unit:it:sceferzen-oasis-garrison-bn'
const assign=assignments=>({'assign-forces':{assignments}})
const ranked=(g,v)=>LandOrders.candidates(g,v)[0].order
const total=(events,k,f)=>events.filter(e=>e[k]).reduce((n,e)=>n+f(e[k]),0)

// R reenact.R script_flight (3f63afc) prefers off-map sources and eligible
// headquarters. The fixed test destination is not a historical flight.
function fly(g,hq){
  const v=view(g),hex=v.pieces[hq].location.hex
  assert.equal(v.to_act,'axis')
  assert.equal(v.clock.phase,'organisation')
  const source=Object.values(v.pieces).filter(p=>p.side===v.to_act&&p.kind==='supply-unit'
    &&p.location.box==='tripoli'&&!p.motorised&&p.load.fuel>12&&p.load.ammo>0)
    .sort((a,b)=>b.load.fuel-a.load.fuel)[0]
  const order={'air-lift':{piece:source.id,to:{hex},fuel_from:source.id}}
  const quote=JSON.parse(g.preview(v.to_act,JSON.stringify(order)))
  assert.ok(quote.ok,JSON.stringify(quote.illegal))
  assert.deepEqual(issue(g,v.to_act,order),quote.ok)
  assert.equal(quote.ok[0]['air-lifted'].fuel_from,source.id)
  const delivered=view(g).pieces[source.id]
  assert.deepEqual(delivered.location,{hex})
  assert.equal(delivered.load.ammo,source.load.ammo)
  assert.equal(source.load.fuel-delivered.load.fuel,12)
  const repeat=JSON.parse(g.preview(v.to_act,JSON.stringify(order)))
  assert.equal(repeat.illegal.case,'32.37')
  assert.match(repeat.illegal.reason,/has flown/)
  return delivered
}

// No preview discloses a sealed order. Probe only the acting side's own
// initial assignment and never submit the answering player's sealed order.
function checkQuote(g,v,candidates,baseline){
  assert.deepEqual(v.pending.sealed.waiting,['axis','cw'])
  const selected=candidates[0].order['assign-forces'].assignments
  const available=JSON.parse(g.sealedOptions('axis')).ok['assign-forces']
  assert.ok(available.phasing)
  const unit=available.units.find(u=>u.piece===oasis)
  assert.equal(unit.ammo_short,!baseline)
  if(!baseline){
    assert.equal(selected.length,31)
    return selected
  }
  const replacement=candidates.find(c=>c.id==='armour').order['assign-forces'].assignments.find(r=>r.piece===oasis)
  assert.deepEqual(replacement,baseline.find(r=>r.piece===oasis))
  const [allocation]=replacement.anti_armour
  assert.ok(unit.close_assault_targets.includes(allocation.target))
  assert.equal(unit.ammo,1)
  const full=baseline.map(r=>r.piece===oasis?{piece:r.piece,close_assault:[allocation]}:r)
  const reduced=full.filter(r=>r.piece!==oasis)
  const before=g.save()
  function probe(rows){
    const raw=JSON.stringify(assign(rows))
    assert.deepEqual(JSON.parse(g.preview('axis',raw)),{hidden:'sealed'})
    const trial=g.fork()
    try{
      const result=JSON.parse(trial.apply('axis',raw))
      assert.ok(result.illegal||Array.isArray(result.ok))
      return result.illegal
    }finally{trial.free()}
  }
  assert.deepEqual(probe(full),{case:'32.21',reason:oasis+' owes 1 ammunition and no supply unit in range can pay it'})
  assert.equal(probe(reduced),undefined)
  assert.equal(probe(baseline),undefined)
  assert.ok(g.save()===before)
  // The paid rows must be retained exactly, together with the real
  // anti-armour alternative from this side's menu at the same strength.
  assert.deepEqual(selected,pre?full.slice(0,16):baseline)
  return selected
}

function opening(t,seed){
  const g=Game.landWithSupplyFuel('grazianis-offensive',BigInt(seed))
  t.after(()=>g.free())
  LandOrders.deploy(g)
  const v=view(g)
  issue(g,v.to_act,ranked(g,v))
  assert.equal(view(g).player_a,'axis')
  return g
}

function play(g,baseline){
  const flight=baseline?fly(g,receiver):null,events=[],assaults=[],ammo=[]
  let rows=null
  for(let turn=0;turn<40;turn++){
    const v=view(g),side=v.to_act
    if(v.clock.segment==='reserve-release')break
    const first=side==='axis'&&v.pending?.sealed?.step==='assign-forces'
    const before=first?g.save():null
    const candidates=LandOrders.candidates(g,v),order=candidates[0].order
    if(first){
      // A new view bypasses the cached ranking and exercises another fork.
      assert.deepEqual(LandOrders.candidates(g,view(g)),candidates)
      assert.ok(g.save()===before,'Ranking changed the live position')
      rows=checkQuote(g,v,candidates,baseline)
    }
    if(order.assault)assaults.push(order.assault.target)
    const result=issue(g,side,order)
    if(first){
      assert.deepEqual(result,[{sealed:{side:'axis',step:'assign-forces'}}])
      assert.deepEqual(view(g).pending.sealed.waiting,['cw'])
      roundTrip(g)
    }
    for(const event of result){
      const debit=event['ammunition-spent']
      if(flight&&debit?.from===flight.id)ammo.push([v.clock.segment,debit.ammo,debit.piece])
    }
    events.push(...result)
  }
  const end=view(g)
  assert.deepEqual([end.clock.stage,end.clock.half,end.clock.segment],[1,'A','reserve-release'])
  assert.ok(rows)
  if(flight){
    assert.deepEqual(ammo,[['barrage',4,'unit:it:1st-libyan-artillery-regt'],
      ['close-assault',1,'unit:it:1st-libyan-anti-tank-coy']])
    assert.equal(total(events,'fuel-spent',e=>e.from===flight.id?e.fuel:0),4)
    assert.deepEqual(end.pieces[flight.id].load,{ammo:0,fuel:44})
  }
  const metrics={units:rows.length,assaults,
    resolved:total(events,'assault',()=>1),
    surrendered:total(events,'surrendered',e=>e.pieces.length),
    prisoners:total(events,'prisoners-taken',e=>e.side==='axis'?e.points:0),
    combatCP:total(events,'combat-cp',e=>end.pieces[e.piece]?.side==='axis'?e.cost:0),
    cwLoss:total(events,'losses',e=>end.pieces[e.piece]?.side==='cw'?e.points:0),
    axisLoss:total(events,'losses',e=>end.pieces[e.piece]?.side==='axis'?e.points:0)}
  return {rows,metrics}
}

for(const [seed,controlLoss,flightLoss] of [[7,26,25],[53,25,26],[67,26,24]]){
  test('Ordinary Land opening, seed '+seed+' | isolate a paid supply flight and resolve the real first seal',t=>{
    const g=opening(t,seed),copy=g.fork()
    t.after(()=>copy.free())
    const control=play(g),flight=play(copy,control.rows)
    t.diagnostic(JSON.stringify({seed,control:control.metrics,flight:flight.metrics}))
    const expected={units:31,assaults:['C3922'],resolved:0,surrendered:4,prisoners:12,
      combatCP:215,cwLoss:controlLoss,axisLoss:0}
    assert.deepEqual(control.metrics,expected)
    assert.deepEqual(flight.metrics,{...expected,units:pre?16:31,combatCP:pre?210:215,cwLoss:flightLoss})
  })
}

// Tactical control separate from ordinary play. Hold movement and guns on
// both sides, then resume real ranking for force assignments and combat.
// The unused release segment and capture choices remain with the player.
function holding(g,destination){
  const flight=destination?fly(g,destination):null,attacks=[],events=[]
  const empty={'gun-positions':{forward:[]},barrage:{fires:[]}}
  for(let i=0;i<20;i++){
    const v=view(g),step=v.pending?.sealed?.step
    if(step==='assign-forces')break
    issue(g,v.to_act,step?{[step]:empty[step]}:v.clock.segment==='movement'?'end-segment':'pass')
  }
  assert.equal(view(g).pending.sealed.step,'assign-forces')
  for(let i=0;i<8;i++){
    const v=view(g)
    if(v.clock.segment==='reserve-release'||v.fresh_prisoners?.axis)break
    const order=ranked(g,v)
    if(order.assault)attacks.push(order.assault.target)
    events.push(...issue(g,v.to_act,order))
  }
  return {attacks,anti:total(events,'anti-armour',()=>1),
    battles:total(events,'assault',()=>1),
    prisoners:total(events,'prisoners-taken',e=>e.side==='axis'?e.points:0),
    delivered:flight?total(events,'ammunition-spent',e=>e.from===flight.id?e.ammo:0):0}
}

test('Tactical control | same aircraft cost, different access to ammunition',t=>{
  const g=opening(t,7),front=g.fork(),placebo=g.fork()
  t.after(()=>{front.free();placebo.free()})
  const normal=holding(g),unhelpful=holding(placebo,'unit:it:1st-libyan-infantry-hq')
  const supplied=holding(front,receiver)
  assert.deepEqual(normal,{attacks:[],anti:2,battles:0,prisoners:0,delivered:0})
  assert.deepEqual(unhelpful,normal)
  assert.deepEqual(supplied,{attacks:['C3020','C3320'],anti:0,battles:1,prisoners:6,delivered:3})
  assert.deepEqual(view(front).fresh_prisoners.axis,{C3419:6})
})
