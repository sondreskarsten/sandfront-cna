import {readFileSync} from 'node:fs'
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Game,LandOrders} from '../land-runtime.mjs'
import {issue,reopen,roundTrip,view} from './video-tools.mjs'

const dice=(events,purpose)=>events.flatMap(e=>e['die-rolled']?.purpose===purpose?[e['die-rolled'].value]:[])
const declare=player_a=>({'declare-initiative':{player_a}})

test('38:27–38:55 | one against six with German ground forces present, no Rommel, turn 32', t=>{
  // Controlled state. Capture a legal final placement decision from an official opening.
  // This is a normal initiative calculation, not a claim to have loaded Operation Brevity.
  const opening=Game.newGame('rommels-arrival',70n)
  let setup
  try {
    const observing={
      view:()=>opening.view(),
      placements:id=>opening.placements(id),
      apply(side,order){
        if(side==='cw' && order==='"pass"')setup=JSON.parse(opening.save())
        return opening.apply(side,order)
      }
    }
    LandOrders.deploy(observing)
  } finally {opening.free()}
  assert.ok(setup?.pending['set-up'])
  setup.clock.game_turn=32
  setup.clock.stage=1
  // 1:17:00. A separate comparison with Rommel at A1816. At 3 vs 5
  // his six makes 9 vs 8. The same German units alone yield 6 vs 8.
  assert.equal(setup.pieces['unit:de:rommel'].location.hex,'A1816')
  for(const withCommander of [true,false]){
    const s=structuredClone(setup)
    s.rng.seed=3
    if(!withCommander){
      delete s.pieces['unit:de:rommel']
      s.rng.draws=2 // Skip the two recall dice to match the initiative pair.
    }
    const game=reopen(t,JSON.stringify(s))
    const events=issue(game,'cw','pass')
    assert.deepEqual(dice(events,"Rommel's recall"),withCommander?[2,5]:[])
    assert.deepEqual(dice(events,'initiative'),[3,5])
    assert.equal(view(game).initiative,withCommander?'axis':'cw')
  }
  delete setup.pieces['unit:de:rommel']
  assert.ok(Object.values(setup.pieces).some(p=>p.nation==='de'&&p.kind==='combat'&&p.location?.hex))
  const g=reopen(t,JSON.stringify(setup))
  const outcome=issue(g,'cw','pass')
  // 38:49 shows CW 6, then Axis 1. Native rolls are emitted Axis first.
  assert.deepEqual(dice(outcome,'initiative'),[1,6])
  const [axis,cw]=dice(outcome,'initiative')
  const chart=JSON.parse(readFileSync(new URL('../vendor/cna/data/tables/initiative-ratings.json',import.meta.url)))
  const commonwealth=chart.commonwealth.find(t=>t.turns.from<=32&&t.turns.to>=32).rating
  const bonuses=Object.fromEntries(chart.axis.map(x=>[x.situation,x.rating]))
  assert.deepEqual([axis+bonuses['no-german-combat-units'],cw+commonwealth],[2,9])
  assert.deepEqual([axis+bonuses['german-land-combat-units-no-rommel'],cw+commonwealth],[4,9])

  // A second, controlled pair distinguishes bonuses that both lose with 1 and 6.
  // Five versus five must tie with Germans. Without them, CW wins immediately.
  const control=structuredClone(setup)
  control.rng.seed=4
  for(const germans of [true,false]){
    if(!germans){
      for(const [id,p] of Object.entries(control.pieces)){
        if(p.nation==='de'&&p.kind==='combat'&&p.location?.hex)delete control.pieces[id]
      }
    }
    const sample=reopen(t,JSON.stringify(control))
    const events=issue(sample,'cw','pass')
    const rolls=dice(events,'initiative')
    assert.deepEqual(rolls,germans?[5,5,5,1]:[5,5])
    assert.equal(view(sample).initiative,germans?'axis':'cw')
  }
  assert.deepEqual(outcome.find(e=>e['initiative-determined'])['initiative-determined'],{holder:'cw',rolled:true})
  assert.equal(view(g).initiative,'cw')
  const unchosen=g.save()
  assert.ok(JSON.parse(g.apply('axis',JSON.stringify(declare('axis')))).illegal)
  assert.ok(g.save()===unchosen)
  for (const first of ['cw','axis']){
    const branch=reopen(t,unchosen)
    assert.deepEqual(issue(branch,'cw',declare(first))[0],{'initiative-declared':{player_a:first}})
    const v=view(branch)
    assert.equal(v.initiative,'cw')
    assert.equal(v.player_a,first)
    roundTrip(branch)
  }
})

test('1:17:00–1:18:25 | ordinary initiative odds with rerolls and the illustrated two versus five',()=>{
  // This mathematical illustration is superseded on turn 1 by the §64.4 grant.
  const table=JSON.parse(readFileSync(new URL('../vendor/cna/data/tables/initiative-ratings.json',import.meta.url)))
  assert.deepEqual(table.commonwealth.map(x=>[x.turns.from,x.turns.to,x.rating]),[[1,42,3],[43,90,4],[91,111,5]])
  const rating=Object.fromEntries(table.axis.map(x=>[x.situation,x.rating]))
  assert.deepEqual(rating,{'no-german-combat-units':1,'german-land-combat-units-no-rommel':3,'rommel-on-map':6})
  const totals=[5+rating['no-german-combat-units'],2+table.commonwealth[0].rating]
  assert.deepEqual(totals,[6,5])
  const chance=({axis,cw})=>{
    let wins=0,tied=0
    for(let a=1;a<=6;a++) for(let b=1;b<=6;b++){
      wins+=Number(a+axis>b+cw)
      tied+=Number(a+axis===b+cw)
    }
    return [wins,36-tied]
  }
  assert.deepEqual(chance({axis:6,cw:3}),[30,33])
  assert.deepEqual(chance({axis:6,cw:4}),[26,32])
  assert.deepEqual(chance({axis:6,cw:5}),[21,31])
})

