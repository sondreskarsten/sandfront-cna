import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Game,LandOrders} from '../land-runtime.mjs'
import {issue,reopen,roundTrip,view} from './video-tools.mjs'

// The roster, withdrawal rows and deadlines are native. The clock, losses,
// locations and available motorisation are controlled in the cases below.
function setup(turn,stage){
  const g=Game.newGame('campaign-game',7n)
  try{
    LandOrders.deploy(g)
    const s=JSON.parse(g.save())
    Object.assign(s.clock,{game_turn:turn,stage})
    return s
  }finally{g.free()}
}
function open(t,s){
  const g=reopen(t,JSON.stringify(s))
  issue(g,view(g).to_act,{'declare-initiative':{player_a:'cw'}})
  return g
}
function next(g,v){
  if(v.pending?.['declare-zoc'])return {'declare-zoc':{exerting:[]}}
  if(v.clock.segment==='movement')return 'end-segment'
  if(v.pending?.sealed?.step==='gun-positions')return {'gun-positions':{forward:[]}}
  if(v.pending?.sealed?.step==='barrage')return {barrage:{fires:[]}}
  if(v.pending?.sealed?.step==='assign-forces')
    return LandOrders.candidates(g,v).find(o=>o.order['assign-forces']).order
  if(v.clock.segment==='close-assault'&&!v.pending){
    const orders=LandOrders.candidates(g,v)
    return (orders.find(o=>o.order==='pass')||orders.find(o=>o.order.assault)).order
  }
  return 'pass'
}
function close(g){
  const stage=view(g).clock.stage,events=[]
  for(let i=0;i<48;i++){
    const v=view(g)
    if(v.clock.stage!==stage){
      assert.ok(!events.some(e=>e['withdrawal-substituted']))
      return events.filter(e=>e.withdrawn||e['withdrawal-failed'])
    }
    events.push(...issue(g,v.to_act,next(g,v)))
  }
  assert.fail('The withdrawal deadline was never reached')
}

function returnStage(t,end,game_turn,stage){
  // Retain the real withdrawal record and skip to the printed return.
  Object.assign(end.clock,{game_turn,stage})
  const back=open(t,end)
  for(let i=0;i<2;i++){
    const v=view(back)
    assert.equal(v.clock.phase,'organisation')
    issue(back,v.to_act,'pass')
  }
  const restored=view(back)
  assert.equal(restored.clock.phase,'cw-fleet')
  return restored
}

test('3:16:57–3:17:18 | 5 Indian needs 9/12 at a base to leave and return',t=>{
  const s=setup(13,3),id=['unit:cw:5-in-hq','unit:cw:1-rfslr','unit:cw:3-1-pjb']
  // One battalion was lost before the deadline. The other two have
  // six strength points apiece when full. Their HQ has none.
  s.pieces['unit:cw:4-6-rajrf'].location='eliminated'
  s.pieces[id[0]].attached_to=null
  assert.deepEqual(id.map(key=>s.pieces[key].toe),[0,6,6])
  s.pieces[id[2]].toe=5
  for(const [hex,total,reason] of [
    ['E1730',9],['E3613',9],['E1730',8,'under 75 % of its TOE'],['E1430',9,'not in Cairo or Alexandria']
  ]){
    for(const key of id)s.pieces[key].location={hex}
    s.pieces[id[1]].toe=total-5
    const g=open(t,s)
    const events=close(g)
    const end=JSON.parse(g.save())
    assert.deepEqual([end.clock.game_turn,end.clock.stage],[14,1])
    const pieces=[...id].sort()
    if(!reason){
      assert.deepEqual(events,[{withdrawn:{pieces,motorisation:10}}])
      for(const key of id)assert.ok(end.withdrawn[key])
    }else{
      assert.deepEqual(events,[{'withdrawal-failed':{pieces,reason}}])
      for(const key of id){
        assert.equal(end.pieces[key].location,'eliminated')
        assert.ok(!end.withdrawn?.[key])
      }
    }
    roundTrip(g)
    const restored=returnStage(t,end,28,3)
    for(const key of id)assert.deepEqual(restored.pieces[key].location,reason?'eliminated':{hex:'E1730'})
  }
})

