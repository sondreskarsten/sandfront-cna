import {test} from 'node:test'
import assert from 'node:assert/strict'
import {LandOrders} from '../land-runtime.mjs'
import {campaign,issue,reopen,roundTrip,view} from './video-tools.mjs'

const hq='unit:cw:polish-hq'
const defer={campaign:'after-reorganisation'}
const end={campaign:'end'}
const arrivals=events=>events.filter(e=>e.arrived?.pieces.includes(hq))

function mayPass(g,side){
  const trial=g.fork()
  try{return Boolean(JSON.parse(trial.apply(side,'"pass"')).ok)}
  finally{trial.free()}
}

// Reach the actual GT1.3 school before the brigade is due in Cairo, without
// changing the clock, queue, deployment, or any of the native save fields.
function school(t){
  const g=campaign(t,'grazianis-offensive',7n)
  for(let i=0;i<260;i++){
    const v=view(g)
    assert.equal(v.clock.game_turn,1)
    if(v.clock.stage===3&&v.support?.phase==='training')return g
    let order='pass'
    if(v.support)order=end
    else if(v.clock.phase==='initiative-declaration')order={'declare-initiative':{player_a:'cw'}}
    else if(v.pending?.['declare-zoc'])order={'declare-zoc':{exerting:[]}}
    else if(v.clock.phase==='movement-combat'&&!mayPass(g,v.to_act)){
      const options=LandOrders.candidates(g,v)
      order=(options.find(o=>o.order==='end-segment')||options[0]).order
    }
    issue(g,v.to_act,order)
  }
  assert.fail('GT1.3 training never opened')
}

function firstPass(g){
  while(g.current){
    assert.equal(view(g).clock.phase,'organisation')
    issue(g,g.current.side,end)
  }
  issue(g,'cw','pass')
}

function resume(t,g){
  const saved=g.save(),copy=reopen(t,saved)
  assert.ok(copy.save()===saved,'Saved window changed on reload')
  assert.ok(copy.view()===g.view(),'Choices changed on reload')
  return copy
}

test('§48.0 | deferred GT1.3 training precedes the Polish arrival across both reloads',t=>{
  const g=school(t)
  assert.ok(view(g).support.commands.some(c=>c.id===defer.campaign))
  const plain=resume(t,g)
  firstPass(plain)
  const due=arrivals(issue(plain,'axis','pass'))
  const normal=JSON.parse(plain.save())
  assert.equal(due.length,1)
  assert.equal(normal.pieces[hq].location.hex,'E1730')

  issue(g,'cw',defer)
  firstPass(g)
  const first=JSON.parse(g.save())
  assert.equal(first.organised,true)
  assert.equal(first.pieces[hq],undefined)
  assert.deepEqual(first.sandfront.queue,[])
  assert.deepEqual(first.sandfront.aside.map(w=>[w.phase,w.side,w.turn,w.stage,w.started]),
    [['training','cw',1,3,true]])

  const second=resume(t,g)
  assert.deepEqual(arrivals(issue(second,'axis','pass')),[])
  const waiting=JSON.parse(second.save())
  assert.equal(waiting.clock.phase,'organisation')
  assert.equal(waiting.organised,true)
  assert.equal(waiting.pieces[hq],undefined)
  assert.equal(waiting.sandfront.aside,undefined)
  assert.deepEqual(waiting.sandfront.queue,first.sandfront.aside)
  assert.equal(second.logSize(),plain.logSize())

  const explicit=resume(t,second)
  assert.equal(view(explicit).to_act,'cw')
  assert.ok(!view(explicit).support.commands.some(c=>c.id===defer.campaign))
  const refused=JSON.parse(explicit.apply('cw',JSON.stringify(defer)))
  assert.equal(refused.illegal?.case,'48.0')
  assert.ok(explicit.save()===second.save(),'A second postponement changed the game')

  function checkArrival(game,events){
    assert.deepEqual(arrivals(events),due)
    const landed=JSON.parse(game.save())
    assert.deepEqual(landed.pieces[hq],normal.pieces[hq])
    assert.deepEqual(landed.clock,normal.clock)
    assert.equal(landed.organised,undefined)
    assert.equal(game.logSize(),plain.logSize(),'Closing training added a land pass')
    roundTrip(game)
  }
  checkArrival(explicit,issue(explicit,'cw',end))

  // Exhaust the school's real orders. The wrapper must propagate phase D
  // events on automatic closure too, without a separate campaign end order.
  const automatic=resume(t,second),events=[]
  for(let i=0;i<8&&automatic.current?.phase==='training';i++){
    const choices=view(automatic).support.commands
    const next=['release-all','release-','study-all','study-']
      .map(prefix=>choices.find(c=>c.id.startsWith(prefix))).find(Boolean)
    assert.ok(next,'No remaining training order')
    events.push(...issue(automatic,'cw',{campaign:next.id}))
  }
  assert.notEqual(automatic.current?.phase,'training')
  checkArrival(automatic,events)
})