test('41:51–42:12, 2:16:20 | Graziani rainstorm location six covers B, C and D',t=>{
  const g=Game.newGame('grazianis-offensive',1n)
  t.after(()=>g.free())
  LandOrders.deploy(g)
  const events=issue(g,'axis',declare('axis'))
  assert.deepEqual(dice(events,'weather'),[6,3])
  assert.deepEqual(dice(events,'storm location'),[6])
  assert.deepEqual(view(g).weather,{rainstorm:{sheets:['B','C','D']}})
  roundTrip(g)
})

test('2:07:39–2:16:16 | choose order each stage and read September weather 21 as normal',t=>{
  const g=Game.newGame('campaign-game',5n)
  t.after(()=>g.free())
  LandOrders.deploy(g)
  const start=g.save()
  const events=issue(g,'axis',declare('axis'))
  assert.deepEqual(dice(events,'weather'),[2,1])
  assert.deepEqual(dice(events,'storm location'),[])
  assert.equal(view(g).weather,'normal')
  assert.equal(view(g).player_a,'axis')
  roundTrip(g)

  // Alternative first-player choices. Stop at the start of the final half.
  // Record the reserve decision opening each half. During movement an enemy
  // ZOC or reaction decision can temporarily be the next requested order.
  const branch=reopen(t,start)
  const moves=[],calls=[],first=['cw','axis','cw']
  for(let i=0;i<300 && moves.length<6;i++){
    const v=view(branch),{game_turn,stage,phase,half,segment}=v.clock
    assert.equal(game_turn,1)
    assert.equal(v.initiative,'axis')
    if(phase==='initiative-declaration'){
      assert.equal(v.to_act,'axis')
      calls.push(stage)
      issue(branch,'axis',declare(first[stage-1]))
      assert.equal(view(branch).player_a,first[stage-1])
      continue
    }
    if(phase==='reserve-designation'){
      moves.push([stage,half,v.to_act])
      if(moves.length===6)break
    }
    const res=JSON.parse(branch.apply(v.to_act,'"pass"'))
    if(!res.ok){
      if(!v.pending && phase==='movement-combat'){
        const end=JSON.parse(branch.apply(v.to_act,'"end-segment"'))
        if(end.ok)continue
      }
      const opts=LandOrders.candidates(branch,v)
      const pick=opts.find(x=>['back','hold','decline'].includes(x.id))||opts.find(x=>x.id==='end')||opts[0]
      assert.ok(pick,JSON.stringify(v.clock))
      issue(branch,v.to_act,pick.order)
    }
  }
  assert.deepEqual(calls,[1,2,3])
  assert.deepEqual(moves,[[1,'A','cw'],[1,'B','axis'],[2,'A','axis'],[2,'B','cw'],[3,'A','cw'],[3,'B','axis']])
  roundTrip(branch)
})

test('1:17:00–1:18:25 | five against two after the grant and both Commonwealth rating boundaries',t=>{
  // Stop at the last opening placement. Advance the calendar alone in
  // each copy to isolate the ratings without adding later reinforcements.
  const g=Game.newGame('campaign-game',40n)
  t.after(()=>g.free())
  let s,last
  LandOrders.deploy({
    view:()=>g.view(),placements:id=>g.placements(id),
    apply(side,order){
      if(side==='cw'&&JSON.parse(order)?.place?.piece==='unit:cw:8-med'){
        s=JSON.parse(g.save())
        last=JSON.parse(order)
      }
      return g.apply(side,order)
    }
  })
  assert.ok(s.pending['set-up'])
  assert.deepEqual(last,{place:{piece:'unit:cw:8-med',hex:'D3701'}})
  assert.equal(Object.values(s.pieces).some(p=>p.nation==='de'&&p.kind==='combat'&&p.location?.hex),false)
  for(const [turn,seed,rolls,holder] of [
    [1,40,[],'axis'],[2,40,[5,2],'axis'],
    [42,40,[5,2],'axis'],[43,40,[5,2,2,6],'cw'],
    [90,17,[6,2],'axis'],[91,17,[6,2,2,1],'cw'],[111,17,[6,2,2,1],'cw']
  ]){
    s.clock.game_turn=turn
    s.rng.seed=seed
    const copy=Game.load(JSON.stringify(s))
    try{
      const events=issue(copy,'cw',last)
      assert.deepEqual(dice(events,'initiative'),rolls)
      assert.deepEqual(events.find(e=>e['initiative-determined'])['initiative-determined'],{holder,rolled:turn!==1})
      assert.equal(view(copy).initiative,holder)
      if(turn===1)assert.ok(copy.save()===g.save())
      if(turn===2||turn===43||turn===91)roundTrip(copy)
    }finally{copy.free()}
  }
})