test('§20.83 | check the full brigade before separating the counters outside a base',t=>{
  const s=setup(13,3)
  const hq='unit:cw:5-in-hq',a='unit:cw:1-rfslr',b='unit:cw:3-1-pjb',c='unit:cw:4-6-rajrf'
  const all=[hq,a,b,c].sort()
  for(const key of all)s.pieces[key].attached_to=null
  for(const [absent,n,passes] of [[hq,6,true],[c,2,true],[c,1,false]]){
    for(const key of all)s.pieces[key].location={hex:key===absent?'E1430':key===b?'E3613':'E1730'}
    // Even with the other two battalions at 6/6 each, 13/18 fails and
    // 14/18 passes. The absentee counts toward the denominator and TOE.
    s.pieces[c].toe=n
    const g=open(t,s)
    const events=close(g),out=JSON.parse(g.save())
    const leaving=passes?all.filter(key=>key!==absent):[]
    const lost=passes?[absent]:all
    assert.deepEqual(events,[
      ...(passes?[{withdrawn:{pieces:leaving,motorisation:10}}]:[]),
      {'withdrawal-failed':{pieces:lost,reason:passes?'not in Cairo or Alexandria':'under 75 % of its TOE'}}
    ])
    for(const key of leaving)assert.ok(out.withdrawn[key])
    for(const key of lost){
      assert.ok(!out.withdrawn?.[key])
      assert.equal(out.pieces[key].location,'eliminated')
    }
    roundTrip(g)
    const restored=returnStage(t,out,28,3)
    for(const key of leaving)assert.deepEqual(restored.pieces[key].location,{hex:'E1730'})
    for(const key of lost)assert.equal(restored.pieces[key].location,'eliminated')
  }
})

test('F79 | GT72.2 retains 4 NZ in Alexandria while the rest of 2 NZ leaves',t=>{
  const s=setup(72,2)
  const brigade='unit:cw:4-nz-hq',division='unit:cw:2-nz-hq'
  const staying=['unit:cw:18-nz','unit:cw:19-nz','unit:cw:20-nz',brigade]
  const leaving=['unit:cw:2-nz-cv',division,'unit:cw:27-nz','unit:cw:4-nz-fld']
  for(const key of [...staying,...leaving])assert.equal(s.pieces[key].location.hex,'E3613')
  assert.equal(s.pieces[brigade].attached_to,division)
  s.motorisation.cw.E3613=90
  const g=open(t,s)
  assert.deepEqual(close(g),[{withdrawn:{pieces:leaving,motorisation:90}}])
  const out=JSON.parse(g.save())
  for(const key of leaving)assert.ok(out.withdrawn[key])
  for(const key of staying){
    assert.equal(out.pieces[key].location.hex,'E3613')
    assert.equal(out.pieces[key].attached_to,key===brigade?undefined:brigade)
    assert.ok(!out.withdrawn[key])
  }
  roundTrip(g)
  const restored=returnStage(t,out,85,2)
  for(const key of staying)assert.equal(restored.pieces[key].location.hex,'E3613')
  for(const key of leaving)assert.equal(restored.pieces[key].location.hex,'E1730')
})

test('§20.85 | Essex and Durham share GT38.2 transport but each needs its own strength',t=>{
  const s=setup(38,2)
  const ids=['unit:cw:1-essex','unit:cw:1-dur-lt']
  for(const key of ids){
    assert.equal(s.pieces[key].toe,6)
    s.pieces[key].location={hex:'E1730'}
    s.pieces[key].attached_to=null
  }
  for(const amounts of [[3,6],[6,3],[6,6],[3,3]]){
    for(const [i,key] of ids.entries())s.pieces[key].toe=amounts[i]
    const leaving=ids.filter((_,i)=>amounts[i]===6)
    const lost=ids.filter((_,i)=>amounts[i]===3)
    const g=open(t,s),events=close(g)
    assert.deepEqual(events.flatMap(e=>e.withdrawn?.pieces||[]).sort(),leaving.sort())
    assert.deepEqual(events.flatMap(e=>e['withdrawal-failed']?.pieces||[]).sort(),lost.sort())
    assert.equal(events.reduce((n,e)=>n+(e.withdrawn?.motorisation||0),0),leaving.length?15:0)
    for(const e of events)if(e['withdrawal-failed'])
      assert.equal(e['withdrawal-failed'].reason,'under 75 % of its TOE')
    roundTrip(g)
    const restored=returnStage(t,JSON.parse(g.save()),51,3)
    for(const key of leaving)assert.equal(restored.pieces[key].location.hex,'E1730')
    for(const key of lost)assert.equal(restored.pieces[key].location,'eliminated')
  }
})

test('§4.43 | 4 Indian leaves and returns in three parts, each with its battalions',()=>{
  const ids=list=>list.split(' ').map(n=>'unit:cw:'+n)
  const fifth=ids('5-in-hq 1-rfslr 3-1-pjb 4-6-rajrf')
  const seventh=ids('7-in-hq 1-rssx 4-11-skh 4-16-pjb')
  const eleventh=ids('11-in-hq 1-6-rajrf 2-cmrn 4-7-rajpt')
  const staff=ids('4-in-hq 1-cih 1-fld 25-fld 31-fld')
  const all=[...staff,...fifth,...seventh,...eleventh]
  let s=setup(1,1)
  assert.deepEqual(all.filter(key=>!s.pieces[key]),['unit:cw:1-fld',...seventh])

  // Carry the same counters and withdrawal records across the date skips.
  // The first two dates are fresh arrivals. Only then muster in Cairo.
  function stage(turn,stage,due,charge){
    Object.assign(s.clock,{game_turn:turn,stage})
    const g=Game.load(JSON.stringify(s))
    try{
      issue(g,view(g).to_act,{'declare-initiative':{player_a:'cw'}})
      if(charge){
        assert.deepEqual(close(g),[{withdrawn:{pieces:[...due].sort(),motorisation:charge}}])
      }else{
        issue(g,'cw','pass')
        const events=issue(g,'axis','pass')
        const landed=events.flatMap(e=>e.arrived?.pieces||[]).filter(id=>all.includes(id))
        assert.deepEqual(landed.sort(),[...due].sort(),'GT'+turn+'.'+stage)
        if(turn!==30||stage!==2)close(g)
      }
      s=JSON.parse(g.save())
    }finally{g.free()}
  }

  stage(3,3,ids('1-fld'))
  stage(5,1,seventh)
  for(const key of all){
    s.pieces[key].location={hex:'E1730'}
    s.pieces[key].attached_to=null
  }
  s.motorisation.cw.E1730=42
  stage(13,3,fifth,10)
  stage(14,3,seventh,20)
  stage(15,2,[...staff,...eleventh],12)
  const waiting=()=>all.filter(id=>s.withdrawn?.[id])
  assert.deepEqual(waiting(),all)
  stage(28,3,[...staff,...fifth])
  assert.deepEqual(waiting(),[...seventh,...eleventh])
  stage(30,1,eleventh)
  assert.deepEqual(waiting(),seventh)
  stage(30,2,seventh)
  assert.deepEqual(waiting(),[])
  for(const key of all)assert.equal(s.pieces[key].location.hex,'E1730')
})

function ranked(t){
  const s=setup(97,2)
  const option=view(open(t,s)).withdrawal_pick_options[0]
  assert.deepEqual([option.fills,option.count],['infantry-battalion',3])
  const units=['1-a-s','1-wlch','18-nz','19-nz'].map(name=>'unit:cw:'+name)
  for(const key of units)assert.ok(option.candidates.includes(key))
  for(const key of option.candidates)s.pieces[key].toe=1
  units.forEach((key,i)=>{s.pieces[key].toe=4-i})
  return {s,units,fills:option.fills}
}
function pick(t,s,fills,pieces){
  const g=open(t,s)
  const events=issue(g,'cw',{'pick-withdrawal':{fills,pieces}})
  assert.deepEqual(events[0],{'withdrawal-picked':{fills,pieces}})
  roundTrip(g)
  const end=close(g)
  assert.equal(end.reduce((sum,e)=>sum+(e.withdrawn?.motorisation||0),0),21)
  assert.deepEqual([view(g).clock.game_turn,view(g).clock.stage],[97,3])
  return end
}

test('§20.82 | all six orderings of the strongest three leave on GT97.2',t=>{
  const {s,units,fills}=ranked(t)
  for(const order of [[0,1,2],[0,2,1],[1,0,2],[1,2,0],[2,0,1],[2,1,0]]){
    const events=pick(t,s,fills,order.map(i=>units[i]))
    assert.deepEqual(events.map(e=>e.withdrawn?.pieces[0]).sort(),units.slice(0,3).sort(),order.join(','))
  }
})

test('§20.82 | a one-point pick fails when a stronger unselected battalion remains',t=>{
  const {s,units,fills}=ranked(t)
  const events=pick(t,s,fills,[units[3],units[1],units[0]])
  assert.deepEqual(events.filter(e=>e.withdrawn).map(e=>e.withdrawn.pieces[0]).sort(),units.slice(0,2).sort())
  assert.deepEqual(events.find(e=>e['withdrawal-failed'])?.['withdrawal-failed']?.pieces,[units[3]])
})
